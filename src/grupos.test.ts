import { describe, expect, it } from 'vitest'
import type { CampoCompartilhado, CartaoForm, FormularioConfig } from './config.ts'
import { criarEstadoDosGrupos, criarEstadoPorGrupos, letraDoGrupo, MAX_GRUPOS, validarSomaDosGrupos, validarTotalDeParticipantes } from './estado.ts'
import { adicionarGrupo, avaliarFormulario, cartaoInicial, criarEstadoDaConfiguracao, removerGrupo, type Invalidos } from './formulario.ts'
import { jogarRodada } from './rodada.ts'

const G = (pessoas: number, saldoInicial: number) => ({ pessoas, saldoInicial })
const sequencia = (valores: number[]) => {
  let i = 0
  return () => valores[i++] ?? 0.99
}

describe('criarEstadoPorGrupos', () => {
  it('padrão: B (R$ 300) acima de A (R$ 100), total R$ 400 e zero rodadas', () => {
    const e = criarEstadoPorGrupos(G(1, 100), G(1, 300))
    expect(e.participantes).toEqual([{ id: 2, saldo: 30000, grupo: 'B' }, { id: 1, saldo: 10000, grupo: 'A' }])
    expect(e.total).toBe(40000)
    expect(e.rodadas).toBe(0)
    expect(e.eliminados).toBe(0)
    expect(e.restantes).toBe(2)
  })

  it('IDs únicos (A: 1..a, B: a+1..a+b), saldos em centavos inteiros e total correto', () => {
    const e = criarEstadoPorGrupos(G(2, 100), G(3, 300))
    expect(new Set(e.participantes.map((p) => p.id)).size).toBe(5)
    expect(e.participantes.filter((p) => p.grupo === 'A').map((p) => p.id).sort()).toEqual([1, 2])
    expect(e.participantes.filter((p) => p.grupo === 'B').map((p) => p.id).sort()).toEqual([3, 4, 5])
    expect(e.participantes.every((p) => Number.isInteger(p.saldo))).toBe(true)
    expect(e.total).toBe(2 * 10000 + 3 * 30000)
    expect(e.participantes.reduce((s, p) => s + p.saldo, 0)).toBe(e.total)
  })

  it('já nasce ordenado pelo saldo, com empates na ordem de ID', () => {
    expect(criarEstadoPorGrupos(G(3, 300), G(2, 100)).participantes.map((p) => p.id)).toEqual([1, 2, 3, 4, 5])
    expect(criarEstadoPorGrupos(G(3, 100), G(2, 300)).participantes.map((p) => p.id)).toEqual([4, 5, 1, 2, 3])
  })

  it('limite combinado: soma de 2 a 1.000', () => {
    expect(() => criarEstadoPorGrupos(G(600, 10), G(400, 10))).not.toThrow()
    expect(() => criarEstadoPorGrupos(G(999, 10), G(1, 10))).not.toThrow()
    expect(() => criarEstadoPorGrupos(G(600, 10), G(401, 10))).toThrow(RangeError)
    expect(validarSomaDosGrupos(600, 401)).toContain('1.001')
    expect(validarSomaDosGrupos(600, 400)).toBe('')
    expect(validarSomaDosGrupos(1, 1)).toBe('')
  })

  it('limites de cada grupo: 1 a 1.000 pessoas e R$ 1 a R$ 100.000', () => {
    expect(() => criarEstadoPorGrupos(G(0, 10), G(1, 10))).toThrow(RangeError)
    expect(() => criarEstadoPorGrupos(G(1001, 10), G(1, 10))).toThrow(RangeError)
    expect(() => criarEstadoDosGrupos([G(1000, 10)])).not.toThrow() // um grupo de 1.000 pessoas
    expect(() => criarEstadoDosGrupos([G(1001, 10)])).toThrow(RangeError)
    expect(() => criarEstadoPorGrupos(G(1, 0), G(1, 10))).toThrow(RangeError)
    expect(() => criarEstadoPorGrupos(G(1, 10), G(1, 100001))).toThrow(RangeError)
    expect(() => criarEstadoPorGrupos(G(1, 100001), G(1, 10))).toThrow(RangeError)
    expect(() => criarEstadoPorGrupos(G(1, 100000), G(1, 100000))).not.toThrow()
    expect(() => criarEstadoPorGrupos(G(1.5, 10), G(1, 10))).toThrow(RangeError)
    expect(() => criarEstadoPorGrupos(G(1, 1), G(1, 1000))).not.toThrow()
  })
})

describe('grupo de origem nas rodadas', () => {
  const regras = { transferencia: 20, saldoCorte: 1 }

  it('preserva grupo e ID após uma rodada e mudança de posição', () => {
    // [B(id 2) R$ 300, A(id 1) R$ 100]; o primeiro da dupla (B) perde 20% de R$ 100
    const r = jogarRodada(criarEstadoPorGrupos(G(1, 100), G(1, 300)), regras, sequencia([0.99, 0.9]))
    expect(r.participantes.find((p) => p.id === 1)).toEqual({ id: 1, saldo: 12000, grupo: 'A' })
    expect(r.participantes.find((p) => p.id === 2)).toEqual({ id: 2, saldo: 28000, grupo: 'B' })
    // posições trocam quando o mais pobre passa à frente: A = R$ 160 contra B = R$ 140
    const troca = jogarRodada(criarEstadoPorGrupos(G(1, 150), G(1, 160)), { transferencia: 100, saldoCorte: 1 }, sequencia([0.99, 0.9]))
    expect(troca.participantes.map((p) => `${p.id}${p.grupo}`)).toEqual(['1A', '2B'])
    expect(troca.participantes.map((p) => p.saldo)).toEqual([30000, 1000]) // B perdeu R$ 150 para A e A assumiu a frente
  })

  it('o eliminado continua com o grupo de origem, com saldo zero, no fim da lista', () => {
    const inicial = criarEstadoPorGrupos(G(1, 1), G(1, 5)) // [B(id 2) R$ 5, A(id 1) R$ 1]
    const r = jogarRodada(inicial, regras, sequencia([0.99, 0.1])) // B vence; A cai abaixo do corte
    expect(r.participantes).toEqual([{ id: 2, saldo: 600, grupo: 'B' }, { id: 1, saldo: 0, grupo: 'A' }])
    expect(r.eliminados).toBe(1)
    expect(r.total).toBe(inicial.total)
  })

  it('o sorteio usa todos os ativos, sem separar por grupo (A pode enfrentar A)', () => {
    const inicial = criarEstadoPorGrupos(G(2, 100), G(1, 100)) // ids 1 e 2 (A), 3 (B), todos R$ 100
    const r = jogarRodada(inicial, regras, sequencia([0.99, 0.99, 0.1])) // dupla 1 x 2, ambos do grupo A
    expect(r.participantes.filter((p) => p.grupo === 'A').map((p) => p.saldo).sort((x, y) => x - y)).toEqual([8000, 12000])
    expect(r.participantes.find((p) => p.id === 3)).toEqual({ id: 3, saldo: 10000, grupo: 'B' })
  })

  it('o grupo de cada ID permanece em muitas rodadas', () => {
    let e = criarEstadoPorGrupos(G(30, 50), G(20, 80))
    const grupos = new Map(e.participantes.map((p) => [p.id, p.grupo]))
    for (let i = 0; i < 300 && e.restantes > 1; i++) {
      e = jogarRodada(e, { transferencia: 40, saldoCorte: 5 }, Math.random)
      for (const p of e.participantes) expect(p.grupo).toBe(grupos.get(p.id))
    }
  })
})

describe('três ou mais grupos', () => {
  it('um grupo: ids de 1 a N, grupo A em todos e total correto', () => {
    const e = criarEstadoDosGrupos([G(100, 100)])
    expect(e.participantes).toHaveLength(100)
    expect(new Set(e.participantes.map((p) => p.grupo))).toEqual(new Set(['A']))
    expect(new Set(e.participantes.map((p) => p.id)).size).toBe(100)
    expect(e.total).toBe(100 * 10000)
    expect(() => criarEstadoDosGrupos([G(1, 100)])).toThrow(RangeError) // total de 1 participante
  })

  it('três grupos: ids sequenciais por grupo, letras A, B e C, ordenado por saldo, total em centavos', () => {
    const e = criarEstadoDosGrupos([G(2, 100), G(3, 500), G(1, 300)])
    expect(e.participantes.map((p) => `${p.id}${p.grupo}`)).toEqual(['3B', '4B', '5B', '6C', '1A', '2A'])
    expect(e.total).toBe(2 * 10000 + 3 * 50000 + 1 * 30000)
    expect(e.participantes.every((p) => Number.isInteger(p.saldo))).toBe(true)
  })

  it('limites: soma total de 2 a 1.000 entre todos os grupos e até 26 grupos', () => {
    expect(() => criarEstadoDosGrupos([G(400, 10), G(300, 10), G(300, 10)])).not.toThrow()
    expect(() => criarEstadoDosGrupos([G(400, 10), G(300, 10), G(301, 10)])).toThrow(RangeError)
    expect(validarTotalDeParticipantes(1001)).toContain('1.001')
    expect(validarTotalDeParticipantes(1000)).toBe('')
    expect(validarTotalDeParticipantes(2)).toBe('')
    expect(validarTotalDeParticipantes(1)).toContain('mínimo')
    const vinteESeis = Array.from({ length: MAX_GRUPOS }, () => G(2, 10))
    expect(criarEstadoDosGrupos(vinteESeis).participantes.at(-1)!.grupo).toBeDefined()
    expect(() => criarEstadoDosGrupos([...vinteESeis, G(1, 10)])).toThrow(RangeError)
    expect([0, 1, 2, 25].map(letraDoGrupo)).toEqual(['A', 'B', 'C', 'Z'])
  })

  it('o grupo e o ID de cada participante permanecem em todas as rodadas, inclusive nos eliminados', () => {
    let e = criarEstadoDosGrupos([G(6, 50), G(5, 80), G(4, 120)])
    const origem = new Map(e.participantes.map((p) => [p.id, p.grupo]))
    for (let i = 0; i < 400 && e.restantes > 1; i++) {
      e = jogarRodada(e, { transferencia: 40, saldoCorte: 10 }, Math.random)
      for (const p of e.participantes) expect(p.grupo).toBe(origem.get(p.id))
    }
    expect(e.eliminados).toBeGreaterThan(0)
  })
})

describe('formulário de cartões por percentuais', () => {
  const c = (pctPessoas: string, pctRiqueza: string): CartaoForm => ({ pctPessoas, pctRiqueza })
  const form = (cartoes: CartaoForm[], extra: Partial<FormularioConfig> = {}): FormularioConfig => ({
    totalPessoas: 100, saldoMedio: 100, cartoes, transferencia: 20, baseTransferencia: 'menor', saldoCorte: 10, execucoes: 100, encerramento: 'vencedor', limiteRodadas: 10000, ...extra,
  })
  const livres: Invalidos = { compartilhados: new Set() }
  const com = (...campos: CampoCompartilhado[]): Invalidos => ({ compartilhados: new Set(campos) })

  it('começa com um grupo que recebe 100% das pessoas e da riqueza, sem percentuais digitados', () => {
    const a = avaliarFormulario(form([cartaoInicial()]), livres)
    expect(a.podeIniciar).toBe(true)
    expect(a.distribuicao.grupos[0]).toMatchObject({ pessoas: 100, pctPessoas: 10000, pctRiqueza: 10000, riquezaCentavos: 1_000_000 })
    expect(a.riquezaTotal).toBe(10000) // 100 pessoas × R$ 100
  })

  it('adicionar: o antigo último cartão fica editável e em branco; os já digitados são preservados', () => {
    const dois = adicionarGrupo([cartaoInicial()])
    expect(dois).toEqual([c('', ''), c('', '')])
    const preenchido = [c('40', '30'), c('', '')]
    const tres = adicionarGrupo(preenchido)
    expect(tres).toEqual([c('40', '30'), c('', ''), c('', '')])
    expect(preenchido).toHaveLength(2) // a lista original não muda
    let g = [cartaoInicial()]
    for (let i = 0; i < 40; i++) g = adicionarGrupo(g)
    expect(g).toHaveLength(MAX_GRUPOS)
  })

  it('remover o do meio preserva os percentuais dos demais; remover o último recalcula o restante', () => {
    const tres = [c('10', '20'), c('30', '40'), c('', '')]
    expect(removerGrupo(tres, 1)).toEqual([c('10', '20'), c('', '')]) // o último segue como restante
    expect(removerGrupo([c('10', '20'), c('30', '40'), c('50', '60'), c('', '')], 1)).toEqual([c('10', '20'), c('50', '60'), c('', '')])
    // removendo o último, o penúltimo passa a ser o restante (seus percentuais deixam de valer)
    expect(removerGrupo(tres, 2)).toEqual([c('10', '20'), c('', '')])
    // letras em sequência
    expect(removerGrupo(tres, 1).map((_, i) => letraDoGrupo(i))).toEqual(['A', 'B'])
  })

  it('só remove enquanto houver pelo menos dois cartões', () => {
    expect(removerGrupo([cartaoInicial()], 0)).toHaveLength(1)
    expect(removerGrupo([c('1', '1'), c('', '')], 5)).toHaveLength(2)
  })

  it('exemplo: 1.000 pessoas, média de R$ 100, 1% das pessoas e 50% da riqueza no A', () => {
    const f = form([c('1', '50'), c('', '')], { totalPessoas: 1000, saldoMedio: 100 })
    const a = avaliarFormulario(f, livres)
    expect(a.podeIniciar).toBe(true)
    expect(a.distribuicao.grupos.map((g) => g.pessoas)).toEqual([10, 990])
    expect(a.distribuicao.grupos.map((g) => g.riquezaCentavos)).toEqual([5_000_000, 5_000_000])
    const estado = criarEstadoDaConfiguracao(f)
    expect(estado.participantes.filter((p) => p.grupo === 'A').map((p) => p.saldo)).toEqual(Array(10).fill(500_000))
    expect(estado.total).toBe(10_000_000)
  })

  it('Iniciar exige percentuais válidos, grupos com pessoas e saldos individuais dentro do intervalo', () => {
    expect(avaliarFormulario(form([c('', ''), c('', '')]), livres).podeIniciar).toBe(false) // em branco
    expect(avaliarFormulario(form([c('50', '50'), c('', '')]), livres).podeIniciar).toBe(true)
    expect(avaliarFormulario(form([c('50', 'abc'), c('', '')]), livres).podeIniciar).toBe(false) // inválido
    expect(avaliarFormulario(form([c('50', 'abc'), c('', '')]), livres).cartoesComPercentualInvalido).toEqual([0])
    expect(avaliarFormulario(form([c('70', '50'), c('70', '10'), c('', '')]), livres).podeIniciar).toBe(false) // passa de 100%
    expect(avaliarFormulario(form([c('0.1', '50'), c('', '')], { totalPessoas: 10 }), livres).podeIniciar).toBe(false) // sem pessoas
    expect(avaliarFormulario(form([c('50', '0.01'), c('', '')], { totalPessoas: 2, saldoMedio: 1 }), livres).podeIniciar).toBe(false) // saldo < R$ 1
  })

  it('campos de topo e regras inválidos bloqueiam; execuções inválidas bloqueiam só o experimento', () => {
    const ok = form([c('50', '50'), c('', '')])
    for (const campo of ['totalPessoas', 'saldoMedio', 'transferencia', 'saldoCorte'] as const) {
      const r = avaliarFormulario(ok, com(campo))
      expect(r.podeIniciar).toBe(false)
      expect(r.podeExperimentar).toBe(false)
    }
    const exec = avaliarFormulario(ok, com('execucoes'))
    expect(exec.podeIniciar).toBe(true)
    expect(exec.podeExperimentar).toBe(false)
  })

  it('Iniciar e Rodar experimento usam a mesma distribuição para um, dois e três grupos', () => {
    for (const cartoes of [[cartaoInicial()], [c('30', '60'), c('', '')], [c('20', '10'), c('30', '30'), c('', '')]]) {
      const a = avaliarFormulario(form(cartoes), livres)
      expect(a.podeIniciar).toBe(true)
      expect(a.podeExperimentar).toBe(true)
      expect(criarEstadoDaConfiguracao(form(cartoes)).participantes).toHaveLength(100)
    }
  })

  it('soma dos grupos continua validada pelo atalho de dois grupos', () => {
    expect(validarSomaDosGrupos(600, 401)).toContain('1.001')
    expect(validarSomaDosGrupos(600, 400)).toBe('')
  })
})
