import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FormularioConfig } from './config.ts'
import { validarLimiteRodadas } from './config.ts'
import { compararVitorias, indicadoresDoCenario, iniciarExperimento, montarRelatorio, vencedorPorMaiorSaldo, type ConfigExperimento, type Relatorio } from './experimento.ts'
import { avaliarFormulario, cartaoInicial } from './formulario.ts'
import { criarEstadoPorGrupos } from './estado.ts'
import { lideranciaVazia, totalDeLideranca } from './lideranca.ts'
import { jogarRodada, vencedorDe } from './rodada.ts'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

/*
 * Cenário determinístico: A = R$ 100 e B = R$ 300, transferência de 20% e corte de R$ 1; ranking [B, A].
 *  - "B vence sempre" (sorteios [0.99, 0.1] em ciclo): A encolhe 20% do seu saldo a cada rodada até ficar abaixo do corte.
 *  - "alternado" (B, A, B, A...): ninguém é eliminado por muitas rodadas.
 */
const B_VENCE = [0.99, 0.1]
const ALTERNADO = [0.99, 0.1, 0.99, 0.9]
const ciclo = (v: number[], vezes: number) => Array.from({ length: vezes }, () => v).flat()
const fila = (v: number[]) => { let i = 0; return () => v[i++] ?? 0.99 }

/** Rodadas que a execução "B vence sempre" leva até o vencedor (calculado com o próprio motor). */
const N = (() => {
  let e = criarEstadoPorGrupos({ pessoas: 1, saldoInicial: 100 }, { pessoas: 1, saldoInicial: 300 })
  const g = fila(ciclo(B_VENCE, 500))
  while (vencedorDe(e) === null) e = jogarRodada(e, { transferencia: 20, saldoCorte: 1 }, g)
  return e.rodadas
})()

const cfg = (execucoes: number, limiteRodadas: number | null): ConfigExperimento => ({
  grupos: [{ pessoas: 1, saldoInicial: 100 }, { pessoas: 1, saldoInicial: 300 }],
  regras: { transferencia: 20, saldoCorte: 1 },
  execucoes,
  limiteRodadas,
})
function rodar(config: ConfigExperimento, sorteios: number[], rodadasPorLote?: number) {
  const relatorios: Relatorio[] = []
  const progresso: [number, number, number, number][] = []
  const exp = iniciarExperimento({
    config, aleatorio: fila(sorteios), rodadasPorLote,
    aoProgresso: (c, t, e, r) => progresso.push([c, t, e, r]), aoTerminar: (r) => relatorios.push(r),
  })
  return { exp, relatorios, progresso }
}
const vitoriasDe = (r: Relatorio, g: string) => r.resultados.find((x) => x.grupo === g)!.vitorias

describe('limite de rodadas por execução', () => {
  it('uma execução com B vencendo sempre leva N rodadas até o vencedor', () => {
    expect(N).toBeGreaterThan(5)
  })

  it('vencedor por eliminação antes do limite', () => {
    const { relatorios } = rodar(cfg(1, N + 50), ciclo(B_VENCE, 200))
    vi.runAllTimers()
    const r = relatorios[0]!
    expect(r.processadas).toBe(1)
    expect(r.porEliminacao).toBe(1)
    expect(r.porMaiorSaldo).toBe(0)
    expect(r.parcial).toBe(false)
    expect(vitoriasDe(r, 'B')).toBe(1)
    expect(r.medianaRodadas).toBe(N)
  })

  it('vencedor por eliminação na última rodada permitida: a eliminação tem prioridade sobre o maior saldo', () => {
    const { relatorios } = rodar(cfg(1, N), ciclo(B_VENCE, 200))
    vi.runAllTimers()
    const r = relatorios[0]!
    expect(r.porEliminacao).toBe(1) // restou uma pessoa exatamente na rodada N, que é o limite
    expect(r.porMaiorSaldo).toBe(0)
    expect(vitoriasDe(r, 'B')).toBe(1)
    expect(r.medianaRodadas).toBe(N)
  })

  it('limite atingido com mais de uma pessoa com saldo: vence o maior saldo e a vitória vai para o grupo dele', () => {
    const { relatorios } = rodar(cfg(3, N - 1), ciclo(B_VENCE, 500))
    vi.runAllTimers()
    const r = relatorios[0]!
    expect(r.processadas).toBe(3)
    expect(r.porMaiorSaldo).toBe(3)
    expect(r.porEliminacao).toBe(0)
    expect(r.parcial).toBe(false)
    expect(vitoriasDe(r, 'B')).toBe(3) // B tem o maior saldo ao fim da última rodada
    expect(vitoriasDe(r, 'A')).toBe(0)
    expect(r.medianaRodadas).toBe(N - 1)
    expect(r.resultados.find((g) => g.grupo === 'B')!.taxa).toBe(1)
    expect(totalDeLideranca(r.lideranca)).toBe(3 * (N - 1)) // a última rodada conta na liderança
  })

  it('o maior saldo no limite pode ser de quem começou com menos', () => {
    // dois grupos de uma pessoa a R$ 100; limite de 1 rodada: quem vence a rodada fica com R$ 120 e é o vencedor
    const igual = (...sorteios: number[]) => {
      const { relatorios } = rodar({ ...cfg(1, 1), grupos: [{ pessoas: 1, saldoInicial: 100 }, { pessoas: 1, saldoInicial: 100 }] }, sorteios)
      vi.runAllTimers()
      return relatorios[0]!
    }
    const aVence = igual(0.99, 0.1) // o primeiro da dupla (A, pelo desempate de ids) vence
    expect(aVence.porMaiorSaldo).toBe(1)
    expect(vitoriasDe(aVence, 'A')).toBe(1)
    const bVence = igual(0.99, 0.9)
    expect(vitoriasDe(bVence, 'B')).toBe(1)
    expect(vitoriasDe(bVence, 'A')).toBe(0)
  })

  it('empate no maior saldo no limite: sorteia uma entre as empatadas e conta uma vitória por execução', () => {
    // 2 pessoas de A e 2 de B com R$ 100; rodada 1: os dois vencedores ficam com R$ 100,20 (empate entre A e B)
    const quatro: ConfigExperimento = { grupos: [{ pessoas: 2, saldoInicial: 100 }, { pessoas: 2, saldoInicial: 100 }], regras: { transferencia: 1, saldoCorte: 1 }, execucoes: 1, limiteRodadas: 1 }
    const com = (sorteio: number) => {
      const { relatorios } = rodar(quatro, [0.99, 0.99, 0.99, 0.1, 0.1, sorteio])
      vi.runAllTimers()
      return relatorios[0]!
    }
    const a = com(0.1) // primeira empatada (grupo A)
    expect([vitoriasDe(a, 'A'), vitoriasDe(a, 'B')]).toEqual([1, 0])
    const b = com(0.9) // segunda empatada (grupo B)
    expect([vitoriasDe(b, 'A'), vitoriasDe(b, 'B')]).toEqual([0, 1])
    for (const r of [a, b]) {
      expect(r.processadas).toBe(1)
      expect(r.porMaiorSaldo).toBe(1)
      expect(vitoriasDe(r, 'A') + vitoriasDe(r, 'B')).toBe(1) // uma vitória por execução
    }
  })

  it('o sorteio entre empatadas tem chances iguais', () => {
    const e = criarEstadoPorGrupos({ pessoas: 3, saldoInicial: 100 }, { pessoas: 1, saldoInicial: 50 }) // 3 empatadas no maior saldo
    const contagem = [0, 0, 0]
    const passos = 3000
    for (let i = 0; i < passos; i++) {
      const v = vencedorPorMaiorSaldo(e, () => (i + 0.5) / passos)
      contagem[v.id - 1]!++
    }
    expect(contagem).toEqual([1000, 1000, 1000])
    // com um único maior saldo, o sorteio não interfere
    const unico = criarEstadoPorGrupos({ pessoas: 1, saldoInicial: 100 }, { pessoas: 1, saldoInicial: 50 })
    expect(vencedorPorMaiorSaldo(unico, () => 0.99).id).toBe(1)
  })

  it('10 execuções encerradas na rodada 5.000: 10 vitórias, mediana de 5.000 e 50.000 rodadas na liderança', () => {
    const lento: ConfigExperimento = { grupos: [{ pessoas: 1, saldoInicial: 100 }, { pessoas: 1, saldoInicial: 300 }], regras: { transferencia: 1, saldoCorte: 1 }, execucoes: 10, limiteRodadas: 5000 }
    const ciclico = (v: number[]) => { let i = 0; return () => v[i++ % v.length]! }
    const relatorios: Relatorio[] = []
    iniciarExperimento({ config: lento, aleatorio: ciclico(ALTERNADO), aoProgresso: () => {}, aoTerminar: (r) => relatorios.push(r) })
    vi.runAllTimers()
    const r = relatorios[0]!
    expect(r.processadas).toBe(10)
    expect(r.porMaiorSaldo).toBe(10)
    expect(r.porEliminacao).toBe(0)
    expect(r.resultados.reduce((s, g) => s + g.vitorias, 0)).toBe(10) // uma vitória por execução, distribuídas entre os grupos
    expect(r.medianaRodadas).toBe(5000)
    expect(totalDeLideranca(r.lideranca)).toBe(50000)
  })

  it('retratos: cada marco usa só as execuções encerradas que chegaram a ele; se nenhuma chegou, fica em "—"', () => {
    // só por maior saldo no limite de 3 rodadas (2 pessoas com saldo): nenhum marco (≤ 1 pessoa) foi alcançado
    const { relatorios } = rodar(cfg(3, 3), ciclo(ALTERNADO, 300))
    vi.runAllTimers()
    const q = relatorios[0]!.retratos
    expect(relatorios[0]!.porMaiorSaldo).toBe(3)
    expect(q.indicadores.ativos.retratos).toEqual([null, null, null])
    expect(q.indicadores.p50.retratos.every((c) => c.pessoas === null)).toBe(true)
    expect(q.rodada.retratos).toEqual([null, null, null])
    // mistura: uma execução termina por eliminação (alcança os marcos) e outra pelo limite (não alcança)
    const { relatorios: mistos } = rodar(cfg(2, N), [...ciclo(B_VENCE, N), ...ciclo(ALTERNADO, N)])
    vi.runAllTimers()
    const m = mistos[0]!
    expect(m.porEliminacao).toBe(1)
    expect(m.porMaiorSaldo).toBe(1)
    expect(m.retratos.execucoes).toBe(2)
    expect(m.retratos.indicadores.ativos.retratos.every((v) => v === 1)).toBe(true) // só a execução por eliminação chegou (1 ativa)
  })

  it('todas as execuções atingem o limite: têm vencedor por maior saldo, com taxas e comparação definidas', () => {
    const { relatorios } = rodar(cfg(4, 5), ciclo(B_VENCE, 100))
    vi.runAllTimers()
    const r = relatorios[0]!
    expect(r.processadas).toBe(4)
    expect(r.porMaiorSaldo).toBe(4)
    expect(r.resultados.find((g) => g.grupo === 'B')!.taxa).toBe(1)
    expect(r.resultados.find((g) => g.grupo === 'A')!.taxa).toBe(0)
    const comp = compararVitorias(r)!
    expect(comp.celulas[0]![1]!.texto).toBe('0×') // A (zero vitórias) ÷ B
    expect(comp.celulas[1]![0]!.texto).toBe('—') // referência A com zero vitórias
    expect(comp.celulas[1]![1]!.texto).toBe('1×')
    expect(totalDeLideranca(r.lideranca)).toBe(4 * 5)
  })

  it('no progresso, conta como processada a execução encerrada pelo limite', () => {
    const { progresso } = rodar(cfg(3, 4), ciclo(ALTERNADO, 100), 4)
    vi.advanceTimersToNextTimer() // 4 rodadas: a execução 1 atinge o limite
    expect(progresso[0]).toEqual([1, 3, 2, 0]) // 1 processada de 3; execução 2, rodada 0
    vi.advanceTimersToNextTimer()
    expect(progresso[1]).toEqual([2, 3, 3, 0])
  })

  it('interrupção manual: parcial; a execução em andamento contribui só para a liderança, com as rodadas já jogadas', () => {
    // limite de 6 rodadas, lotes de 4: a execução 1 termina na rodada 6 (maior saldo) e a 2 fica na rodada 2
    const { exp, relatorios } = rodar(cfg(10, 6), ciclo(ALTERNADO, 100), 4)
    vi.advanceTimersToNextTimer()
    vi.advanceTimersToNextTimer()
    expect(exp.processadas).toBe(1)
    exp.parar()
    const r = relatorios[0]!
    expect(r.parcial).toBe(true)
    expect(r.processadas).toBe(1)
    expect(r.porMaiorSaldo).toBe(1)
    expect(r.resultados.reduce((s, g) => s + g.vitorias, 0)).toBe(1) // a execução interrompida não vira vitória
    expect(totalDeLideranca(r.lideranca)).toBe(6 + 2) // 6 rodadas da execução 1 e 2 da execução em andamento
  })

  it('interrupção antes de qualquer execução terminar: só a liderança tem dados', () => {
    const { exp, relatorios } = rodar(cfg(5, 1000), ciclo(ALTERNADO, 100), 3)
    vi.advanceTimersToNextTimer()
    exp.parar()
    const r = relatorios[0]!
    expect(r.processadas).toBe(0)
    expect(r.parcial).toBe(true)
    expect(totalDeLideranca(r.lideranca)).toBe(3)
    expect(r.resultados.every((g) => g.vitorias === 0 && g.taxa === null)).toBe(true)
  })

  it('sem limite (null ou ausente) mantém o comportamento até restar um vencedor', () => {
    for (const limite of [null, undefined]) {
      const { relatorios } = rodar({ ...cfg(1, null), limiteRodadas: limite }, ciclo(B_VENCE, 200))
      vi.runAllTimers()
      expect(relatorios[0]!.porEliminacao).toBe(1)
      expect(relatorios[0]!.limiteRodadas).toBeNull()
    }
  })

  it('aceita só um limite inteiro positivo', () => {
    for (const ruim of [0, -3, 1.5, Number.NaN]) expect(() => rodar(cfg(1, ruim), [])).toThrow(RangeError)
    expect(() => rodar(cfg(1, 1), []).exp.cancelar()).not.toThrow()
  })

  it('o limite é capturado ao iniciar: editar o objeto depois não o altera', () => {
    const config = cfg(2, N - 1)
    const { relatorios } = rodar(config, ciclo(B_VENCE, 500))
    config.limiteRodadas = 100000 // edição posterior
    vi.runAllTimers()
    expect(relatorios[0]!.limiteRodadas).toBe(N - 1)
    expect(relatorios[0]!.porMaiorSaldo).toBe(2)
  })
})

describe('relatório com limite', () => {
  it('exemplo: 100 solicitadas, 28 por eliminação e 72 por maior saldo → 100 de 100 processadas', () => {
    const config = { ...cfg(100, 10000), grupos: [{ pessoas: 10, saldoInicial: 100 }, { pessoas: 10, saldoInicial: 100 }] }
    const r = montarRelatorio(config, { A: 50, B: 50 }, Array(100).fill(500), [], lideranciaVazia(['A', 'B']), 72)
    expect(r.processadas).toBe(100)
    expect(r.porEliminacao).toBe(28)
    expect(r.porMaiorSaldo).toBe(72)
    expect(r.parcial).toBe(false)
    expect(r.resultados[0]!.taxa).toBeCloseTo(0.5, 12) // taxa sobre os dois tipos
    const ind = Object.fromEntries(indicadoresDoCenario(r).map((i) => [i.rotulo, i.valor]))
    expect(ind['Limite de rodadas']).toBe('10.000')
    expect(ind['Execuções processadas']).toBe('100 de 100')
    expect(ind['Vitória por eliminação']).toBe('28')
    expect(ind['Vitória por maior saldo no limite']).toBe('72')
  })

  it('sem limite o painel mostra "Sem limite" e zero vitórias por maior saldo', () => {
    const r = montarRelatorio(cfg(5, null), { A: 0, B: 5 }, Array(5).fill(30))
    const ind = Object.fromEntries(indicadoresDoCenario(r).map((i) => [i.rotulo, i.valor]))
    expect(ind['Limite de rodadas']).toBe('Sem limite')
    expect(ind['Vitória por eliminação']).toBe('5')
    expect(ind['Vitória por maior saldo no limite']).toBe('0')
  })
})

describe('formulário: máximo de rodadas por execução', () => {
  const form = (extra: Partial<FormularioConfig>): FormularioConfig => ({
    totalPessoas: 100, saldoMedio: 100, cartoes: [cartaoInicial()], transferencia: 20, baseTransferencia: 'menor', saldoCorte: 10,
    execucoes: 100, encerramento: 'vencedor', limiteRodadas: 10000, ...extra,
  })

  it('o campo aceita só inteiro positivo', () => {
    expect(validarLimiteRodadas('10000')).toBe('')
    expect(validarLimiteRodadas('1')).toBe('')
    for (const ruim of ['', ' ', '0', '-5', '1.5', 'abc', '1e3']) expect(validarLimiteRodadas(ruim)).not.toBe('')
    expect(validarLimiteRodadas('0')).toBe('O mínimo é 1.')
  })

  it('limite inválido bloqueia "Iniciar simulação" e "Rodar experimento", e só quando o encerramento é por limite', () => {
    const invalido = { compartilhados: new Set(['limiteRodadas'] as const) }
    const comLimite = avaliarFormulario(form({ encerramento: 'limite' }), invalido)
    expect(comLimite.podeExperimentar).toBe(false)
    expect(comLimite.podeIniciar).toBe(false)
    expect(avaliarFormulario(form({ encerramento: 'vencedor' }), invalido).podeExperimentar).toBe(true)
    expect(avaliarFormulario(form({ encerramento: 'vencedor' }), invalido).podeIniciar).toBe(true)
    expect(avaliarFormulario(form({ encerramento: 'limite' }), { compartilhados: new Set() }).podeExperimentar).toBe(true)
  })
})
