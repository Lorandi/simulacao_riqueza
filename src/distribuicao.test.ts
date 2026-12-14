import { describe, expect, it } from 'vitest'
import {
  calcularDistribuicao, dividirEntrePessoas, formatarCentesimos, lerPercentual, repartir, validarPercentual, type EntradaGrupo,
} from './distribuicao.ts'
import { criarEstadoDosGrupos, riquezaDoGrupo } from './estado.ts'
import { gruposParaMotor } from './formulario.ts'

const E = (pctPessoas: number | null, pctRiqueza: number | null): EntradaGrupo => ({ pctPessoas, pctRiqueza })
const ultimo = E(0, 0) // ignorado: o último cartão vale o que falta
const somaPessoas = (d: ReturnType<typeof calcularDistribuicao>) => d.grupos.reduce((s, g) => s + g.pessoas, 0)
const somaRiqueza = (d: ReturnType<typeof calcularDistribuicao>) => d.grupos.reduce((s, g) => s + g.riquezaCentavos, 0)

describe('percentuais', () => {
  it('lê até duas casas decimais em centésimos de ponto percentual', () => {
    expect(lerPercentual('1')).toBe(100)
    expect(lerPercentual('33.33')).toBe(3333)
    expect(lerPercentual('33,3')).toBe(3330)
    expect(lerPercentual('0')).toBe(0)
    expect(lerPercentual('100')).toBe(10000)
    expect(lerPercentual('100.00')).toBe(10000)
    expect(lerPercentual('0.01')).toBe(1)
  })

  it('rejeita vazio, negativo, acima de 100, três casas e texto', () => {
    for (const t of ['', ' ', '-1', '100.01', '101', '1.234', 'abc', '1e2']) expect(lerPercentual(t)).toBeNull()
    expect(validarPercentual('')).toBe('Digite um percentual.')
    expect(validarPercentual('101')).toBe('O máximo é 100%.')
    expect(validarPercentual('-5')).toBe('O mínimo é 0%.')
    expect(validarPercentual('1.234')).toContain('duas casas')
    expect(validarPercentual('12.34')).toBe('')
    expect(validarPercentual('100')).toBe('')
  })

  it('formata centésimos', () => {
    expect(formatarCentesimos(10000)).toBe('100')
    expect(formatarCentesimos(1050)).toBe('10,5')
    expect(formatarCentesimos(3333)).toBe('33,33')
  })
})

describe('repartir pelos maiores restos', () => {
  it('distribui o que falta pelos maiores restos', () => {
    expect(repartir(10, [3333, 3333, 3334])).toEqual([3, 3, 4])
    expect(repartir(3, [3333, 3333, 3334])).toEqual([1, 1, 1])
  })
  it('em caso de empate, vale a ordem dos cartões', () => {
    expect(repartir(1, [5000, 5000])).toEqual([1, 0])
    expect(repartir(3, [5000, 5000])).toEqual([2, 1])
    expect(repartir(5, [2000, 2000, 2000, 2000, 2000])).toEqual([1, 1, 1, 1, 1])
    expect(repartir(2, [2500, 2500, 2500, 2500])).toEqual([1, 1, 0, 0])
  })
  it('sempre fecha o total', () => {
    for (const total of [1, 7, 99, 1000, 10_000_000_000]) expect(repartir(total, [1234, 3333, 2500, 2933]).reduce((a, b) => a + b, 0)).toBe(total)
  })
})

describe('dividirEntrePessoas', () => {
  it('base e centavos extras, preservando a riqueza exata', () => {
    expect(dividirEntrePessoas(5_000_000, 990)).toEqual({ base: 5050, extra: 500 })
    expect(5050 * 490 + 5051 * 500).toBe(5_000_000)
    expect(dividirEntrePessoas(100, 3)).toEqual({ base: 33, extra: 1 })
  })
})

describe('calcularDistribuicao', () => {
  it('1.000 pessoas, média de R$ 100: 1% das pessoas e 50% da riqueza no A → 10 pessoas com R$ 5.000; B com 990 e R$ 50.000', () => {
    const d = calcularDistribuicao(1000, 100, [E(100, 5000), ultimo])
    expect(d.riquezaTotalCentavos).toBe(10_000_000)
    const [a, b] = d.grupos
    expect(a).toMatchObject({ pessoas: 10, riquezaCentavos: 5_000_000, saldoBase: 500_000, extra: 0, pctPessoas: 100, pctRiqueza: 5000 })
    expect(b).toMatchObject({ pessoas: 990, riquezaCentavos: 5_000_000, pctPessoas: 9900, pctRiqueza: 5000 })
    expect(d.valida).toBe(true)
    expect(somaPessoas(d)).toBe(1000)
    expect(somaRiqueza(d)).toBe(10_000_000)
    // o estado criado usa os saldos efetivos
    const estado = criarEstadoDosGrupos(gruposParaMotor(d))
    expect(estado.participantes.filter((p) => p.grupo === 'A').every((p) => p.saldo === 500_000)).toBe(true)
    expect(estado.participantes.filter((p) => p.grupo === 'B')).toHaveLength(990)
    expect(estado.total).toBe(10_000_000)
  })

  it('arredonda pessoas e divide centavos, fechando os totais exatamente', () => {
    // 10 pessoas com média de R$ 33 (R$ 330 = 33.000 centavos): 33,33% / 33,33% / restante
    const d = calcularDistribuicao(10, 33, [E(3333, 2000), E(3333, 3050), ultimo])
    expect(d.grupos.map((g) => g.pessoas)).toEqual([3, 3, 4]) // piso 3, 3, 3 e a pessoa que falta vai ao maior resto (o último)
    expect(d.grupos.map((g) => g.riquezaCentavos)).toEqual([6600, 10065, 16335])
    expect(d.grupos.map((g) => g.pctPessoas)).toEqual([3333, 3333, 3334])
    expect(somaPessoas(d)).toBe(10)
    expect(somaRiqueza(d)).toBe(33_000)
    // centavos: 16.335 / 4 = 4.083 com 3 centavos sobrando → 3 pessoas recebem 1 centavo a mais
    expect(d.grupos[2]).toMatchObject({ saldoBase: 4083, extra: 3 })
    expect(d.grupos[0]).toMatchObject({ saldoBase: 2200, extra: 0 })
    const estado = criarEstadoDosGrupos(gruposParaMotor(d))
    const doC = estado.participantes.filter((p) => p.grupo === 'C').map((p) => p.saldo).sort((x, y) => y - x)
    expect(doC).toEqual([4084, 4084, 4084, 4083])
    expect(estado.total).toBe(33_000)
    expect(estado.participantes.reduce((s, p) => s + p.saldo, 0)).toBe(33_000)
    expect(d.valida).toBe(true)
  })

  it('divisão de centavos dentro do grupo, com riqueza que não divide por pessoa', () => {
    // 3 pessoas com média de R$ 1: 300 centavos; o grupo A (2 pessoas) leva 100% de 33,33%... usa 2 grupos
    const d = calcularDistribuicao(3, 1, [E(6667, 3333), ultimo]) // A: 2 pessoas e 99,99 centavos → 100
    expect(somaRiqueza(d)).toBe(300)
    expect(somaPessoas(d)).toBe(3)
    for (const g of d.grupos) expect(g.saldoBase * g.pessoas + g.extra).toBe(g.riquezaCentavos)
  })

  it('o desempate de pessoas segue a ordem dos cartões', () => {
    const d = calcularDistribuicao(3, 100, [E(5000, 5000), ultimo])
    expect(d.grupos.map((g) => g.pessoas)).toEqual([2, 1])
  })

  it('um único grupo recebe 100% das pessoas e da riqueza', () => {
    const d = calcularDistribuicao(100, 100, [E(null, null)])
    expect(d.valida).toBe(true)
    expect(d.grupos[0]).toMatchObject({ pessoas: 100, riquezaCentavos: 1_000_000, pctPessoas: 10000, pctRiqueza: 10000, saldoBase: 10000 })
  })

  it('o último cartão mostra o que falta; passar de 100% marca o último cartão', () => {
    const ok = calcularDistribuicao(100, 100, [E(2500, 1000), E(2500, 4000), ultimo])
    expect(ok.grupos[2]).toMatchObject({ pctPessoas: 5000, pctRiqueza: 5000 })
    const passou = calcularDistribuicao(100, 100, [E(6000, 6000), E(6000, 6000), ultimo])
    expect(passou.valida).toBe(false)
    expect(passou.grupos[2]!.pctPessoas).toBeLessThan(0)
    expect(passou.grupos[2]!.erros.join(' ')).toContain('passa de 100%')
  })

  it('percentual em branco ou inválido marca o cartão e bloqueia', () => {
    const d = calcularDistribuicao(100, 100, [E(null, 5000), ultimo])
    expect(d.valida).toBe(false)
    expect(d.grupos[0]!.erros).toContain('Preencha os dois percentuais.')
    // o último ainda mostra o que falta, tratando o campo em branco como zero
    expect(d.grupos[1]!.pctPessoas).toBe(10000)
  })

  it('grupo sem pessoas fica marcado', () => {
    const d = calcularDistribuicao(10, 100, [E(100, 5000), ultimo]) // 1% de 10 pessoas = 0,1
    expect(d.grupos.map((g) => g.pessoas)).toEqual([0, 10])
    expect(d.valida).toBe(false)
    expect(d.grupos[0]!.erros).toContain('Este grupo ficaria sem pessoas.')
  })

  it('saldo individual calculado fora de R$ 1 a R$ 100.000 marca o cartão', () => {
    const baixo = calcularDistribuicao(2, 1, [E(5000, 100), ultimo]) // B com 2 centavos para 1 pessoa
    expect(baixo.valida).toBe(false)
    expect(baixo.grupos[0]!.erros.join(' ')).toContain('fora de R$ 1 a R$ 100.000')
    const alto = calcularDistribuicao(2, 100000, [E(5000, 10000), ultimo]) // A com R$ 200.000 para 1 pessoa
    expect(alto.valida).toBe(false)
    expect(alto.grupos[0]!.erros.join(' ')).toContain('fora de R$ 1 a R$ 100.000')
    // limites inclusive: exatamente R$ 1 e R$ 100.000
    expect(calcularDistribuicao(2, 100000, [E(5000, 5000), ultimo]).valida).toBe(true)
    expect(calcularDistribuicao(2, 1, [E(5000, 5000), ultimo]).valida).toBe(true)
  })

  it('o estado do motor rejeita um saldo calculado de R$ 100.000,01 (centavo extra acima do limite)', () => {
    expect(() => criarEstadoDosGrupos([{ pessoas: 3, saldoInicial: 100000, riquezaCentavos: 30_000_001 }])).toThrow(RangeError)
    expect(() => criarEstadoDosGrupos([{ pessoas: 3, saldoInicial: 100000, riquezaCentavos: 30_000_000 }])).not.toThrow()
    expect(riquezaDoGrupo({ pessoas: 2, saldoInicial: 5 })).toBe(1000)
  })

  it('para muitos grupos e valores variados, os totais sempre fecham', () => {
    const casos: [number, number, EntradaGrupo[]][] = [
      [997, 12345, [E(1234, 987), E(3333, 4321), E(777, 1), ultimo]],
      [1000, 100000, [E(1, 1), E(9999 - 1, 3), ultimo]],
      [41, 7, [E(2500, 3333), E(2500, 3333), E(2500, 3333), ultimo]],
    ]
    for (const [n, media, entradas] of casos) {
      const d = calcularDistribuicao(n, media, entradas)
      expect(somaPessoas(d)).toBe(n)
      expect(somaRiqueza(d)).toBe(n * media * 100)
      expect(d.grupos.reduce((s, g) => s + g.pctPessoas, 0)).toBe(10000)
    }
  })
})
