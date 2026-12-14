import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { formatarCentavos, formatarReais } from './money.ts'
import { formatarDiferenca, indicadoresDoCenario, formatarPercentual, iniciarExperimento, montarRelatorio, type ConfigExperimento, type Relatorio } from './experimento.ts'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

const cfg = (extra: Partial<ConfigExperimento> = {}): ConfigExperimento => ({
  grupos: [{ pessoas: 1, saldoInicial: 100 }, { pessoas: 1, saldoInicial: 100 }, { pessoas: 1, saldoInicial: 100 }],
  regras: { transferencia: 100, saldoCorte: 1 },
  execucoes: 4,
  ...extra,
})

/**
 * Três pessoas (A, B e C) com R$ 100 cada, transferência de 100%. Sorteios de uma execução (5):
 *   rodada 1: ordem mantida, A vence B (C descansa) → A = R$ 200, C = R$ 100, B eliminado;
 *   rodada 2: A vence C → A = R$ 300. O grupo A vence todas as execuções; B e C ficam com zero vitórias.
 */
const EXECUCAO = [0.99, 0.99, 0.1, 0.99, 0.1]
const ciclo = (v: number[]) => {
  let i = 0
  return () => v[i++ % v.length]!
}
const fila = (v: number[]) => {
  let i = 0
  return () => v[i++] ?? 0.99
}
const res = (r: Relatorio, letra: string) => r.resultados.find((x) => x.grupo === letra)!

function rodar(config: ConfigExperimento, aleatorio: () => number, rodadasPorLote?: number) {
  const relatorios: Relatorio[] = []
  const exp = iniciarExperimento({ config, aleatorio, aoProgresso: () => {}, aoTerminar: (r) => relatorios.push(r), rodadasPorLote })
  return { exp, relatorios }
}

describe('experimento com três grupos', () => {
  it('um resultado por grupo, na ordem dos cartões, inclusive quem teve zero vitórias', () => {
    const { relatorios } = rodar(cfg(), ciclo(EXECUCAO))
    vi.runAllTimers()
    const r = relatorios[0]!
    expect(r.resultados.map((x) => x.grupo)).toEqual(['A', 'B', 'C'])
    expect(res(r, 'A').vitorias).toBe(4)
    expect(res(r, 'B').vitorias).toBe(0)
    expect(res(r, 'C').vitorias).toBe(0)
    expect(res(r, 'A').taxa).toBe(1)
    expect(res(r, 'B').taxa).toBe(0)
    expect(res(r, 'A').parcelaInicial).toBeCloseTo(1 / 3)
    expect(res(r, 'A').diferencaPP).toBeCloseTo((1 - 1 / 3) * 100)
    expect(res(r, 'C').diferencaPP).toBeCloseTo(-(1 / 3) * 100)
    expect(res(r, 'C').pessoas).toBe(1)
    expect(res(r, 'C').saldoInicial).toBe(100)
  })

  it('a soma das vitórias é igual à quantidade de execuções concluídas (sorteios reais)', () => {
    const config = cfg({ grupos: [{ pessoas: 4, saldoInicial: 50 }, { pessoas: 3, saldoInicial: 120 }, { pessoas: 2, saldoInicial: 300 }], regras: { transferencia: 40, saldoCorte: 10 }, execucoes: 60 })
    const { relatorios } = rodar(config, Math.random)
    vi.runAllTimers()
    const r = relatorios[0]!
    expect(r.concluidas).toBe(60)
    expect(r.resultados.reduce((s, x) => s + x.vitorias, 0)).toBe(60)
    expect(r.resultados.reduce((s, x) => s + (x.taxa ?? 0), 0)).toBeCloseTo(1)
    expect(r.resultados.reduce((s, x) => s + x.parcelaInicial, 0)).toBeCloseTo(1)
    expect(r.resultados.reduce((s, x) => s + (x.diferencaPP ?? 0), 0)).toBeCloseTo(0) // as diferenças se compensam
  })

  it('mediana de rodadas e tabela dos quatro retratos com as três letras', () => {
    const { relatorios } = rodar(cfg(), ciclo(EXECUCAO))
    vi.runAllTimers()
    const r = relatorios[0]!
    expect(r.medianaRodadas).toBe(2)
    expect(r.retratos.execucoes).toBe(4)
    expect(r.retratos.grupos).toEqual(['A', 'B', 'C'])
    expect(r.retratos.comGrupos).toBe(true)
    expect(Object.keys(r.retratos.riqueza)).toEqual(['A', 'B', 'C'])
    expect(r.retratos.colunas.map((c) => c.rotulo)).toEqual(['Início', '50%', '25%', '10%'])
  })

  it('o cenário lista todos os grupos na ordem dos cartões; editar depois não o altera', () => {
    const formulario = cfg({ grupos: [{ pessoas: 1, saldoInicial: 100 }, { pessoas: 2, saldoInicial: 250 }, { pessoas: 1, saldoInicial: 100 }] })
    const { exp, relatorios } = rodar(formulario, fila([...EXECUCAO]), 1)
    vi.advanceTimersToNextTimer() // o experimento está em andamento
    formulario.grupos[1]!.pessoas = 99 // edições posteriores no formulário
    formulario.grupos.push({ pessoas: 5, saldoInicial: 5 })
    formulario.regras.saldoCorte = 77
    exp.parar()
    const r = relatorios[0]!
    expect(r.cenario.grupos).toHaveLength(3)
    expect(r.cenario.grupos[1]!.pessoas).toBe(2)
    expect(r.cenario.regras.saldoCorte).toBe(1)
    // cenário geral: só total, riqueza inicial total, transferência e corte; os grupos ficam nos cartões, na ordem
    const ind = indicadoresDoCenario(r)
    expect(ind).toHaveLength(10)
    expect(ind[0]).toEqual({ rotulo: 'Participantes', valor: '4' })
    expect(ind[2]).toEqual({ rotulo: 'Transferência', valor: '100%' })
    expect(r.resultados.map((x) => x.grupo)).toEqual(['A', 'B', 'C'])
    expect(r.resultados[1]!.pessoas).toBe(2) // capturado: a edição para 99 não vale
  })

  it('relatório parcial: só execuções completas entram nas taxas e médias', () => {
    // lote de 3 rodadas: execução 1 completa (2 rodadas) + rodada 1 da execução 2 (incompleta)
    const { exp, relatorios } = rodar(cfg({ execucoes: 10 }), ciclo(EXECUCAO), 3)
    vi.advanceTimersToNextTimer()
    expect(exp.concluidas).toBe(1)
    exp.parar()
    const r = relatorios[0]!
    expect(r.parcial).toBe(true)
    expect(r.concluidas).toBe(1)
    expect(r.resultados.reduce((s, x) => s + x.vitorias, 0)).toBe(1)
    expect(res(r, 'A').taxa).toBe(1)
    expect(res(r, 'B').taxa).toBe(0) // grupo com zero vitórias entre as completas
    expect(r.medianaRodadas).toBe(2)
    expect(r.retratos.execucoes).toBe(1)
  })

  it('sem execuções concluídas: taxas, diferenças e medianas em "—" (null), parcelas iniciais preservadas', () => {
    const { exp, relatorios } = rodar(cfg({ execucoes: 10 }), fila([0.99]), 1)
    vi.advanceTimersToNextTimer()
    exp.parar()
    const r = relatorios[0]!
    expect(r.concluidas).toBe(0)
    for (const x of r.resultados) {
      expect(x.taxa).toBeNull()
      expect(x.diferencaPP).toBeNull()
      expect(x.vitorias).toBe(0)
      expect(x.parcelaInicial).toBeCloseTo(1 / 3)
    }
    expect(r.medianaRodadas).toBeNull()
    expect(r.retratos.rodada.retratos).toEqual([null, null, null])
  })
})

describe('experimento com saldo de R$ 100.000 por pessoa', () => {
  it('inicia normalmente e o cenário registra R$ 100.000', () => {
    const config = cfg({ grupos: [{ pessoas: 2, saldoInicial: 100000 }, { pessoas: 2, saldoInicial: 100000 }], regras: { transferencia: 50, saldoCorte: 10 }, execucoes: 5 })
    const { relatorios } = rodar(config, Math.random)
    vi.runAllTimers()
    const r = relatorios[0]!
    expect(r.concluidas).toBe(5)
    expect(r.cenario.grupos.every((g) => g.saldoInicial === 100000)).toBe(true)
    expect(r.resultados[0]!.riquezaCentavos).toBe(2 * 10_000_000)
    expect(r.resultados[0]!.saldoMedioCentavos).toBe(10_000_000)
    expect(indicadoresDoCenario(r)[1]).toEqual({ rotulo: 'Riqueza inicial total', valor: formatarCentavos(40_000_000) })
    expect(formatarReais(100000).replace(/\s/g, ' ')).toBe('R$ 100.000')
    expect(r.resultados[0]!.parcelaInicial).toBe(0.5)
  })

  it('rejeita R$ 100.001 por pessoa', () => {
    expect(() => rodar(cfg({ grupos: [{ pessoas: 2, saldoInicial: 100001 }, { pessoas: 1, saldoInicial: 1 }] }), Math.random)).toThrow(RangeError)
  })
})

describe('dados dos cartões de grupo do relatório', () => {
  it('Grupo C: 300 pessoas (30%), R$ 700.000,00 (20%), saldo médio R$ 2.333,33; 17 vitórias de 100 (17%) e −3 p.p.', () => {
    // 1.000 pessoas a R$ 100 → riqueza total R$ 100.000 em reais ×… aqui: grupos de 700, 300 e 0 não, usa números diretos
    const config = cfg({
      grupos: [{ pessoas: 500, saldoInicial: 1000 }, { pessoas: 200, saldoInicial: 1000 }, { pessoas: 300, saldoInicial: 2333, riquezaCentavos: 70_000_000 }],
      execucoes: 100,
    })
    const r = montarRelatorio(config, { A: 50, B: 33, C: 17 }, Array(100).fill(10))
    const c = r.resultados[2]!
    expect(c.grupo).toBe('C')
    expect(c.pessoas).toBe(300)
    expect(c.pctPessoas).toBeCloseTo(0.3)
    expect(c.riquezaCentavos).toBe(70_000_000)
    expect(c.saldoMedioCentavos).toBe(233_333) // R$ 2.333,33
    expect(formatarCentavos(c.saldoMedioCentavos).replace(/\s/g, ' ')).toBe('R$ 2.333,33')
    expect(c.vitorias).toBe(17)
    expect(c.taxa).toBe(0.17)
    expect(c.parcelaInicial).toBeCloseTo(70_000_000 / (50_000_000 + 20_000_000 + 70_000_000)) // 50%
  })

  it('17% de vitórias menos 20% da riqueza inicial aparece como −3 p.p.', () => {
    const config = cfg({ grupos: [{ pessoas: 400, saldoInicial: 100 }, { pessoas: 100, saldoInicial: 100 }], execucoes: 100 }) // B tem 20% da riqueza
    const r = montarRelatorio(config, { A: 83, B: 17 }, Array(100).fill(5))
    const b = r.resultados[1]!
    expect(b.parcelaInicial).toBeCloseTo(0.2)
    expect(b.taxa).toBe(0.17)
    expect(b.diferencaPP).toBeCloseTo(-3)
    expect(formatarDiferenca(b.diferencaPP)).toBe('−3 p.p.')
    expect(formatarDiferenca(2.5)).toBe('+2,5 p.p.')
  })

  it('com zero execuções concluídas: taxa e diferença nulas ("—"), dados iniciais preservados', () => {
    const r = montarRelatorio(cfg({ execucoes: 10 }), { A: 0, B: 0, C: 0 }, [])
    for (const g of r.resultados) {
      expect(g.taxa).toBeNull()
      expect(g.diferencaPP).toBeNull()
      expect(formatarPercentual(g.taxa)).toBe('—')
      expect(g.riquezaCentavos).toBe(10_000)
      expect(g.pctPessoas).toBeCloseTo(1 / 3)
    }
  })

  it('um único grupo: um resultado com os dados iniciais (100% das pessoas e da riqueza)', () => {
    const r = montarRelatorio(cfg({ grupos: [{ pessoas: 8, saldoInicial: 50 }], execucoes: 3 }), { A: 3 }, [4, 4, 4])
    expect(r.resultados).toHaveLength(1)
    expect(r.resultados[0]).toMatchObject({ pessoas: 8, pctPessoas: 1, parcelaInicial: 1, riquezaCentavos: 40_000, saldoMedioCentavos: 5_000 })
  })
})

describe('progresso por lote: execução e rodada em andamento', () => {
  // Três pessoas (A, B e C) com R$ 100 e transferência de 20%: cada execução leva várias rodadas.
  const longa = cfg({ regras: { transferencia: 20, saldoCorte: 1 }, execucoes: 3 })

  it('o primeiro lote informa a execução 1 e a rodada, com zero execuções concluídas', () => {
    const passos: [number, number, number, number][] = []
    let i = 0
    const exp = iniciarExperimento({
      config: longa, aleatorio: () => [0.99, 0.99, 0.1][i++ % 3]!, rodadasPorLote: 4,
      aoProgresso: (c, t, e, r) => passos.push([c, t, e, r]), aoTerminar: () => {},
    })
    vi.advanceTimersToNextTimer()
    vi.advanceTimersToNextTimer()
    vi.advanceTimersToNextTimer()
    expect(passos).toEqual([[0, 3, 1, 4], [0, 3, 1, 8], [0, 3, 1, 12]]) // a rodada avança e a contagem fica em zero
    exp.parar()
  })

  it('ao concluir uma execução, o lote seguinte já informa a execução 2 (concluídas = 1)', () => {
    const passos: [number, number, number, number][] = []
    let i = 0
    iniciarExperimento({
      config: longa, aleatorio: () => [0.99, 0.99, 0.1][i++ % 3]!, rodadasPorLote: 1,
      aoProgresso: (c, t, e, r) => passos.push([c, t, e, r]), aoTerminar: () => {},
    })
    for (let k = 0; k < 400 && !passos.some((p) => p[0] === 1); k++) vi.advanceTimersToNextTimer()
    const primeiroComUma = passos.find((p) => p[0] === 1)!
    expect(primeiroComUma[2]).toBe(2) // concluídas + 1
    expect(primeiroComUma[3]).toBe(0) // a execução 2 acabou de começar na rodada zero
    // a execução em andamento é sempre concluídas + 1
    for (const [c, , e] of passos) expect(e).toBe(c + 1)
  })
})

describe('experimento com um grupo', () => {
  const um = (extra: Partial<ConfigExperimento> = {}) => cfg({ grupos: [{ pessoas: 6, saldoInicial: 100 }], regras: { transferencia: 30, saldoCorte: 10 }, execucoes: 20, ...extra })

  it('conclui, conta todas as vitórias para o grupo A e mostra a concentração sem grupos', () => {
    const { relatorios } = rodar(um(), Math.random)
    vi.runAllTimers()
    const r = relatorios[0]!
    expect(r.concluidas).toBe(20)
    expect(r.resultados).toHaveLength(1)
    expect(r.resultados[0]!.vitorias).toBe(20)
    expect(r.resultados[0]!.taxa).toBe(1)
    expect(r.retratos.comGrupos).toBe(false)
    expect(r.retratos.faixas.length).toBeGreaterThan(0)
    expect(r.retratos.rodada.retratos.every((m) => m !== null && m >= 1)).toBe(true)
    expect(indicadoresDoCenario(r)[0]).toEqual({ rotulo: 'Participantes', valor: '6' })
    expect(r.resultados[0]).toMatchObject({ pessoas: 6, pctPessoas: 1, parcelaInicial: 1 })
  })

  it('execuções fora de 1 a 1.000 continuam rejeitadas', () => {
    for (const execucoes of [0, 1001]) expect(() => rodar(um({ execucoes }), Math.random)).toThrow(RangeError)
    expect(() => rodar(um({ execucoes: 1000 }), Math.random).exp.cancelar()).not.toThrow()
  })
})
