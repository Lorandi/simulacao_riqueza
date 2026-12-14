import { criarEstadoDosGrupos, letraDoGrupo, riquezaDoGrupo, type ConfigGrupo } from './estado.ts'
import { criarAgregadorLideranca, lideranciaVazia, type Lideranca } from './lideranca.ts'
import { criarRastreador, mediana, medirEstado, montarQuadroRetratos, type QuadroRetratos, type Retrato } from './retratos.ts'
import { formatarCentavos, inteiro } from './money.ts'
import type { Participante } from './estado.ts'
import { jogarRodada, ROTULOS_BASE_TRANSFERENCIA, vencedorDe, type Aleatorio, type EstadoSimulacao, type RegrasRodada } from './rodada.ts'

export const LIMITES_EXECUCOES = { min: 1, max: 1000, padrao: 100 } as const

export interface ConfigExperimento {
  /** Todos os grupos, na ordem dos cartões (A, B, C...). */
  grupos: ConfigGrupo[]
  regras: RegrasRodada
  execucoes: number
  /** Máximo de rodadas por execução; null ou ausente = até restar um vencedor. */
  limiteRodadas?: number | null
}

export interface ResultadoGrupo {
  /** Letra do grupo (A, B, C...). */
  grupo: string
  pessoas: number
  /** Parcela das pessoas do cenário no grupo (0 a 1). */
  pctPessoas: number
  /** Riqueza inicial do grupo e saldo médio por pessoa, em centavos. */
  riquezaCentavos: number
  saldoMedioCentavos: number
  /** Saldo inicial por pessoa, em reais. */
  saldoInicial: number
  /** Parcela do dinheiro no início, de 0 a 1. */
  parcelaInicial: number
  vitorias: number
  /** Vitórias / execuções concluídas (0 a 1); null sem execuções concluídas. */
  taxa: number | null
  /** Taxa − parcela inicial, em pontos percentuais; null sem execuções concluídas. */
  diferencaPP: number | null
}

export interface Relatorio {
  solicitadas: number
  /** Execuções terminadas (com vencedor, dos dois tipos): base das taxas de vitória e da mediana de rodadas. */
  concluidas: number
  /** Execuções processadas (todas terminam com vencedor: por eliminação ou, no limite de rodadas, por maior saldo). */
  processadas: number
  /** Execuções que terminaram com uma única pessoa com saldo (vitória por eliminação). */
  porEliminacao: number
  /** Execuções que atingiram o limite de rodadas e foram decididas pelo maior saldo (empates sorteados). */
  porMaiorSaldo: number
  /** Limite de rodadas por execução usado, ou null ("Sem limite"). */
  limiteRodadas: number | null
  /** Verdadeiro quando o experimento foi interrompido antes de processar todas as execuções. */
  parcial: boolean
  /** Um resultado por grupo, na ordem dos cartões (inclusive quem teve zero vitórias). */
  resultados: ResultadoGrupo[]
  /** Mediana de rodadas das execuções concluídas; null sem execuções concluídas. */
  medianaRodadas: number | null
  /** Configuração capturada ao iniciar o experimento (cópia independente do formulário). */
  cenario: ConfigExperimento
  /** Quatro retratos: início, 50%, 25% e 10% da população inicial. */
  retratos: QuadroRetratos
  /** Rodadas na liderança, somadas de todas as execuções (inclui as rodadas já jogadas da execução em andamento). */
  lideranca: Lideranca
}

export { mediana }

/**
 * Vencedor de uma execução que atingiu o limite de rodadas com mais de uma pessoa com saldo: o maior saldo.
 * Se várias pessoas empatam no maior saldo, sorteia uma delas com chances iguais (uma vitória por execução).
 */
export function vencedorPorMaiorSaldo(estado: EstadoSimulacao, aleatorio: Aleatorio): Participante {
  const maximo = Math.max(...estado.participantes.map((p) => p.saldo))
  const empatadas = estado.participantes.filter((p) => p.saldo === maximo)
  return empatadas[Math.min(empatadas.length - 1, Math.floor(aleatorio() * empatadas.length))]!
}

/** Monta o relatório só com as execuções concluídas (as incompletas nunca chegam aqui). */
export function montarRelatorio(
  config: ConfigExperimento,
  vitorias: Record<string, number>,
  rodadasPorExecucao: readonly number[],
  retratosPorExecucao: readonly (readonly (Retrato | null)[])[] = [],
  lideranca: Lideranca = lideranciaVazia(config.grupos.map((_, i) => letraDoGrupo(i))),
  porMaiorSaldo = 0,
  retratosFim: readonly Retrato[] = [],
): Relatorio {
  const concluidas = rodadasPorExecucao.length
  const processadas = concluidas
  const total = config.grupos.reduce((s, g) => s + riquezaDoGrupo(g), 0)
  const totalPessoas = config.grupos.reduce((s, g) => s + g.pessoas, 0)
  const resultados = config.grupos.map((g, i): ResultadoGrupo => {
    const letra = letraDoGrupo(i)
    const v = vitorias[letra] ?? 0
    const parcelaInicial = riquezaDoGrupo(g) / total
    const taxa = concluidas === 0 ? null : v / concluidas
    return {
      grupo: letra, pessoas: g.pessoas, pctPessoas: g.pessoas / totalPessoas, riquezaCentavos: riquezaDoGrupo(g),
      saldoMedioCentavos: Math.round(riquezaDoGrupo(g) / g.pessoas), saldoInicial: g.saldoInicial, parcelaInicial, vitorias: v, taxa,
      diferencaPP: taxa === null ? null : (taxa - parcelaInicial) * 100,
    }
  })
  return {
    cenario: structuredClone(config),
    retratos: montarQuadroRetratos(criarEstadoDosGrupos(config.grupos), retratosPorExecucao, retratosFim),
    lideranca,
    solicitadas: config.execucoes,
    concluidas,
    processadas,
    porEliminacao: concluidas - porMaiorSaldo,
    porMaiorSaldo,
    limiteRodadas: config.limiteRodadas ?? null,
    parcial: processadas < config.execucoes,
    resultados,
    medianaRodadas: mediana(rodadasPorExecucao),
  }
}

const dois = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 })
const pontos = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2, signDisplay: 'exceptZero' })

/** Percentual a partir de uma fração; "—" quando não há valor. */
export const formatarPercentual = (fracao: number | null): string => (fracao === null ? '—' : `${dois.format(fracao * 100)}%`)
/** Diferença em pontos percentuais com sinal; "—" quando não há valor. */
export const formatarDiferenca = (pp: number | null): string => (pp === null ? '—' : `${pontos.format(pp).replace('-', '−')} p.p.`)
export interface IndicadorCenario {
  rotulo: string
  valor: string
}

/**
 * Os indicadores do "Cenário geral", na ordem de exibição. Os parâmetros vêm do cenário capturado no relatório;
 * a contagem de execuções e a mediana de rodadas, do próprio relatório (com zero concluídas: "0 de N" e "—").
 */
export function indicadoresDoCenario(r: Relatorio): IndicadorCenario[] {
  const c = r.cenario
  const participantes = c.grupos.reduce((s, g) => s + g.pessoas, 0)
  const riqueza = c.grupos.reduce((s, g) => s + riquezaDoGrupo(g), 0)
  return [
    { rotulo: 'Participantes', valor: inteiro.format(participantes) },
    { rotulo: 'Riqueza inicial total', valor: formatarCentavos(riqueza) },
    { rotulo: 'Transferência', valor: `${c.regras.transferencia}%` },
    { rotulo: 'Base da transferência', valor: ROTULOS_BASE_TRANSFERENCIA[c.regras.baseTransferencia ?? 'menor'] },
    { rotulo: 'Saldo de corte', valor: formatarCentavos(c.regras.saldoCorte * 100) },
    { rotulo: 'Limite de rodadas', valor: r.limiteRodadas === null ? 'Sem limite' : inteiro.format(r.limiteRodadas) },
    { rotulo: 'Execuções processadas', valor: `${inteiro.format(r.processadas)} de ${inteiro.format(r.solicitadas)}` },
    { rotulo: 'Vitória por eliminação', valor: inteiro.format(r.porEliminacao) },
    { rotulo: 'Vitória por maior saldo no limite', valor: inteiro.format(r.porMaiorSaldo) },
    { rotulo: 'Rodadas (mediana)', valor: formatarMediana(r.medianaRodadas) },
  ]
}

export const formatarMediana = (m: number | null): string => (m === null ? '—' : dois.format(m))

/** Célula da tabela "Vitórias por pessoa": grupo da linha ÷ grupo da coluna. */
export interface CelulaComparacao {
  linha: string
  coluna: string
  /** Multiplicador sem arredondar; null quando não há comparação ("—"). */
  valor: number | null
  /** Texto exibido: "43,75×", "0×", "1×" ou "—". */
  texto: string
  tooltip: string
  /** Multiplicador acima de 1× (já com a exibição de duas casas): recebe o destaque verde. */
  destaque: boolean
  diagonal: boolean
}

export interface Comparacao {
  /** Letras dos grupos, na ordem do cenário capturado (linhas e colunas). */
  grupos: string[]
  celulas: CelulaComparacao[][]
}

const multiplicador = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 })
const formatarMultiplicador = (v: number): string => `${multiplicador.format(v)}×`

/**
 * Compara a taxa de vitória por pessoa entre os grupos. Taxa por pessoa = vitórias ÷ (execuções concluídas × pessoas
 * no grupo); cada célula divide a taxa do grupo da linha pela do grupo da coluna, sem arredondar no cálculo (o fator
 * de execuções concluídas se cancela, então a conta usa vitórias ÷ pessoas). Só aparece com dois ou mais grupos.
 */
export function compararVitorias(r: Relatorio): Comparacao | null {
  if (r.resultados.length < 2) return null
  const grupos = r.resultados.map((g) => g.grupo)
  const celulas = r.resultados.map((linha) =>
    r.resultados.map((coluna): CelulaComparacao => {
      const base = { linha: linha.grupo, coluna: coluna.grupo, diagonal: linha.grupo === coluna.grupo, destaque: false }
      const semDados = (tooltip: string): CelulaComparacao => ({ ...base, valor: null, texto: '—', tooltip })
      if (r.concluidas === 0) return semDados('Nenhuma execução terminou com vencedor, então ainda não há taxa de vitória por pessoa para comparar.')
      if (coluna.vitorias === 0) return semDados(`A taxa de referência é zero: o Grupo ${coluna.grupo} não teve vitórias.`)
      if (base.diagonal) return { ...base, valor: 1, texto: '1×', tooltip: `Grupo ${linha.grupo} comparado consigo mesmo` }
      // (vitórias_i ÷ pessoas_i) ÷ (vitórias_j ÷ pessoas_j), em uma divisão só para não acumular arredondamento
      const num = linha.vitorias * coluna.pessoas
      const den = coluna.vitorias * linha.pessoas
      const valor = num / den
      // Arredondamento para centésimos, metade para cima, só com inteiros (1,005 → 1,01), usado no texto e no destaque.
      const centesimos = Math.floor((200 * num + den) / (2 * den))
      const minusculo = valor > 0 && centesimos === 0 // positivo, mas arredonda para zero: "0×" fica só para zero vitórias
      const texto = valor === 0 ? '0×' : minusculo ? '<0,01×' : formatarMultiplicador(centesimos / 100)
      const quanto = minusculo ? 'menos de 0,01×' : texto
      return {
        ...base, valor, texto,
        tooltip: `Grupo ${linha.grupo} teve ${quanto} a taxa de vitória por pessoa do Grupo ${coluna.grupo}.`,
        destaque: centesimos > 100,
      }
    }),
  )
  return { grupos, celulas }
}

export interface OpcoesExperimento {
  config: ConfigExperimento
  aleatorio: Aleatorio
  /** Ao fim de cada lote: execuções concluídas, solicitadas, a execução em andamento (a partir de 1) e sua rodada. */
  aoProgresso: (concluidas: number, solicitadas: number, execucaoAtual: number, rodadaAtual: number, lideranca: Lideranca) => void
  /** Chamado uma vez: ao concluir todas as execuções ou ao interromper com parar(). Não é chamado em cancelar(). */
  aoTerminar: (relatorio: Relatorio) => void
  /** Tempo máximo de cada lote, em ms (sempre executa ao menos uma rodada). */
  orcamentoMs?: number
  /** Limite opcional de rodadas por lote. */
  rodadasPorLote?: number
  agora?: () => number
  agendar?: (tarefa: () => void) => () => void
}

export interface Experimento {
  readonly ativo: boolean
  readonly concluidas: number
  /** Execuções processadas (terminadas com vencedor, por eliminação ou por maior saldo no limite). */
  readonly processadas: number
  /** Encerra com um relatório parcial, usando só as execuções concluídas. */
  parar(): void
  /** Descarta o trabalho pendente sem relatório. */
  cancelar(): void
}

/**
 * Repete a simulação do modo Dois grupos. Cada execução começa na rodada zero, com os mesmos saldos e
 * regras (reutiliza criarEstadoPorGrupos e jogarRodada). Trabalha em lotes curtos, devolvendo o controle
 * ao navegador entre eles; a execução em andamento atravessa vários lotes e só conta quando termina.
 */
export function iniciarExperimento(opcoes: OpcoesExperimento): Experimento {
  // Cópia profunda: edições posteriores no objeto recebido não afetam a execução nem o relatório.
  const config: ConfigExperimento = structuredClone(opcoes.config)
  const {
    aleatorio, aoProgresso, aoTerminar,
    orcamentoMs = 12,
    rodadasPorLote = Infinity,
    agora = () => performance.now(),
    agendar = (tarefa) => {
      const id = setTimeout(tarefa, 0)
      return () => clearTimeout(id)
    },
  } = opcoes

  if (!Number.isInteger(config.execucoes) || config.execucoes < LIMITES_EXECUCOES.min || config.execucoes > LIMITES_EXECUCOES.max) {
    throw new RangeError(`Execuções fora do intervalo de ${LIMITES_EXECUCOES.min} a ${LIMITES_EXECUCOES.max}: ${config.execucoes}`)
  }
  const limite = config.limiteRodadas ?? null
  if (limite !== null && (!Number.isInteger(limite) || limite < 1)) throw new RangeError(`O limite de rodadas deve ser um inteiro positivo: ${limite}`)
  const vitorias: Record<string, number> = Object.fromEntries(config.grupos.map((_, i) => [letraDoGrupo(i), 0]))
  const rodadasPorExecucao: number[] = []
  const retratosConcluidos: (Retrato | null)[][] = [] // por execução terminada; null = marco que ela não alcançou
  const retratosFim: Retrato[] = [] // estado final de cada execução encerrada no limite com várias pessoas com saldo
  let porMaiorSaldo = 0
  let processadas = 0
  const novaExecucao = (): EstadoSimulacao => criarEstadoDosGrupos(config.grupos)
  const lider = criarAgregadorLideranca(config.grupos.map((_, i) => letraDoGrupo(i)))
  let atual = novaExecucao()
  let rastreador = criarRastreador(atual.participantes.length)
  let ativo = true
  let cancelarAgendamento: (() => void) | undefined

  const encerrar = () => {
    ativo = false
    cancelarAgendamento?.()
    cancelarAgendamento = undefined
  }
  const relatorio = () => montarRelatorio(config, vitorias, rodadasPorExecucao, retratosConcluidos, lider.copia(), porMaiorSaldo, retratosFim)

  function lote() {
    cancelarAgendamento = undefined
    if (!ativo) return
    const inicio = agora()
    let feitas = 0
    while (processadas < config.execucoes && feitas < rodadasPorLote && (feitas === 0 || agora() - inicio < orcamentoMs)) {
      atual = jogarRodada(atual, config.regras, aleatorio)
      lider.observar(atual.participantes) // ao fim de cada rodada: um ponto de liderança (a rodada 0 fica de fora)
      feitas++
      rastreador.aposRodada(atual)
      // Primeiro vê se restou uma só pessoa (mesmo na rodada do limite: vitória por eliminação); só depois aplica o limite.
      const unica = vencedorDe(atual)
      let terminou = false
      if (unica || (limite !== null && atual.rodadas >= limite)) {
        // No limite, com mais de uma pessoa com saldo, vence o maior saldo (empate: sorteio com chances iguais).
        const vencedor = unica ?? vencedorPorMaiorSaldo(atual, aleatorio)
        if (!unica) {
          porMaiorSaldo++
          retratosFim.push(medirEstado(atual)) // uma vez por execução elegível, a partir do estado final
        }
        vitorias[vencedor.grupo!] = (vitorias[vencedor.grupo!] ?? 0) + 1
        rodadasPorExecucao.push(atual.rodadas)
        retratosConcluidos.push([...rastreador.retratos]) // só os marcos que a execução alcançou
        processadas++
        terminou = true
      }
      if (terminou && processadas < config.execucoes) {
        atual = novaExecucao()
        rastreador = criarRastreador(atual.participantes.length)
      }
    }
    if (processadas >= config.execucoes) {
      encerrar()
      aoTerminar(relatorio())
      return
    }
    aoProgresso(processadas, config.execucoes, processadas + 1, atual.rodadas, lider.copia())
    if (ativo) cancelarAgendamento = agendar(lote)
  }

  cancelarAgendamento = agendar(lote)

  return {
    get ativo() { return ativo },
    get concluidas() { return rodadasPorExecucao.length },
    get processadas() { return processadas },
    parar() {
      if (!ativo) return
      encerrar()
      aoTerminar(relatorio()) // a execução em andamento entra só no gráfico de liderança, com as rodadas já jogadas
    },
    cancelar() {
      encerrar()
    },
  }
}
