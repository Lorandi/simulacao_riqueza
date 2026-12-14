import type { Centavos } from './money.ts'

/** Percentuais são guardados em centésimos de ponto percentual: 1% = 100 e 100% = 10.000. */
export const CENTESIMOS = 10000

/** Limites do saldo individual calculado, em centavos (R$ 1 a R$ 100.000). */
export const SALDO_INDIVIDUAL = { min: 100, max: 10_000_000 } as const

/**
 * Converte o texto de um percentual (0 a 100, até duas casas decimais) em centésimos de ponto percentual.
 * Devolve null para texto vazio, inválido, negativo, com mais de duas casas ou acima de 100.
 */
export function lerPercentual(texto: string): number | null {
  const t = texto.trim().replace(',', '.')
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(t)
  if (!m) return null
  const v = Number(m[1]) * 100 + Number(((m[2] ?? '') + '00').slice(0, 2))
  return v > CENTESIMOS ? null : v
}

/** Mensagem de erro para o texto de um percentual ('' se válido). */
export function validarPercentual(texto: string): string {
  const t = texto.trim().replace(',', '.')
  if (t === '') return 'Digite um percentual.'
  if (/^-/.test(t)) return 'O mínimo é 0%.'
  if (/^\d+(\.\d*)?$/.test(t) && /\.\d{3,}/.test(t)) return 'Use no máximo duas casas decimais.'
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return 'Digite um número, com até duas casas decimais.'
  return lerPercentual(t) === null ? 'O máximo é 100%.' : ''
}

/** Formata centésimos de ponto percentual: 1050 → "10,5". */
export const formatarCentesimos = (c: number): string =>
  new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(c / 100)

/**
 * Reparte `total` (inteiro) segundo pesos em centésimos que somam 10.000: piso de cada cota e as unidades que faltam
 * para os maiores restos, com a ordem dos grupos como desempate. Só aritmética inteira.
 */
export function repartir(total: number, pesos: readonly number[]): number[] {
  const cotas = pesos.map((p) => total * p)
  const partes = cotas.map((c) => Math.floor(c / CENTESIMOS))
  const restos = cotas.map((c) => c % CENTESIMOS)
  let faltam = total - partes.reduce((s, v) => s + v, 0)
  const ordem = pesos.map((_, i) => i).sort((a, b) => restos[b]! - restos[a]! || a - b)
  for (let k = 0; faltam > 0 && ordem.length > 0; k = (k + 1) % ordem.length, faltam--) partes[ordem[k]!]!++
  return partes
}

/** Divide `riqueza` entre `pessoas` da forma mais uniforme: todos recebem `base` e `extra` pessoas, 1 centavo a mais. */
export function dividirEntrePessoas(riqueza: Centavos, pessoas: number): { base: Centavos; extra: number } {
  return { base: Math.floor(riqueza / pessoas), extra: riqueza % pessoas }
}

/** Percentuais digitados em um cartão (centésimos); null = em branco ou inválido. */
export interface EntradaGrupo {
  pctPessoas: number | null
  pctRiqueza: number | null
}

export interface GrupoCalculado {
  indice: number
  /** Percentuais efetivos (no último cartão, o que falta para 100%). */
  pctPessoas: number
  pctRiqueza: number
  pessoas: number
  riquezaCentavos: Centavos
  saldoBase: Centavos
  /** Quantas pessoas recebem 1 centavo a mais. */
  extra: number
  /** Motivos que impedem o uso do grupo; vazio quando válido. */
  erros: string[]
}

export interface Distribuicao {
  totalPessoas: number
  saldoMedio: number
  riquezaTotalCentavos: Centavos
  grupos: GrupoCalculado[]
  /** Verdadeiro quando todos os grupos podem ser usados na simulação. */
  valida: boolean
}

/**
 * Transforma percentuais em pessoas inteiras e riqueza em centavos, fechando exatamente os totais.
 * `entradas` traz um item por cartão; os percentuais do último são ignorados e valem o que falta para 100%.
 */
export function calcularDistribuicao(totalPessoas: number, saldoMedio: number, entradas: readonly EntradaGrupo[]): Distribuicao {
  const riquezaTotalCentavos = totalPessoas * saldoMedio * 100
  const n = entradas.length
  const ultimo = n - 1
  const soma = (campo: 'pctPessoas' | 'pctRiqueza') => entradas.slice(0, ultimo).reduce((s, e) => s + (e[campo] ?? 0), 0)
  const restoPessoas = n === 1 ? CENTESIMOS : CENTESIMOS - soma('pctPessoas')
  const restoRiqueza = n === 1 ? CENTESIMOS : CENTESIMOS - soma('pctRiqueza')
  const pctPessoas = entradas.map((e, i) => (i === ultimo ? restoPessoas : e.pctPessoas ?? 0))
  const pctRiqueza = entradas.map((e, i) => (i === ultimo ? restoRiqueza : e.pctRiqueza ?? 0))

  const erros: string[][] = entradas.map(() => [])
  entradas.forEach((e, i) => {
    if (i !== ultimo && (e.pctPessoas === null || e.pctRiqueza === null)) erros[i]!.push('Preencha os dois percentuais.')
  })
  if (restoPessoas < 0) erros[ultimo]!.push('A soma dos percentuais de pessoas passa de 100%.')
  if (restoRiqueza < 0) erros[ultimo]!.push('A soma dos percentuais de riqueza passa de 100%.')

  const calculavel = restoPessoas >= 0 && restoRiqueza >= 0
  const pessoas = calculavel ? repartir(totalPessoas, pctPessoas) : pctPessoas.map(() => 0)
  const riqueza = calculavel ? repartir(riquezaTotalCentavos, pctRiqueza) : pctRiqueza.map(() => 0)

  const grupos = entradas.map((_, i): GrupoCalculado => {
    const { base, extra } = pessoas[i]! > 0 ? dividirEntrePessoas(riqueza[i]!, pessoas[i]!) : { base: 0, extra: 0 }
    // Cartão em branco já recebe "Preencha os dois percentuais"; os demais avisos esperam o preenchimento.
    const preenchido = i === ultimo || (entradas[i]!.pctPessoas !== null && entradas[i]!.pctRiqueza !== null)
    if (calculavel && preenchido && pessoas[i] === 0) erros[i]!.push('Este grupo ficaria sem pessoas.')
    if (calculavel && preenchido && pessoas[i]! > 0 && (base < SALDO_INDIVIDUAL.min || base + (extra > 0 ? 1 : 0) > SALDO_INDIVIDUAL.max)) {
      erros[i]!.push('O saldo individual calculado fica fora de R$ 1 a R$ 100.000.')
    }
    return {
      indice: i, pctPessoas: pctPessoas[i]!, pctRiqueza: pctRiqueza[i]!, pessoas: pessoas[i]!,
      riquezaCentavos: riqueza[i]!, saldoBase: base, extra, erros: erros[i]!,
    }
  })
  return { totalPessoas, saldoMedio, riquezaTotalCentavos, grupos, valida: grupos.every((g) => g.erros.length === 0) }
}
