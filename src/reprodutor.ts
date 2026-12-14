export const VELOCIDADES = [1, 2, 5, 10] as const
export type Velocidade = (typeof VELOCIDADES)[number]

export const MENSAGEM_VELOCIDADE = 'Use 1×, 2×, 5× ou 10×.'

/** Mensagem de erro ('' se o texto for uma velocidade aceita). */
export function validarVelocidade(texto: string): string {
  const t = texto.trim()
  return /^\d+$/.test(t) && (VELOCIDADES as readonly number[]).includes(Number(t)) ? '' : MENSAGEM_VELOCIDADE
}

export interface OpcoesReprodutor {
  /** Executa uma rodada (reutiliza jogarRodada na página). */
  avancar: () => void
  /** Indica se a simulação acabou (há um vencedor). */
  terminou: () => boolean
  /** Chamado quando reproduzindo/velocidade mudam sozinhos (ex.: fim da simulação). */
  aoAlterar?: () => void
  /** Relógio em ms; substituível nos testes. */
  agora?: () => number
}

/**
 * Avanço automático independente do DOM. Mantém no máximo um temporizador ativo;
 * o intervalo (1000 / velocidade ms) conta a partir do início de cada rodada: o tempo gasto
 * no cálculo e na atualização é descontado. Se o trabalho passar de um intervalo, a próxima
 * rodada é agendada com atraso 0 (uma só, sem acumular rodadas em atraso).
 */
export function criarReprodutor({ avancar, terminou, aoAlterar, agora = () => performance.now() }: OpcoesReprodutor) {
  let reproduzindo = false
  let velocidade: Velocidade = 1
  let temporizador: ReturnType<typeof setTimeout> | undefined

  const cancelar = () => {
    if (temporizador !== undefined) clearTimeout(temporizador)
    temporizador = undefined
  }
  const agendar = (atraso = 1000 / velocidade) => {
    cancelar()
    temporizador = setTimeout(passo, atraso)
  }
  function passo() {
    temporizador = undefined
    const inicio = agora()
    avancar()
    if (terminou()) reproduzindo = false
    aoAlterar?.()
    if (reproduzindo) agendar(Math.max(0, 1000 / velocidade - (agora() - inicio)))
  }

  return {
    get reproduzindo() { return reproduzindo },
    get velocidade() { return velocidade },
    reproduzir() {
      if (reproduzindo || terminou()) return
      reproduzindo = true
      agendar()
    },
    pausar() {
      reproduzindo = false
      cancelar()
    },
    /** Muda a velocidade; durante a reprodução, o próximo intervalo conta a partir de agora. */
    definirVelocidade(nova: Velocidade) {
      if (nova === velocidade) return
      velocidade = nova
      if (reproduzindo) agendar()
    },
    /** Volta ao estado de pausa e 1× (usado ao iniciar/voltar). */
    reiniciar() {
      reproduzindo = false
      velocidade = 1
      cancelar()
    },
  }
}
