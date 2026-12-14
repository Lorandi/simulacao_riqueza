import type { Centavos } from './money.ts'

export interface Faixa {
  /** Identificador estável da faixa (1 a 4). */
  faixa: 1 | 2 | 3 | 4
  /** Texto completo, por exemplo "9% seguintes · do 2º ao 10º lugar · 9 pessoas". */
  rotulo: string
  /** Primeira e última posição no ranking (1 = mais rico). */
  de: number
  ate: number
  pessoas: number
  /** Soma dos saldos da faixa, em centavos. */
  centavos: Centavos
  /** Parcela do dinheiro total, de 0 a 1. */
  fracao: number
}

const plural = (n: number) => `${n} ${n === 1 ? 'pessoa' : 'pessoas'}`
const posicoes = (de: number, ate: number) => (de === ate ? `${de}º lugar` : `do ${de}º ao ${ate}º lugar`)

/**
 * Cortes no ranking para N participantes (posições finais, inclusivas, de cada faixa):
 * 1ª até max(1, ⌊N/100⌋); 2ª até max(1, ⌊N/10⌋); 3ª até N − ⌊N/2⌋; 4ª com os ⌊N/2⌋ de menor saldo.
 */
export function cortesDasFaixas(n: number): [number, number, number, number] {
  const e1 = Math.min(n, Math.max(1, Math.floor(n / 100)))
  const e2 = Math.min(n, Math.max(e1, Math.max(1, Math.floor(n / 10))))
  const e3 = Math.min(n, Math.max(e2, n - Math.floor(n / 2)))
  return [e1, e2, e3, n]
}

interface Modelo {
  faixa: Faixa['faixa']
  /** Percentual nominal da faixa e percentual acumulado antes dela. */
  pct: number
  antes: number
}

const MODELOS: readonly Modelo[] = [
  { faixa: 1, pct: 1, antes: 0 },
  { faixa: 2, pct: 9, antes: 1 },
  { faixa: 3, pct: 40, antes: 10 },
  { faixa: 4, pct: 50, antes: 50 },
]

function rotuloDe(m: Modelo, n: number, de: number, ate: number): string {
  const pessoas = ate - de + 1
  // Nominal: tamanho e ponto de partida batem exatamente com o percentual.
  const nominal = pessoas * 100 === n * m.pct && (de - 1) * 100 === n * m.antes
  const quantas = plural(pessoas)
  if (nominal) {
    const titulo = ['1% mais rico', '9% seguintes', '40% do meio', '50% mais pobres'][m.faixa - 1]!
    return m.faixa === 1 || m.faixa === 4 ? `${titulo} · ${quantas}` : `${titulo} · ${posicoes(de, ate)} · ${quantas}`
  }
  if (m.faixa === 1) return pessoas === 1 ? `Participante mais rico · ${quantas}` : `Mais ricos · ${posicoes(de, ate)} · ${quantas}`
  if (m.faixa === 4) return `Mais pobres · ${posicoes(de, ate)} · ${quantas}`
  return `${posicoes(de, ate).replace(/^d/, 'D')} · ${quantas}`
}

/**
 * Concentração da riqueza em quatro faixas disjuntas, a partir dos saldos de toda a população
 * inicial (eliminados com saldo zero incluídos). Independe da ordem de entrada e do DOM.
 * Faixas vazias são omitidas. As somas em centavos fecham exatamente com o total.
 */
export function calcularConcentracao(saldos: readonly Centavos[]): Faixa[] {
  const n = saldos.length
  if (n === 0) return []
  const ordenados = [...saldos].sort((a, b) => b - a)
  const total = ordenados.reduce((s, v) => s + v, 0)
  const cortes = cortesDasFaixas(n)
  const faixas: Faixa[] = []
  let inicio = 0 // índice base 0

  MODELOS.forEach((m, i) => {
    const fim = i === 3 ? n : cortes[i]! // a última faixa usa os ⌊N/2⌋ de menor saldo
    const comeco = i === 3 ? n - Math.floor(n / 2) : inicio
    if (fim > comeco) {
      const centavos = ordenados.slice(comeco, fim).reduce((s, v) => s + v, 0)
      faixas.push({
        faixa: m.faixa,
        rotulo: rotuloDe(m, n, comeco + 1, fim),
        de: comeco + 1,
        ate: fim,
        pessoas: fim - comeco,
        centavos,
        fracao: total === 0 ? 0 : centavos / total,
      })
    }
    inicio = Math.max(inicio, fim)
  })
  return faixas
}
