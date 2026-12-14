import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { iniciarExperimento, montarRelatorio, type ConfigExperimento, type Relatorio } from './experimento.ts'
import { criarAgregadorLideranca, formatarPercentualLideranca, lideranciaVazia, parcelasDeLideranca, totalDeLideranca, type Lideranca } from './lideranca.ts'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

const P = (saldo: number, grupo: string) => ({ saldo, grupo })
const umaCasa = (v: number) => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(100 * v)

describe('liderança acumulada: totais por grupo', () => {
  it('exemplo: 20 rodadas do Grupo A e 10 do B dão A 66,7% e B 33,3%', () => {
    const a = criarAgregadorLideranca(['A', 'B'])
    for (let i = 0; i < 20; i++) a.observar([P(500, 'A'), P(100, 'B')])
    for (let i = 0; i < 10; i++) a.observar([P(100, 'A'), P(500, 'B')])
    const l = a.resultado()
    expect(l.pontos).toEqual({ A: 20, B: 10 })
    expect(totalDeLideranca(l)).toBe(30)
    const parcelas = parcelasDeLideranca(l)!
    expect(umaCasa(parcelas.A!)).toBe('66,7')
    expect(umaCasa(parcelas.B!)).toBe('33,3')
  })

  it('um ponto por rodada para o grupo de quem tem o maior saldo', () => {
    const a = criarAgregadorLideranca(['A', 'B'])
    a.observar([P(300, 'B'), P(100, 'A'), P(50, 'A')])
    expect(a.resultado().pontos).toEqual({ A: 0, B: 1 })
    a.observar([P(350, 'A'), P(50, 'B')]) // troca de líder
    expect(a.resultado().pontos).toEqual({ A: 1, B: 1 })
  })

  it('empate entre grupos: o ponto é dividido entre as pessoas empatadas (duas da A e uma da B: 2/3 e 1/3)', () => {
    const a = criarAgregadorLideranca(['A', 'B'])
    a.observar([P(200, 'A'), P(200, 'B'), P(200, 'A'), P(50, 'B')])
    const l = a.resultado()
    expect(l.pontos.A).toBeCloseTo(2 / 3, 12)
    expect(l.pontos.B).toBeCloseTo(1 / 3, 12)
    expect(totalDeLideranca(l)).toBeCloseTo(1, 12)
  })

  it('empate entre três grupos: 1/3 para cada um', () => {
    const a = criarAgregadorLideranca(['A', 'B', 'C'])
    a.observar([P(10, 'C'), P(10, 'A'), P(10, 'B'), P(1, 'A')])
    for (const g of ['A', 'B', 'C']) expect(a.resultado().pontos[g]).toBeCloseTo(1 / 3, 12)
  })

  it('antes da primeira rodada não há parcelas ("Aguardando a primeira rodada")', () => {
    expect(parcelasDeLideranca(lideranciaVazia(['A', 'B']))).toBeNull()
    expect(totalDeLideranca(lideranciaVazia(['A', 'B']))).toBe(0)
  })

  it('guarda só os totais por grupo, e a cópia é independente', () => {
    const a = criarAgregadorLideranca(['A', 'B'])
    for (let i = 0; i < 10_000; i++) a.observar([P(2, 'A'), P(1, 'B')])
    const l = a.resultado()
    expect(Object.keys(l).sort()).toEqual(['grupos', 'pontos'])
    expect(Object.keys(l.pontos)).toEqual(['A', 'B']) // dois números, não um registro por rodada
    const foto = a.copia()
    a.observar([P(1, 'A'), P(2, 'B')])
    expect(foto.pontos.B).toBe(0)
    expect(a.resultado().pontos.B).toBe(1)
  })
})

describe('liderança acumulada no experimento', () => {
  // Duas pessoas: A = R$ 100 e B = R$ 300, transferência de 100% e corte de R$ 1; ranking [B, A].
  // LONGA (4 sorteios): rodada 1: B perde R$ 100 para A → 200 × 200 (empate); rodada 2: B vence → B tem tudo.
  // CURTA (2 sorteios): rodada 1: B vence e A é eliminado.
  const LONGA = [0.99, 0.9, 0.99, 0.1]
  const CURTA = [0.99, 0.1]
  const cfg = (execucoes: number, limiteRodadas: number | null = null): ConfigExperimento => ({
    grupos: [{ pessoas: 1, saldoInicial: 100 }, { pessoas: 1, saldoInicial: 300 }],
    regras: { transferencia: 100, saldoCorte: 1 },
    execucoes,
    limiteRodadas,
  })
  const fila = (v: number[]) => { let i = 0; return () => v[i++] ?? 0.99 }
  const rodar = (config: ConfigExperimento, sorteios: number[], rodadasPorLote?: number) => {
    const relatorios: Relatorio[] = []
    const progresso: { rodada: number; lideranca: Lideranca }[] = []
    const exp = iniciarExperimento({
      config, aleatorio: fila(sorteios), rodadasPorLote,
      aoProgresso: (_c, _t, _e, rodada, lideranca) => progresso.push({ rodada, lideranca }), aoTerminar: (r) => relatorios.push(r),
    })
    return { exp, relatorios, progresso }
  }

  it('a rodada 0 fica fora: o líder inicial (B) não ganha ponto, só as rodadas jogadas', () => {
    const { relatorios } = rodar(cfg(1), LONGA)
    vi.runAllTimers()
    // rodada 1: empate 200 × 200 (0,5 para cada); rodada 2: B lidera (1 ponto)
    expect(relatorios[0]!.lideranca.pontos).toEqual({ A: 0.5, B: 1.5 })
    expect(totalDeLideranca(relatorios[0]!.lideranca)).toBe(2) // 2 rodadas jogadas
  })

  it('empate entre grupos no meio da execução divide o ponto da rodada', () => {
    const { relatorios } = rodar(cfg(1), LONGA)
    vi.runAllTimers()
    const { A, B } = relatorios[0]!.lideranca.pontos
    expect(A).toBe(0.5)
    expect(B! - 1).toBe(0.5) // 0,5 do empate + 1 da rodada final
  })

  it('acumula entre execuções: as rodadas de todas as execuções somam desde o início', () => {
    const { relatorios } = rodar(cfg(3), [...LONGA, ...CURTA, ...LONGA])
    vi.runAllTimers()
    const r = relatorios[0]!
    expect(r.concluidas).toBe(3)
    expect(r.lideranca.pontos).toEqual({ A: 0.5 + 0 + 0.5, B: 1.5 + 1 + 1.5 })
    expect(totalDeLideranca(r.lideranca)).toBe(2 + 1 + 2) // total de rodadas jogadas
  })

  it('a última rodada de uma execução que atinge o limite conta', () => {
    // limite de 3 rodadas sem vencedor: alternado B, A, B... (ninguém é eliminado em 3 rodadas)
    const ALTERNADO = [0.99, 0.1, 0.99, 0.9, 0.99, 0.1, 0.99, 0.9]
    const { relatorios } = rodar({ ...cfg(2, 3), regras: { transferencia: 20, saldoCorte: 1 } }, [...ALTERNADO, ...ALTERNADO])
    vi.runAllTimers()
    const r = relatorios[0]!
    expect(r.porMaiorSaldo).toBe(2)
    expect(totalDeLideranca(r.lideranca)).toBe(6) // 3 rodadas por execução, a última inclusive
    expect(r.resultados.reduce((s, g) => s + g.vitorias, 0)).toBe(2) // cada execução termina com uma vitória
  })

  it('interrupção antes de haver vencedor: as rodadas já jogadas da execução em andamento entram', () => {
    // 1 rodada por lote: depois do primeiro lote a execução está na rodada 1 (empate) e não terminou
    const { exp, relatorios } = rodar(cfg(5), LONGA, 1)
    vi.advanceTimersToNextTimer()
    expect(exp.concluidas).toBe(0)
    exp.parar()
    const r = relatorios[0]!
    expect(r.parcial).toBe(true)
    expect(r.concluidas).toBe(0)
    expect(r.resultados.every((g) => g.vitorias === 0 && g.taxa === null)).toBe(true) // vitórias finais: só concluídas
    expect(r.lideranca.pontos).toEqual({ A: 0.5, B: 0.5 })
  })

  it('interrupção logo ao iniciar: nenhuma rodada jogada, liderança vazia', () => {
    const { exp, relatorios } = rodar(cfg(5), LONGA)
    exp.parar()
    expect(totalDeLideranca(relatorios[0]!.lideranca)).toBe(0)
    expect(parcelasDeLideranca(relatorios[0]!.lideranca)).toBeNull()
  })

  it('o progresso entrega os totais atuais a cada lote (a barra do modal usa o mesmo cálculo)', () => {
    const { progresso, exp } = rodar(cfg(5), [...LONGA, ...CURTA], 1)
    vi.advanceTimersToNextTimer() // 1 rodada
    vi.advanceTimersToNextTimer() // 2 rodadas
    expect(progresso.map((p) => totalDeLideranca(p.lideranca))).toEqual([1, 2])
    expect(progresso[1]!.lideranca.pontos).toEqual({ A: 0.5, B: 1.5 })
    // cada lote entrega uma cópia independente
    expect(progresso[0]!.lideranca.pontos).toEqual({ A: 0.5, B: 0.5 })
    exp.cancelar()
  })

  it('o relatório montado à mão traz liderança vazia com os grupos do cenário', () => {
    const r = montarRelatorio(cfg(3), { A: 0, B: 0 }, [])
    expect(r.lideranca).toEqual({ grupos: ['A', 'B'], pontos: { A: 0, B: 0 } })
  })
})

describe('% das rodadas da tabela', () => {
  const p = (l: ReturnType<typeof lideranciaVazia>, g: string) => formatarPercentualLideranca(parcelasDeLideranca(l)?.[g])

  it('usa os pontos antes de arredondar a contagem: 20 e 10 dão 66,7% e 33,3%', () => {
    const l = { grupos: ['A', 'B'], pontos: { A: 20, B: 10 } }
    expect([p(l, 'A'), p(l, 'B')]).toEqual(['66,7%', '33,3%'])
  })

  it('pontos fracionários por empate: a contagem exibida arredonda (1,67 → 1,7), mas o percentual usa o valor exato', () => {
    const l = { grupos: ['A', 'B'], pontos: { A: 1 / 3, B: 2 / 3 + 3 } } // 0,333… e 3,666… (total 4)
    expect([p(l, 'A'), p(l, 'B')]).toEqual(['8,3%', '91,7%'])
    // se o percentual usasse as contagens já arredondadas (0,33 e 3,67), o resultado seria 8,25% e 91,75%
    expect(formatarPercentualLideranca(0.33 / 4)).toBe('8,3%')
    expect(formatarPercentualLideranca(1 / 3 / 4)).toBe('8,3%')
    // diferença visível: 0,125 exato vs. contagem arredondada
    const l2 = { grupos: ['A', 'B'], pontos: { A: 0.5 / 3, B: 3 - 0.5 / 3 } } // A = 0,1667 de 3 pontos = 5,555…%
    expect(p(l2, 'A')).toBe('5,6%')
  })

  it('o total vale 100% e uma casa decimal no formato brasileiro, inclusive 0,0% e 100,0%', () => {
    expect(formatarPercentualLideranca(1)).toBe('100,0%')
    expect(formatarPercentualLideranca(0)).toBe('0,0%')
    expect(formatarPercentualLideranca(0.05)).toBe('5,0%')
    expect(formatarPercentualLideranca(0.12345)).toBe('12,3%')
  })

  it('nenhuma rodada jogada: "—"', () => {
    const vazia = lideranciaVazia(['A', 'B'])
    expect(parcelasDeLideranca(vazia)).toBeNull()
    expect(formatarPercentualLideranca(null)).toBe('—')
    expect(formatarPercentualLideranca(undefined)).toBe('—')
    expect(p(vazia, 'A')).toBe('—')
  })
})
