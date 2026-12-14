import { jogarRodada, vencedorDe, type Aleatorio, type EstadoSimulacao, type RegrasRodada } from './rodada.ts'

export type Motivo = 'fim' | 'interrompido'

export interface OpcoesAvancoRapido {
  inicial: EstadoSimulacao
  regras: RegrasRodada
  aleatorio: Aleatorio
  /** Chamado ao fim de cada lote (o navegador recupera o controle logo em seguida). */
  aoProgresso: (estado: EstadoSimulacao) => void
  /** Chamado uma vez: ao chegar ao vencedor ou ao interromper com parar(). Não é chamado em cancelar(). */
  aoTerminar: (estado: EstadoSimulacao, motivo: Motivo) => void
  /** Indica se a simulação terminou (padrão: restou uma só pessoa). Também decide quando o lote para. */
  terminou?: (estado: EstadoSimulacao) => boolean
  /** Chamado logo depois de cada rodada, antes da próxima do lote (ex.: capturar retratos no estado exato). */
  aposRodada?: (estado: EstadoSimulacao) => void
  /** Tempo máximo de um lote, em ms (sempre executa ao menos uma rodada). */
  orcamentoMs?: number
  /** Limite opcional de rodadas por lote. */
  rodadasPorLote?: number
  agora?: () => number
  /** Devolve o controle ao navegador; deve devolver uma função que cancela. */
  agendar?: (tarefa: () => void) => () => void
}

export interface AvancoRapido {
  readonly ativo: boolean
  readonly estado: EstadoSimulacao
  /** Mantém as rodadas calculadas e avisa com motivo 'interrompido'. */
  parar(): void
  /** Descarta o trabalho pendente sem avisar (ex.: voltar à configuração). */
  cancelar(): void
}

/**
 * Avança a simulação em lotes curtos reutilizando jogarRodada. Depois de cada lote cede o controle
 * (setTimeout 0 por padrão), então a página continua responsiva e há no máximo um agendamento pendente.
 */
export function iniciarAvancoRapido(opcoes: OpcoesAvancoRapido): AvancoRapido {
  const {
    regras, aleatorio, aoProgresso, aoTerminar, aposRodada,
    terminou = (e: EstadoSimulacao) => vencedorDe(e) !== null,
    orcamentoMs = 12,
    rodadasPorLote = Infinity,
    agora = () => performance.now(),
    agendar = (tarefa) => {
      const id = setTimeout(tarefa, 0)
      return () => clearTimeout(id)
    },
  } = opcoes

  let estado = opcoes.inicial
  let ativo = true
  let cancelarAgendamento: (() => void) | undefined

  const encerrar = () => {
    ativo = false
    cancelarAgendamento?.()
    cancelarAgendamento = undefined
  }

  function lote() {
    cancelarAgendamento = undefined
    if (!ativo) return
    const inicio = agora()
    let feitas = 0
    while (!terminou(estado) && feitas < rodadasPorLote && (feitas === 0 || agora() - inicio < orcamentoMs)) {
      estado = jogarRodada(estado, regras, aleatorio)
      aposRodada?.(estado)
      feitas++
    }
    if (terminou(estado)) {
      encerrar()
      aoTerminar(estado, 'fim')
      return
    }
    aoProgresso(estado)
    if (ativo) cancelarAgendamento = agendar(lote)
  }

  if (terminou(estado)) {
    encerrar()
    aoTerminar(estado, 'fim')
  } else {
    cancelarAgendamento = agendar(lote)
  }

  return {
    get ativo() { return ativo },
    get estado() { return estado },
    parar() {
      if (!ativo) return
      encerrar()
      aoTerminar(estado, 'interrompido')
    },
    cancelar() {
      encerrar()
    },
  }
}
