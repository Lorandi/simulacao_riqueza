import type { CampoCompartilhado, CartaoForm, FormularioConfig } from './config.ts'
import { calcularDistribuicao, lerPercentual, type Distribuicao, type EntradaGrupo } from './distribuicao.ts'
import { criarEstadoDosGrupos, MAX_GRUPOS, type ConfigGrupo, type EstadoInicial } from './estado.ts'

/** Limites dos dois campos do topo da configuração. */
export const LIMITES_TOTAL_PESSOAS = { min: 2, max: 1000, padrao: 100 } as const
export const LIMITES_SALDO_MEDIO = { min: 1, max: 100000, padrao: 100 } as const

/** Cartão do grupo inicial: recebe 100% das pessoas e da riqueza, sem campos editáveis. */
export const cartaoInicial = (): CartaoForm => ({ pctPessoas: '', pctRiqueza: '' })

/**
 * Adiciona um grupo ao fim. Os percentuais do antigo último grupo passam a ser editáveis e começam em branco;
 * os já digitados nos demais cartões são preservados. O novo último cartão só mostra o que falta para 100%.
 */
export function adicionarGrupo(cartoes: readonly CartaoForm[]): CartaoForm[] {
  if (cartoes.length >= MAX_GRUPOS) return cartoes.map((c) => ({ ...c }))
  return [...cartoes.map((c) => ({ ...c })), cartaoInicial()]
}

/** Remove o grupo `indice`, preservando os percentuais digitados nos demais; só enquanto houver pelo menos dois. */
export function removerGrupo(cartoes: readonly CartaoForm[], indice: number): CartaoForm[] {
  const copia = cartoes.map((c) => ({ ...c }))
  if (copia.length < 2 || indice < 0 || indice >= copia.length) return copia
  copia.splice(indice, 1)
  if (indice === copia.length) copia[copia.length - 1] = cartaoInicial() // o novo último só mostra o que falta
  return copia
}

export interface Invalidos {
  /** Campos compartilhados com valor inválido (os de topo, as regras e as execuções). */
  compartilhados: ReadonlySet<CampoCompartilhado>
}

export interface AvaliacaoFormulario {
  podeIniciar: boolean
  /** Rodar experimento: o mesmo que Iniciar mais o número de execuções válido. */
  podeExperimentar: boolean
  /** Pessoas, riqueza e saldo médio calculados para cada cartão. */
  distribuicao: Distribuicao
  /** Riqueza inicial total em reais (total de pessoas × saldo médio). */
  riquezaTotal: number
  /** Cartões com percentual digitado inválido ou em branco (exceto o último, que é calculado). */
  cartoesComPercentualInvalido: number[]
}

/** Percentuais digitados (em centésimos); null = em branco ou inválido. */
export const entradasDosCartoes = (cartoes: readonly CartaoForm[]): EntradaGrupo[] =>
  cartoes.map((c) => ({ pctPessoas: lerPercentual(c.pctPessoas), pctRiqueza: lerPercentual(c.pctRiqueza) }))

/** Distribuição calculada a partir do formulário. */
export const distribuicaoDoFormulario = (f: FormularioConfig): Distribuicao =>
  calcularDistribuicao(f.totalPessoas, f.saldoMedio, entradasDosCartoes(f.cartoes))

/** Decide se Iniciar e Rodar experimento podem ficar ativos. */
export function avaliarFormulario(f: FormularioConfig, invalidos: Invalidos): AvaliacaoFormulario {
  const distribuicao = distribuicaoDoFormulario(f)
  // Só o número de execuções concerne apenas ao experimento. O limite de rodadas vale para as duas ações, mas só quando está selecionado.
  const camposValidos = [...invalidos.compartilhados].every((c) => c === 'execucoes' || (c === 'limiteRodadas' && f.encerramento !== 'limite'))
  const podeIniciar = camposValidos && distribuicao.valida
  const entradas = entradasDosCartoes(f.cartoes)
  return {
    podeIniciar,
    podeExperimentar:
      podeIniciar && !invalidos.compartilhados.has('execucoes'),
    distribuicao,
    riquezaTotal: f.totalPessoas * f.saldoMedio,
    cartoesComPercentualInvalido: entradas.flatMap((e, i) => (i < entradas.length - 1 && (e.pctPessoas === null || e.pctRiqueza === null) ? [i] : [])),
  }
}

/** Grupos para o motor e o relatório: pessoas efetivas, riqueza exata e percentuais escolhidos. */
export const gruposParaMotor = (d: Distribuicao): ConfigGrupo[] =>
  d.grupos.map((g) => ({
    pessoas: g.pessoas,
    saldoInicial: g.riquezaCentavos / g.pessoas / 100,
    riquezaCentavos: g.riquezaCentavos,
    pctPessoas: g.pctPessoas,
    pctRiqueza: g.pctRiqueza,
  }))

/** Estado da rodada zero com a distribuição calculada do formulário (a mesma para Iniciar e para o experimento). */
export const criarEstadoDaConfiguracao = (f: FormularioConfig): EstadoInicial =>
  criarEstadoDosGrupos(gruposParaMotor(distribuicaoDoFormulario(f)))
