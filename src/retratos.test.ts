import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { criarEstadoDosGrupos, criarEstadoPorGrupos } from './estado.ts'
import { iniciarExperimento, montarRelatorio, type ConfigExperimento, type Relatorio } from './experimento.ts'
import { comporMedia, criarRastreador, limitesDosRetratos, contagemDoCabecalho, contagemParaExibir, medirConcentracao, medirEstado, montarQuadroRetratos, type CelulaFaixa } from './retratos.ts'
import type { EstadoSimulacao } from './rodada.ts'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

type G = 'A' | 'B' | 'C'

/** Estado a partir de pares [saldo, grupo] em ordem de ID (1..n). */
function estadoGrupos(lista: [number, G][], rodadas = 1): EstadoSimulacao {
  const participantes = lista.map(([saldo, grupo], i) => ({ id: i + 1, saldo, grupo }))
  const restantes = lista.filter(([s]) => s > 0).length
  return { participantes, total: lista.reduce((a, [s]) => a + s, 0), restantes, eliminados: lista.length - restantes, rodadas }
}

/** n pessoas, as primeiras `vivos` com saldo (todas do Grupo A; só o número de sobreviventes importa aqui). */
const comVivos = (n: number, vivos: number, rodadas: number) =>
  estadoGrupos(Array.from({ length: n }, (_, i): [number, G] => [i < vivos ? 100 : 0, 'A']), rodadas)

describe('limites dos retratos', () => {
  it('23 pessoas: 11, 5 e 2', () => expect(limitesDosRetratos(23)).toEqual([11, 5, 2]))
  it('populações ímpares e pequenas, com mínimo de uma pessoa', () => {
    expect(limitesDosRetratos(7)).toEqual([3, 1, 1])
    expect(limitesDosRetratos(101)).toEqual([50, 25, 10])
    expect(limitesDosRetratos(9)).toEqual([4, 2, 1])
    expect(limitesDosRetratos(3)).toEqual([1, 1, 1])
    expect(limitesDosRetratos(2)).toEqual([1, 1, 1])
    expect(limitesDosRetratos(4)).toEqual([2, 1, 1])
    expect(limitesDosRetratos(100)).toEqual([50, 25, 10])
  })
})

describe('rastreador', () => {
  it('captura cada retrato na primeira rodada que atinge ou passa abaixo do limite, uma única vez', () => {
    const r = criarRastreador(23) // limites 11, 5 e 2
    r.aposRodada(comVivos(23, 18, 1))
    expect(r.retratos).toEqual([null, null, null])
    r.aposRodada(comVivos(23, 11, 2)) // atinge exatamente 11
    expect(r.retratos.map((x) => x?.rodada ?? null)).toEqual([2, null, null])
    r.aposRodada(comVivos(23, 8, 3))
    r.aposRodada(comVivos(23, 5, 4))
    expect(r.retratos.map((x) => x?.rodada ?? null)).toEqual([2, 4, null])
    r.aposRodada(comVivos(23, 1, 5))
    expect(r.retratos.map((x) => x?.rodada ?? null)).toEqual([2, 4, 5])
    r.aposRodada(comVivos(23, 1, 6)) // já capturados: nada muda
    expect(r.retratos.map((x) => x?.rodada ?? null)).toEqual([2, 4, 5])
  })

  it('uma rodada que cruza vários limites vale para todos os retratos correspondentes', () => {
    const r = criarRastreador(23)
    r.aposRodada(comVivos(23, 14, 1))
    r.aposRodada(comVivos(23, 4, 2)) // de 14 para 4: cruza 11 e 5 de uma vez
    expect(r.retratos[0]).toBe(r.retratos[1]) // o mesmo estado, da rodada 2
    expect(r.retratos[0]!.rodada).toBe(2)
    expect(r.retratos[2]).toBeNull()
    r.aposRodada(comVivos(23, 1, 3))
    expect(r.retratos[2]!.rodada).toBe(3)
    expect(r.retratos[0]!.rodada).toBe(2)
  })

  it('uma rodada pode cruzar os três limites de uma vez', () => {
    const r = criarRastreador(23)
    r.aposRodada(comVivos(23, 1, 1))
    expect(r.retratos.every((x) => x !== null && x.rodada === 1)).toBe(true)
  })
})

/*
 * População de 20 pessoas: as faixas do ranking são 1 (posição 1), 2 (posição 2), 3 (posições 3 a 10) e 4 (11 a 20).
 */
const misto = (): EstadoSimulacao =>
  estadoGrupos([
    [1000, 'B'], [900, 'B'], // faixas 1 e 2: só o grupo B
    [800, 'A'], [700, 'A'], [600, 'B'], [500, 'B'], [400, 'B'], [300, 'B'], [200, 'B'], [100, 'B'], // faixa 3: 2 A e 6 B
    ...Array.from({ length: 10 }, (_, i): [number, G] => [0, i % 2 === 0 ? 'A' : 'B']), // faixa 4: sem saldo
  ])

describe('medirEstado: composição das pessoas com saldo por faixa', () => {
  it('faixa mista: 2 do A e 6 do B com saldo → contagem 2 e 6 (A 25% e B 75%)', () => {
    const f3 = medirEstado(misto()).faixas.find((f) => f.faixa === 3)!
    expect(f3.composicao).toEqual({ A: 2, B: 6 })
    expect(comporMedia([f3.composicao])).toEqual({ A: 0.25, B: 0.75 })
  })

  it('faixa com um único grupo', () => {
    const m = medirEstado(misto())
    expect(m.faixas.find((f) => f.faixa === 1)!.composicao).toEqual({ A: 0, B: 1 })
    expect(comporMedia([m.faixas.find((f) => f.faixa === 1)!.composicao])).toEqual({ A: 0, B: 1 })
  })

  it('faixa sem saldo: ninguém com saldo positivo, mesmo havendo pessoas dos dois grupos', () => {
    const f4 = medirEstado(misto()).faixas.find((f) => f.faixa === 4)!
    expect(f4.composicao).toEqual({ A: 0, B: 0 })
    expect(f4.fracao).toBe(0)
    expect(comporMedia([f4.composicao])).toBe('sem-saldo')
  })

  it('usa as mesmas posições do ranking: a ordem recebida não muda a composição', () => {
    const a = misto()
    const b = { ...a, participantes: [...a.participantes].reverse() }
    expect(medirEstado(b).faixas).toEqual(medirEstado(a).faixas)
  })

  it('riqueza de A e B pela origem de cada pessoa', () => {
    const m = medirEstado(estadoGrupos([[200, 'A'], [0, 'A'], [600, 'B'], [0, 'B']]))
    expect(m.riqueza).toEqual({ A: 0.25, B: 0.75 })
  })
})

describe('composição com saldos empatados', () => {
  const prop = (c: Record<string, number>) => ({ A: c.A! / (c.A! + c.B!), B: c.B! / (c.A! + c.B!) })

  it('400 pessoas de cada grupo com saldos iguais: A 50% · B 50% em todas as faixas iniciais', () => {
    const inicial = criarEstadoPorGrupos({ pessoas: 400, saldoInicial: 1000 }, { pessoas: 400, saldoInicial: 1000 })
    const q = montarQuadroRetratos(inicial, [])
    expect(q.faixas.map((f) => f.faixa)).toEqual([1, 2, 3, 4])
    for (const f of q.faixas) expect(f.inicial.composicao).toEqual({ A: 0.5, B: 0.5 })
    // contagens: cada faixa recebe metade das posições para cada grupo
    const m = medirEstado(inicial)
    expect(m.faixas.map((f) => f.composicao)).toEqual([{ A: 4, B: 4 }, { A: 36, B: 36 }, { A: 160, B: 160 }, { A: 200, B: 200 }])
  })

  it('empate parcial na fronteira: 4 empatados (1 do A, 3 do B) disputam 2 posições da faixa 3 e 2 da faixa 4', () => {
    // N = 20: faixa 3 = posições 3 a 10; faixa 4 = posições 11 a 20.
    // Posições 3 a 8: 6 pessoas do B com saldos distintos; posições 9 a 12: o bloco empatado (R$ 5 cada).
    const montar = (bloco: G[]) =>
      estadoGrupos([
        [1000, 'B'], [900, 'B'],
        [800, 'B'], [700, 'B'], [600, 'B'], [500, 'B'], [450, 'B'], [400, 'B'],
        ...bloco.map((g): [number, G] => [300, g]),
        ...Array.from({ length: 8 }, (): [number, G] => [0, 'A']),
      ])
    const m = medirEstado(montar(['A', 'B', 'B', 'B']))
    const f3 = m.faixas.find((f) => f.faixa === 3)!.composicao
    const f4 = m.faixas.find((f) => f.faixa === 4)!.composicao
    expect(f3.A).toBeCloseTo(0.5) // 1 do A × 2 posições / 4 pessoas
    expect(f3.B).toBeCloseTo(6 + 1.5) // 6 do B + 3 × 2 / 4
    expect(f4.A).toBeCloseTo(0.5)
    expect(f4.B).toBeCloseTo(1.5)
    expect(prop(f4).A).toBeCloseTo(0.25)
    expect(prop(f4).B).toBeCloseTo(0.75)
    // todas as pessoas com saldo são contadas exatamente uma vez
    expect(f3.A + f3.B + f4.A + f4.B).toBeCloseTo(10) // 8 pessoas na faixa 3 e 2 na faixa 4
  })

  it('a ordem dos empatados não muda a composição, nem nos retratos posteriores', () => {
    const base = (bloco: G[]) =>
      estadoGrupos([
        [1000, 'B'], [900, 'B'],
        [800, 'B'], [700, 'B'], [600, 'B'], [500, 'B'], [450, 'B'], [400, 'B'],
        ...bloco.map((g): [number, G] => [300, g]),
        ...Array.from({ length: 8 }, (): [number, G] => [0, 'A']),
      ])
    const ordens: G[][] = [['A', 'B', 'B', 'B'], ['B', 'B', 'B', 'A'], ['B', 'A', 'B', 'B']]
    const [ref, ...outras] = ordens.map((o) => medirEstado(base(o)).faixas)
    for (const o of outras) {
      o.forEach((f, k) => {
        expect(f.composicao.A).toBeCloseTo(ref![k]!.composicao.A)
        expect(f.composicao.B).toBeCloseTo(ref![k]!.composicao.B)
      })
    }
    // invertendo a lista de participantes inteira
    const a = base(['A', 'B', 'B', 'B'])
    const invertido = medirEstado({ ...a, participantes: [...a.participantes].reverse() })
    invertido.faixas.forEach((f, k) => {
      expect(f.composicao.A).toBeCloseTo(ref![k]!.composicao.A)
      expect(f.composicao.B).toBeCloseTo(ref![k]!.composicao.B)
    })
    // no quadro, a coluna de um retrato posterior usa a mesma composição
    const inicial = criarEstadoPorGrupos({ pessoas: 10, saldoInicial: 100 }, { pessoas: 10, saldoInicial: 100 })
    const q = montarQuadroRetratos(inicial, [[medirEstado(base(ordens[0]!))]].map((e) => [e[0]!, e[0]!, e[0]!]))
    const q2 = montarQuadroRetratos(inicial, [[medirEstado(base(ordens[1]!))]].map((e) => [e[0]!, e[0]!, e[0]!]))
    const comp = (quadro: typeof q) => quadro.faixas.find((f) => f.faixa === 3)!.retratos[0]!.composicao as { A: number; B: number }
    expect(comp(q).A).toBeCloseTo(comp(q2).A)
    expect(comp(q).A).toBeCloseTo(0.5 / 8) // A 6,25% · B 93,75%
    expect(comp(q).B).toBeCloseTo(7.5 / 8)
  })

  it('bloco empatado inteiro dentro da faixa: cada pessoa conta normalmente', () => {
    // faixa 3 (posições 3 a 10): 2 empatadas do A e 6 empatadas do B, todas com R$ 5; faixas 1 e 2 distintas
    const e = estadoGrupos([
      [1000, 'B'], [900, 'B'],
      ...Array.from({ length: 8 }, (_, i): [number, G] => [500, i < 2 ? 'A' : 'B']),
      ...Array.from({ length: 10 }, (): [number, G] => [0, 'A']),
    ])
    expect(medirEstado(e).faixas.find((f) => f.faixa === 3)!.composicao).toEqual({ A: 2, B: 6 })
  })

  it('saldos distintos: a contagem é a de sempre (inteira)', () => {
    const m = medirEstado(misto())
    expect(m.faixas.map((f) => f.composicao)).toEqual([{ A: 0, B: 1 }, { A: 0, B: 1 }, { A: 2, B: 6 }, { A: 0, B: 0 }])
  })

  it('empatados com saldo zero não contam, e a faixa sem saldo continua sem saldo', () => {
    const e = estadoGrupos([[500, 'A'], [500, 'B'], ...Array.from({ length: 18 }, (_, i): [number, G] => [0, i % 2 ? 'A' : 'B'])])
    const m = medirEstado(e)
    expect(m.faixas.find((f) => f.faixa === 4)!.composicao).toEqual({ A: 0, B: 0 })
    expect(comporMedia([m.faixas.find((f) => f.faixa === 4)!.composicao])).toBe('sem-saldo')
  })

  it('a média por execução usa a composição de cada execução, também com empates', () => {
    const inicial = criarEstadoPorGrupos({ pessoas: 10, saldoInicial: 100 }, { pessoas: 10, saldoInicial: 100 })
    const empate = (g: G[]) => estadoGrupos([[1000, 'B'], [900, 'B'], ...g.map((x): [number, G] => [300, x]), ...Array.from({ length: 20 - 2 - g.length }, (): [number, G] => [0, 'A'])])
    // execução 1: 8 empatados (2 A, 6 B) ocupam as posições 3 a 10 → faixa 3: A 25%; execução 2: 4 A e 4 B → A 50%
    const r1 = medirEstado(empate(['A', 'A', 'B', 'B', 'B', 'B', 'B', 'B']))
    const r2 = medirEstado(empate(['A', 'A', 'A', 'A', 'B', 'B', 'B', 'B']))
    const q = montarQuadroRetratos(inicial, [[r1, r1, r1], [r2, r2, r2]])
    const c = q.faixas.find((f) => f.faixa === 3)!.retratos[0]!.composicao as { A: number; B: number }
    expect(c.A).toBeCloseTo((0.25 + 0.5) / 2)
    expect(c.B).toBeCloseTo((0.75 + 0.5) / 2)
  })
})

describe('três grupos', () => {
  // N = 20: faixa 3 = posições 3 a 10; faixa 4 = posições 11 a 20.
  it('contagem e riqueza por grupo com saldos distintos', () => {
    const e = estadoGrupos([
      [1000, 'C'], [900, 'A'],
      [800, 'A'], [700, 'B'], [600, 'B'], [500, 'C'], [400, 'C'], [300, 'C'], [200, 'A'], [100, 'B'],
      ...Array.from({ length: 10 }, (_, i): [number, G] => [0, (['A', 'B', 'C'] as const)[i % 3]!]),
    ])
    const m = medirEstado(e)
    expect(Object.keys(m.riqueza)).toEqual(['A', 'B', 'C'])
    expect(m.riqueza.A! + m.riqueza.B! + m.riqueza.C!).toBeCloseTo(1)
    expect(m.riqueza.C).toBeCloseTo((1000 + 500 + 400 + 300) / e.total)
    expect(m.faixas.find((f) => f.faixa === 1)!.composicao).toEqual({ A: 0, B: 0, C: 1 })
    expect(m.faixas.find((f) => f.faixa === 2)!.composicao).toEqual({ A: 1, B: 0, C: 0 })
    expect(m.faixas.find((f) => f.faixa === 3)!.composicao).toEqual({ A: 2, B: 3, C: 3 })
    expect(m.faixas.find((f) => f.faixa === 4)!.composicao).toEqual({ A: 0, B: 0, C: 0 })
  })

  it('empate na fronteira entre faixas, com três grupos: distribuição proporcional à composição do bloco', () => {
    // Posições 3 a 8 distintas (todas do grupo A); bloco empatado de 6 pessoas (1 A, 2 B, 3 C) nas posições 9 a 14:
    // 2 posições na faixa 3 (9 e 10) e 4 na faixa 4 (11 a 14).
    const montar = (bloco: G[]) =>
      estadoGrupos([
        [1000, 'A'], [900, 'A'],
        [800, 'A'], [700, 'A'], [600, 'A'], [500, 'A'], [450, 'A'], [400, 'A'],
        ...bloco.map((g): [number, G] => [300, g]),
        ...Array.from({ length: 6 }, (): [number, G] => [0, 'B']),
      ])
    const f = (bloco: G[], n: number) => medirEstado(montar(bloco)).faixas.find((x) => x.faixa === n)!.composicao
    const f3 = f(['A', 'B', 'B', 'C', 'C', 'C'], 3)
    expect(f3.A).toBeCloseTo(6 + 2 * (1 / 6))
    expect(f3.B).toBeCloseTo(2 * (2 / 6))
    expect(f3.C).toBeCloseTo(2 * (3 / 6))
    const f4 = f(['A', 'B', 'B', 'C', 'C', 'C'], 4)
    expect(f4.A).toBeCloseTo(4 * (1 / 6))
    expect(f4.B).toBeCloseTo(4 * (2 / 6))
    expect(f4.C).toBeCloseTo(4 * (3 / 6))
    // a ordem dos empatados não muda nada
    const g3 = f(['C', 'C', 'B', 'A', 'C', 'B'], 3)
    for (const k of ['A', 'B', 'C']) expect(g3[k]).toBeCloseTo(f3[k]!)
  })

  it('o quadro final traz as três letras, a fatia de cada grupo e a composição por faixa', () => {
    const inicial = criarEstadoDosGrupos([{ pessoas: 7, saldoInicial: 100 }, { pessoas: 7, saldoInicial: 200 }, { pessoas: 6, saldoInicial: 300 }])
    const q = montarQuadroRetratos(inicial, [])
    expect(q.comGrupos).toBe(true)
    expect(q.grupos).toEqual(['A', 'B', 'C'])
    expect(Object.keys(q.riqueza)).toEqual(['A', 'B', 'C'])
    expect(q.riqueza.A!.inicial + q.riqueza.B!.inicial + q.riqueza.C!.inicial).toBeCloseTo(1)
    const comp = (n: number) => q.faixas.find((f) => f.faixa === n)!.inicial.composicao as Record<string, number>
    expect(comp(1)).toEqual({ A: 0, B: 0, C: 1 }) // o mais rico é do grupo C (R$ 300)
    expect(Object.keys(comp(3))).toEqual(['A', 'B', 'C'])
    expect(comp(4).A! + comp(4).B! + comp(4).C!).toBeCloseTo(1)
  })

  it('um único grupo: sem fatias nem composição por grupo', () => {
    const inicial = criarEstadoDosGrupos([{ pessoas: 20, saldoInicial: 100 }])
    const q = montarQuadroRetratos(inicial, [])
    expect(q.comGrupos).toBe(false)
    expect(q.grupos).toEqual(['A'])
    expect(q.faixas.length).toBeGreaterThan(0)
  })

  it('média entre execuções com três grupos usa só execuções com saldo na faixa', () => {
    const inicial = criarEstadoDosGrupos([{ pessoas: 7, saldoInicial: 100 }, { pessoas: 7, saldoInicial: 100 }, { pessoas: 6, saldoInicial: 100 }])
    const alto = (g: G) => estadoGrupos([[1000, g], ...Array.from({ length: 19 }, (_, i): [number, G] => [i < 8 ? 100 : 0, (['A', 'B', 'C'] as const)[i % 3]!])])
    const r1 = medirEstado(alto('A'))
    const r2 = medirEstado(alto('C'))
    const q = montarQuadroRetratos(inicial, [[r1, r1, r1], [r2, r2, r2]])
    const c = q.faixas.find((f) => f.faixa === 1)!.retratos[0]!.composicao as Record<string, number>
    expect(c.A).toBeCloseTo(0.5)
    expect(c.C).toBeCloseTo(0.5)
    expect(c.B).toBeCloseTo(0)
  })
})

describe('média entre execuções', () => {
  const inicial = criarEstadoPorGrupos({ pessoas: 10, saldoInicial: 100 }, { pessoas: 10, saldoInicial: 100 })
  // Execução 2: a faixa 3 tem 4 pessoas de cada grupo com saldo
  const meio = (): EstadoSimulacao =>
    estadoGrupos([
      [1000, 'B'], [900, 'B'],
      [800, 'A'], [700, 'A'], [600, 'A'], [500, 'A'], [400, 'B'], [300, 'B'], [200, 'B'], [100, 'B'],
      ...Array.from({ length: 10 }, (): [number, G] => [0, 'A']),
    ])
  // Execução 3: só duas pessoas com saldo; a faixa 3 fica sem saldo
  const poucos = (): EstadoSimulacao =>
    estadoGrupos([[1000, 'B'], [900, 'A'], ...Array.from({ length: 18 }, (): [number, G] => [0, 'A'])])

  const trio = (e: EstadoSimulacao) => { const r = medirEstado(e); return [r, r, r] }
  const celula = (q: ReturnType<typeof montarQuadroRetratos>, faixa: number, coluna: number): CelulaFaixa => q.faixas.find((f) => f.faixa === faixa)!.retratos[coluna]!

  it('média das proporções, só entre execuções com saldo positivo na faixa', () => {
    const q = montarQuadroRetratos(inicial, [trio(misto()), trio(meio()), trio(poucos())])
    const f3 = celula(q, 3, 0)
    // execução 1: A 25% / B 75%; execução 2: A 50% / B 50%; a 3 (sem saldo na faixa) não entra
    expect(f3.composicao).toEqual({ A: (0.25 + 0.5) / 2, B: (0.75 + 0.5) / 2 })
    // a parcela da riqueza, porém, é a média das três execuções (a terceira com 0%)
    const esperado = [misto(), meio(), poucos()].map((e) => medirEstado(e).faixas.find((f) => f.faixa === 3)!.fracao)
    expect(f3.fracao).toBeCloseTo(esperado.reduce((a, b) => a + b, 0) / 3)
    expect(q.execucoes).toBe(3)
  })

  it('"Sem saldo na faixa": nenhuma execução concluída tinha saldo na faixa', () => {
    const q = montarQuadroRetratos(inicial, [trio(misto()), trio(meio())])
    expect(celula(q, 4, 0)).toEqual({ fracao: 0, composicao: 'sem-saldo' })
  })

  it('sem execuções concluídas: início preenchido e "—" (null) nos retratos', () => {
    const q = montarQuadroRetratos(inicial, [])
    for (const f of q.faixas) {
      expect(f.inicial.fracao).not.toBeNull()
      expect(f.inicial.composicao).not.toBeNull()
      expect(f.retratos).toEqual([{ fracao: null, composicao: null }, { fracao: null, composicao: null }, { fracao: null, composicao: null }])
    }
    expect(q.riqueza.A.retratos).toEqual([null, null, null])
  })

  it('a composição inicial reflete o ranking inicial (aqui, o mais rico é do grupo B)', () => {
    const q = montarQuadroRetratos(criarEstadoPorGrupos({ pessoas: 5, saldoInicial: 100 }, { pessoas: 15, saldoInicial: 300 }), [])
    expect(q.faixas.find((f) => f.faixa === 1)!.inicial.composicao).toEqual({ A: 0, B: 1 })
    expect(q.faixas.find((f) => f.faixa === 4)!.inicial.composicao).toEqual({ A: 0.5, B: 0.5 }) // posições 11 a 20: 5 do B e 5 do A
  })
})

/*
 * Cenário: A = 2 × R$ 100 (ids 1 e 2), B = 2 × R$ 300 (ids 3 e 4); transferência de 100%, corte R$ 1; 4 pessoas.
 * Limites: 50% = 2, 25% = 1, 10% = 1. Ranking inicial: 3, 4, 1, 2 (faixas 1, 3 e 4).
 * Execução 1 (7 sorteios): rodada 1: 3 vence 4, 1 vence 2 → [3: R$ 600, 1: R$ 200] (retrato de 50%);
 *                          rodada 2: 3 vence 1 → R$ 800 (fim: retratos de 25% e 10%).
 * Execução 2: rodada 1: 3 vence 1 e 4 vence 2 → [3: R$ 400, 4: R$ 400]; rodada 2: 3 vence 4.
 */
const EXECUCAO_1 = [0.99, 0.99, 0.99, 0.1, 0.1, 0.99, 0.1]
const EXECUCAO_2_RODADA_1 = [0.99, 0.4, 0.99, 0.1, 0.1]
const EXECUCAO_2_RODADA_2 = [0.99, 0.1]

const cfg = (execucoes: number): ConfigExperimento => ({
  grupos: [{ pessoas: 2, saldoInicial: 100 }, { pessoas: 2, saldoInicial: 300 }],
  regras: { transferencia: 100, saldoCorte: 1 },
  execucoes,
})
const fila = (valores: number[]) => {
  let i = 0
  return () => valores[i++] ?? 0.99
}
const ciclo = (valores: number[]) => {
  let i = 0
  return () => valores[i++ % valores.length]!
}
function rodar(execucoes: number, aleatorio: () => number, rodadasPorLote?: number) {
  const relatorios: Relatorio[] = []
  const exp = iniciarExperimento({ config: cfg(execucoes), aleatorio, aoProgresso: () => {}, aoTerminar: (r) => relatorios.push(r), rodadasPorLote })
  return { exp, relatorios }
}
const SEM = 'sem-saldo' as const
const faixa = (r: Relatorio, n: number) => r.retratos.faixas.find((f) => f.faixa === n)!
const celulas = (r: Relatorio, n: number) => [faixa(r, n).inicial, ...faixa(r, n).retratos].map((c) => [c.fracao, c.composicao])

describe('quadro no experimento', () => {
  it('retratos intermediários distintos do fim, com composição por faixa; segue até o vencedor e conta a vitória', () => {
    const { relatorios } = rodar(2, ciclo(EXECUCAO_1))
    vi.runAllTimers()
    const r = relatorios[0]!
    expect(r.resultados.find((x) => x.grupo === 'B')!.vitorias).toBe(2)
    const q = r.retratos
    expect(q.execucoes).toBe(2)
    expect(q.colunas.map((c) => c.rotulo)).toEqual(['Início', '50%', '25%', '10%'])
    expect(q.colunas.map((c) => c.coincideComFim)).toEqual([false, false, true, true])
    expect(q.riqueza.A).toEqual({ inicial: 0.25, retratos: [0.25, 0, 0] })
    expect(q.riqueza.B).toEqual({ inicial: 0.75, retratos: [0.75, 1, 1] })
    // faixa 1 (posição 1): sempre o grupo B; 37,5% → 75% (retrato de 50%) → 100% (fim)
    expect(celulas(r, 1)).toEqual([[0.375, { A: 0, B: 1 }], [0.75, { A: 0, B: 1 }], [1, { A: 0, B: 1 }], [1, { A: 0, B: 1 }]])
    // faixa 3 (posição 2): B no início, A no retrato de 50% (o grupo A tem o 2º saldo) e depois sem saldo
    expect(celulas(r, 3)).toEqual([[0.375, { A: 0, B: 1 }], [0.25, { A: 1, B: 0 }], [0, SEM], [0, SEM]])
    // faixa 4 (posições 3 e 4): só o grupo A no início; depois ninguém tem saldo
    expect(celulas(r, 4)).toEqual([[0.25, { A: 1, B: 0 }], [0, SEM], [0, SEM], [0, SEM]])
    expect(q.rodada).toEqual({ inicial: 0, retratos: [1, 2, 2] })
  })

  it('as médias combinam retratos diferentes de execuções concluídas', () => {
    const { relatorios } = rodar(2, fila([...EXECUCAO_1, ...EXECUCAO_2_RODADA_1, ...EXECUCAO_2_RODADA_2]))
    vi.runAllTimers()
    const r = relatorios[0]!
    expect(r.retratos.execucoes).toBe(2)
    // faixa 3 no retrato de 50%: execução 1 tem A (R$ 200 com o 2º saldo); execução 2 tem B (R$ 400)
    const c = faixa(r, 3).retratos[0]!
    expect(c.composicao).toEqual({ A: 0.5, B: 0.5 })
    expect(c.fracao).toBe((0.25 + 0.5) / 2)
    expect(faixa(r, 1).retratos[0]!.fracao).toBe((0.75 + 0.5) / 2)
    expect(faixa(r, 4).retratos[0]).toEqual({ fracao: 0, composicao: SEM })
    expect(r.retratos.riqueza.A.retratos[0]).toBe((0.25 + 0) / 2)
  })

  it('interrupção depois de capturar um retrato descarta os retratos da execução em andamento', () => {
    // lote de 3 rodadas: execução 1 completa (2 rodadas) + rodada 1 da execução 2 (já capturou o retrato de 50%)
    const { exp, relatorios } = rodar(5, fila([...EXECUCAO_1, ...EXECUCAO_2_RODADA_1]), 3)
    vi.advanceTimersToNextTimer()
    expect(exp.concluidas).toBe(1)
    exp.parar()
    const r = relatorios[0]!
    expect(r.parcial).toBe(true)
    expect(r.retratos.execucoes).toBe(1)
    // com a execução 2 a composição da faixa 3 seria A 50% / B 50% e a parcela, 37,5%
    expect(faixa(r, 3).retratos[0]).toEqual({ fracao: 0.25, composicao: { A: 1, B: 0 } })
    expect(r.retratos.riqueza.B.retratos[0]).toBe(0.75)
    expect(r.retratos.rodada.retratos).toEqual([1, 2, 2])
  })

  it('sem execuções concluídas: valores iniciais e "—" (null) nos retratos posteriores', () => {
    const { exp, relatorios } = rodar(5, fila([0.99]), 1)
    vi.advanceTimersToNextTimer()
    exp.parar()
    const r = relatorios[0]!
    expect(r.retratos.execucoes).toBe(0)
    expect(celulas(r, 1)).toEqual([[0.375, { A: 0, B: 1 }], [null, null], [null, null], [null, null]])
    expect(r.retratos.riqueza.B).toEqual({ inicial: 0.75, retratos: [null, null, null] })
    expect(r.retratos.rodada).toEqual({ inicial: 0, retratos: [null, null, null] })
  })

  it('população pequena: 2 e 3 pessoas têm todos os retratos coincidindo com o fim', () => {
    for (const [a, b] of [[1, 1], [2, 1]] as const) {
      const inicial = criarEstadoPorGrupos({ pessoas: a, saldoInicial: 100 }, { pessoas: b, saldoInicial: 300 })
      expect(montarQuadroRetratos(inicial, []).colunas.slice(1).every((c) => c.coincideComFim)).toBe(true)
    }
  })

  it('montarRelatorio sem retratos continua funcionando', () => {
    expect(montarRelatorio(cfg(4), { A: 0, B: 0 }, []).retratos.execucoes).toBe(0)
  })
})

describe('pessoas para reunir 50% e 90% da riqueza e riqueza da pessoa mais rica', () => {
  const uniforme = (n: number) => criarEstadoDosGrupos([{ pessoas: n, saldoInicial: 100 }])

  it('100 pessoas com saldos iguais: 50 pessoas para 50%, 90 para 90% e 1% com a mais rica', () => {
    const c = medirConcentracao(Array(100).fill(10000))
    expect(c.ativos).toBe(100)
    expect(c.concentracao.p50).toEqual({ pessoas: 50, pct: 0.5 })
    expect(c.concentracao.p90).toEqual({ pessoas: 90, pct: 0.9 })
    expect(c.concentracao.topo1).toBe(0.01)
    // o início da tabela mostra o mesmo
    const q = montarQuadroRetratos(uniforme(100), [])
    expect(q.indicadores.ativos.inicial).toBe(100)
    expect(q.indicadores.p50.inicial).toEqual({ pessoas: 50, pct: 0.5 })
    expect(q.indicadores.p90.inicial).toEqual({ pessoas: 90, pct: 0.9 })
    expect(q.indicadores.topo1.inicial).toBe(0.01)
  })

  it('10 pessoas com 42%, 12%, 9%, 9%, 9%, 9%, 2,5% ×4: 2 pessoas (20%), 6 pessoas (60%) e 42% com a mais rica', () => {
    const saldos = [4200, 1200, 900, 900, 900, 900, 250, 250, 250, 250] // 100,00% em centavos de 1/100 de ponto
    const c = medirConcentracao(saldos)
    expect(c.ativos).toBe(10)
    expect(c.concentracao.p50).toEqual({ pessoas: 2, pct: 0.2 })
    expect(c.concentracao.p90).toEqual({ pessoas: 6, pct: 0.6 }) // 42 + 12 + 9×4 = 90, que atinge a meta
    expect(c.concentracao.topo1).toBe(0.42)
  })

  it('a ordem dos saldos não importa, e eliminados (saldo zero) não são ativos', () => {
    const base = [250, 4200, 900, 1200, 250, 900, 900, 250, 900, 250]
    expect(medirConcentracao(base)).toEqual(medirConcentracao([4200, 1200, 900, 900, 900, 900, 250, 250, 250, 250]))
    const comEliminados = medirConcentracao([...base, 0, 0, 0, 0, 0])
    expect(comEliminados.ativos).toBe(10)
    expect(comEliminados.concentracao.p50).toEqual({ pessoas: 2, pct: 0.2 }) // percentual entre as ativas
  })

  it('atinge ou ultrapassa a meta: exatamente 50% conta', () => {
    expect(medirConcentracao([50, 50]).concentracao.p50).toEqual({ pessoas: 1, pct: 0.5 })
    expect(medirConcentracao([50, 49]).concentracao.p50).toEqual({ pessoas: 1, pct: 0.5 }) // 50/99 > 50%
    expect(medirConcentracao([49, 51, 49]).concentracao.p50).toEqual({ pessoas: 2, pct: 2 / 3 })
  })

  it('uma única pessoa restante: 1 pessoa para ambas as metas (100% das ativas) e 100% com a mais rica', () => {
    const c = medirConcentracao([0, 0, 0, 12345, 0])
    expect(c.ativos).toBe(1)
    expect(c.concentracao.p50).toEqual({ pessoas: 1, pct: 1 })
    expect(c.concentracao.p90).toEqual({ pessoas: 1, pct: 1 })
    expect(c.concentracao.topo1).toBe(1)
    const r = medirEstado(estadoGrupos([[0, 'A'], [999, 'B'], [0, 'A']]))
    expect(r.ativos).toBe(1)
    expect(r.concentracao.topo1).toBe(1)
  })

  it('média de retratos com números diferentes de ativas: calcula por execução e depois a média', () => {
    const inicial = uniforme(20)
    // execução 1: 10 ativas, 2 pessoas reúnem 50% (20% das ativas); execução 2: 8 ativas, 2 pessoas (25%)
    const dez = medirEstado(estadoGrupos([...[4200, 1200, 900, 900, 900, 900, 250, 250, 250, 250].map((v): [number, G] => [v, 'A']), ...Array.from({ length: 10 }, (): [number, G] => [0, 'A'])]))
    const oito = medirEstado(estadoGrupos([...[4000, 1500, 800, 800, 800, 800, 650, 650].map((v): [number, G] => [v, 'A']), ...Array.from({ length: 12 }, (): [number, G] => [0, 'A'])]))
    expect(dez.concentracao.p50).toEqual({ pessoas: 2, pct: 0.2 })
    expect(oito.concentracao.p50).toEqual({ pessoas: 2, pct: 0.25 })
    const q = montarQuadroRetratos(inicial, [[dez, dez, dez], [oito, oito, oito]])
    expect(q.indicadores.p50.retratos[0]!.pessoas).toBe(2)
    expect(q.indicadores.p50.retratos[0]!.pct).toBeCloseTo(0.225) // média dos percentuais, não 2 ÷ 9
    expect(q.indicadores.ativos.retratos[0]).toBe(9) // média de pessoas ativas
    expect(q.indicadores.topo1.retratos[0]).toBeCloseTo((0.42 + 0.4) / 2)
    // médias das contagens também (2 e 3 pessoas → 2,5)
    const tres = medirEstado(estadoGrupos([...[2400, 2300, 1500, 1500, 1200, 1100].map((v): [number, G] => [v, 'A']), ...Array.from({ length: 14 }, (): [number, G] => [0, 'A'])]))
    expect(tres.concentracao.p50.pessoas).toBe(3)
    const q2 = montarQuadroRetratos(inicial, [[dez, dez, dez], [tres, tres, tres]])
    expect(q2.indicadores.p50.retratos[0]!.pessoas).toBe(2.5)
  })

  it('experimento interrompido: só execuções completas entram; sem nenhuma, "—" (null) nos retratos', () => {
    const EXECUCAO_1 = [0.99, 0.99, 0.99, 0.1, 0.1, 0.99, 0.1]
    const EXECUCAO_2_RODADA_1 = [0.99, 0.4, 0.99, 0.1, 0.1]
    const sorteios = [...EXECUCAO_1, ...EXECUCAO_2_RODADA_1]
    let i = 0
    const relatorios: Relatorio[] = []
    const exp = iniciarExperimento({ config: cfg(5), aleatorio: () => sorteios[i++] ?? 0.99, aoProgresso: () => {}, aoTerminar: (r) => relatorios.push(r), rodadasPorLote: 3 })
    vi.advanceTimersToNextTimer() // execução 1 completa; a 2 já passou pelo retrato de 50%
    exp.parar()
    const q = relatorios[0]!.retratos
    expect(q.execucoes).toBe(1)
    // início: [300, 300, 100, 100] → 2 pessoas (50% das 4 ativas) para 50% e 4 para 90%
    expect(q.indicadores.ativos).toEqual({ inicial: 4, retratos: [2, 1, 1] })
    expect(q.indicadores.p50.inicial).toEqual({ pessoas: 2, pct: 0.5 })
    expect(q.indicadores.p90.inicial).toEqual({ pessoas: 4, pct: 1 })
    expect(q.indicadores.topo1.inicial).toBe(0.375)
    // retrato de 50% da execução 1 (R$ 600 e R$ 200): 1 pessoa para 50%, 2 para 90% e 75% com a mais rica
    expect(q.indicadores.p50.retratos[0]).toEqual({ pessoas: 1, pct: 0.5 })
    expect(q.indicadores.p90.retratos[0]).toEqual({ pessoas: 2, pct: 1 })
    expect(q.indicadores.topo1.retratos).toEqual([0.75, 1, 1]) // com a execução 2 a média de 50% seria 62,5%
    expect(q.rodada.retratos).toEqual([1, 2, 2])

    const vazio = montarQuadroRetratos(criarEstadoPorGrupos({ pessoas: 2, saldoInicial: 100 }, { pessoas: 2, saldoInicial: 300 }), [])
    expect(vazio.indicadores.ativos).toEqual({ inicial: 4, retratos: [null, null, null] })
    expect(vazio.indicadores.p50.inicial.pessoas).not.toBeNull()
    expect(vazio.indicadores.p50.retratos).toEqual([{ pessoas: null, pct: null }, { pessoas: null, pct: null }, { pessoas: null, pct: null }])
    expect(vazio.indicadores.topo1.retratos).toEqual([null, null, null])
    expect(vazio.rodada.retratos).toEqual([null, null, null])
  })
})

describe('1% mais rico: tamanho da faixa fixado pela população inicial', () => {
  /** n ativas com saldos distintos n, n−1, …, 1 (o maior primeiro). */
  const escada = (n: number) => Array.from({ length: n }, (_, i) => n - i)
  const soma = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
  /** População inicial de `inicial` pessoas, das quais só as `saldos` seguem ativas (as demais, eliminadas com saldo zero). */
  const comEliminados = (inicial: number, saldos: number[]) => [...saldos, ...Array(inicial - saldos.length).fill(0)]

  it('1.000 pessoas ativas: os 10 maiores saldos', () => {
    const saldos = escada(1000)
    expect(medirConcentracao(saldos).concentracao.topo1).toBeCloseTo(soma(escada(1000).slice(0, 10)) / soma(saldos), 12)
  })

  it('500 pessoas: os 5 maiores saldos; 99 pessoas: só o maior saldo (mínimo de uma posição)', () => {
    expect(medirConcentracao(escada(500)).concentracao.topo1).toBeCloseTo(soma(escada(500).slice(0, 5)) / soma(escada(500)), 12)
    expect(medirConcentracao(escada(99)).concentracao.topo1).toBeCloseTo(99 / soma(escada(99)), 12)
  })

  it('1.000 pessoas no início e 100 ainda ativas com saldos iguais: os 10 mais ricos reúnem 10%', () => {
    const c = medirConcentracao(comEliminados(1000, Array(100).fill(500)))
    expect(c.ativos).toBe(100)
    expect(c.concentracao.topo1).toBeCloseTo(0.1, 12)
  })

  it('1.000 pessoas no início e só 8 ativas: menos pessoas com saldo do que posições → 100% da riqueza', () => {
    const c = medirConcentracao(comEliminados(1000, [90, 80, 70, 60, 50, 40, 30, 20]))
    expect(c.ativos).toBe(8)
    expect(c.concentracao.topo1).toBe(1)
    // exatamente 10 ativas também reúnem tudo; com 11, os 10 maiores ficam abaixo de 100%
    expect(medirConcentracao(comEliminados(1000, escada(10))).concentracao.topo1).toBe(1)
    expect(medirConcentracao(comEliminados(1000, escada(11))).concentracao.topo1).toBeLessThan(1)
  })

  it('o tamanho vem da população inicial, não das ativas: 150 ativas de 1.000 somam 10 posições', () => {
    const saldos = comEliminados(1000, escada(150))
    expect(medirConcentracao(saldos).concentracao.topo1).toBeCloseTo(soma(escada(150).slice(0, 10)) / soma(escada(150)), 12)
    // 250 ativas de 1.000: também 10 posições
    expect(medirConcentracao(comEliminados(1000, escada(250))).concentracao.topo1).toBeCloseTo(soma(escada(250).slice(0, 10)) / soma(escada(250)), 12)
  })

  it('experimento: a fatia é calculada em cada execução concluída e depois se tira a média', () => {
    const inicial = criarEstadoDosGrupos([{ pessoas: 1000, saldoInicial: 100 }])
    const grupo = (v: number[]) => v.map((x): [number, G] => [x, 'A'])
    const cem = medirEstado(estadoGrupos(grupo(comEliminados(1000, Array(100).fill(500)))))
    const oito = medirEstado(estadoGrupos(grupo(comEliminados(1000, [90, 80, 70, 60, 50, 40, 30, 20]))))
    expect(cem.concentracao.topo1).toBeCloseTo(0.1, 12)
    expect(oito.concentracao.topo1).toBe(1)
    const q = montarQuadroRetratos(inicial, [[cem, cem, cem], [oito, oito, oito]])
    expect(q.indicadores.topo1.retratos[0]).toBeCloseTo((0.1 + 1) / 2, 12)
    // início: 1.000 saldos iguais → 10 posições = 1%
    expect(q.indicadores.topo1.inicial).toBeCloseTo(0.01, 12)
  })
})

describe('contagens médias no cabeçalho e na célula', () => {
  it('499,43 arredonda para cima só no cabeçalho (500); 33,42 continua fracionário na célula', () => {
    // arredondamento do cabeçalho (Math.ceil com tolerância) e valor fracionário preservado no modelo
    expect(contagemDoCabecalho(499.43)).toBe(500)
    expect(contagemDoCabecalho(500)).toBe(500)
    expect(contagemDoCabecalho(500.0000000001)).toBe(500)
    expect(contagemDoCabecalho(33.42)).toBe(34) // o cabeçalho é sempre inteiro
    expect(contagemDoCabecalho(null)).toBeNull()
    const inicial = criarEstadoDosGrupos([{ pessoas: 20, saldoInicial: 100 }])
    // 3 execuções com 18, 21 e 26 pessoas para 50%: média 21,67 (a célula mostra a média, sem arredondar)
    const comP50 = (k: number) => {
      const r = medirEstado(estadoGrupos(Array.from({ length: 70 }, (_, i): [number, G] => [i < k ? 100 : 5, 'A'])))
      return r
    }
    const q = montarQuadroRetratos(inicial, [[comP50(33), comP50(33), comP50(33)], [comP50(40), comP50(40), comP50(40)], [comP50(50), comP50(50), comP50(50)]])
    const media = q.indicadores.p50.retratos[0]!.pessoas!
    const individuais = [33, 40, 50].map((k) => medirConcentracao(Array.from({ length: 70 }, (_, i) => (i < k ? 100 : 5))).concentracao.p50.pessoas)
    expect(media).toBeCloseTo(individuais.reduce((a, b) => a + b, 0) / 3, 12)
    expect(Number.isInteger(media)).toBe(false)
  })
})

describe('contagens de pessoas arredondadas só na exibição', () => {
  it('33,69 aparece como 34, com tooltip "33,69 pessoas em média"', () => {
    expect(contagemParaExibir(33.69)).toEqual({ texto: '34', tooltip: '33,69 pessoas em média' })
  })
  it('33,20 aparece como 33, com tooltip "33,2 pessoas em média"', () => {
    expect(contagemParaExibir(33.2)).toEqual({ texto: '33', tooltip: '33,2 pessoas em média' })
  })
  it('contagem inteira aparece direto, sem tooltip, e o ruído de ponto flutuante não cria tooltip', () => {
    expect(contagemParaExibir(115)).toEqual({ texto: '115', tooltip: null })
    expect(contagemParaExibir(115.00000000001)).toEqual({ texto: '115', tooltip: null })
    expect(contagemParaExibir(1234)).toEqual({ texto: '1.234', tooltip: null })
  })
  it('retrato sem dados mostra "—" e sem tooltip', () => {
    expect(contagemParaExibir(null)).toEqual({ texto: '—', tooltip: null })
  })
  it('até duas casas decimais no tooltip e meio arredondado para cima', () => {
    expect(contagemParaExibir(21.6667)).toEqual({ texto: '22', tooltip: '21,67 pessoas em média' })
    expect(contagemParaExibir(2.5)).toEqual({ texto: '3', tooltip: '2,5 pessoas em média' })
    expect(contagemParaExibir(0.4).texto).toBe('0')
  })
  it('o modelo guarda a média sem arredondar; só a exibição arredonda', () => {
    const inicial = criarEstadoDosGrupos([{ pessoas: 20, saldoInicial: 100 }])
    const comP50 = (k: number) => medirEstado(estadoGrupos(Array.from({ length: 70 }, (_, i): [number, G] => [i < k ? 100 : 5, 'A'])))
    const q = montarQuadroRetratos(inicial, [[comP50(33), comP50(33), comP50(33)], [comP50(40), comP50(40), comP50(40)], [comP50(50), comP50(50), comP50(50)]])
    const media = q.indicadores.p50.retratos[0]!.pessoas!
    expect(Number.isInteger(media)).toBe(false)
    expect(contagemParaExibir(media).texto).toBe(String(Math.round(media)))
    expect(contagemParaExibir(media).tooltip).toContain('pessoas em média')
  })
})
