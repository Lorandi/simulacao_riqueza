import { calcularConcentracao, type Faixa } from './concentracao.ts'
import type { EstadoSimulacao } from './rodada.ts'

export function mediana(valores: readonly number[]): number | null {
  if (valores.length === 0) return null
  const v = [...valores].sort((a, b) => a - b)
  const meio = Math.floor(v.length / 2)
  return v.length % 2 === 1 ? v[meio]! : (v[meio - 1]! + v[meio]!) / 2
}

const media = (valores: readonly number[]): number | null => (valores.length === 0 ? null : valores.reduce((s, v) => s + v, 0) / valores.length)

/** Percentuais da população inicial dos retratos posteriores ao início. */
export const PERCENTUAIS_RETRATOS = [50, 25, 10] as const

/** Limite de sobreviventes de cada retrato: max(1, ⌊população × percentual⌋). 23 pessoas → 11, 5 e 2. */
export const limitesDosRetratos = (populacao: number): number[] =>
  PERCENTUAIS_RETRATOS.map((p) => Math.max(1, Math.floor((populacao * p) / 100)))

/**
 * Pessoas com saldo positivo de cada grupo de origem numa faixa do ranking. Pode ter frações: um bloco de
 * pessoas empatadas que atravessa a fronteira entre faixas é dividido entre elas, proporcionalmente à composição do bloco.
 */
export type ContagemFaixa = Record<string, number>

/** Retrato do estado de uma execução num instante (o início ou uma rodada concluída). */
export interface Retrato {
  rodada: number
  /** Pessoas com saldo positivo no momento do retrato. */
  ativos: number
  /** Menor número de pessoas (as mais ricas) cuja soma atinge ou ultrapassa 50% e 90% da riqueza total. */
  concentracao: Concentracao
  /** Fatia da riqueza total que está com cada grupo de origem (0 a 1). */
  riqueza: Record<string, number>
  /** Por faixa do ranking do momento: parcela da riqueza (0 a 1) e pessoas com saldo positivo por grupo. */
  faixas: { faixa: Faixa['faixa']; fracao: number; composicao: ContagemFaixa }[]
}

/**
 * Composição (pessoas com saldo positivo por grupo) de cada faixa, sem depender da ordem dos empatados.
 * `ranking` está em ordem decrescente de saldo; `faixas` traz as posições (base 1, inclusivas) de cada faixa.
 * Cada bloco de pessoas com o mesmo saldo ocupa posições consecutivas; as que caem numa faixa são distribuídas
 * pela composição do bloco (4 empatados, 1 do A e 3 do B, disputando 2 posições: 0,5 para A e 1,5 para B).
 * Se o bloco inteiro cabe na faixa, cada pessoa conta normalmente.
 */
function compor(
  ranking: readonly { saldo: number; grupo?: string }[],
  faixas: readonly { de: number; ate: number }[],
  grupos: readonly string[],
): ContagemFaixa[] {
  const zerada = (): ContagemFaixa => Object.fromEntries(grupos.map((g) => [g, 0]))
  const contagens: ContagemFaixa[] = faixas.map(zerada)
  let inicio = 0 // posição (base 0) do primeiro membro do bloco
  while (inicio < ranking.length) {
    let fim = inicio
    while (fim < ranking.length && ranking[fim]!.saldo === ranking[inicio]!.saldo) fim++
    if (ranking[inicio]!.saldo > 0) {
      const tamanho = fim - inicio
      const doBloco = zerada()
      for (let i = inicio; i < fim; i++) if (ranking[i]!.grupo !== undefined) doBloco[ranking[i]!.grupo!]!++
      faixas.forEach((f, k) => {
        const ocupadas = Math.min(fim, f.ate) - Math.max(inicio, f.de - 1) // posições do bloco dentro da faixa
        if (ocupadas > 0) for (const g of grupos) contagens[k]![g]! += (doBloco[g]! * ocupadas) / tamanho
      })
    }
    inicio = fim
  }
  return contagens
}

/** Letras dos grupos de origem presentes no estado, em ordem alfabética. */
export const gruposDe = (estado: EstadoSimulacao): string[] =>
  [...new Set(estado.participantes.map((p) => p.grupo).filter((g): g is string => g !== undefined))].sort()

/** Pessoas necessárias para reunir uma meta de riqueza e o que elas representam entre as ativas. */
export interface PessoasParaMeta {
  pessoas: number
  /** Fração das pessoas ativas (0 a 1). */
  pct: number
}

export interface Concentracao {
  p50: PessoasParaMeta
  p90: PessoasParaMeta
  /**
   * Parcela da riqueza total dos max(1, ⌊população inicial / 100⌋) maiores saldos do momento (0 a 1). O tamanho da faixa
   * vem da população inicial; com menos pessoas com saldo do que posições, a faixa reúne 100% da riqueza.
   */
  topo1: number
}

/**
 * Percorre os saldos do maior para o menor e conta o número mínimo de pessoas para que a soma atinja ou ultrapasse
 * cada meta (50% e 90%). O percentual é essa contagem dividida pelas pessoas ativas (saldo positivo). Só inteiros.
 */
export function medirConcentracao(saldos: readonly number[] /* todos os participantes iniciais, eliminados com saldo zero incluídos */): { ativos: number; concentracao: Concentracao } {
  const ativosOrdenados = saldos.filter((s) => s > 0).sort((a, b) => b - a)
  const ativos = ativosOrdenados.length
  const total = ativosOrdenados.reduce((s, v) => s + v, 0)
  const paraMeta = (metaPct: number): PessoasParaMeta => {
    if (ativos === 0) return { pessoas: 0, pct: 0 }
    let soma = 0
    let k = 0
    while (k < ativos && soma * 100 < total * metaPct) soma += ativosOrdenados[k++]!
    return { pessoas: k, pct: k / ativos }
  }
  const topo = (k: number) => ativosOrdenados.slice(0, k).reduce((s, v) => s + v, 0)
  return {
    ativos,
    concentracao: { p50: paraMeta(50), p90: paraMeta(90), topo1: total === 0 ? 0 : topo(Math.max(1, Math.floor(saldos.length / 100))) / total },
  }
}

/** Mede o estado com todos os participantes iniciais (eliminados em zero incluídos). */
export function medirEstado(estado: EstadoSimulacao): Retrato {
  const grupos = gruposDe(estado)
  const total = estado.participantes.reduce((s, p) => s + p.saldo, 0)
  const fatia = (g: string) =>
    total === 0 ? 0 : estado.participantes.filter((p) => p.grupo === g).reduce((s, p) => s + p.saldo, 0) / total
  const concentracao = calcularConcentracao(estado.participantes.map((p) => p.saldo))
  const ranking = [...estado.participantes].sort((x, y) => y.saldo - x.saldo)
  const composicoes = compor(ranking, concentracao, grupos)
  const { ativos, concentracao: conc } = medirConcentracao(estado.participantes.map((p) => p.saldo))
  return {
    rodada: estado.rodadas,
    ativos,
    concentracao: conc,
    riqueza: Object.fromEntries(grupos.map((g) => [g, fatia(g)])),
    faixas: concentracao.map((f, k) => ({ faixa: f.faixa, fracao: f.fracao, composicao: composicoes[k]! })),
  }
}

/**
 * Acompanha uma execução e captura os retratos posteriores ao início: cada um na primeira rodada concluída
 * com sobreviventes ≤ seu limite. Uma rodada que cruza vários limites usa o mesmo estado em todos eles.
 */
export function criarRastreador(populacao: number) {
  const limites = limitesDosRetratos(populacao)
  const retratos: (Retrato | null)[] = limites.map(() => null)
  return {
    get retratos(): readonly (Retrato | null)[] { return retratos },
    /** Chamar depois de cada rodada concluída. */
    aposRodada(estado: EstadoSimulacao): void {
      let medido: Retrato | undefined
      limites.forEach((limite, i) => {
        if (retratos[i] === null && estado.restantes <= limite) retratos[i] = medido ??= medirEstado(estado)
      })
    },
  }
}

/** Valor inicial e média (ou mediana) dos retratos posteriores; null sem execuções concluídas. */
export interface Linha {
  inicial: number
  retratos: (number | null)[]
}

export interface ColunaRetrato {
  rotulo: string
  /** Limite de sobreviventes (null no início). */
  limite: number | null
  /** Verdadeiro quando o limite é de uma pessoa: o retrato coincide com o fim da execução. */
  coincideComFim: boolean
}

/** Proporção de pessoas com saldo de cada grupo (0 a 1), ou "sem-saldo" quando ninguém na faixa tem saldo. */
export type Composicao = Record<string, number> | 'sem-saldo'

export interface CelulaFaixa {
  /** Parcela da riqueza total; null sem execuções concluídas. */
  fracao: number | null
  /** Composição das pessoas com saldo; null sem execuções concluídas. */
  composicao: Composicao | null
}

/** Contagem de pessoas exibida no cabeçalho: inteiro, com a média do experimento arredondada para cima (499,43 → 500). */
export const contagemDoCabecalho = (n: number | null | undefined): number | null => (n === null || n === undefined ? null : Math.ceil(n - 1e-9))

const inteiroPtBr = new Intl.NumberFormat('pt-BR')
const duasCasas = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 })

/**
 * Exibição de uma contagem de pessoas: arredondada para o inteiro mais próximo só na exibição. Quando o valor original
 * é fracionário, o tooltip traz a média com até duas casas decimais; inteiro aparece direto; sem dados, "—".
 */
export function contagemParaExibir(n: number | null): { texto: string; tooltip: string | null } {
  if (n === null) return { texto: '—', tooltip: null }
  const arredondado = Math.round(n)
  if (Math.abs(n - arredondado) < 1e-9) return { texto: inteiroPtBr.format(arredondado), tooltip: null }
  return { texto: inteiroPtBr.format(arredondado), tooltip: `${duasCasas.format(n)} pessoas em média` }
}

/** Célula de "pessoas para reunir uma meta": contagem e percentual das ativas, ambos médios no experimento. */
export interface CelulaPessoas {
  pessoas: number | null
  pct: number | null
}

export interface Indicadores {
  /** Pessoas com saldo em cada retrato; média das execuções concluídas no experimento. */
  ativos: Linha
  p50: { inicial: CelulaPessoas; retratos: CelulaPessoas[] }
  p90: { inicial: CelulaPessoas; retratos: CelulaPessoas[] }
  /** Parcela da riqueza total do 1% mais rico. */
  topo1: Linha
}

/**
 * Coluna "Fim no limite": indicadores do estado final das execuções que terminaram pelo limite de rodadas com várias
 * pessoas ainda com saldo (médias; na simulação individual, a única execução). Cada retrato é medido uma vez, no fim.
 */
export interface ColunaFim {
  /** Execuções que entraram nas médias. */
  execucoes: number
  ativos: number
  p50: CelulaPessoas
  p90: CelulaPessoas
  topo1: number
  /** Rodada da medição: mediana (todas iguais ao limite, no mesmo cenário). */
  rodada: number
}

export interface QuadroRetratos {
  populacao: number
  /** Indicadores de concentração exibidos na tabela. */
  indicadores: Indicadores
  /** Falso com um só grupo: sem fatias nem composição por grupo. */
  comGrupos: boolean
  colunas: ColunaRetrato[]
  /** Letras dos grupos, em ordem. */
  grupos: string[]
  /** Fatia da riqueza total de cada grupo de origem. */
  riqueza: Record<string, Linha>
  faixas: { faixa: Faixa['faixa']; rotulo: string; inicial: CelulaFaixa; retratos: CelulaFaixa[] }[]
  /** Rodada da medição: 0 no início e a mediana em cada retrato posterior. */
  rodada: Linha
  /** Execuções concluídas que entraram nas médias. */
  execucoes: number
  /** Presente só quando alguma execução terminou pelo limite de rodadas com várias pessoas com saldo. */
  fim: ColunaFim | null
}

/**
 * Indicadores por coluna. No experimento, a contagem e o percentual são calculados em cada execução concluída
 * e só depois se tiram as médias (por exemplo, 2 pessoas com 10 e 8 ativas: média de 2 pessoas e 22,5%).
 */
function montarIndicadores(zero: Retrato, limites: readonly number[], retratosEm: (k: number) => Retrato[]): Indicadores {
  const meta = (escolher: (c: Concentracao) => PessoasParaMeta) => ({
    inicial: { pessoas: escolher(zero.concentracao).pessoas, pct: escolher(zero.concentracao).pct },
    retratos: limites.map((_, k): CelulaPessoas => ({
      pessoas: media(retratosEm(k).map((r) => escolher(r.concentracao).pessoas)),
      pct: media(retratosEm(k).map((r) => escolher(r.concentracao).pct)),
    })),
  })
  return {
    ativos: { inicial: zero.ativos, retratos: limites.map((_, k) => media(retratosEm(k).map((r) => r.ativos))) },
    p50: meta((c) => c.p50),
    p90: meta((c) => c.p90),
    topo1: { inicial: zero.concentracao.topo1, retratos: limites.map((_, k) => media(retratosEm(k).map((r) => r.concentracao.topo1))) },
  }
}

/** Composição de uma única medição; "sem-saldo" quando ninguém na faixa tem saldo positivo. */
function composicaoDe(c: ContagemFaixa): Composicao {
  const n = Object.values(c).reduce((s, v) => s + v, 0)
  return n === 0 ? 'sem-saldo' : Object.fromEntries(Object.entries(c).map(([g, v]) => [g, v / n]))
}

/**
 * Média das proporções entre as execuções em que a faixa tinha ao menos uma pessoa com saldo.
 * Sem execuções: null. Com execuções, mas nenhuma com saldo na faixa: "sem-saldo".
 */
export function comporMedia(contagens: readonly ContagemFaixa[]): Composicao | null {
  if (contagens.length === 0) return null
  const soma = (c: ContagemFaixa) => Object.values(c).reduce((s, v) => s + v, 0)
  const comSaldo = contagens.filter((c) => soma(c) > 0)
  if (comSaldo.length === 0) return 'sem-saldo'
  const grupos = Object.keys(contagens[0]!)
  return Object.fromEntries(grupos.map((g) => [g, media(comSaldo.map((c) => c[g]! / soma(c)))!]))
}

/**
 * Compara o início com os três retratos, usando só execuções concluídas.
 * `execucoes[i]` traz os três retratos posteriores da execução i, na ordem de PERCENTUAIS_RETRATOS.
 */
export function montarQuadroRetratos(
  inicial: EstadoSimulacao,
  execucoes: readonly (readonly (Retrato | null)[])[],
  retratosFim: readonly Retrato[] = [],
): QuadroRetratos {
  const populacao = inicial.participantes.length
  const limites = limitesDosRetratos(populacao)
  const zero = medirEstado(inicial)
  const grupos = gruposDe(inicial)
  // Cada coluna usa só as execuções que realmente chegaram àquele marco (uma execução encerrada pelo limite pode não ter chegado).
  const retratosEm = (k: number): Retrato[] => execucoes.flatMap((e) => (e[k] ? [e[k]!] : []))
  const linha = (inicialV: number, f: (r: Retrato) => number): Linha => ({
    inicial: inicialV,
    retratos: limites.map((_, k) => media(retratosEm(k).map(f))),
  })
  return {
    populacao,
    indicadores: montarIndicadores(zero, limites, retratosEm),
    comGrupos: grupos.length >= 2,
    grupos,
    colunas: [
      { rotulo: 'Início', limite: null, coincideComFim: false },
      ...PERCENTUAIS_RETRATOS.map((p, k): ColunaRetrato => ({ rotulo: `${p}%`, limite: limites[k]!, coincideComFim: limites[k]! <= 1 })),
    ],
    riqueza: Object.fromEntries(grupos.map((g) => [g, linha(zero.riqueza[g]!, (r) => r.riqueza[g]!)])),
    faixas: calcularConcentracao(inicial.participantes.map((p) => p.saldo)).map((f) => {
      const doInicio = zero.faixas.find((x) => x.faixa === f.faixa)!
      const da = (r: Retrato) => r.faixas.find((x) => x.faixa === f.faixa)!
      return {
        faixa: f.faixa,
        rotulo: f.rotulo,
        inicial: { fracao: f.fracao, composicao: composicaoDe(doInicio.composicao) },
        retratos: limites.map((_, k): CelulaFaixa => {
          const itens = retratosEm(k).map(da)
          return { fracao: media(itens.map((i) => i.fracao)), composicao: comporMedia(itens.map((i) => i.composicao)) }
        }),
      }
    }),
    rodada: {
      inicial: 0,
      retratos: limites.map((_, k) => mediana(retratosEm(k).map((r) => r.rodada))),
    },
    execucoes: execucoes.length,
    fim: retratosFim.length === 0 ? null : {
      execucoes: retratosFim.length,
      ativos: media(retratosFim.map((r) => r.ativos))!,
      p50: { pessoas: media(retratosFim.map((r) => r.concentracao.p50.pessoas)), pct: media(retratosFim.map((r) => r.concentracao.p50.pct)) },
      p90: { pessoas: media(retratosFim.map((r) => r.concentracao.p90.pessoas)), pct: media(retratosFim.map((r) => r.concentracao.p90.pct)) },
      topo1: media(retratosFim.map((r) => r.concentracao.topo1))!,
      rodada: mediana(retratosFim.map((r) => r.rodada))!,
    },
  }
}
