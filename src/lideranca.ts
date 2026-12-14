/**
 * Liderança acumulada: só os totais por grupo. A cada rodada jogada (a rodada 0 fica de fora), um ponto vai para o
 * grupo de origem de quem tem o maior saldo; em caso de empate, o ponto é dividido entre as pessoas empatadas.
 * O mesmo total alimenta a barra do modal e a tabela "Rodadas na liderança" do relatório.
 */
export interface Lideranca {
  /** Letras dos grupos (A, B, C...), na ordem do cenário. */
  grupos: string[]
  /** Pontos de liderança acumulados por grupo (podem ter casas decimais, por causa dos empates). */
  pontos: Record<string, number>
}

export const lideranciaVazia = (grupos: readonly string[] = []): Lideranca => ({
  grupos: [...grupos],
  pontos: Object.fromEntries(grupos.map((g) => [g, 0])),
})

/** Total de pontos distribuídos (igual ao número de rodadas observadas). */
export const totalDeLideranca = (l: Lideranca): number => l.grupos.reduce((s, g) => s + (l.pontos[g] ?? 0), 0)

/** Parcela da liderança de cada grupo (0 a 1); null antes da primeira rodada. */
export function parcelasDeLideranca(l: Lideranca): Record<string, number> | null {
  const total = totalDeLideranca(l)
  if (total === 0) return null
  return Object.fromEntries(l.grupos.map((g) => [g, (l.pontos[g] ?? 0) / total]))
}

const umaCasa = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })

/** Percentual com uma casa decimal em pt-BR ("66,7%"), a partir da fração calculada com os pontos antes de arredondar; "—" sem dados. */
export const formatarPercentualLideranca = (fracao: number | null | undefined): string =>
  fracao === null || fracao === undefined ? '—' : `${umaCasa.format(100 * fracao)}%`

/** Grupos (em ordem alfabética) das pessoas com o maior saldo: mais de um indica empate entre grupos. */
export function gruposLideres(participantes: readonly { saldo: number; grupo?: string }[]): string[] {
  let maximo = -Infinity
  for (const p of participantes) if (p.saldo > maximo) maximo = p.saldo
  const grupos = new Set<string>()
  for (const p of participantes) if (p.saldo === maximo && p.grupo !== undefined) grupos.add(p.grupo)
  return [...grupos].sort()
}

export function criarAgregadorLideranca(grupos: readonly string[]) {
  const dados = lideranciaVazia(grupos)

  return {
    /** Registra o estado ao fim de uma rodada jogada (não chamar para a rodada 0). */
    observar(participantes: readonly { saldo: number; grupo?: string }[]): void {
      let maximo = -Infinity
      let empatados = 0
      const porGrupo: Record<string, number> = {}
      for (const p of participantes) {
        if (p.saldo > maximo) {
          maximo = p.saldo
          empatados = 0
          for (const g in porGrupo) delete porGrupo[g]
        }
        if (p.saldo === maximo) {
          empatados++
          if (p.grupo !== undefined) porGrupo[p.grupo] = (porGrupo[p.grupo] ?? 0) + 1
        }
      }
      if (empatados === 0) return
      for (const g of dados.grupos) dados.pontos[g] = (dados.pontos[g] ?? 0) + (porGrupo[g] ?? 0) / empatados
    },
    /** Totais atuais (mesma estrutura, sem cópia: o chamador não deve alterá-la). */
    resultado: (): Lideranca => dados,
    /** Cópia independente, para guardar no relatório ou entregar à tela. */
    copia: (): Lideranca => ({ grupos: [...dados.grupos], pontos: { ...dados.pontos } }),
  }
}
