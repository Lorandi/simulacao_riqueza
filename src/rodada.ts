import type { EstadoInicial, Participante } from './estado.ts'
import { reaisParaCentavos, type Centavos } from './money.ts'

/** Fonte de aleatoriedade: devolve um número em [0, 1). Substituível nos testes. */
export type Aleatorio = () => number

/** Base do percentual de transferência: o menor saldo da dupla (regra original) ou o saldo de quem perdeu a jogada. */
export type BaseTransferencia = 'menor' | 'perdedor'

export const ROTULOS_BASE_TRANSFERENCIA: Record<BaseTransferencia, string> = {
  menor: 'O menor saldo da dupla',
  perdedor: 'O saldo de quem perdeu',
}

export interface RegrasRodada {
  transferencia: number // percentual inteiro, 1 a 100
  saldoCorte: number // reais inteiros
  /** Sobre o que o percentual é aplicado; sem valor, vale o menor saldo da dupla. */
  baseTransferencia?: BaseTransferencia
}

export type EstadoSimulacao = EstadoInicial

/** Fisher-Yates; não altera a lista original. */
export function embaralhar<T>(itens: readonly T[], aleatorio: Aleatorio): T[] {
  const r = [...itens]
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(aleatorio() * (i + 1))
    ;[r[i], r[j]] = [r[j]!, r[i]!]
  }
  return r
}

/** Percentual do menor saldo, arredondado ao centavo mais próximo (metades para cima), só com inteiros. */
export const calcularTransferencia = (menorSaldo: Centavos, percentual: number): Centavos =>
  Math.floor((menorSaldo * percentual + 50) / 100)

/** Vencedor quando resta apenas um participante com saldo; senão null. */
export function vencedorDe(estado: EstadoSimulacao): Participante | null {
  if (estado.restantes !== 1) return null
  return estado.participantes.find((p) => p.saldo > 0) ?? null
}

/**
 * Executa uma rodada completa e devolve um novo estado (o original não é alterado).
 * A lista devolvida está ordenada do maior para o menor saldo; empates mantêm a ordem anterior.
 */
export function jogarRodada(estado: EstadoSimulacao, regras: RegrasRodada, aleatorio: Aleatorio): EstadoSimulacao {
  if (estado.restantes <= 1) return estado

  const corte = reaisParaCentavos(regras.saldoCorte)
  const saldos = new Map<number, Centavos>(estado.participantes.map((p) => [p.id, p.saldo]))

  const sorteados = embaralhar(estado.participantes.filter((p) => p.saldo > 0), aleatorio)
  for (let i = 0; i + 1 < sorteados.length; i += 2) {
    const a = sorteados[i]!.id
    const b = sorteados[i + 1]!.id
    const [vencedor, perdedor] = aleatorio() < 0.5 ? [a, b] : [b, a]
    const saldoVencedor = saldos.get(vencedor)!
    const saldoPerdedor = saldos.get(perdedor)!

    // Saldos imediatamente anteriores à jogada; arredondamento ao centavo, depois a regra do saldo de corte.
    const base = regras.baseTransferencia === 'perdedor' ? saldoPerdedor : Math.min(saldoVencedor, saldoPerdedor)
    let transferido = calcularTransferencia(base, regras.transferencia)
    if (saldoPerdedor - transferido <= corte) transferido = saldoPerdedor // elimina: entrega o restante
    saldos.set(vencedor, saldoVencedor + transferido)
    saldos.set(perdedor, saldoPerdedor - transferido)
  }

  // sort é estável: empates mantêm a ordem anterior; eliminados (saldo 0) vão ao fim.
  const participantes = estado.participantes
    .map((p) => ({ ...p, saldo: saldos.get(p.id)! })) // preserva id e grupo de origem
    .sort((x, y) => y.saldo - x.saldo)
  const restantes = participantes.filter((p) => p.saldo > 0).length

  return {
    participantes,
    total: participantes.reduce((s, p) => s + p.saldo, 0),
    restantes,
    eliminados: participantes.length - restantes,
    rodadas: estado.rodadas + 1,
  }
}
