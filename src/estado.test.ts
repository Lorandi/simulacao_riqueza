import { describe, expect, it } from 'vitest'
import { criarEstadoDosGrupos, criarEstadoInicial, criarEstadoPorGrupos, validarParticipantes, validarSaldoInicial } from './estado.ts'
import { formatarCentavos } from './money.ts'

describe('criarEstadoInicial', () => {
  it('usa centavos inteiros e calcula o total', () => {
    const e = criarEstadoInicial({ participantes: 3, saldoInicial: 250 })
    expect(e.participantes).toHaveLength(3)
    expect(e.participantes.every((p) => p.saldo === 25000 && Number.isInteger(p.saldo))).toBe(true)
    expect(e.total).toBe(75000)
  })

  it('gera ids distintos de 1 a N em ordem', () => {
    const e = criarEstadoInicial({ participantes: 1000, saldoInicial: 1 })
    const ids = e.participantes.map((p) => p.id)
    expect(new Set(ids).size).toBe(1000)
    expect(ids[0]).toBe(1)
    expect(ids[999]).toBe(1000)
  })

  it('começa com contadores zerados e todos restantes', () => {
    const e = criarEstadoInicial({ participantes: 100, saldoInicial: 100 })
    expect(e.eliminados).toBe(0)
    expect(e.rodadas).toBe(0)
    expect(e.restantes).toBe(100)
    expect(e.total).toBe(1_000_000)
  })

  it('aceita os limites e rejeita valores fora deles', () => {
    expect(() => criarEstadoInicial({ participantes: 2, saldoInicial: 1 })).not.toThrow()
    expect(() => criarEstadoInicial({ participantes: 1000, saldoInicial: 1000 })).not.toThrow()
    expect(() => criarEstadoInicial({ participantes: 1, saldoInicial: 100 })).toThrow(RangeError)
    expect(() => criarEstadoInicial({ participantes: 1001, saldoInicial: 100 })).toThrow(RangeError)
    expect(() => criarEstadoInicial({ participantes: 10, saldoInicial: 0 })).toThrow(RangeError)
    expect(() => criarEstadoInicial({ participantes: 10, saldoInicial: 100001 })).toThrow(RangeError)
    expect(() => criarEstadoInicial({ participantes: 10, saldoInicial: 100000 })).not.toThrow()
    expect(() => criarEstadoInicial({ participantes: 10.5, saldoInicial: 100 })).toThrow(RangeError)
  })
})

describe('limites máximos', () => {
  it('1.000 participantes a R$ 10.000: total inicial de R$ 10.000.000,00 (1.000.000.000 centavos)', () => {
    const e = criarEstadoInicial({ participantes: 1000, saldoInicial: 10000 })
    expect(e.total).toBe(1_000_000_000)
    expect(e.participantes.every((p) => p.saldo === 1_000_000)).toBe(true)
    expect(formatarCentavos(e.total)).toBe(formatarCentavos(1_000_000_000))
    expect(formatarCentavos(e.total).replace(/\s/g, ' ')).toBe('R$ 10.000.000,00')
  })

  it('R$ 100.000 por pessoa é aceito e R$ 100.001 é rejeitado, em qualquer grupo', () => {
    expect(() => criarEstadoInicial({ participantes: 2, saldoInicial: 100000 })).not.toThrow()
    expect(() => criarEstadoInicial({ participantes: 2, saldoInicial: 100001 })).toThrow(RangeError)
    expect(criarEstadoPorGrupos({ pessoas: 1, saldoInicial: 100000 }, { pessoas: 1, saldoInicial: 100000 }).total).toBe(20_000_000)
    expect(() => criarEstadoPorGrupos({ pessoas: 1, saldoInicial: 100001 }, { pessoas: 1, saldoInicial: 1 })).toThrow(RangeError)
    expect(() => criarEstadoPorGrupos({ pessoas: 1, saldoInicial: 1 }, { pessoas: 1, saldoInicial: 100001 })).toThrow(RangeError)
    expect(() => criarEstadoDosGrupos([{ pessoas: 1, saldoInicial: 1 }, { pessoas: 1, saldoInicial: 1 }, { pessoas: 1, saldoInicial: 100001 }])).toThrow(RangeError) // o terceiro grupo também
  })
})

describe('saldo máximo de R$ 100.000', () => {
  it('1.000 pessoas a R$ 100.000: saldo inicial total de R$ 100.000.000,00 (10.000.000.000 centavos)', () => {
    const e = criarEstadoDosGrupos([{ pessoas: 1000, saldoInicial: 100000 }])
    expect(e.total).toBe(10_000_000_000)
    expect(Number.isSafeInteger(e.total)).toBe(true)
    expect(formatarCentavos(e.total).replace(/\s/g, ' ')).toBe('R$ 100.000.000,00')
  })
})

describe('validação de limites', () => {
  it('participantes: 2 a 1000', () => {
    expect(validarParticipantes('2')).toBe('')
    expect(validarParticipantes('1000')).toBe('')
    expect(validarParticipantes('1')).toBe('O mínimo é 2.')
    expect(validarParticipantes('1001')).toBe('O máximo é 1000.')
    expect(validarParticipantes('')).not.toBe('')
    expect(validarParticipantes('abc')).not.toBe('')
  })

  it('saldo inicial: 1 a 100000', () => {
    expect(validarSaldoInicial('1')).toBe('')
    expect(validarSaldoInicial('1000')).toBe('')
    expect(validarSaldoInicial('10000')).toBe('')
    expect(validarSaldoInicial('100000')).toBe('')
    expect(validarSaldoInicial('0')).toBe('O mínimo é 1.')
    expect(validarSaldoInicial('100001')).toBe('O máximo é 100000.')
    expect(validarSaldoInicial('1.5')).not.toBe('')
  })
})
