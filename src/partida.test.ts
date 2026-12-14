import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { iniciarAvancoRapido } from './avanco-rapido.ts'
import { criarEstadoDosGrupos, criarEstadoInicial, criarEstadoPorGrupos, type EstadoInicial } from './estado.ts'
import { criarPartida, type Partida } from './partida.ts'
import { vencedorDe, type Aleatorio, type RegrasRodada } from './rodada.ts'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

/** PRNG determinístico (mulberry32). */
function prng(semente: number): Aleatorio {
  let a = semente
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface Cenario {
  nome: string
  inicial: () => EstadoInicial
  regras: RegrasRodada
}

const cenarios: Cenario[] = [
  { nome: '4 pessoas, 2 grupos, transferência de 100%', inicial: () => criarEstadoPorGrupos({ pessoas: 2, saldoInicial: 100 }, { pessoas: 2, saldoInicial: 300 }), regras: { transferencia: 100, saldoCorte: 1 } },
  { nome: '23 pessoas, 2 grupos, 40% e corte de R$ 10', inicial: () => criarEstadoPorGrupos({ pessoas: 12, saldoInicial: 100 }, { pessoas: 11, saldoInicial: 300 }), regras: { transferencia: 40, saldoCorte: 10 } },
  { nome: '21 pessoas, 3 grupos, 30% e corte de R$ 10', inicial: () => criarEstadoDosGrupos([{ pessoas: 8, saldoInicial: 100 }, { pessoas: 7, saldoInicial: 200 }, { pessoas: 6, saldoInicial: 400 }]), regras: { transferencia: 30, saldoCorte: 10 } },
  { nome: '17 pessoas com saldos iguais', inicial: () => criarEstadoInicial({ participantes: 17, saldoInicial: 100 }), regras: { transferencia: 30, saldoCorte: 10 } },
]

/** Avança rodada a rodada (botão manual / reprodução) até o vencedor. */
function jogarManual(partida: Partida, regras: RegrasRodada, aleatorio: Aleatorio): void {
  while (vencedorDe(partida.estado) === null) partida.avancar(regras, aleatorio)
}

/** "Ir ao resultado": lotes com o hook de observação por rodada, como na página. */
function iniciarRapido(partida: Partida, regras: RegrasRodada, aleatorio: Aleatorio, rodadasPorLote: number) {
  return iniciarAvancoRapido({
    inicial: partida.estado, regras, aleatorio, rodadasPorLote, orcamentoMs: 1e9,
    aposRodada: (e) => partida.observar(e),
    aoProgresso: () => {},
    aoTerminar: (e) => partida.adotar(e),
  })
}

describe.each(cenarios)('retratos da partida: $nome', ({ inicial, regras }) => {
  it.each([1, 2, 3, 4, 5])('rodada a rodada e "Ir ao resultado" dão os mesmos retratos (semente %i), em lotes de qualquer tamanho', (semente) => {
    const manual = criarPartida(inicial())
    jogarManual(manual, regras, prng(semente))
    const esperado = manual.retratos
    expect(esperado.every((r) => r !== null)).toBe(true)

    for (const lote of [1, 2, 7, Infinity]) { // Infinity: a partida inteira num único lote, cruzando vários limites
      const rapida = criarPartida(inicial())
      iniciarRapido(rapida, regras, prng(semente), lote)
      vi.runAllTimers()
      expect(rapida.estado).toEqual(manual.estado)
      expect(rapida.retratos).toEqual(esperado)
      expect(rapida.estatisticas()).toEqual(manual.estatisticas())
    }
  })

  it('manual primeiro e depois "Ir ao resultado" preserva o progresso e os retratos', () => {
    const ref = criarPartida(inicial())
    jogarManual(ref, regras, prng(9))

    const g = prng(9)
    const mista = criarPartida(inicial())
    mista.avancar(regras, g)
    mista.avancar(regras, g)
    iniciarRapido(mista, regras, g, 3)
    vi.runAllTimers()
    expect(mista.estado).toEqual(ref.estado)
    expect(mista.retratos).toEqual(ref.retratos)
  })

  it('interromper e retomar o avanço rápido mantém os retratos já capturados e termina igual', () => {
    const ref = criarPartida(inicial())
    jogarManual(ref, regras, prng(4))

    const g = prng(4)
    const partida = criarPartida(inicial())
    const primeiro = iniciarRapido(partida, regras, g, 1)
    vi.advanceTimersToNextTimer() // 1 rodada
    expect(primeiro.estado.rodadas).toBe(1)
    expect(vencedorDe(primeiro.estado)).toBeNull() // interrompe no meio da partida
    primeiro.parar() // adota o estado da rodada 1
    expect(partida.estado.rodadas).toBe(1)
    expect(vi.getTimerCount()).toBe(0)
    const antes = [...partida.retratos]
    expect(partida.estatisticas()).toBeNull() // ainda sem vencedor

    iniciarRapido(partida, regras, g, 5) // retoma a mesma partida
    vi.runAllTimers()
    antes.forEach((r, i) => { if (r !== null) expect(partida.retratos[i]).toBe(r) }) // retratos anteriores intactos
    expect(partida.retratos).toEqual(ref.retratos)
    expect(partida.estado).toEqual(ref.estado)
  })

  it('o vencedor mostra as estatísticas; antes disso não há tabela', () => {
    const partida = criarPartida(inicial())
    const g = prng(3)
    expect(partida.estatisticas()).toBeNull()
    partida.avancar(regras, g)
    if (vencedorDe(partida.estado) === null) expect(partida.estatisticas()).toBeNull()
    jogarManual(partida, regras, g)
    const q = partida.estatisticas()!
    expect(q).not.toBeNull()
    expect(q.execucoes).toBe(1)
    expect(q.rodada.inicial).toBe(0)
    // a rodada exata de cada retrato é a observada nesta partida
    expect(q.rodada.retratos).toEqual(partida.retratos.map((r) => r!.rodada))
  })

  it('iniciar outra partida começa com um rastreador novo', () => {
    const primeira = criarPartida(inicial())
    jogarManual(primeira, regras, prng(2))
    const segunda = criarPartida(inicial())
    expect(segunda.retratos).toEqual([null, null, null])
    expect(segunda.estatisticas()).toBeNull()
    expect(primeira.retratos.every((r) => r !== null)).toBe(true) // a anterior não é afetada
    jogarManual(segunda, regras, prng(8))
    expect(segunda.retratos.every((r) => r !== null)).toBe(true)
  })
})

describe('estatísticas por modo', () => {
  const regras: RegrasRodada = { transferencia: 100, saldoCorte: 1 }

  it('Dois grupos: traz as fatias de A e B e a composição A/B (uma execução, valores observados)', () => {
    const partida = criarPartida(criarEstadoPorGrupos({ pessoas: 2, saldoInicial: 100 }, { pessoas: 2, saldoInicial: 300 }))
    // sorteios do cenário de 4 pessoas: rodada 1 (3 vence 4 e 1 vence 2) e rodada 2 (3 vence 1)
    const fila = [0.99, 0.99, 0.99, 0.1, 0.1, 0.99, 0.1]
    let i = 0
    jogarManual(partida, regras, () => fila[i++] ?? 0.99)
    const q = partida.estatisticas()!
    expect(q.comGrupos).toBe(true)
    expect(q.colunas.map((c) => c.rotulo)).toEqual(['Início', '50%', '25%', '10%'])
    expect(q.riqueza.A).toEqual({ inicial: 0.25, retratos: [0.25, 0, 0] })
    expect(q.riqueza.B).toEqual({ inicial: 0.75, retratos: [0.75, 1, 1] })
    expect(q.rodada).toEqual({ inicial: 0, retratos: [1, 2, 2] }) // o limite de 25% e o de 10% cruzados na mesma rodada
    const faixa3 = q.faixas.find((f) => f.faixa === 3)!
    expect(faixa3.retratos[0]).toEqual({ fracao: 0.25, composicao: { A: 1, B: 0 } })
    expect(faixa3.retratos[1]).toEqual({ fracao: 0, composicao: 'sem-saldo' })
  })

  it('Saldos iguais: faixas e rodadas, sem grupos', () => {
    const partida = criarPartida(criarEstadoInicial({ participantes: 8, saldoInicial: 100 }))
    jogarManual(partida, regras, prng(6))
    const q = partida.estatisticas()!
    expect(q.comGrupos).toBe(false)
    expect(q.faixas.length).toBeGreaterThan(0)
    expect(q.faixas.every((f) => f.retratos.every((c) => c.fracao !== null))).toBe(true)
    expect(q.rodada.retratos.every((r) => r !== null && r >= 1)).toBe(true)
    expect(q.faixas.reduce((s, f) => s + f.inicial.fracao!, 0)).toBeCloseTo(1)
  })
})
