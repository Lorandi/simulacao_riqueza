import { describe, expect, it } from 'vitest'
import { calcularConcentracao, cortesDasFaixas } from './concentracao.ts'

const iguais = (n: number, saldo = 10000) => Array<number>(n).fill(saldo)
const pessoas = (s: number[]) => calcularConcentracao(s).map((f) => f.pessoas)
const rotulos = (s: number[]) => calcularConcentracao(s).map((f) => f.rotulo)

describe('cortesDasFaixas', () => {
  it('segue as fórmulas da especificação', () => {
    expect(cortesDasFaixas(100)).toEqual([1, 10, 50, 100])
    expect(cortesDasFaixas(101)).toEqual([1, 10, 51, 101])
    expect(cortesDasFaixas(1000)).toEqual([10, 100, 500, 1000])
    expect(cortesDasFaixas(2)).toEqual([1, 1, 1, 2])
  })
})

describe('calcularConcentracao', () => {
  it('100 saldos iguais: 1%, 9%, 40% e 50%, com os rótulos da especificação', () => {
    const r = calcularConcentracao(iguais(100))
    expect(r.map((f) => f.fracao)).toEqual([0.01, 0.09, 0.4, 0.5])
    expect(r.map((f) => f.rotulo)).toEqual([
      '1% mais rico · 1 pessoa',
      '9% seguintes · do 2º ao 10º lugar · 9 pessoas',
      '40% do meio · do 11º ao 50º lugar · 40 pessoas',
      '50% mais pobres · 50 pessoas',
    ])
  })

  it('um vencedor entre 100 participantes: 100%, 0%, 0% e 0% (eliminados contam na população)', () => {
    const r = calcularConcentracao([...iguais(99, 0), 1_000_000])
    expect(r.map((f) => f.fracao)).toEqual([1, 0, 0, 0])
    expect(r.map((f) => f.pessoas)).toEqual([1, 9, 40, 50])
  })

  it('101 participantes: faixas de 1, 9, 41 e 50 pessoas, com posições e quantidade reais', () => {
    expect(pessoas(iguais(101))).toEqual([1, 9, 41, 50])
    expect(rotulos(iguais(101))).toEqual([
      'Participante mais rico · 1 pessoa',
      'Do 2º ao 10º lugar · 9 pessoas',
      'Do 11º ao 51º lugar · 41 pessoas',
      'Mais pobres · do 52º ao 101º lugar · 50 pessoas',
    ])
  })

  it('2 participantes: só as duas faixas de uma pessoa', () => {
    const r = calcularConcentracao([9000, 1000])
    expect(r.map((f) => f.pessoas)).toEqual([1, 1])
    expect(r.map((f) => f.faixa)).toEqual([1, 4])
    expect(r.map((f) => f.fracao)).toEqual([0.9, 0.1])
    expect(r.map((f) => f.rotulo)).toEqual(['Participante mais rico · 1 pessoa', '50% mais pobres · 1 pessoa'])
  })

  it('omite faixas vazias (3 participantes: 1, 1 e 1 nas faixas 1, 3 e 4)', () => {
    const r = calcularConcentracao([300, 200, 100])
    expect(r.map((f) => f.faixa)).toEqual([1, 3, 4])
    expect(r.map((f) => f.de)).toEqual([1, 2, 3])
  })

  it('cada pessoa pertence a uma única faixa e as somas fecham com o total, para vários N', () => {
    for (const n of [2, 3, 5, 10, 11, 19, 20, 99, 100, 101, 150, 199, 250, 999, 1000]) {
      const saldos = Array.from({ length: n }, (_, i) => ((i * 7919) % 1013) * 100 + (i % 3))
      const r = calcularConcentracao(saldos)
      const total = saldos.reduce((a, b) => a + b, 0)
      expect(r.reduce((s, f) => s + f.pessoas, 0)).toBe(n)
      expect(r.reduce((s, f) => s + f.centavos, 0)).toBe(total)
      expect(r.reduce((s, f) => s + f.fracao, 0)).toBeCloseTo(1, 12)
      r.forEach((f, i) => {
        expect(f.de).toBe(i === 0 ? 1 : r[i - 1]!.ate + 1) // contíguas, sem sobreposição
        expect(f.pessoas).toBeGreaterThan(0)
      })
      expect(r.at(-1)!.ate).toBe(n)
      expect(r.at(-1)!.pessoas).toBe(Math.floor(n / 2))
    }
  })

  it('ordena pelo saldo atual, sem depender da ordem recebida', () => {
    const a = Array.from({ length: 100 }, (_, i) => (i + 1) * 100)
    const r1 = calcularConcentracao(a)
    const r2 = calcularConcentracao([...a].reverse())
    expect(r2).toEqual(r1)
    expect(r1[0]!.centavos).toBe(10000) // o mais rico tem 100,00
  })

  it('usa o tamanho real quando a faixa não é nominal (1% de 250 = 2 pessoas)', () => {
    expect(rotulos(iguais(250))[0]).toBe('Mais ricos · do 1º ao 2º lugar · 2 pessoas')
  })

  it('200 participantes: faixas nominais com 2, 18, 80 e 100 pessoas', () => {
    expect(pessoas(iguais(200))).toEqual([2, 18, 80, 100])
    expect(rotulos(iguais(200))[0]).toBe('1% mais rico · 2 pessoas')
  })

  it('população vazia ou total zero não quebra', () => {
    expect(calcularConcentracao([])).toEqual([])
    expect(calcularConcentracao(iguais(100, 0)).map((f) => f.fracao)).toEqual([0, 0, 0, 0])
  })
})
