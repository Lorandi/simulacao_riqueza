import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { criarEstadoDosGrupos } from './estado.ts'
import { iniciarExperimento, type ConfigExperimento, type Relatorio } from './experimento.ts'
import { criarPartida } from './partida.ts'
import { medirEstado, montarQuadroRetratos } from './retratos.ts'
import type { Aleatorio } from './rodada.ts'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

function prng(semente: number): Aleatorio {
  let a = semente
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const grupos = (a = 8, b = 8) => [{ pessoas: a, saldoInicial: 100 }, { pessoas: b, saldoInicial: 100 }]
const cfg = (g: ReturnType<typeof grupos>, limiteRodadas: number | null, execucoes: number, transferencia = 20): ConfigExperimento =>
  ({ grupos: g, regras: { transferencia, saldoCorte: 10 }, execucoes, limiteRodadas })
const rodar = (config: ConfigExperimento, semente: number, rodadasPorLote?: number) => {
  const relatorios: Relatorio[] = []
  const exp = iniciarExperimento({ config, aleatorio: prng(semente), rodadasPorLote, aoProgresso: () => {}, aoTerminar: (r) => relatorios.push(r) })
  return { exp, relatorios }
}

describe('coluna "Fim no limite": simulação individual', () => {
  it('termina no limite sem alcançar nenhum marco: retratos em "—" e a coluna traz o estado da última rodada', () => {
    const p = criarPartida(criarEstadoDosGrupos(grupos(30, 30)), { limiteRodadas: 3, aleatorio: prng(1) })
    while (!p.terminou) p.avancar({ transferencia: 5, saldoCorte: 10 })
    expect(p.retratos.every((r) => r === null)).toBe(true)
    const q = p.estatisticas()!
    expect(q.indicadores.ativos.retratos).toEqual([null, null, null])
    expect(q.indicadores.topo1.retratos).toEqual([null, null, null])
    expect(q.rodada.retratos).toEqual([null, null, null])
    const final = medirEstado(p.estado)
    expect(q.fim).toEqual({
      execucoes: 1, ativos: final.ativos, rodada: 3, topo1: final.concentracao.topo1,
      p50: { pessoas: final.concentracao.p50.pessoas, pct: final.concentracao.p50.pct },
      p90: { pessoas: final.concentracao.p90.pessoas, pct: final.concentracao.p90.pct },
    })
    expect(q.fim!.ativos).toBeGreaterThan(1)
    expect(q.fim!.topo1).toBeGreaterThanOrEqual(1 / 60) // 1% da população inicial: 1 pessoa em 60
  })

  it('termina por eliminação (mesmo com limite): sem coluna "Fim no limite"', () => {
    const p = criarPartida(criarEstadoDosGrupos(grupos(2, 2)), { limiteRodadas: 100_000, aleatorio: prng(2) })
    while (!p.terminou) p.avancar({ transferencia: 50, saldoCorte: 10 })
    expect(p.resultado!.motivo).toBe('eliminacao')
    expect(p.estatisticas()!.fim).toBeNull()
  })

  it('sem limite: sem coluna "Fim no limite"', () => {
    const p = criarPartida(criarEstadoDosGrupos(grupos(3, 3)), { aleatorio: prng(3) })
    while (!p.terminou) p.avancar({ transferencia: 50, saldoCorte: 10 })
    expect(p.estatisticas()!.fim).toBeNull()
  })
})

describe('coluna "Fim no limite": experimento', () => {
  it('mistura de encerramentos: só as que terminaram pelo limite entram, com o cabeçalho do número de execuções', () => {
    const { relatorios } = rodar(cfg(grupos(1, 1), 6, 60, 50), 11)
    vi.runAllTimers()
    const r = relatorios[0]!
    expect(r.porEliminacao).toBeGreaterThan(0)
    expect(r.porMaiorSaldo).toBeGreaterThan(0)
    const fim = r.retratos.fim!
    expect(fim.execucoes).toBe(r.porMaiorSaldo)
    expect(fim.rodada).toBe(6)
    expect(fim.ativos).toBeGreaterThan(1) // todas tinham várias pessoas com saldo
    // as colunas de marcos usam todas as execuções que as alcançaram, inclusive as eliminadas
    expect(r.retratos.execucoes).toBe(60)
  })

  it('todas terminam por eliminação: sem a coluna', () => {
    const { relatorios } = rodar(cfg(grupos(2, 2), null, 10, 50), 5)
    vi.runAllTimers()
    expect(relatorios[0]!.porMaiorSaldo).toBe(0)
    expect(relatorios[0]!.retratos.fim).toBeNull()
  })

  it('todas terminam no limite: média dos estados finais, uma medição por execução', () => {
    const { relatorios } = rodar(cfg(grupos(30, 30), 3, 6), 9)
    vi.runAllTimers()
    const r = relatorios[0]!
    expect(r.porMaiorSaldo).toBe(6)
    expect(r.retratos.fim!.execucoes).toBe(6)
    expect(r.retratos.indicadores.ativos.retratos).toEqual([null, null, null]) // nenhum marco alcançado
    expect(r.retratos.fim!.ativos).toBeGreaterThan(40) // 60 pessoas, só 3 rodadas de corte R$ 10
  })

  it('relatório parcial: considera só as execuções já encerradas', () => {
    const { exp, relatorios } = rodar(cfg(grupos(30, 30), 3, 500), 4, 1)
    for (let i = 0; i < 40; i++) vi.advanceTimersToNextTimer()
    exp.parar()
    const r = relatorios[0]!
    expect(r.parcial).toBe(true)
    expect(r.concluidas).toBeGreaterThan(0)
    expect(r.concluidas).toBeLessThan(500)
    expect(r.retratos.fim!.execucoes).toBe(r.porMaiorSaldo)
    expect(r.retratos.fim!.execucoes).toBe(r.concluidas) // a execução em andamento não entra
  })

  it('a média usa os valores de cada execução, calculados antes (2 execuções: 2 e 4 pessoas para 50%)', () => {
    const inicial = criarEstadoDosGrupos(grupos(8, 8))
    const a = medirEstado(inicial)
    const q = montarQuadroRetratos(inicial, [[null, null, null], [null, null, null]], [
      { ...a, ativos: 10, rodada: 5, concentracao: { ...a.concentracao, p50: { pessoas: 2, pct: 0.2 }, topo1: 0.2 } },
      { ...a, ativos: 5, rodada: 5, concentracao: { ...a.concentracao, p50: { pessoas: 4, pct: 0.8 }, topo1: 0.4 } },
    ])
    expect(q.fim).toMatchObject({ execucoes: 2, ativos: 7.5, rodada: 5 })
    expect(q.fim!.p50.pessoas).toBe(3)
    expect(q.fim!.p50.pct).toBeCloseTo(0.5, 12)
    expect(q.fim!.topo1).toBeCloseTo(0.3, 12)
  })
})
