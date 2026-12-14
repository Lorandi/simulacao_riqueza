import { describe, expect, it } from 'vitest'
import { criarEstadoInicial, type EstadoInicial } from './estado.ts'
import { calcularTransferencia, embaralhar, jogarRodada, vencedorDe, type Aleatorio } from './rodada.ts'

/** Aleatoriedade determinística: devolve os valores na ordem e conta as chamadas. */
function sequencia(valores: number[]): Aleatorio & { chamadas: () => number } {
  let i = 0
  const f = (() => valores[i++] ?? 0.99) as Aleatorio & { chamadas: () => number }
  f.chamadas = () => i
  return f
}

const regras = { transferencia: 20, saldoCorte: 1 }
const estadoCom = (saldos: number[]): EstadoInicial => {
  const participantes = saldos.map((saldo, i) => ({ id: i + 1, saldo }))
  const restantes = saldos.filter((s) => s > 0).length
  return { participantes, total: saldos.reduce((a, b) => a + b, 0), restantes, eliminados: saldos.length - restantes, rodadas: 0 }
}
const saldosDe = (e: EstadoInicial) => e.participantes.map((p) => p.saldo)

describe('calcularTransferencia', () => {
  it('20% de R$ 80 são R$ 16', () => expect(calcularTransferencia(8000, 20)).toBe(1600))
  it('10% de R$ 10,55 arredonda para R$ 1,06', () => expect(calcularTransferencia(1055, 10)).toBe(106))
  it('arredonda para baixo abaixo da metade', () => expect(calcularTransferencia(1054, 10)).toBe(105))
})

describe('embaralhar', () => {
  it('é uma permutação e não altera a entrada', () => {
    const entrada = [1, 2, 3, 4, 5]
    const saida = embaralhar(entrada, Math.random)
    expect(entrada).toEqual([1, 2, 3, 4, 5])
    expect([...saida].sort()).toEqual([1, 2, 3, 4, 5])
  })
})

describe('jogarRodada', () => {
  it('três pessoas a R$ 100 e 20%: R$ 120, R$ 100 e R$ 80, total R$ 300', () => {
    const inicial = criarEstadoInicial({ participantes: 3, saldoInicial: 100 })
    // embaralhar (2 sorteios, ordem mantida) + 1 aposta que o primeiro da dupla vence
    const r = jogarRodada(inicial, regras, sequencia([0.99, 0.99, 0.1]))
    expect(saldosDe(r)).toEqual([12000, 10000, 8000])
    expect(r.participantes.map((p) => p.id)).toEqual([1, 3, 2]) // ordenado por saldo
    expect(r.total).toBe(30000)
    expect(r.rodadas).toBe(1)
    expect(r.restantes).toBe(3)
    expect(r.eliminados).toBe(0)
  })

  it('não altera o estado recebido', () => {
    const inicial = criarEstadoInicial({ participantes: 3, saldoInicial: 100 })
    jogarRodada(inicial, regras, sequencia([0.99, 0.99, 0.1]))
    expect(saldosDe(inicial)).toEqual([10000, 10000, 10000])
    expect(inicial.rodadas).toBe(0)
  })

  it('quem tem R$ 120 perde para quem tem R$ 80: transfere R$ 16', () => {
    const r = jogarRodada(estadoCom([12000, 8000]), regras, sequencia([0.99, 0.9]))
    expect(r.participantes.find((p) => p.id === 1)!.saldo).toBe(10400)
    expect(r.participantes.find((p) => p.id === 2)!.saldo).toBe(9600)
    expect(r.total).toBe(20000)
  })

  it('perdedor com R$ 1,02 e corte R$ 1 entrega todo o saldo e é eliminado', () => {
    // id 1 (R$ 1,02) perde para id 2 (R$ 5,00): 20% de 1,02 = 0,20 -> sobra 0,82 <= corte
    const r = jogarRodada(estadoCom([102, 500]), regras, sequencia([0.99, 0.9]))
    expect(saldosDe(r)).toEqual([602, 0])
    expect(r.participantes.map((p) => p.id)).toEqual([2, 1])
    expect(r.total).toBe(602)
    expect(r.restantes).toBe(1)
    expect(r.eliminados).toBe(1)
  })

  it('com corte de R$ 10 (padrão), quem fica em R$ 9,60 é eliminado; com corte de R$ 1, não', () => {
    // id 1 (R$ 12) perde para id 2 (R$ 500): 20% de R$ 12 = R$ 2,40 → sobra R$ 9,60
    const comCorte = (saldoCorte: number) => jogarRodada(estadoCom([1200, 50000]), { transferencia: 20, saldoCorte }, sequencia([0.99, 0.9]))
    const r10 = comCorte(10)
    expect(saldosDe(r10)).toEqual([51200, 0])
    expect(r10.restantes).toBe(1)
    const r1 = comCorte(1)
    expect(saldosDe(r1)).toEqual([50240, 960])
    expect(r1.restantes).toBe(2)
  })

  it('perdedor acima do corte após a aposta não é eliminado', () => {
    const r = jogarRodada(estadoCom([10000, 10000]), regras, sequencia([0.99, 0.9]))
    expect(saldosDe(r)).toEqual([12000, 8000])
    expect(r.eliminados).toBe(0)
  })

  it('exclui eliminados do sorteio e mantém seu saldo zerado', () => {
    const aleatorio = sequencia([0.99, 0.1])
    const r = jogarRodada(estadoCom([0, 10000, 10000]), regras, aleatorio)
    expect(aleatorio.chamadas()).toBe(2) // 1 sorteio de 2 pessoas + 1 aposta
    expect(r.participantes.at(-1)).toEqual({ id: 1, saldo: 0 })
    expect(r.eliminados).toBe(1)
    expect(r.total).toBe(20000)
  })

  it('com número ímpar, quem sobra mantém o saldo', () => {
    const r = jogarRodada(estadoCom([10000, 10000, 10000]), regras, sequencia([0.99, 0.99, 0.1]))
    expect(r.participantes.find((p) => p.id === 3)!.saldo).toBe(10000)
  })

  it('empates mantêm a ordem anterior', () => {
    const r = jogarRodada(estadoCom([5000, 5000, 5000, 5000]), { transferencia: 100, saldoCorte: 1 }, sequencia([0.99, 0.99, 0.99, 0.1, 0.1]))
    // 1 vence 2 e 3 vence 4 (100%): saldos 100,0,100,0 -> ordem 1,3 depois 2,4
    expect(r.participantes.map((p) => p.id)).toEqual([1, 3, 2, 4])
  })

  it('termina com um sobrevivente, que vence, e não joga mais rodadas', () => {
    const r = jogarRodada(estadoCom([102, 500]), regras, sequencia([0.99, 0.9]))
    expect(vencedorDe(r)).toEqual({ id: 2, saldo: 602 })
    const depois = jogarRodada(r, regras, sequencia([]))
    expect(depois).toBe(r)
    expect(depois.rodadas).toBe(1)
  })

  it('sem vencedor enquanto houver mais de um restante', () => {
    expect(vencedorDe(criarEstadoInicial({ participantes: 3, saldoInicial: 100 }))).toBeNull()
  })

  it('conserva o total em muitas rodadas com sorteio real', () => {
    let e = criarEstadoInicial({ participantes: 50, saldoInicial: 37 })
    const total = e.total
    for (let i = 0; i < 2000 && e.restantes > 1; i++) {
      e = jogarRodada(e, { transferencia: 33, saldoCorte: 5 }, Math.random)
      expect(e.total).toBe(total)
      expect(e.participantes.every((p) => Number.isInteger(p.saldo) && p.saldo >= 0)).toBe(true)
    }
  })
})

describe('base da transferência: menor saldo da dupla ou saldo de quem perdeu', () => {
  const base = (b: 'menor' | 'perdedor' | undefined, transferencia = 20, saldoCorte = 1) => ({ transferencia, saldoCorte, baseTransferencia: b })
  /** id 1 = R$ 100 e id 2 = R$ 500; o embaralhamento mantém a ordem e a aposta decide quem perde. */
  const duelo = (b: 'menor' | 'perdedor' | undefined, quemPerde: 'cem' | 'quinhentos', transferencia?: number, saldos = [10000, 50000], saldoCorte?: number) =>
    jogarRodada(estadoCom(saldos), base(b, transferencia, saldoCorte), sequencia([0.99, quemPerde === 'cem' ? 0.9 : 0.1]))
  // aposta < 0,5: o primeiro da dupla (R$ 100) vence → R$ 500 perde; aposta ≥ 0,5: o segundo (R$ 500) vence → R$ 100 perde

  it('R$ 100 perde para R$ 500 a 20%: transfere R$ 20 nos dois modos', () => {
    for (const b of ['menor', 'perdedor'] as const) {
      const r = duelo(b, 'cem')
      expect(saldosDe(r)).toEqual([52000, 8000]) // vencedor R$ 520, perdedor R$ 80
      expect(r.total).toBe(60000)
    }
  })

  it('R$ 500 perde para R$ 100 a 20%: R$ 20 no menor saldo da dupla e R$ 100 no saldo de quem perdeu', () => {
    const menor = duelo('menor', 'quinhentos')
    expect(saldosDe(menor)).toEqual([48000, 12000]) // R$ 500 → R$ 480; R$ 100 → R$ 120
    const perdedor = duelo('perdedor', 'quinhentos')
    expect(saldosDe(perdedor)).toEqual([40000, 20000]) // R$ 500 → R$ 400; R$ 100 → R$ 200
    expect(menor.total).toBe(60000)
    expect(perdedor.total).toBe(60000)
  })

  it('alterar o percentual afeta os dois modos: a 30%, R$ 30 ou R$ 150', () => {
    expect(saldosDe(duelo('menor', 'quinhentos', 30))).toEqual([47000, 13000]) // −R$ 30
    expect(saldosDe(duelo('perdedor', 'quinhentos', 30))).toEqual([35000, 25000]) // −R$ 150
    // e quem tem R$ 100 e perde continua transferindo 30% de R$ 100 nos dois
    expect(saldosDe(duelo('menor', 'cem', 30))).toEqual([53000, 7000])
    expect(saldosDe(duelo('perdedor', 'cem', 30))).toEqual([53000, 7000])
  })

  it('sem a opção (regras antigas), vale o menor saldo da dupla', () => {
    expect(saldosDe(duelo(undefined, 'quinhentos'))).toEqual(saldosDe(duelo('menor', 'quinhentos')))
  })

  it('o arredondamento ao centavo mais próximo vale nos dois modos (10% de R$ 10,55 = R$ 1,06)', () => {
    // perdedor com R$ 10,55 (1055 centavos) contra R$ 500: 10% = 105,5 → 106 nos dois modos
    for (const b of ['menor', 'perdedor'] as const) {
      const r = jogarRodada(estadoCom([50000, 1055]), base(b, 10), sequencia([0.99, 0.1])) // id 1 (R$ 500) vence; id 2 (R$ 10,55) perde
      const perdedor = r.participantes.find((p) => p.id === 2)!
      expect(perdedor.saldo).toBe(1055 - 106)
    }
    // no modo do saldo de quem perdeu, 10% de R$ 500 = R$ 50 (sem arredondar)
    const r = jogarRodada(estadoCom([50000, 1055]), base('perdedor', 10), sequencia([0.99, 0.9])) // id 2 vence; id 1 (R$ 500) perde
    expect(r.participantes.find((p) => p.id === 1)!.saldo).toBe(50000 - 5000)
    expect(r.participantes.find((p) => p.id === 2)!.saldo).toBe(1055 + 5000)
    // arredondamento da metade para cima no saldo de quem perdeu: 10% de R$ 10,55
    const meio = jogarRodada(estadoCom([1055, 50000]), base('perdedor', 10), sequencia([0.99, 0.9])) // id 2 vence; id 1 (R$ 10,55) perde
    expect(meio.participantes.find((p) => p.id === 1)!.saldo).toBe(1055 - 106)
  })

  it('a eliminação por saldo de corte continua nos dois modos', () => {
    // perdedor com R$ 12 contra R$ 500, 20%: transfere R$ 2,40 (nos dois modos, pois R$ 12 é o menor saldo) → sobra R$ 9,60 ≤ R$ 10
    for (const b of ['menor', 'perdedor'] as const) {
      const r = jogarRodada(estadoCom([1200, 50000]), base(b, 20, 10), sequencia([0.99, 0.9])) // id 2 vence; id 1 perde
      expect(saldosDe(r)).toEqual([51200, 0])
      expect(r.eliminados).toBe(1)
      expect(r.restantes).toBe(1)
    }
    // no modo do saldo de quem perdeu, R$ 500 perdendo 100% fica com R$ 0 e é eliminado
    const todo = jogarRodada(estadoCom([50000, 10000]), base('perdedor', 100, 10), sequencia([0.99, 0.9])) // id 2 (R$ 100) vence; id 1 (R$ 500) perde tudo
    expect(saldosDe(todo)).toEqual([60000, 0])
    expect(todo.eliminados).toBe(1)
    // cortes diferentes entre os modos: R$ 150 de transferência deixa R$ 350, acima do corte; a R$ 400 de corte, elimina
    const acima = jogarRodada(estadoCom([50000, 10000]), base('perdedor', 30, 10), sequencia([0.99, 0.9]))
    expect(acima.participantes.find((p) => p.id === 1)!.saldo).toBe(35000)
    const elimina = jogarRodada(estadoCom([50000, 10000]), { transferencia: 30, saldoCorte: 99, baseTransferencia: 'perdedor' }, sequencia([0.99, 0.9]))
    expect(elimina.participantes.find((p) => p.id === 1)!.saldo).toBe(35000) // corte máximo é R$ 99: continua acima
  })

  it('a conservação do total e a chance de 50/50 não mudam com a base', () => {
    for (const b of ['menor', 'perdedor'] as const) {
      let e = estadoCom(Array.from({ length: 20 }, (_, i) => (i + 1) * 1000))
      const total = e.total
      for (let i = 0; i < 300 && e.restantes > 1; i++) {
        e = jogarRodada(e, base(b, 35, 5), Math.random)
        expect(e.total).toBe(total)
      }
    }
    // chance 50/50: aposta < 0,5 favorece o primeiro da dupla e ≥ 0,5 o segundo, nos dois modos
    for (const b of ['menor', 'perdedor'] as const) {
      expect(jogarRodada(estadoCom([10000, 10000]), base(b), sequencia([0.99, 0.4999])).participantes.find((p) => p.id === 1)!.saldo).toBeGreaterThan(10000)
      expect(jogarRodada(estadoCom([10000, 10000]), base(b), sequencia([0.99, 0.5])).participantes.find((p) => p.id === 2)!.saldo).toBeGreaterThan(10000)
    }
  })
})
