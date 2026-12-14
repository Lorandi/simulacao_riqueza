import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { iniciarAvancoRapido } from './avanco-rapido.ts'
import { criarEstadoDosGrupos, criarEstadoInicial, type EstadoInicial } from './estado.ts'
import { gruposLideres, totalDeLideranca } from './lideranca.ts'
import { criarPartida, type Partida } from './partida.ts'
import { criarReprodutor } from './reprodutor.ts'
import { type Aleatorio, type RegrasRodada } from './rodada.ts'
import { mensagemVencedor } from './vencedor.ts'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

function prng(semente: number): Aleatorio {
  let a = semente
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

type Caminho = 'manual' | 'reproducao' | 'resultado'

/** Joga a mesma partida por um dos três caminhos da página, com o mesmo sorteio determinístico. */
function jogar(caminho: Caminho, inicial: EstadoInicial, regras: RegrasRodada, limiteRodadas: number | null, semente = 7) {
  const sorteio = prng(semente) // um só gerador: as rodadas e o desempate consomem a mesma sequência nos três caminhos
  const partida = criarPartida(inicial, { limiteRodadas, aleatorio: sorteio })
  if (caminho === 'manual') {
    while (!partida.terminou) partida.avancar(regras)
  } else if (caminho === 'reproducao') {
    const reprodutor = criarReprodutor({ avancar: () => partida.avancar(regras), terminou: () => partida.terminou })
    reprodutor.reproduzir()
    for (let i = 0; i < 100_000 && reprodutor.reproduzindo; i++) vi.advanceTimersToNextTimer()
  } else {
    iniciarAvancoRapido({
      inicial, regras, aleatorio: sorteio, rodadasPorLote: 7,
      terminou: () => partida.terminou,
      aposRodada: (e) => partida.observar(e),
      aoProgresso: () => {},
      aoTerminar: (e) => partida.adotar(e),
    })
    for (let i = 0; i < 100_000 && !partida.terminou; i++) vi.advanceTimersToNextTimer()
  }
  return partida
}

const resumo = (p: Partida) => ({
  rodadas: p.estado.rodadas,
  motivo: p.resultado?.motivo,
  vencedor: p.resultado?.vencedor.id,
  saldos: p.estado.participantes.map((x) => x.saldo),
  lideranca: p.lideranca().pontos,
})

describe('limite de rodadas na simulação individual: os três caminhos', () => {
  const grupos = () => criarEstadoDosGrupos([{ pessoas: 8, saldoInicial: 100 }, { pessoas: 7, saldoInicial: 200 }, { pessoas: 6, saldoInicial: 400 }])
  const regras: RegrasRodada = { transferencia: 5, saldoCorte: 1 }

  it('param na rodada do limite, anunciam o mesmo vencedor e preservam os saldos finais', () => {
    const [m, r, f] = (['manual', 'reproducao', 'resultado'] as const).map((c) => jogar(c, grupos(), regras, 30))
    expect(m!.resultado?.motivo).toBe('maior-saldo')
    expect(m!.estado.rodadas).toBe(30)
    expect(m!.estado.restantes).toBeGreaterThan(1) // ainda há várias pessoas com saldo: o vencedor é o de maior saldo
    const maior = Math.max(...m!.estado.participantes.map((p) => p.saldo))
    expect(m!.resultado!.vencedor.saldo).toBe(maior)
    expect(resumo(r!)).toEqual(resumo(m!))
    expect(resumo(f!)).toEqual(resumo(m!))
  })

  it('contam a liderança uma vez por rodada (rodada 0 fora): o total é igual às rodadas jogadas', () => {
    for (const c of ['manual', 'reproducao', 'resultado'] as const) {
      const p = jogar(c, grupos(), regras, 30)
      expect(totalDeLideranca(p.lideranca())).toBeCloseTo(30, 9)
      expect(p.lideresDaRodada).toEqual(gruposLideres(p.estado.participantes))
    }
  })

  it('sem limite: termina por eliminação, igual nos três caminhos', () => {
    const inicial = () => criarEstadoDosGrupos([{ pessoas: 3, saldoInicial: 100 }, { pessoas: 3, saldoInicial: 100 }])
    const alto: RegrasRodada = { transferencia: 50, saldoCorte: 10 }
    const [m, r, f] = (['manual', 'reproducao', 'resultado'] as const).map((c) => jogar(c, inicial(), alto, null))
    expect(m!.resultado?.motivo).toBe('eliminacao')
    expect(m!.estado.restantes).toBe(1)
    expect(resumo(r!)).toEqual(resumo(m!))
    expect(resumo(f!)).toEqual(resumo(m!))
    expect(totalDeLideranca(m!.lideranca())).toBeCloseTo(m!.estado.rodadas, 9)
  })

  it('resta uma pessoa na última rodada permitida: vitória por eliminação', () => {
    // 2 pessoas, transferência de 100%: a primeira rodada elimina alguém. Limite 1 = a rodada em que isso acontece.
    const inicial = () => criarEstadoInicial({ participantes: 2, saldoInicial: 100 })
    for (const c of ['manual', 'reproducao', 'resultado'] as const) {
      const p = jogar(c, inicial(), { transferencia: 100, saldoCorte: 1 }, 1)
      expect(p.estado.rodadas).toBe(1)
      expect(p.resultado?.motivo).toBe('eliminacao')
    }
  })

  it('empate no topo no limite: sorteia uma só pessoa entre as empatadas, igual nos três caminhos', () => {
    // 4 pessoas iguais: após 1 rodada há duas com R$ 120,00 (as vencedoras das duas duplas): empate no topo.
    const inicial = () => criarEstadoDosGrupos([{ pessoas: 2, saldoInicial: 100 }, { pessoas: 2, saldoInicial: 100 }])
    const [m, r, f] = (['manual', 'reproducao', 'resultado'] as const).map((c) => jogar(c, inicial(), { transferencia: 20, saldoCorte: 1 }, 1))
    const topo = m!.estado.participantes.filter((p) => p.saldo === 12000)
    expect(topo).toHaveLength(2)
    expect(m!.resultado?.motivo).toBe('maior-saldo')
    expect(topo.map((p) => p.id)).toContain(m!.resultado!.vencedor.id)
    expect(resumo(r!)).toEqual(resumo(m!))
    expect(resumo(f!)).toEqual(resumo(m!))
  })

  it('o desempate dá chances iguais às empatadas', () => {
    const contagem = new Map<number, number>()
    for (let i = 0; i < 600; i++) {
      const p = criarPartida(criarEstadoDosGrupos([{ pessoas: 2, saldoInicial: 100 }, { pessoas: 2, saldoInicial: 100 }]), { limiteRodadas: 1, aleatorio: prng(1000 + i) })
      p.avancar({ transferencia: 20, saldoCorte: 1 })
      const id = p.resultado!.vencedor.id
      contagem.set(id, (contagem.get(id) ?? 0) + 1)
    }
    expect(contagem.size).toBeGreaterThan(1)
    // entre as duas empatadas de cada partida, cada uma vence cerca de metade das vezes
    for (const n of contagem.values()) expect(n).toBeGreaterThan(40)
  })

  it('o vencedor é decidido uma única vez e a mensagem informa o limite', () => {
    const p = jogar('manual', grupos(), regras, 12)
    const antes = p.resultado
    expect(p.resultado).toBe(antes)
    expect(mensagemVencedor(p.resultado!.vencedor, p.inicial.total, 12)).toMatch(/^#\d{2} venceu por maior saldo no limite de 12 rodadas, com R\$/)
  })

  it('os retratos não alcançados ficam nulos e o quadro mostra só os alcançados', () => {
    const p = jogar('manual', grupos(), regras, 3)
    expect(p.retratos.some((x) => x === null)).toBe(true)
    const quadro = p.estatisticas()!
    expect(quadro.indicadores.ativos.retratos.every((v) => v === null)).toBe(true)
  })

  it('avanço rápido interrompido mantém as rodadas e a liderança, e retoma a mesma partida', () => {
    const inicial = grupos()
    const partida = criarPartida(inicial, { limiteRodadas: 40, aleatorio: prng(3) })
    const aleatorio = prng(3)
    const iniciarLotes = (estado: EstadoInicial) =>
      iniciarAvancoRapido({
        inicial: estado, regras, aleatorio, rodadasPorLote: 5, terminou: () => partida.terminou,
        aposRodada: (e) => partida.observar(e), aoProgresso: () => {}, aoTerminar: (e) => partida.adotar(e),
      })
    const primeiro = iniciarLotes(partida.estado)
    vi.advanceTimersToNextTimer() // 5 rodadas
    vi.advanceTimersToNextTimer() // 10 rodadas
    primeiro.parar()
    expect(partida.estado.rodadas).toBe(10)
    expect(partida.terminou).toBe(false)
    expect(totalDeLideranca(partida.lideranca())).toBeCloseTo(10, 9)
    iniciarLotes(partida.estado) // retoma de onde parou
    for (let i = 0; i < 50 && !partida.terminou; i++) vi.advanceTimersToNextTimer()
    expect(partida.estado.rodadas).toBe(40)
    expect(totalDeLideranca(partida.lideranca())).toBeCloseTo(40, 9)
  })
})

describe('liderança da rodada', () => {
  it('mostra o grupo da pessoa mais rica; empate entre grupos lista os empatados', () => {
    expect(gruposLideres([{ saldo: 5, grupo: 'B' }, { saldo: 3, grupo: 'A' }])).toEqual(['B'])
    expect(gruposLideres([{ saldo: 5, grupo: 'B' }, { saldo: 5, grupo: 'A' }, { saldo: 5, grupo: 'B' }])).toEqual(['A', 'B'])
  })

  it('só existe depois da primeira rodada jogada', () => {
    const p = criarPartida(criarEstadoDosGrupos([{ pessoas: 2, saldoInicial: 100 }, { pessoas: 2, saldoInicial: 100 }]), { aleatorio: prng(1) })
    expect(p.lideresDaRodada).toBeNull()
    p.avancar({ transferencia: 20, saldoCorte: 1 })
    expect(p.lideresDaRodada).not.toBeNull()
  })

  it('empate de pessoas do mesmo grupo e de grupos divide o ponto entre as pessoas empatadas', () => {
    const p = criarPartida(criarEstadoDosGrupos([{ pessoas: 2, saldoInicial: 100 }, { pessoas: 2, saldoInicial: 100 }]), { limiteRodadas: 1, aleatorio: prng(5) })
    p.avancar({ transferencia: 20, saldoCorte: 1 })
    const topo = p.estado.participantes.filter((x) => x.saldo === 12000).map((x) => x.grupo)
    const pontos = p.lideranca().pontos
    for (const g of ['A', 'B']) expect(pontos[g]).toBeCloseTo(topo.filter((x) => x === g).length / topo.length, 12)
  })
})
