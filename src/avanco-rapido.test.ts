import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { criarEstadoInicial, type EstadoInicial } from './estado.ts'
import { iniciarAvancoRapido, type Motivo } from './avanco-rapido.ts'
import { jogarRodada, vencedorDe } from './rodada.ts'

/** PRNG determinístico (mulberry32): a mesma semente gera a mesma sequência de sorteios. */
function prng(semente: number) {
  let a = semente
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const regras = { transferencia: 30, saldoCorte: 5 }
const inicial = () => criarEstadoInicial({ participantes: 12, saldoInicial: 50 })

function manualAteOFim(estado: EstadoInicial, aleatorio: () => number): EstadoInicial {
  while (vencedorDe(estado) === null) estado = jogarRodada(estado, regras, aleatorio)
  return estado
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

function rodar(estado: EstadoInicial, semente: number, extra: Partial<Parameters<typeof iniciarAvancoRapido>[0]> = {}) {
  const eventos: { motivo: Motivo; estado: EstadoInicial }[] = []
  let progressos = 0
  const avanco = iniciarAvancoRapido({
    inicial: estado, regras, aleatorio: prng(semente), rodadasPorLote: 3,
    aoProgresso: () => { progressos++ },
    aoTerminar: (e, motivo) => eventos.push({ motivo, estado: e }),
    ...extra,
  })
  return { avanco, eventos, progressos: () => progressos }
}

describe('avanço rápido', () => {
  it('produz o mesmo estado final que o avanço manual com os mesmos sorteios', () => {
    const esperado = manualAteOFim(inicial(), prng(42))
    const { eventos, progressos } = rodar(inicial(), 42)
    vi.runAllTimers()
    expect(eventos).toHaveLength(1)
    expect(eventos[0]!.motivo).toBe('fim')
    expect(eventos[0]!.estado).toEqual(esperado)
    expect(progressos()).toBeGreaterThan(1) // foi em vários lotes, devolvendo o controle entre eles
  })

  it('devolve o controle entre os lotes: nada roda antes do primeiro agendamento', () => {
    const { avanco } = rodar(inicial(), 7)
    expect(avanco.estado.rodadas).toBe(0)
    vi.advanceTimersToNextTimer()
    expect(avanco.estado.rodadas).toBe(3) // um lote de 3 rodadas
    expect(vi.getTimerCount()).toBe(1)
  })

  it('depois de uma rodada, preserva o progresso e continua da rodada seguinte', () => {
    // manual: 1 rodada + restante, com um único gerador
    const gManual = prng(99)
    const umaRodada = jogarRodada(inicial(), regras, gManual)
    const esperado = manualAteOFim(umaRodada, gManual)
    // rápido: mesma rodada manual, depois avanço rápido com o gerador na mesma posição
    const gRapido = prng(99)
    const base = jogarRodada(inicial(), regras, gRapido)
    const { avanco, eventos } = rodar(base, 0, { aleatorio: gRapido })
    expect(avanco.estado.rodadas).toBe(1) // o progresso inicial foi preservado
    vi.runAllTimers()
    expect(eventos[0]!.estado).toEqual(esperado)
    expect(eventos[0]!.estado.rodadas).toBeGreaterThan(1)
  })

  it('o vencedor termina com todo o dinheiro inicial', () => {
    const { eventos } = rodar(inicial(), 5)
    vi.runAllTimers()
    const final = eventos[0]!.estado
    expect(vencedorDe(final)!.saldo).toBe(12 * 5000)
    expect(final.total).toBe(12 * 5000)
  })
})

describe('cancelamento do trabalho pendente', () => {
  it('parar mantém as rodadas calculadas, avisa uma vez e não deixa temporizador', () => {
    const { avanco, eventos } = rodar(inicial(), 3)
    vi.advanceTimersToNextTimer()
    vi.advanceTimersToNextTimer()
    const feitas = avanco.estado.rodadas
    expect(feitas).toBe(6)
    avanco.parar()
    expect(eventos).toHaveLength(1)
    expect(eventos[0]!.motivo).toBe('interrompido')
    expect(eventos[0]!.estado.rodadas).toBe(feitas)
    expect(avanco.ativo).toBe(false)
    expect(vi.getTimerCount()).toBe(0)
    vi.advanceTimersByTime(10_000)
    expect(avanco.estado.rodadas).toBe(feitas)
    avanco.parar() // idempotente
    expect(eventos).toHaveLength(1)
  })

  it('cancelar (voltar à configuração) não avisa e não deixa temporizador', () => {
    const { avanco, eventos } = rodar(inicial(), 3)
    vi.advanceTimersToNextTimer()
    avanco.cancelar()
    expect(vi.getTimerCount()).toBe(0)
    vi.advanceTimersByTime(10_000)
    expect(eventos).toHaveLength(0)
    expect(avanco.estado.rodadas).toBe(3)
  })

  it('chegar ao fim não deixa temporizador pendente', () => {
    const { avanco } = rodar(inicial(), 11)
    vi.runAllTimers()
    expect(avanco.ativo).toBe(false)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('com a simulação já terminada, avisa na hora e não agenda nada', () => {
    const final = manualAteOFim(inicial(), prng(1))
    const { eventos } = rodar(final, 1)
    expect(eventos).toHaveLength(1)
    expect(eventos[0]!.motivo).toBe('fim')
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('orçamento de tempo do lote', () => {
  it('executa ao menos uma rodada por lote mesmo com orçamento estourado', () => {
    let t = 0
    const { avanco } = rodar(inicial(), 8, { rodadasPorLote: Infinity, orcamentoMs: 10, agora: () => (t += 50) })
    vi.advanceTimersToNextTimer()
    expect(avanco.estado.rodadas).toBe(1)
  })
})
