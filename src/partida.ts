import { vencedorPorMaiorSaldo } from './experimento.ts'
import type { Participante } from './estado.ts'
import { criarAgregadorLideranca, gruposLideres, type Lideranca } from './lideranca.ts'
import { criarRastreador, medirEstado, montarQuadroRetratos, type QuadroRetratos, type Retrato } from './retratos.ts'
import { jogarRodada, vencedorDe, type Aleatorio, type EstadoSimulacao, type RegrasRodada } from './rodada.ts'

export type MotivoVitoria = 'eliminacao' | 'maior-saldo'

export interface ResultadoPartida {
  vencedor: Participante
  motivo: MotivoVitoria
}

export interface OpcoesPartida {
  /** Máximo de rodadas, capturado ao iniciar (null = sem limite). */
  limiteRodadas?: number | null
  /** Sorteio do desempate no limite (e das rodadas, quando avancar() não recebe outro). */
  aleatorio?: Aleatorio
}

/**
 * Uma partida individual: o estado atual, o estado inicial, o limite de rodadas capturado ao iniciar, o rastreador de
 * retratos e a liderança acumulada. Tudo é observado a cada rodada, venha ela do avanço manual, da reprodução ou de um
 * lote do avanço rápido, e sobrevive a interrupções do avanço rápido. Cada nova partida começa do zero.
 *
 * O fim é decidido aqui, com a mesma regra do experimento: resta uma pessoa (eliminação, inclusive na última rodada
 * permitida) ou o limite é atingido (vence o maior saldo; empate no topo é sorteado com chances iguais, uma só vez).
 */
export function criarPartida(inicial: EstadoSimulacao, { limiteRodadas = null, aleatorio: sorteio = Math.random }: OpcoesPartida = {}) {
  let estado = inicial
  const rastreador = criarRastreador(inicial.participantes.length)
  const grupos = [...new Set(inicial.participantes.flatMap((p) => (p.grupo === undefined ? [] : [p.grupo])))].sort()
  const lideranca = criarAgregadorLideranca(grupos)
  let lideresDaRodada: string[] | null = null // null antes da primeira rodada jogada
  let resultado: ResultadoPartida | null = null
  let retratoFim: Retrato | null = null // estado da última rodada, medido uma vez se terminou pelo limite

  /** Tudo o que acontece ao fim de uma rodada jogada, na mesma ordem nos três caminhos de avanço. */
  function aposRodada(depois: EstadoSimulacao, aleatorio: Aleatorio): void {
    rastreador.aposRodada(depois)
    lideranca.observar(depois.participantes)
    lideresDaRodada = gruposLideres(depois.participantes)
    if (resultado !== null) return
    const unica = vencedorDe(depois)
    if (unica) resultado = { vencedor: unica, motivo: 'eliminacao' }
    else if (limiteRodadas !== null && depois.rodadas >= limiteRodadas) {
      resultado = { vencedor: vencedorPorMaiorSaldo(depois, aleatorio), motivo: 'maior-saldo' }
      retratoFim = medirEstado(depois)
    }
  }

  return {
    get inicial(): EstadoSimulacao { return inicial },
    get estado(): EstadoSimulacao { return estado },
    get retratos() { return rastreador.retratos },
    get limiteRodadas(): number | null { return limiteRodadas },
    /** Preenchido quando a partida termina (por eliminação ou por maior saldo no limite). */
    get resultado(): ResultadoPartida | null { return resultado },
    get terminou(): boolean { return resultado !== null },
    /** Grupos com a pessoa mais rica ao fim da última rodada (mais de um = empate entre grupos); null na rodada 0. */
    get lideresDaRodada(): readonly string[] | null { return lideresDaRodada },
    /** Liderança acumulada (cópia independente). */
    lideranca(): Lideranca { return lideranca.copia() },
    /** Uma rodada (manual ou da reprodução automática), já observada. */
    avancar(regras: RegrasRodada, aleatorio: Aleatorio = sorteio): EstadoSimulacao {
      estado = jogarRodada(estado, regras, aleatorio)
      aposRodada(estado, aleatorio)
      return estado
    },
    /** Para o avanço rápido: observa o estado de cada rodada do lote, antes da próxima. */
    observar(depoisDaRodada: EstadoSimulacao): void {
      aposRodada(depoisDaRodada, sorteio)
    },
    /** Adota o estado devolvido pelo avanço rápido (ao terminar ou ao ser interrompido). */
    adotar(novo: EstadoSimulacao): void {
      estado = novo
    },
    /** Retratos alcançados nesta partida (os marcos não alcançados ficam "—"); null enquanto a partida não termina. */
    estatisticas(): QuadroRetratos | null {
      if (resultado === null) return null
      return montarQuadroRetratos(inicial, [[...rastreador.retratos]], retratoFim ? [retratoFim] : [])
    },
  }
}

export type Partida = ReturnType<typeof criarPartida>
