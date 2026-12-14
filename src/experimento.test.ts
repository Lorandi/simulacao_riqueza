import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { formatarCentavos } from './money.ts'
import {
  formatarDiferenca, formatarMediana, formatarPercentual, indicadoresDoCenario, iniciarExperimento, mediana, montarRelatorio,
  type ConfigExperimento, type OpcoesExperimento, type Relatorio,
} from './experimento.ts'

const res = (r: Relatorio, letra: string) => r.resultados.find((x) => x.grupo === letra)!

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

/** Cada rodada de 2 participantes usa 2 sorteios: embaralhar (0.99 = mantém a ordem) e a aposta (0.1 = o 1º, B, vence). */
const bSempreVence = () => {
  let i = 0
  return () => [0.99, 0.1][i++ % 2]!
}

const config = (extra: Partial<ConfigExperimento> = {}, transferencia = 100): ConfigExperimento => ({
  grupos: [{ pessoas: 1, saldoInicial: 100 }, { pessoas: 1, saldoInicial: 300 }],
  regras: { transferencia, saldoCorte: 1 },
  execucoes: 5,
  ...extra,
})

function rodar(cfg: ConfigExperimento, extra: Partial<OpcoesExperimento> = {}) {
  const relatorios: Relatorio[] = []
  const progresso: number[] = []
  const exp = iniciarExperimento({
    config: cfg,
    aleatorio: bSempreVence(),
    aoProgresso: (c) => progresso.push(c),
    aoTerminar: (r) => relatorios.push(r),
    ...extra,
  })
  return { exp, relatorios, progresso }
}

describe('relatório', () => {
  it('A = R$ 100 e B = R$ 300: parcelas de 25% e 75%; B vence tudo → taxa 100% e +25 p.p.', () => {
    const { relatorios } = rodar(config())
    vi.runAllTimers()
    const r = relatorios[0]!
    expect(res(r, 'A').parcelaInicial).toBe(0.25)
    expect(res(r, 'B').parcelaInicial).toBe(0.75)
    expect(res(r, 'B').vitorias).toBe(5)
    expect(res(r, 'A').vitorias).toBe(0)
    expect(res(r, 'B').taxa).toBe(1)
    expect(res(r, 'B').diferencaPP).toBe(25)
    expect(res(r, 'A').taxa).toBe(0)
    expect(res(r, 'A').diferencaPP).toBe(-25)
    expect(r.concluidas).toBe(5)
    expect(r.parcial).toBe(false)
    expect(r.medianaRodadas).toBe(1) // com 100% de transferência cada execução dura uma rodada
  })

  it('cada execução recomeça na rodada zero com os mesmos saldos (mediana igual em todas)', () => {
    const { relatorios } = rodar(config({ execucoes: 8 }, 20))
    vi.runAllTimers()
    const r = relatorios[0]!
    expect(r.concluidas).toBe(8)
    expect(res(r, 'B').vitorias).toBe(8)
    expect(r.medianaRodadas).toBeGreaterThan(1) // com 20% são várias rodadas, sempre o mesmo número
    expect(Number.isInteger(r.medianaRodadas!)).toBe(true)
  })

  it('em vários lotes dá o mesmo relatório que em um só', () => {
    const a = rodar(config({ execucoes: 6 }, 20), { rodadasPorLote: 3 })
    vi.runAllTimers()
    const b = rodar(config({ execucoes: 6 }, 20), { rodadasPorLote: Infinity, orcamentoMs: 1e9 })
    vi.runAllTimers()
    expect(a.relatorios[0]).toEqual(b.relatorios[0])
    expect(a.progresso.length).toBeGreaterThan(b.progresso.length) // vários lotes devolvem o controle
  })

  it('soma das vitórias é igual às execuções concluídas, com sorteios reais', () => {
    const { relatorios } = rodar(config({ execucoes: 30, grupos: [{ pessoas: 3, saldoInicial: 50 }, { pessoas: 2, saldoInicial: 120 }] }, 40), { aleatorio: Math.random })
    vi.runAllTimers()
    const r = relatorios[0]!
    expect(res(r, 'A').vitorias + res(r, 'B').vitorias).toBe(30)
    expect(res(r, 'A').taxa! + res(r, 'B').taxa!).toBeCloseTo(1)
    expect(res(r, 'A').parcelaInicial + res(r, 'B').parcelaInicial).toBeCloseTo(1)
  })
})

describe('interrupção e execuções incompletas', () => {
  it('uma execução incompleta fica fora da contagem; sem concluídas mostra "—"', () => {
    // 20%: cada execução leva várias rodadas; com 5 rodadas por lote nenhuma termina no 1º lote
    const { exp, relatorios } = rodar(config({ execucoes: 10 }, 20), { rodadasPorLote: 5 })
    vi.advanceTimersToNextTimer()
    expect(exp.concluidas).toBe(0)
    exp.parar()
    const r = relatorios[0]!
    expect(r.parcial).toBe(true)
    expect(r.concluidas).toBe(0)
    expect(res(r, 'A').vitorias + res(r, 'B').vitorias).toBe(0)
    expect(res(r, 'A').taxa).toBeNull()
    expect(res(r, 'B').diferencaPP).toBeNull()
    expect(r.medianaRodadas).toBeNull()
    expect(formatarPercentual(res(r, 'B').taxa)).toBe('—')
    expect(formatarDiferenca(res(r, 'B').diferencaPP)).toBe('—')
    expect(formatarMediana(r.medianaRodadas)).toBe('—')
    // a parcela inicial continua disponível
    expect(res(r, 'B').parcelaInicial).toBe(0.75)
  })

  it('relatório parcial usa só as concluídas, não conta a execução em andamento', () => {
    const { exp, relatorios } = rodar(config({ execucoes: 10 }, 20), { rodadasPorLote: 5 })
    for (let i = 0; i < 9; i++) vi.advanceTimersToNextTimer() // ~45 rodadas: duas execuções concluídas e uma em andamento
    const concluidas = exp.concluidas
    expect(concluidas).toBeGreaterThan(0)
    expect(concluidas).toBeLessThan(10)
    exp.parar()
    const r = relatorios[0]!
    expect(r.parcial).toBe(true)
    expect(r.concluidas).toBe(concluidas)
    expect(res(r, 'B').vitorias + res(r, 'A').vitorias).toBe(concluidas) // a execução incompleta não vira vitória
    expect(res(r, 'B').taxa).toBe(1)
    expect(res(r, 'B').diferencaPP).toBe(25)
  })

  it('parar, cancelar e concluir não deixam temporizador pendente', () => {
    const p = rodar(config({ execucoes: 10 }, 20), { rodadasPorLote: 2 })
    vi.advanceTimersToNextTimer()
    expect(vi.getTimerCount()).toBe(1)
    p.exp.parar()
    expect(vi.getTimerCount()).toBe(0)
    expect(p.exp.ativo).toBe(false)
    p.exp.parar() // idempotente
    expect(p.relatorios).toHaveLength(1)

    const c = rodar(config({ execucoes: 10 }, 20), { rodadasPorLote: 2 })
    vi.advanceTimersToNextTimer()
    c.exp.cancelar()
    expect(vi.getTimerCount()).toBe(0)
    vi.advanceTimersByTime(10_000)
    expect(c.relatorios).toHaveLength(0)

    const f = rodar(config())
    vi.runAllTimers()
    expect(vi.getTimerCount()).toBe(0)
    expect(f.relatorios).toHaveLength(1)
  })

  it('aceita 1.000 execuções e rejeita 1.001, 0 e decimais', () => {
    for (const execucoes of [0, 1001, 10000, 1.5]) expect(() => rodar(config({ execucoes }))).toThrow(RangeError)
    expect(() => rodar(config({ execucoes: 1000 })).exp.cancelar()).not.toThrow()
    expect(() => rodar(config({ execucoes: 1 })).exp.cancelar()).not.toThrow()
  })
})

describe('cenário no relatório', () => {
  it('identifica o corte capturado (R$ 1) mesmo se o formulário mudar para R$ 10; o novo experimento identifica R$ 10', () => {
    const formulario = config({ execucoes: 3 })
    formulario.regras.saldoCorte = 1
    const primeiro = rodar(formulario)
    formulario.regras.saldoCorte = 10 // edição posterior, antes de o experimento terminar
    vi.runAllTimers()
    const r1 = primeiro.relatorios[0]!
    expect(r1.cenario.regras.saldoCorte).toBe(1)
    expect(indicadoresDoCenario(r1).find((i) => i.rotulo === 'Saldo de corte')!.valor).toBe(formatarCentavos(100))

    formulario.regras.saldoCorte = 10 // valor atual do formulário
    const segundo = rodar(formulario)
    vi.runAllTimers()
    const r2 = segundo.relatorios[0]!
    expect(r2.cenario.regras.saldoCorte).toBe(10)
    expect(indicadoresDoCenario(r2).find((i) => i.rotulo === 'Saldo de corte')!.valor).toBe(formatarCentavos(1000))
    expect(r1.cenario.regras.saldoCorte).toBe(1) // o primeiro relatório continua com R$ 1
  })

  it('o relatório parcial também traz o cenário, e editar depois não o altera', () => {
    const formulario = config({ execucoes: 10 }, 20)
    const { exp, relatorios } = rodar(formulario, { rodadasPorLote: 5 })
    vi.advanceTimersToNextTimer()
    exp.parar()
    formulario.grupos[0]!.pessoas = 99
    formulario.regras.transferencia = 77
    const r = relatorios[0]!
    expect(r.parcial).toBe(true)
    expect(r.cenario.grupos[0]!.pessoas).toBe(1)
    expect(r.cenario.regras.transferencia).toBe(20)
  })

  it('o cenário geral traz dez indicadores, na ordem, lidos do cenário capturado e do relatório', () => {
    const r = montarRelatorio(config({ grupos: [{ pessoas: 12, saldoInicial: 40 }, { pessoas: 1, saldoInicial: 300 }], execucoes: 4 }, 35), { A: 1, B: 1 }, [3, 7])
    const norm = (v: string) => v.replace(/\s/g, ' ')
    expect(indicadoresDoCenario(r).map((i) => [i.rotulo, norm(i.valor)])).toEqual([
      ['Participantes', '13'],
      ['Riqueza inicial total', norm(formatarCentavos(12 * 4000 + 30000))],
      ['Transferência', '35%'],
      ['Base da transferência', 'O menor saldo da dupla'],
      ['Saldo de corte', 'R$ 1,00'],
      ['Limite de rodadas', 'Sem limite'],
      ['Execuções processadas', '2 de 4'],
      ['Vitória por eliminação', '2'],
      ['Vitória por maior saldo no limite', '0'],
      ['Rodadas (mediana)', '5'],
    ])
  })

  it('exemplo: 1.000 participantes, R$ 3.500.000,00, 20%, R$ 10,00, 109 de 109 e mediana 1.149', () => {
    const config = { grupos: [{ pessoas: 1000, saldoInicial: 3500 }], regras: { transferencia: 20, saldoCorte: 10 }, execucoes: 109 }
    const r = montarRelatorio(config, { A: 109 }, [...Array(54).fill(1100), 1149, ...Array(54).fill(1200)])
    const norm = (v: string) => v.replace(/\s/g, ' ')
    expect(indicadoresDoCenario(r).map((i) => `${i.rotulo} — ${norm(i.valor)}`)).toEqual([
      'Participantes — 1.000',
      'Riqueza inicial total — R$ 3.500.000,00',
      'Transferência — 20%',
      'Base da transferência — O menor saldo da dupla',
      'Saldo de corte — R$ 10,00',
      'Limite de rodadas — Sem limite',
      'Execuções processadas — 109 de 109',
      'Vitória por eliminação — 109',
      'Vitória por maior saldo no limite — 0',
      'Rodadas (mediana) — 1.149',
    ])
  })

  it('a base da transferência fica registrada no cenário e não muda se o formulário for editado depois', () => {
    const formulario = config({ execucoes: 3 })
    formulario.regras.baseTransferencia = 'perdedor'
    const { exp, relatorios } = rodar(formulario, { rodadasPorLote: 1 })
    vi.advanceTimersToNextTimer()
    formulario.regras.baseTransferencia = 'menor' // edição posterior
    exp.parar()
    const r = relatorios[0]!
    expect(r.cenario.regras.baseTransferencia).toBe('perdedor')
    expect(indicadoresDoCenario(r).find((i) => i.rotulo === 'Base da transferência')!.valor).toBe('O saldo de quem perdeu')
    // sem a opção no cenário (relatórios antigos), vale o menor saldo da dupla
    const antigo = montarRelatorio(config({}), { A: 0, B: 0 }, [])
    expect(indicadoresDoCenario(antigo).find((i) => i.rotulo === 'Base da transferência')!.valor).toBe('O menor saldo da dupla')
  })

  it('com zero execuções concluídas: "0 de N" e "—" na mediana', () => {
    const r = montarRelatorio(config({ execucoes: 250 }), { A: 0, B: 0 }, [])
    const ind = indicadoresDoCenario(r)
    expect(ind[6]).toEqual({ rotulo: 'Execuções processadas', valor: '0 de 250' })
    expect(ind[9]).toEqual({ rotulo: 'Rodadas (mediana)', valor: '—' })
  })
})

describe('auxiliares', () => {
  it('mediana de quantidade ímpar, par e vazia', () => {
    expect(mediana([5, 1, 3])).toBe(3)
    expect(mediana([4, 1, 3, 2])).toBe(2.5)
    expect(mediana([])).toBeNull()
  })

  it('montarRelatorio marca parcial quando há menos execuções que as solicitadas', () => {
    const r = montarRelatorio(config({ execucoes: 4 }), { A: 1, B: 1 }, [3, 7])
    expect(r.parcial).toBe(true)
    expect(r.medianaRodadas).toBe(5)
    expect(res(r, 'A').taxa).toBe(0.5)
    expect(res(r, 'A').diferencaPP).toBe(25) // 50% de vitórias contra 25% do dinheiro
  })

  it('formata percentuais e diferenças com sinal', () => {
    expect(formatarPercentual(1)).toBe('100%')
    expect(formatarPercentual(0.2536)).toBe('25,36%')
    expect(formatarDiferenca(25)).toBe('+25 p.p.')
    expect(formatarDiferenca(-25)).toBe('−25 p.p.')
    expect(formatarDiferenca(0)).toBe('0 p.p.')
  })
})
