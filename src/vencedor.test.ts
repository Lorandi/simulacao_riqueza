import { describe, expect, it } from 'vitest'
import { criarEstadoInicial } from './estado.ts'
import { formatarCentavos } from './money.ts'
import { jogarRodada, vencedorDe } from './rodada.ts'
import { mensagemVencedor } from './vencedor.ts'

describe('mensagemVencedor', () => {
  it('inclui "todo o dinheiro inicial" quando o saldo é igual ao total guardado ao iniciar', () => {
    expect(mensagemVencedor({ id: 7, saldo: 75000 }, 75000)).toBe(`#07 venceu com ${formatarCentavos(75000)} — todo o dinheiro inicial`)
  })

  it('não inclui quando o estado final tem total divergente do inicial', () => {
    const msg = mensagemVencedor({ id: 7, saldo: 70000 }, 75000)
    expect(msg).toBe(`#07 venceu com ${formatarCentavos(70000)}`)
    expect(msg).not.toContain('todo o dinheiro inicial')
  })

  it('usa o total inicial guardado, não o total do estado final', () => {
    // Estado final adulterado: total e saldo coerentes entre si, mas diferentes do inicial.
    const inicial = criarEstadoInicial({ participantes: 2, saldoInicial: 100 })
    const final = { ...jogarRodada(inicial, { transferencia: 100, saldoCorte: 1 }, () => 0.1), total: 5000 }
    const vencedor = { ...vencedorDe(final)!, saldo: 5000 }
    expect(vencedor.saldo).toBe(final.total) // comparar com o total atual daria "verdadeiro"
    expect(mensagemVencedor(vencedor, inicial.total)).not.toContain('todo o dinheiro inicial')
  })

  it('com um fim real, o vencedor leva todo o dinheiro inicial', () => {
    const inicial = criarEstadoInicial({ participantes: 2, saldoInicial: 100 })
    const final = jogarRodada(inicial, { transferencia: 100, saldoCorte: 1 }, () => 0.1)
    expect(mensagemVencedor(vencedorDe(final)!, inicial.total)).toContain('todo o dinheiro inicial')
  })
})
