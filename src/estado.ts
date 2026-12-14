import { validar, type Parametro } from './config.ts'
import { dividirEntrePessoas, SALDO_INDIVIDUAL } from './distribuicao.ts'
import { inteiro, reaisParaCentavos, type Centavos } from './money.ts'

export const LIMITES = {
  participantes: { min: 2, max: 1000 },
  saldoInicial: { min: 1, max: 100000 },
} as const

/** Letra do grupo de origem: A, B, C... */
export type Grupo = string

/** Máximo de grupos (uma letra de A a Z cada). */
export const MAX_GRUPOS = 26

/** Letra do grupo na posição `indice` (0 = A). */
export const letraDoGrupo = (indice: number): Grupo => String.fromCharCode(65 + indice)

export interface Participante {
  id: number
  saldo: Centavos
  /** Grupo de origem, fixo durante a simulação. */
  grupo?: Grupo
}

export interface EstadoInicial {
  participantes: Participante[]
  total: Centavos
  restantes: number
  eliminados: number
  rodadas: number
}

const formatarNumero: Parametro['formatar'] = (v) => String(v)

/** Mensagem de erro para a quantidade de participantes ('' se válida). */
export const validarParticipantes = (texto: string): string => validar(texto, { ...LIMITES.participantes, formatar: formatarNumero })

/** Mensagem de erro para o saldo inicial em reais ('' se válido). */
export const validarSaldoInicial = (texto: string): string => validar(texto, { ...LIMITES.saldoInicial, formatar: formatarNumero })

/** Cria o estado inicial: todos com o mesmo saldo, ids 1..N, contadores zerados. Independente do DOM. */
export function criarEstadoInicial(config: { participantes: number; saldoInicial: number }): EstadoInicial {
  const { participantes: n, saldoInicial } = config
  if (validarParticipantes(String(n))) throw new RangeError(`Participantes fora do intervalo: ${n}`)
  if (validarSaldoInicial(String(saldoInicial))) throw new RangeError(`Saldo inicial fora do intervalo: ${saldoInicial}`)

  const saldo = reaisParaCentavos(saldoInicial)
  return {
    participantes: Array.from({ length: n }, (_, i) => ({ id: i + 1, saldo })),
    total: saldo * n,
    restantes: n,
    eliminados: 0,
    rodadas: 0,
  }
}

export const LIMITES_GRUPO = {
  pessoas: { min: 1, max: 1000 },
  saldoInicial: { min: 1, max: 100000 },
  /** Total de participantes somando todos os grupos. */
  soma: { min: 2, max: 1000 },
} as const

export interface ConfigGrupo {
  pessoas: number // 1 a 1.000
  /** Saldo inicial por pessoa, em reais. Inteiro de 1 a 100.000; com `riquezaCentavos`, é só a média do grupo. */
  saldoInicial: number
  /** Riqueza exata do grupo, em centavos, dividida da forma mais uniforme entre as pessoas (configuração por percentuais). */
  riquezaCentavos?: Centavos
  /** Percentuais escolhidos, em centésimos de ponto percentual (1% = 100); só para exibição no relatório. */
  pctPessoas?: number
  pctRiqueza?: number
}

/** Riqueza inicial do grupo, em centavos. */
export const riquezaDoGrupo = (g: ConfigGrupo): Centavos => g.riquezaCentavos ?? g.pessoas * reaisParaCentavos(g.saldoInicial)

/** Aviso quando o total de participantes sai de 2 a 1.000 ('' se válido). */
export function validarTotalDeParticipantes(total: number): string {
  if (total > LIMITES_GRUPO.soma.max) return `O total é de ${inteiro.format(total)} participantes, acima do máximo de 1.000.`
  if (total < LIMITES_GRUPO.soma.min) return `O total é de ${inteiro.format(total)} ${total === 1 ? 'participante' : 'participantes'}; o mínimo é 2.`
  return ''
}

/** Aviso quando a soma de dois grupos sai de 2 a 1.000 ('' se válida). */
export const validarSomaDosGrupos = (pessoasA: number, pessoasB: number): string => validarTotalDeParticipantes(pessoasA + pessoasB)

function exigirGrupo(nome: Grupo, g: ConfigGrupo): void {
  const msgPessoas = validar(String(g.pessoas), { ...LIMITES_GRUPO.pessoas, formatar: formatarNumero })
  if (msgPessoas) throw new RangeError(`Grupo ${nome}, pessoas: ${msgPessoas}`)
  if (g.riquezaCentavos !== undefined) {
    // Riqueza exata em centavos: cada saldo individual calculado deve ficar entre R$ 1 e R$ 100.000.
    const { base, extra } = dividirEntrePessoas(g.riquezaCentavos, g.pessoas)
    if (!Number.isInteger(g.riquezaCentavos) || base < SALDO_INDIVIDUAL.min || base + (extra > 0 ? 1 : 0) > SALDO_INDIVIDUAL.max) {
      throw new RangeError(`Grupo ${nome}, saldo individual fora de R$ 1 a R$ 100.000`)
    }
    return
  }
  const msgSaldo = validar(String(g.saldoInicial), { ...LIMITES_GRUPO.saldoInicial, formatar: formatarNumero })
  if (msgSaldo) throw new RangeError(`Grupo ${nome}, saldo inicial: ${msgSaldo}`)
}

/**
 * Cria o estado inicial com um ou mais grupos (até MAX_GRUPOS). IDs únicos e sequenciais: o Grupo A recebe 1..a,
 * o B recebe a+1..a+b e assim por diante. Cada participante mantém o grupo de origem. A lista já nasce ordenada
 * pelo saldo (maior primeiro); empates mantêm a ordem de identificador. Independente do DOM.
 */
export function criarEstadoDosGrupos(grupos: readonly ConfigGrupo[]): EstadoInicial {
  if (grupos.length < 1 || grupos.length > MAX_GRUPOS) throw new RangeError(`Número de grupos fora do intervalo de 1 a ${MAX_GRUPOS}: ${grupos.length}`)
  grupos.forEach((g, i) => exigirGrupo(letraDoGrupo(i), g))
  const erroTotal = validarTotalDeParticipantes(grupos.reduce((s, g) => s + g.pessoas, 0))
  if (erroTotal) throw new RangeError(erroTotal)

  let proximoId = 1
  let total = 0
  const participantes: Participante[] = grupos
    .flatMap((g, i) => {
      // Centavos do grupo distribuídos de forma uniforme: `extra` primeiras pessoas ganham 1 centavo a mais.
      const { base, extra } = dividirEntrePessoas(riquezaDoGrupo(g), g.pessoas)
      total += riquezaDoGrupo(g)
      return Array.from({ length: g.pessoas }, (_, j): Participante => ({ id: proximoId++, saldo: base + (j < extra ? 1 : 0), grupo: letraDoGrupo(i) }))
    })
    .sort((x, y) => y.saldo - x.saldo) // sort estável

  return { participantes, total, restantes: participantes.length, eliminados: 0, rodadas: 0 }
}

/** Atalho para dois grupos (A e B). */
export const criarEstadoPorGrupos = (a: ConfigGrupo, b: ConfigGrupo): EstadoInicial => criarEstadoDosGrupos([a, b])
