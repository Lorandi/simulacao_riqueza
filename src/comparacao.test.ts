import { describe, expect, it } from 'vitest'
import { compararVitorias, montarRelatorio, type ConfigExperimento } from './experimento.ts'

const config = (pessoas: number[], execucoes = 100): ConfigExperimento => ({
  grupos: pessoas.map((p) => ({ pessoas: p, saldoInicial: 100 })),
  regras: { transferencia: 20, saldoCorte: 10 },
  execucoes,
})
const relatorio = (pessoas: number[], vitorias: Record<string, number>, concluidas = 100, solicitadas = 100) =>
  montarRelatorio(config(pessoas, solicitadas), vitorias, Array(concluidas).fill(10))

/** Célula da linha `l` e da coluna `c` (letras). */
const celula = (pessoas: number[], vitorias: Record<string, number>, l: string, c: string, concluidas = 100) => {
  const comp = compararVitorias(relatorio(pessoas, vitorias, concluidas))!
  return comp.celulas[comp.grupos.indexOf(l)]![comp.grupos.indexOf(c)]!
}

describe('Vitórias por pessoa: critérios de aceite', () => {
  // 100 execuções: A 50 pessoas e 35 vitórias, B 150 e 40, C 300 e 17, D 500 e 8
  const pessoas = [50, 150, 300, 500]
  const vitorias = { A: 35, B: 40, C: 17, D: 8 }

  it('linha A, coluna D: 43,75×', () => {
    const c = celula(pessoas, vitorias, 'A', 'D')
    expect(c.texto).toBe('43,75×')
    expect(c.valor).toBeCloseTo(43.75, 12)
    expect(c.destaque).toBe(true)
  })

  it('linha D, coluna A: 0,02×', () => {
    const c = celula(pessoas, vitorias, 'D', 'A')
    expect(c.texto).toBe('0,02×')
    expect(c.valor).toBeCloseTo(0.016 / 0.7, 12)
    expect(c.destaque).toBe(false)
  })

  it('linha B, coluna C: 4,71× com o tooltip do exemplo', () => {
    const c = celula(pessoas, vitorias, 'B', 'C')
    expect(c.texto).toBe('4,71×')
    expect(c.tooltip).toBe('Grupo B teve 4,71× a taxa de vitória por pessoa do Grupo C.')
    expect(c.destaque).toBe(true)
  })

  it('diagonal: 1× e tooltip "Grupo A comparado consigo mesmo", sem destaque', () => {
    const c = celula(pessoas, vitorias, 'A', 'A')
    expect(c.texto).toBe('1×')
    expect(c.tooltip).toBe('Grupo A comparado consigo mesmo')
    expect(c.diagonal).toBe(true)
    expect(c.destaque).toBe(false)
    expect(celula(pessoas, vitorias, 'C', 'C').tooltip).toBe('Grupo C comparado consigo mesmo')
  })

  it('mesmos grupos nas linhas e nas colunas, na ordem do cenário (A primeiro)', () => {
    const comp = compararVitorias(relatorio(pessoas, vitorias))!
    expect(comp.grupos).toEqual(['A', 'B', 'C', 'D'])
    expect(comp.celulas).toHaveLength(4)
    for (const [i, linha] of comp.celulas.entries()) {
      expect(linha.map((c) => c.coluna)).toEqual(['A', 'B', 'C', 'D'])
      expect(linha.every((c) => c.linha === comp.grupos[i])).toBe(true)
    }
  })
})

describe('Vitórias por pessoa: normalização e direção', () => {
  it('grupos de tamanhos diferentes: mesmas vitórias, mas o grupo menor tem taxa por pessoa maior', () => {
    // A: 100 pessoas e 10 vitórias (0,1 por pessoa); B: 10 pessoas e 10 vitórias (1 por pessoa)
    expect(celula([100, 10], { A: 10, B: 10 }, 'A', 'B', 20).valor).toBeCloseTo(0.1, 12)
    expect(celula([100, 10], { A: 10, B: 10 }, 'B', 'A', 20).valor).toBeCloseTo(10, 12)
  })

  it('o resultado independe do número de execuções concluídas (o fator se cancela)', () => {
    const a = celula([30, 70], { A: 6, B: 14 }, 'A', 'B', 20)
    const b = celula([30, 70], { A: 60, B: 140 }, 'A', 'B', 200)
    expect(a.valor).toBeCloseTo(b.valor!, 12)
    expect(a.valor).toBeCloseTo(((6 / 20) / 30) / ((14 / 20) / 70), 12)
  })

  it('a direção é linha ÷ coluna: as células espelhadas são inversas', () => {
    const ab = celula([50, 150], { A: 70, B: 30 }, 'A', 'B').valor!
    const ba = celula([50, 150], { A: 70, B: 30 }, 'B', 'A').valor!
    expect(ab * ba).toBeCloseTo(1, 12)
    expect(ab).toBeGreaterThan(1)
    expect(celula([50, 150], { A: 70, B: 30 }, 'A', 'B').tooltip).toMatch(/^Grupo A teve .* a taxa de vitória por pessoa do Grupo B\.$/)
  })

  it('usa valores sem arredondar no cálculo e arredonda só na exibição (até duas casas, formato brasileiro)', () => {
    const c = celula([3, 7], { A: 5, B: 95 }, 'A', 'B') // (5/3) ÷ (95/7) = 0,12280…
    expect(c.valor).toBeCloseTo((5 * 7) / (95 * 3), 12)
    expect(c.texto).toBe('0,12×')
    expect(celula([1, 1], { A: 1000, B: 3 }, 'A', 'B').texto).toBe('333,33×')
    expect(celula([2, 1], { A: 3, B: 4 }, 'A', 'B').texto).toBe('0,38×') // 1,5 ÷ 4 = 0,375
    expect(celula([1, 1], { A: 3, B: 2 }, 'A', 'B').texto).toBe('1,5×')
  })

  it('destaque só acima de 1× (1,00× exibido não é destacado)', () => {
    expect(celula([1, 1], { A: 51, B: 49 }, 'A', 'B').destaque).toBe(true)
    expect(celula([1, 1], { A: 50, B: 50 }, 'A', 'B').destaque).toBe(false)
    expect(celula([500, 500], { A: 5001, B: 5000 }, 'A', 'B').destaque).toBe(false) // 1,0002× aparece como 1×
  })
})

describe('Vitórias por pessoa: grupos sem vitórias e sem execuções concluídas', () => {
  it('linha com zero vitória contra coluna com vitórias: 0×', () => {
    const c = celula([10, 10], { A: 0, B: 100 }, 'A', 'B')
    expect(c.texto).toBe('0×')
    expect(c.valor).toBe(0)
    expect(c.destaque).toBe(false)
  })

  it('coluna com zero vitória: "—" e o tooltip explica que a taxa de referência é zero', () => {
    const c = celula([10, 10], { A: 100, B: 0 }, 'A', 'B')
    expect(c.texto).toBe('—')
    expect(c.valor).toBeNull()
    expect(c.tooltip).toContain('taxa de referência é zero')
    expect(c.tooltip).toContain('Grupo B')
    // a diagonal de um grupo sem vitórias também não tem referência
    expect(celula([10, 10], { A: 100, B: 0 }, 'B', 'B').texto).toBe('—')
    // e a diagonal de um grupo com vitórias continua 1×
    expect(celula([10, 10], { A: 100, B: 0 }, 'A', 'A').texto).toBe('1×')
  })

  it('dois grupos sem vitórias (parcial) ficam com "—"', () => {
    const comp = compararVitorias(relatorio([10, 10, 10], { A: 5, B: 0, C: 0 }, 5, 100))!
    expect(comp.celulas[1]![2]!.texto).toBe('—')
    expect(comp.celulas[2]![0]!.texto).toBe('0×')
    expect(comp.celulas[0]![1]!.texto).toBe('—')
  })

  it('sem execuções concluídas: "—" em todas as células, com um tooltip que informa isso', () => {
    const comp = compararVitorias(relatorio([50, 150, 300], { A: 0, B: 0, C: 0 }, 0, 100))!
    for (const linha of comp.celulas) {
      for (const c of linha) {
        expect(c.texto).toBe('—')
        expect(c.valor).toBeNull()
        expect(c.tooltip).toContain('Nenhuma execução terminou com vencedor')
        expect(c.destaque).toBe(false)
      }
    }
  })

  it('relatório parcial: usa só as execuções concluídas (as solicitadas não entram na conta)', () => {
    const parcial = relatorio([50, 150], { A: 3, B: 4 }, 7, 1000)
    expect(parcial.parcial).toBe(true)
    const cheio = relatorio([50, 150], { A: 3, B: 4 }, 7, 7)
    expect(compararVitorias(parcial)!.celulas[0]![1]!.valor).toBeCloseTo(compararVitorias(cheio)!.celulas[0]![1]!.valor!, 12)
    expect(compararVitorias(parcial)!.celulas[0]![1]!.valor).toBeCloseTo((3 / 50) / (4 / 150), 12)
  })

  it('só aparece com dois ou mais grupos', () => {
    expect(compararVitorias(relatorio([100], { A: 100 }))).toBeNull()
    expect(compararVitorias(relatorio([10, 10], { A: 50, B: 50 }))).not.toBeNull()
  })
})

describe('Vitórias por pessoa: arredondamento do texto e do destaque', () => {
  it('"0×" é só para zero vitórias; razão positiva que arredonda para zero vira "<0,01×"', () => {
    // dois grupos de 500 pessoas: 1 vitória contra 999 → razão 1/999 ≈ 0,001
    const pequeno = celula([500, 500], { A: 1, B: 999 }, 'A', 'B', 1000)
    expect(pequeno.valor).toBeCloseTo(1 / 999, 12)
    expect(pequeno.valor).toBeGreaterThan(0)
    expect(pequeno.texto).toBe('<0,01×')
    expect(pequeno.destaque).toBe(false)
    expect(pequeno.tooltip).toBe('Grupo A teve menos de 0,01× a taxa de vitória por pessoa do Grupo B.')
    // a direção inversa é grande, e com zero vitórias o "0×" continua valendo
    expect(celula([500, 500], { A: 1, B: 999 }, 'B', 'A', 1000).texto).toBe('999×')
    const zero = celula([500, 500], { A: 0, B: 1000 }, 'A', 'B', 1000)
    expect(zero.texto).toBe('0×')
    expect(zero.valor).toBe(0)
    expect(zero.tooltip).toBe('Grupo A teve 0× a taxa de vitória por pessoa do Grupo B.')
  })

  it('o limite do "<0,01×": 0,005 arredonda para 0,01 (metade para cima) e 0,00498 vira "<0,01×"', () => {
    expect(celula([500, 500], { A: 5, B: 1000 }, 'A', 'B', 1005).texto).toBe('0,01×') // 5/1000 = 0,005
    expect(celula([500, 500], { A: 1, B: 100 }, 'A', 'B', 101).texto).toBe('0,01×') // 0,01
    expect(celula([500, 500], { A: 1, B: 201 }, 'A', 'B', 202).texto).toBe('<0,01×') // 1/201 ≈ 0,00498
  })

  it('1,005 aparece como "1,01×" e recebe o destaque (grupos do mesmo tamanho, 201 contra 200)', () => {
    const c = celula([100, 100], { A: 201, B: 200 }, 'A', 'B', 401)
    expect(c.valor).toBeCloseTo(1.005, 12)
    expect(c.texto).toBe('1,01×')
    expect(c.destaque).toBe(true)
    expect(c.tooltip).toBe('Grupo A teve 1,01× a taxa de vitória por pessoa do Grupo B.')
    // o espelho (0,995) arredonda para 1× e não é destacado
    const espelho = celula([100, 100], { A: 201, B: 200 }, 'B', 'A', 401)
    expect(espelho.texto).toBe('1×')
    expect(espelho.destaque).toBe(false)
  })

  it('valores exibidos como "1×" ficam sem destaque, e o texto e o destaque usam o mesmo arredondamento', () => {
    for (const [a, b] of [[1004, 1000], [1000, 1000], [999, 1000], [1005, 1000], [1006, 1000], [1014, 1000], [1015, 1000]] as const) {
      const c = celula([500, 500], { A: a, B: b }, 'A', 'B', a + b)
      const exibido = Number(c.texto.replace('×', '').replace(',', '.'))
      expect(c.destaque).toBe(exibido > 1)
    }
    expect(celula([500, 500], { A: 1004, B: 1000 }, 'A', 'B', 2004).texto).toBe('1×')
    expect(celula([500, 500], { A: 1004, B: 1000 }, 'A', 'B', 2004).destaque).toBe(false)
    expect(celula([500, 500], { A: 1005, B: 1000 }, 'A', 'B', 2005).texto).toBe('1,01×')
  })

  it('preserva a direção linha ÷ coluna e o "—" quando a referência é zero ou não há execuções', () => {
    expect(celula([10, 10], { A: 100, B: 0 }, 'A', 'B').texto).toBe('—')
    expect(compararVitorias(relatorio([10, 10], { A: 0, B: 0 }, 0))!.celulas[0]![1]!.texto).toBe('—')
    expect(celula([10, 30], { A: 20, B: 20 }, 'A', 'B').valor).toBeCloseTo(3, 12) // A tem a taxa por pessoa maior
  })
})
