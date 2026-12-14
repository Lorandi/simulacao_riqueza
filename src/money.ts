// Dinheiro sempre em centavos inteiros.
export type Centavos = number

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const brlInteiro = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
export const inteiro = new Intl.NumberFormat('pt-BR')

export const reaisParaCentavos = (reais: number): Centavos => Math.round(reais * 100)
export const formatarCentavos = (c: Centavos): string => brl.format(c / 100)
export const formatarReais = (reais: number): string => brlInteiro.format(reais)
