export interface Parametro {
  id: string
  rotulo: string
  min: number
  max: number
  padrao: number
  prefixo?: string
  sufixo?: string
  formatar: (valor: number) => string
}

import type { BaseTransferencia } from './rodada.ts'

/** Texto digitado nos percentuais de um cartão de grupo (o último cartão não usa os seus: mostra o que falta). */
export interface CartaoForm {
  pctPessoas: string
  pctRiqueza: string
}

/** Campos com slider e campo numérico sincronizados. */
export type CampoSlider = 'transferencia' | 'saldoCorte' | 'execucoes'

/** Campos numéricos compartilhados (os dois primeiros ficam no topo da configuração, sem slider). */
export type CampoCompartilhado = CampoSlider | 'totalPessoas' | 'saldoMedio' | 'limiteRodadas'

/** Últimos valores válidos do formulário. */
export interface FormularioConfig {
  /** Total de pessoas, de 2 a 1.000. */
  totalPessoas: number
  /** Saldo inicial médio por pessoa, em reais inteiros, de R$ 1 a R$ 100.000. */
  saldoMedio: number
  cartoes: CartaoForm[]
  transferencia: number // percentual inteiro
  baseTransferencia: BaseTransferencia
  saldoCorte: number // reais inteiros
  execucoes: number // experimento: 1 a 1.000
  /** Quando encerrar cada execução do experimento. */
  encerramento: 'vencedor' | 'limite'
  /** Máximo de rodadas por execução (inteiro positivo), usado com encerramento "limite". */
  limiteRodadas: number
}

/** Retorna a mensagem de erro ou '' se o texto for um inteiro válido no intervalo. */
export function validar(texto: string, p: Pick<Parametro, 'min' | 'max' | 'formatar'>): string {
  const t = texto.trim()
  if (t === '') return 'Digite um número.'
  if (!/^-?\d+$/.test(t)) return 'Use apenas números inteiros.'
  const valor = Number(t)
  if (valor > p.max) return `O máximo é ${p.formatar(p.max)}.`
  if (valor < p.min) return `O mínimo é ${p.formatar(p.min)}.`
  return ''
}

/** Valida o "Máximo de rodadas por execução": só aceita um inteiro positivo ('' se válido). */
export function validarLimiteRodadas(texto: string): string {
  const t = texto.trim()
  if (t === '') return 'Digite um número.'
  if (!/^-?\d+$/.test(t)) return 'Use um número inteiro positivo.'
  const n = Number(t)
  if (n < 1) return 'O mínimo é 1.'
  if (!Number.isSafeInteger(n)) return 'O número é grande demais.'
  return ''
}
