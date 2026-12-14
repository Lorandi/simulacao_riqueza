import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { criarReprodutor, validarVelocidade } from './reprodutor.ts'

function montar(rodadasAteFim = Infinity) {
  let rodadas = 0
  const r = criarReprodutor({
    avancar: () => { rodadas++ },
    terminou: () => rodadas >= rodadasAteFim,
  })
  return { r, rodadas: () => rodadas }
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('cadência', () => {
  it('começa pausado a 1× e sem temporizador', () => {
    const { r, rodadas } = montar()
    expect(r.reproduzindo).toBe(false)
    expect(r.velocidade).toBe(1)
    vi.advanceTimersByTime(10_000)
    expect(rodadas()).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('a primeira rodada ocorre após o intervalo, não imediatamente', () => {
    const { r, rodadas } = montar()
    r.reproduzir()
    expect(rodadas()).toBe(0)
    vi.advanceTimersByTime(999)
    expect(rodadas()).toBe(0)
    vi.advanceTimersByTime(1)
    expect(rodadas()).toBe(1)
  })

  it.each([[1, 1], [2, 2], [5, 5], [10, 10]] as const)('a %i× faz %i rodadas por segundo', (v, esperado) => {
    const { r, rodadas } = montar()
    r.definirVelocidade(v)
    r.reproduzir()
    vi.advanceTimersByTime(1000)
    expect(rodadas()).toBe(esperado)
    vi.advanceTimersByTime(1000)
    expect(rodadas()).toBe(esperado * 2)
  })
})

describe('rodada que consome tempo', () => {
  /** Relógio simulado: Date.now() (falso) + o trabalho que cada rodada "gasta". */
  function comCusto(custo: number) {
    let trabalho = 0
    const agora = () => Date.now() + trabalho
    const inicios: number[] = []
    const r = criarReprodutor({
      avancar: () => {
        inicios.push(agora())
        trabalho += custo
      },
      terminou: () => false,
      agora,
    })
    return { r, inicios }
  }

  it('conta o intervalo do início de cada rodada, descontando o custo', () => {
    const { r, inicios } = comCusto(30)
    r.definirVelocidade(10) // intervalo de 100 ms
    r.reproduzir()
    vi.advanceTimersByTime(100)
    expect(inicios).toHaveLength(1)
    vi.advanceTimersByTime(69) // 70 ms de espera + 30 ms de trabalho = 100 ms
    expect(inicios).toHaveLength(1)
    vi.advanceTimersByTime(1)
    expect(inicios).toHaveLength(2)
    vi.advanceTimersByTime(1000)
    // início a início, sempre 100 ms no relógio com trabalho
    for (let i = 1; i < inicios.length; i++) expect(inicios[i]! - inicios[i - 1]!).toBe(100)
  })

  it('se o custo passa do intervalo, agenda uma única próxima rodada sem acumular atraso', () => {
    const { r, inicios } = comCusto(250) // 10× = 100 ms de intervalo
    r.definirVelocidade(10)
    r.reproduzir()
    vi.advanceTimersByTime(100)
    expect(inicios).toHaveLength(1)
    // atraso 0: cada disparo executa exatamente uma rodada e deixa só um temporizador
    for (let esperado = 2; esperado <= 6; esperado++) {
      expect(vi.getTimerCount()).toBe(1)
      vi.advanceTimersToNextTimer()
      expect(inicios).toHaveLength(esperado)
    }
    expect(vi.getTimerCount()).toBe(1)
  })

  it('pausar durante a sequência cancela tudo', () => {
    const { r, inicios } = comCusto(30)
    r.definirVelocidade(10)
    r.reproduzir()
    vi.advanceTimersByTime(250)
    r.pausar()
    const n = inicios.length
    expect(vi.getTimerCount()).toBe(0)
    vi.advanceTimersByTime(2000)
    expect(inicios.length).toBe(n)
  })
})

describe('pausa e retomada', () => {
  it('pausar cancela o temporizador e retomar reinicia o intervalo', () => {
    const { r, rodadas } = montar()
    r.reproduzir()
    vi.advanceTimersByTime(1500)
    expect(rodadas()).toBe(1)
    r.pausar()
    expect(vi.getTimerCount()).toBe(0)
    vi.advanceTimersByTime(5000)
    expect(rodadas()).toBe(1)
    r.reproduzir()
    vi.advanceTimersByTime(999)
    expect(rodadas()).toBe(1)
    vi.advanceTimersByTime(1)
    expect(rodadas()).toBe(2)
  })

  it('reproduzir duas vezes não cria dois temporizadores', () => {
    const { r, rodadas } = montar()
    r.reproduzir()
    r.reproduzir()
    expect(vi.getTimerCount()).toBe(1)
    vi.advanceTimersByTime(1000)
    expect(rodadas()).toBe(1)
  })
})

describe('troca de velocidade', () => {
  it('substitui o temporizador e conta o intervalo a partir da mudança, sem rodada duplicada', () => {
    const { r, rodadas } = montar()
    r.reproduzir() // 1×: venceria em 1000 ms
    vi.advanceTimersByTime(900)
    r.definirVelocidade(10) // novo intervalo de 100 ms a partir de agora
    expect(vi.getTimerCount()).toBe(1)
    vi.advanceTimersByTime(99)
    expect(rodadas()).toBe(0) // o temporizador antigo (em 1000 ms) não disparou
    vi.advanceTimersByTime(1)
    expect(rodadas()).toBe(1)
    vi.advanceTimersByTime(100)
    expect(rodadas()).toBe(2)
    expect(vi.getTimerCount()).toBe(1)
  })

  it('reduzir a velocidade também reinicia a contagem', () => {
    const { r, rodadas } = montar()
    r.definirVelocidade(10)
    r.reproduzir()
    vi.advanceTimersByTime(50)
    r.definirVelocidade(1)
    vi.advanceTimersByTime(999)
    expect(rodadas()).toBe(0)
    vi.advanceTimersByTime(1)
    expect(rodadas()).toBe(1)
  })

  it('mudar a velocidade em pausa não inicia temporizador', () => {
    const { r, rodadas } = montar()
    r.definirVelocidade(5)
    expect(vi.getTimerCount()).toBe(0)
    vi.advanceTimersByTime(5000)
    expect(rodadas()).toBe(0)
  })
})

describe('cancelamento', () => {
  it('reiniciar (voltar à configuração) cancela o temporizador e volta a 1× em pausa', () => {
    const { r, rodadas } = montar()
    r.definirVelocidade(5)
    r.reproduzir()
    vi.advanceTimersByTime(400)
    expect(rodadas()).toBe(2)
    r.reiniciar()
    expect(vi.getTimerCount()).toBe(0)
    expect(r.reproduzindo).toBe(false)
    expect(r.velocidade).toBe(1)
    vi.advanceTimersByTime(5000)
    expect(rodadas()).toBe(2)
  })

  it('ao chegar ao fim, para e não deixa temporizador', () => {
    const { r, rodadas } = montar(3)
    r.reproduzir()
    vi.advanceTimersByTime(10_000)
    expect(rodadas()).toBe(3)
    expect(r.reproduzindo).toBe(false)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('não reproduz depois do fim', () => {
    const { r, rodadas } = montar(0)
    r.reproduzir()
    expect(r.reproduzindo).toBe(false)
    expect(vi.getTimerCount()).toBe(0)
    vi.advanceTimersByTime(5000)
    expect(rodadas()).toBe(0)
  })

  it('avisa a página quando a reprodução termina sozinha', () => {
    let n = 0
    let avisos = 0
    const r = criarReprodutor({ avancar: () => { n++ }, terminou: () => n >= 1, aoAlterar: () => { avisos++ } })
    r.reproduzir()
    vi.advanceTimersByTime(1000)
    expect(avisos).toBe(1)
    expect(r.reproduzindo).toBe(false)
  })
})

describe('validarVelocidade', () => {
  it('aceita 1, 2, 5 e 10', () => {
    for (const v of ['1', '2', '5', '10']) expect(validarVelocidade(v)).toBe('')
  })
  it('rejeita o resto com as opções aceitas', () => {
    for (const v of ['', '0', '3', '4', '11', '1.5', 'abc', '-1']) expect(validarVelocidade(v)).toBe('Use 1×, 2×, 5× ou 10×.')
  })
})
