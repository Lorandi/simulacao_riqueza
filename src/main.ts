import './style.css'
import { validar, validarLimiteRodadas, type CampoCompartilhado, type CampoSlider, type CartaoForm, type FormularioConfig, type Parametro } from './config.ts'
import { formatarCentesimos, validarPercentual } from './distribuicao.ts'
import { compararVitorias, formatarMediana, indicadoresDoCenario, formatarPercentual, iniciarExperimento, LIMITES_EXECUCOES, type Comparacao, type Experimento, type Relatorio, type ResultadoGrupo } from './experimento.ts'
import { contagemParaExibir, type CelulaPessoas, type Linha, type QuadroRetratos } from './retratos.ts'
import { adicionarGrupo, avaliarFormulario, cartaoInicial, criarEstadoDaConfiguracao, gruposParaMotor, LIMITES_SALDO_MEDIO, LIMITES_TOTAL_PESSOAS, removerGrupo } from './formulario.ts'
import { formatarPercentualLideranca, parcelasDeLideranca, totalDeLideranca, type Lideranca } from './lideranca.ts'
import { mensagemVencedor } from './vencedor.ts'
import { calcularConcentracao } from './concentracao.ts'
import { letraDoGrupo, MAX_GRUPOS, type EstadoInicial } from './estado.ts'
import { criarPartida, type Partida } from './partida.ts'
import { ROTULOS_BASE_TRANSFERENCIA, type BaseTransferencia, type RegrasRodada } from './rodada.ts'
import { iniciarAvancoRapido, type AvancoRapido } from './avanco-rapido.ts'
import { criarReprodutor, validarVelocidade, VELOCIDADES, type Velocidade } from './reprodutor.ts'
import { formatarCentavos, formatarReais, inteiro } from './money.ts'

/** Regras compartilhadas com slider e campo numérico sincronizados. */
const parametros: Record<CampoSlider, Parametro> = {
  execucoes: {
    id: 'execucoes', rotulo: 'Execuções do experimento', min: LIMITES_EXECUCOES.min, max: LIMITES_EXECUCOES.max,
    padrao: LIMITES_EXECUCOES.padrao, formatar: (v) => inteiro.format(v),
  },
  transferencia: {
    id: 'transferencia', rotulo: 'Transferência', min: 1, max: 100, padrao: 20,
    sufixo: '%', formatar: (v) => `${v}%`,
  },
  saldoCorte: {
    id: 'saldo-corte', rotulo: 'Saldo de corte', min: 1, max: 99, padrao: 10,
    prefixo: 'R$', formatar: formatarReais,
  },
}

/** Campos do topo da configuração: só campo numérico. */
const camposTopo: Record<'totalPessoas' | 'saldoMedio', Pick<Parametro, 'id' | 'rotulo' | 'min' | 'max' | 'padrao' | 'prefixo' | 'formatar'>> = {
  totalPessoas: { id: 'total-pessoas', rotulo: 'Total de pessoas', ...LIMITES_TOTAL_PESSOAS, formatar: (v) => inteiro.format(v) },
  saldoMedio: { id: 'saldo-medio', rotulo: 'Saldo inicial médio por pessoa', ...LIMITES_SALDO_MEDIO, prefixo: 'R$', formatar: formatarReais },
}

const chaves = Object.keys(parametros) as CampoSlider[]
const valores: FormularioConfig = {
  totalPessoas: LIMITES_TOTAL_PESSOAS.padrao,
  saldoMedio: LIMITES_SALDO_MEDIO.padrao,
  cartoes: [cartaoInicial()],
  transferencia: parametros.transferencia.padrao,
  baseTransferencia: 'menor',
  saldoCorte: parametros.saldoCorte.padrao,
  execucoes: parametros.execucoes.padrao,
  encerramento: 'vencedor',
  limiteRodadas: 10000,
}
const invalidos = new Set<CampoCompartilhado>()

/** Textos dos percentuais de cada cartão (o último cartão mostra o que falta e não usa os seus). */
let cartoes: CartaoForm[] = valores.cartoes

const campos = (...ks: CampoSlider[]) => ks.map((k) => campoHtml(parametros[k])).join('')

function campoHtml(p: Parametro): string {
  return `
  <div class="slider-field">
    <label for="${p.id}-valor">${p.rotulo}</label>
    <div class="number-field">
      ${p.prefixo ? `<span aria-hidden="true">${p.prefixo}</span>` : ''}
      <input id="${p.id}-valor" type="number" inputmode="numeric" step="1" min="${p.min}" max="${p.max}" value="${p.padrao}" aria-describedby="${p.id}-erro" required>
      ${p.sufixo ? `<span aria-hidden="true">${p.sufixo}</span>` : ''}
    </div>
    <p id="${p.id}-erro" class="field-error" aria-live="polite"></p>
    <input id="${p.id}" type="range" min="${p.min}" max="${p.max}" step="1" value="${p.padrao}" aria-label="${p.rotulo}">
    <div class="slider-limits" aria-hidden="true"><span>${p.formatar(p.min)}</span><span>${p.formatar(p.max)}</span></div>
  </div>`
}

function campoTopoHtml(k: 'totalPessoas' | 'saldoMedio'): string {
  const p = camposTopo[k]
  return `
  <div class="slider-field">
    <label for="${p.id}">${p.rotulo}</label>
    <div class="number-field">
      ${p.prefixo ? `<span aria-hidden="true">${p.prefixo}</span>` : ''}
      <input id="${p.id}" type="number" inputmode="numeric" step="1" min="${p.min}" max="${p.max}" value="${p.padrao}" aria-describedby="${p.id}-erro" required>
    </div>
    <p id="${p.id}-erro" class="field-error" aria-live="polite"></p>
  </div>`
}

/** Cor da etiqueta de um grupo: A e B fixas; as demais derivam da letra. */
function corDoGrupo(letra: string): string {
  if (letra === 'A') return '#3f6fa5'
  if (letra === 'B') return '#a5673f'
  return `hsl(${(letra.charCodeAt(0) * 67) % 360} 42% 36%)`
}
const etiquetaGrupo = (letra: string, extra = ''): string =>
  `<span class="grupo" ${extra} style="background:${corDoGrupo(letra)}" title="Grupo ${letra}"><span class="sr-only">Grupo </span>${letra}</span>`

document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
<div class="wrap">
  <header class="hero">
    <div>
      <h1>Distribuição de riqueza</h1>
      <p>Configure um cenário e veja como a riqueza muda a cada rodada.</p>
    </div>
    <button id="abrir-ajuda" class="ajuda-abrir" type="button" aria-haspopup="dialog" aria-controls="modal-ajuda">Como funciona</button>
  </header>

  <dialog id="modal-ajuda" class="modal modal-ajuda" aria-labelledby="ajuda-titulo">
    <div class="ajuda-cabecalho">
      <h2 id="ajuda-titulo">Como funciona o simulador</h2>
      <form method="dialog">
        <button type="submit" autofocus>Fechar</button>
      </form>
    </div>
    <div class="ajuda-conteudo">
      <section>
        <h3>Configure o cenário</h3>
        <p>Defina quantas pessoas vão participar e o saldo inicial médio. Ao adicionar grupos, escolha que parcela das pessoas e da riqueza inicial cada grupo recebe.</p>
      </section>
      <section>
        <h3>Acompanhe as rodadas</h3>
        <p>A cada rodada, as pessoas com saldo são sorteadas em duplas, com 50% de chance de vitória para cada integrante. Quem perde transfere o percentual escolhido sobre o menor saldo da dupla ou sobre o próprio saldo.</p>
        <p>Se o saldo restante de quem perdeu ficar no valor de corte ou abaixo, a pessoa entrega o restante e sai da partida.</p>
      </section>
      <section>
        <h3>Entenda como a partida termina</h3>
        <p>Vence a última pessoa com saldo. Se o limite de rodadas chegar antes, vence quem tem o maior saldo naquele momento. Em caso de empate no topo, há um sorteio entre as pessoas empatadas.</p>
      </section>
      <section>
        <h3>Compare os resultados</h3>
        <p><strong>Iniciar simulação</strong> abre uma partida. <strong>Rodar experimento</strong> repete o cenário e resume as vitórias por grupo e a concentração da riqueza. A liderança indica quem tinha mais dinheiro ao fim de cada rodada.</p>
      </section>
    </div>
  </dialog>

  <section id="config" aria-labelledby="config-titulo">
    <h2 id="config-titulo" class="sr-only">Configuração inicial</h2>
    <div class="colunas">
      <div class="pilha">
        <section class="surface painel" aria-labelledby="populacao-titulo">
          <h2 id="populacao-titulo">População e riqueza</h2>
          <div class="params dupla">${campoTopoHtml('totalPessoas')}${campoTopoHtml('saldoMedio')}</div>
          <div class="riqueza" role="status">
            <span>Riqueza inicial total</span>
            <output id="riqueza-total"></output>
            <small id="riqueza-detalhe"></small>
          </div>
        </section>
        <section class="surface painel" aria-labelledby="grupos-titulo">
          <div class="cabecalho-grupos">
            <h2 id="grupos-titulo">Grupos</h2>
            <button id="adicionar" class="discreto" type="button">+ Adicionar grupo</button>
          </div>
          <p class="caption">Divida as pessoas e a riqueza inicial por percentuais. O último grupo recebe o que falta para completar 100%.</p>
          <div id="cartoes" class="cartoes"></div>
        </section>
      </div>
      <div class="pilha">
        <section class="surface painel" aria-labelledby="regras-titulo">
          <h2 id="regras-titulo">Regras da partida</h2>
          <div class="params dupla">${campos('transferencia', 'saldoCorte')}</div>
          <fieldset id="base-transferencia" class="modos">
            <legend>Calcular a transferência sobre</legend>
            <label><input type="radio" name="base-transferencia" value="menor" checked> ${ROTULOS_BASE_TRANSFERENCIA.menor}</label>
            <label><input type="radio" name="base-transferencia" value="perdedor"> ${ROTULOS_BASE_TRANSFERENCIA.perdedor}</label>
          </fieldset>
          <fieldset id="encerramento" class="modos">
            <legend>Quando encerrar cada execução?</legend>
            <label><input type="radio" name="encerramento" value="vencedor" checked> Até restar um vencedor</label>
            <label><input type="radio" name="encerramento" value="limite" aria-controls="campo-limite"> Até um máximo de rodadas</label>
          </fieldset>
          <div id="campo-limite" class="params campo-limite" hidden>
            <div class="slider-field">
              <label for="limite-rodadas">Máximo de rodadas por execução</label>
              <div class="number-field">
                <input id="limite-rodadas" type="number" inputmode="numeric" step="1" min="1" value="10000" aria-describedby="limite-rodadas-erro" required>
              </div>
              <p id="limite-rodadas-erro" class="field-error" aria-live="polite"></p>
            </div>
          </div>
        </section>
        <section class="surface painel" aria-labelledby="experimento-config-titulo">
          <h2 id="experimento-config-titulo">Experimento</h2>
          <div id="campos-experimento" class="params">${campos('execucoes')}</div>
        </section>
      </div>
    </div>
    <div class="acoes rodape">
      <button id="experimento" type="button">Rodar experimento</button>
      <button id="iniciar" class="primary" type="button">Iniciar simulação</button>
    </div>
  </section>

  <section id="relatorio" class="surface" aria-labelledby="rel-titulo" hidden>
    <h2 id="rel-titulo" tabindex="-1">Experimento</h2>
    <p id="rel-status" class="caption" role="status"></p>
    <div id="rel-corpo"></div>
  </section>

  <dialog id="modal-exp" class="modal" aria-labelledby="modal-titulo" aria-describedby="modal-contagem">
    <h2 id="modal-titulo">Experimento em andamento</h2>
    <div id="modal-barra" class="progresso" role="progressbar" aria-labelledby="modal-contagem" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
      <span id="modal-preenchimento"></span>
    </div>
    <p id="modal-contagem" class="modal-contagem" role="status"></p>
    <p id="modal-detalhe" class="modal-detalhe"></p>
    <h3 id="lid-modal-titulo" class="modal-sub">Liderança acumulada</h3>
    <div id="lid-barra" class="barra-lideranca" role="img" aria-labelledby="lid-modal-titulo"></div>
    <p id="lid-vazio" class="modal-detalhe">Aguardando a primeira rodada</p>
    <ul id="lid-legenda" class="legenda-lid-modal" aria-live="off"></ul>
    <button id="interromper" class="primary" type="button">Interromper</button>
  </dialog>

  <div id="dica-flutuante" class="dica-flutuante" role="tooltip" hidden></div>

  <main id="simulacao" hidden>
    <div id="barra" class="toolbar" role="group" aria-label="Controles da simulação">
      <button id="reproduzir" class="primary" type="button">Reproduzir</button>
      <button id="parar" type="button" hidden>Parar avanço rápido</button>
      <button id="mais" class="mais" type="button" aria-expanded="false" aria-controls="extras">Mais controles</button>
      <div id="extras" class="extras">
        <button id="rodada" type="button">Jogar uma rodada</button>
        <button id="resultado" type="button">Ir ao resultado</button>
        <div class="speed-field">
          <label for="velocidade-valor">Velocidade</label>
          <input id="velocidade" type="range" min="0" max="3" step="1" value="0" aria-label="Velocidade" aria-valuetext="1×">
          <div class="number-field">
            <input id="velocidade-valor" type="number" inputmode="numeric" step="1" min="1" max="10" value="1" aria-describedby="velocidade-erro" aria-label="Velocidade: 1, 2, 5 ou 10">
            <span aria-hidden="true">×</span>
          </div>
          <p id="velocidade-erro" class="field-error" aria-live="polite"></p>
        </div>
        <button id="voltar" type="button">Voltar à configuração</button>
      </div>
    </div>
    <p id="calculando" class="calculando" role="status" hidden></p>
    <p id="vencedor" class="winner" role="status" hidden></p>
    <section id="estatisticas" class="surface" aria-labelledby="estat-titulo" hidden>
      <h2 id="estat-titulo">Estatísticas desta simulação</h2>
      <div id="estat-corpo"></div>
    </section>
    <section class="surface" aria-labelledby="resumo-titulo">
      <h2 id="resumo-titulo">Resumo</h2>
      <dl class="metrics">
        <div><dt>Total de dinheiro</dt><dd id="total"></dd></div>
        <div><dt>Restantes</dt><dd id="restantes"></dd></div>
        <div><dt>Eliminados</dt><dd id="eliminados"></dd></div>
        <div><dt>Rodadas concluídas</dt><dd id="rodadas"></dd></div>
      </dl>
      <p id="rodada-limite" class="info-rodada" hidden></p>
      <p id="lideranca-rodada" class="info-rodada"><span>Liderança da rodada</span> <strong id="lideranca-rodada-valor">—</strong></p>
    </section>
    <section id="lideranca-final" class="surface" hidden></section>
    <section class="surface" aria-labelledby="concentracao-titulo">
      <h2 id="concentracao-titulo">Concentração da riqueza</h2>
      <p class="caption">Quanto do dinheiro cada grupo tem agora?</p>
      <ul id="concentracao" class="shares"></ul>
      <div class="share-scale" aria-hidden="true"><span>0%</span><span>100%</span></div>
    </section>
    <section class="surface ranking" aria-labelledby="ranking-titulo">
      <h2 id="ranking-titulo">Ranking de saldos</h2>
      <p id="ranking-legenda" class="caption"></p>
      <ol id="linhas" class="rows" aria-label="Participantes ordenados por saldo"></ol>
    </section>
  </main>
</div>`

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const iniciar = $<HTMLButtonElement>('iniciar')
const abrirAjuda = $<HTMLButtonElement>('abrir-ajuda')
const modalAjuda = $<HTMLDialogElement>('modal-ajuda')

abrirAjuda.addEventListener('click', () => modalAjuda.showModal())
modalAjuda.addEventListener('close', () => abrirAjuda.focus({ preventScroll: true }))

let experimento: Experimento | undefined
let ultimoRelatorio: Relatorio | undefined

/** Sincroniza o formulário com os cartões e avalia (distribuição, validade dos botões). */
function avaliar() {
  valores.cartoes = cartoes
  return avaliarFormulario(valores, { compartilhados: invalidos })
}

function atualizarBotao(): void {
  const { podeIniciar, podeExperimentar, distribuicao, riquezaTotal } = avaliar()
  const ocupado = experimento?.ativo === true // durante o experimento, a configuração fica travada
  iniciar.disabled = !podeIniciar || ocupado
  iniciar.title = podeIniciar ? '' : 'Corrija os campos e cartões destacados para iniciar.'
  const botaoExp = $<HTMLButtonElement>('experimento')
  botaoExp.disabled = !podeExperimentar || ocupado
  botaoExp.title = podeExperimentar ? '' : 'Corrija os campos e cartões destacados para rodar o experimento.'
  $('riqueza-total').textContent = formatarCentavos(riquezaTotal * 100)
  $('riqueza-detalhe').textContent = `${inteiro.format(valores.totalPessoas)} pessoas × ${formatarReais(valores.saldoMedio)}`
  const cheio = cartoes.length >= MAX_GRUPOS
  const adicionar = $<HTMLButtonElement>('adicionar')
  adicionar.disabled = ocupado || cheio
  adicionar.title = cheio ? `O máximo é de ${MAX_GRUPOS} grupos.` : ''
  document.querySelectorAll<HTMLButtonElement>('[data-remover]').forEach((b) => { b.disabled = ocupado })
  document.querySelectorAll<HTMLInputElement>('#cartoes input:not([readonly])').forEach((i) => { i.disabled = ocupado })
  $('total-pessoas').toggleAttribute('disabled', ocupado)
  document.querySelectorAll<HTMLInputElement>('#base-transferencia input, #encerramento input, #campo-limite input').forEach((i) => { i.disabled = ocupado })
  $('saldo-medio').toggleAttribute('disabled', ocupado)

  // Cartões: pessoas, riqueza e saldo médio calculados; último cartão mostra o que falta; erros do cartão.
  const ultimo = cartoes.length - 1
  distribuicao.grupos.forEach((g, i) => {
    const resumo = g.pessoas > 0
      ? `${inteiro.format(g.pessoas)} ${g.pessoas === 1 ? 'pessoa' : 'pessoas'} · riqueza do grupo ${formatarCentavos(g.riquezaCentavos)} · saldo médio ${formatarCentavos(Math.round(g.riquezaCentavos / g.pessoas))}`
      : `0 pessoas · riqueza do grupo ${formatarCentavos(g.riquezaCentavos)} · saldo médio —`
    $(`resumo-${i}`).textContent = resumo
    $(`erro-cartao-${i}`).textContent = g.erros.join(' ')
    $(`cartao-${i}`).classList.toggle('cartao-invalido', g.erros.length > 0)
    if (i === ultimo && cartoes.length >= 1) {
      $<HTMLInputElement>(`pct-pessoas-${i}`).value = formatarCentesimos(g.pctPessoas)
      $<HTMLInputElement>(`pct-riqueza-${i}`).value = formatarCentesimos(g.pctRiqueza)
    }
  })
}

function cartaoHtml(c: CartaoForm, i: number): string {
  const letra = letraDoGrupo(i)
  const somenteLeitura = i === cartoes.length - 1 // o último cartão (ou o único) mostra o que falta para 100%
  const campo = (nome: 'pessoas' | 'riqueza', rotulo: string, texto: string) => {
    const id = `pct-${nome}-${i}`
    const erro = somenteLeitura ? '' : validarPercentual(texto)
    return `
      <div class="slider-field">
        <label for="${id}">${rotulo}</label>
        <div class="number-field">
          ${somenteLeitura
            ? `<input id="${id}" type="text" readonly aria-readonly="true" value="" aria-describedby="${id}-erro">`
            : `<input id="${id}" data-i="${i}" data-campo="${nome}" type="number" inputmode="decimal" step="0.01" min="0" max="100" value="${texto}" aria-describedby="${id}-erro" ${erro && texto !== '' ? 'aria-invalid="true"' : ''}>`}
          <span aria-hidden="true">%</span>
        </div>
        <p id="${id}-erro" class="field-error" aria-live="polite">${texto === '' ? '' : erro}</p>
      </div>`
  }
  return `
    <article id="cartao-${i}" class="cartao" aria-labelledby="grupo-${i}-titulo">
      <header class="cartao-cab">
        <h3 id="grupo-${i}-titulo">${etiquetaGrupo(letra, 'aria-hidden="true"')} Grupo ${letra}${somenteLeitura && cartoes.length > 1 ? ' <small>Restante</small>' : ''}</h3>
        ${cartoes.length >= 2 ? `<button type="button" class="remover" data-remover="${i}" aria-label="Remover o Grupo ${letra}">Remover</button>` : ''}
      </header>
      <div class="campos-cartao">
        ${campo('pessoas', '% das pessoas', c.pctPessoas)}
        ${campo('riqueza', '% da riqueza inicial', c.pctRiqueza)}
      </div>
      <p id="resumo-${i}" class="resumo-cartao"></p>
      <p id="erro-cartao-${i}" class="field-error erro-cartao" role="alert"></p>
    </article>`
}

function renderizarCartoes(): void {
  $('cartoes').innerHTML = cartoes.map(cartaoHtml).join('')
  atualizarBotao()
}

$('cartoes').addEventListener('input', (e) => {
  const campo = e.target as HTMLInputElement
  if (!campo.dataset.campo) return
  const c = cartoes[Number(campo.dataset.i)]!
  const texto = campo.validity.badInput ? 'inválido' : campo.value
  if (campo.dataset.campo === 'pessoas') c.pctPessoas = texto
  else c.pctRiqueza = texto
  const erro = validarPercentual(texto)
  if (erro) campo.setAttribute('aria-invalid', 'true')
  else campo.removeAttribute('aria-invalid')
  $(`${campo.id}-erro`).textContent = erro
  atualizarBotao()
})

$('cartoes').addEventListener('click', (e) => {
  const botao = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-remover]')
  if (!botao || experimento?.ativo) return
  const i = Number(botao.dataset.remover)
  const novos = removerGrupo(cartoes, i)
  if (novos.length === cartoes.length) return
  cartoes = novos
  renderizarCartoes()
  document.getElementById(`pct-pessoas-${Math.min(i, cartoes.length - 1)}`)?.focus()
})

$('adicionar').addEventListener('click', () => {
  if (experimento?.ativo) return
  const novos = adicionarGrupo(cartoes)
  if (novos.length === cartoes.length) return
  cartoes = novos
  renderizarCartoes()
  // o antigo último cartão agora é editável: leva o foco para definir a divisão
  document.getElementById(`pct-pessoas-${cartoes.length - 2}`)?.focus()
})

document.querySelectorAll<HTMLInputElement>('#base-transferencia input').forEach((r) =>
  r.addEventListener('change', () => { if (r.checked) valores.baseTransferencia = r.value as BaseTransferencia }))

// Encerramento das execuções: "Até restar um vencedor" (padrão) ou "Até um máximo de rodadas".
document.querySelectorAll<HTMLInputElement>('#encerramento input').forEach((r) =>
  r.addEventListener('change', () => {
    if (!r.checked) return
    valores.encerramento = r.value as 'vencedor' | 'limite'
    $('campo-limite').hidden = valores.encerramento !== 'limite'
    atualizarBotao()
  }))
$<HTMLInputElement>('limite-rodadas').addEventListener('input', (e) => {
  const campo = e.target as HTMLInputElement
  const msg = validarLimiteRodadas(campo.validity.badInput ? 'inválido' : campo.value)
  $('limite-rodadas-erro').textContent = msg
  if (msg) {
    campo.setAttribute('aria-invalid', 'true')
    invalidos.add('limiteRodadas')
  } else {
    campo.removeAttribute('aria-invalid')
    invalidos.delete('limiteRodadas')
    valores.limiteRodadas = Number(campo.value)
  }
  atualizarBotao()
})

/** Campos do topo: total de pessoas e saldo médio (só campo numérico). */
for (const k of ['totalPessoas', 'saldoMedio'] as const) {
  const p = camposTopo[k]
  const campo = $<HTMLInputElement>(p.id)
  campo.addEventListener('input', () => {
    const msg = validar(campo.validity.badInput ? 'inválido' : campo.value, p)
    $(`${p.id}-erro`).textContent = msg
    if (msg) {
      campo.setAttribute('aria-invalid', 'true')
      invalidos.add(k)
    } else {
      campo.removeAttribute('aria-invalid')
      invalidos.delete(k)
      valores[k] = Number(campo.value)
    }
    atualizarBotao()
  })
}

for (const chave of chaves) {
  const p = parametros[chave]
  const slider = $<HTMLInputElement>(p.id)
  const campo = $<HTMLInputElement>(`${p.id}-valor`)
  const erro = $<HTMLParagraphElement>(`${p.id}-erro`)

  const aceitar = (v: number) => {
    valores[chave] = v
    invalidos.delete(chave)
    campo.removeAttribute('aria-invalid')
    erro.textContent = ''
    atualizarBotao()
  }

  slider.addEventListener('input', () => {
    campo.value = slider.value
    aceitar(slider.valueAsNumber)
  })

  campo.addEventListener('input', () => {
    // Texto ilegível chega como badInput; vazio chega como ''.
    const bruto = campo.validity.badInput ? 'inválido' : campo.value
    const msg = validar(bruto, p)
    if (msg) {
      // O slider e valores[chave] permanecem no último valor válido.
      erro.textContent = msg
      campo.setAttribute('aria-invalid', 'true')
      invalidos.add(chave)
      atualizarBotao()
      return
    }
    slider.value = campo.value
    aceitar(Number(campo.value))
  })
}

const porcentagem = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 2 })
let estado: EstadoInicial
let partida: Partida // rastreia os retratos desta partida; uma nova a cada Iniciar
let totalInicial = 0 // centavos, guardado ao iniciar cada simulação
const reprodutor = criarReprodutor({
  avancar: () => {
    estado = partida.avancar(regras, Math.random)
    desenhar()
  },
  terminou: () => partida.terminou,
  aoAlterar: atualizarControles,
})

let rapido: AvancoRapido | undefined

/** Área "Mais controles": só tem efeito em telas estreitas (em telas largas fica sempre visível). */
function definirExtras(aberta: boolean): void {
  $('barra').classList.toggle('aberta', aberta)
  $('mais').setAttribute('aria-expanded', String(aberta))
}

function atualizarControles(): void {
  const fim = partida.terminou
  const calculando = rapido?.ativo === true
  const botao = $<HTMLButtonElement>('reproduzir')
  botao.textContent = reprodutor.reproduzindo ? 'Pausar' : 'Reproduzir'
  botao.disabled = fim || calculando
  $<HTMLButtonElement>('rodada').disabled = fim || reprodutor.reproduzindo || calculando
  $<HTMLButtonElement>('resultado').disabled = fim || calculando
  $('resultado').hidden = calculando
  $('parar').hidden = !calculando
  $('calculando').hidden = !calculando
  $('barra').classList.toggle('em-calculo', calculando) // em tela estreita, esconde Reproduzir
}

/** Depois do fim: Voltar à configuração se estiver visível; senão (área recolhida) Mais controles. */
function focarAposFim(): void {
  const voltar = $('voltar')
  const alvo = voltar.getClientRects().length > 0 ? voltar : $('mais')
  alvo.focus()
}

function irAoResultado(): void {
  if (rapido?.ativo || partida.terminou) return
  reprodutor.pausar()
  const contador = () => `Calculando resultado… ${inteiro.format(rapido?.estado.rodadas ?? estado.rodadas)} rodadas`
  rapido = iniciarAvancoRapido({
    inicial: estado,
    regras,
    aleatorio: Math.random,
    terminou: () => partida.terminou, // mesma regra do experimento: eliminação ou limite de rodadas
    aposRodada: (e) => partida.observar(e), // captura antes da próxima rodada do lote
    aoProgresso: (e) => {
      $('rodadas').textContent = inteiro.format(e.rodadas)
      desenharRodadaELideranca(e.rodadas) // por lote, não por rodada
      $('calculando').textContent = contador()
    },
    aoTerminar: (e, motivo) => {
      estado = e
      partida.adotar(e) // mantém os retratos já capturados, também ao interromper
      desenhar() // ranking, concentração, resumo e controles
      if (motivo === 'fim') focarAposFim() // Parar sumiu e Reproduzir está desativado
    },
  })
  $('calculando').textContent = contador()
  definirExtras(false) // mantém a barra compacta; o botão de parar fica à vista
  atualizarControles()
  $('parar').focus() // o foco acompanha o botão que acabou de ser trocado
}
let regras: RegrasRodada

/** "Rodada X de Y" (só com limite) e a liderança da rodada, a partir do que a partida já observou. */
function desenharRodadaELideranca(rodadas: number): void {
  const limite = partida.limiteRodadas
  $('rodada-limite').hidden = limite === null
  if (limite !== null) $('rodada-limite').textContent = `Rodada ${inteiro.format(rodadas)} de ${inteiro.format(limite)}`
  const lideres = partida.lideresDaRodada
  $('lideranca-rodada').hidden = new Set(estado.participantes.map((p) => p.grupo)).size < 2
  $('lideranca-rodada-valor').textContent = !lideres || lideres.length === 0
    ? '—'
    : lideres.length === 1 ? `Grupo ${lideres[0]}` : `Empate entre os grupos ${lideres.join(', ')}`
}

function desenhar(): void {
  $('total').textContent = formatarCentavos(estado.total)
  $('restantes').textContent = inteiro.format(estado.restantes)
  $('eliminados').textContent = inteiro.format(estado.eliminados)
  $('rodadas').textContent = inteiro.format(estado.rodadas)
  $('ranking-legenda').textContent = `${inteiro.format(estado.participantes.length)} participantes · ${formatarCentavos(estado.total)} no total`
  // Escala: maior saldo atual (no estado inicial todos são iguais, logo 100%).
  const maior = Math.max(...estado.participantes.map((p) => p.saldo))
  const varios = new Set(estado.participantes.map((p) => p.grupo)).size >= 2 // com um grupo só, a etiqueta não informa nada
  $('linhas').innerHTML = estado.participantes.map(({ id, saldo, grupo }) => `
    <li class="row${saldo === 0 ? ' eliminado' : ''}">
      <span class="id">#${String(id).padStart(2, '0')}${varios && grupo ? ` ${etiquetaGrupo(grupo)}` : ''}</span>
      <span class="track" aria-hidden="true"><span class="fill" style="width:${(100 * saldo) / maior}%"></span></span>
      <span class="amount">${formatarCentavos(saldo)}</span>
    </li>`).join('')

  $('concentracao').innerHTML = calcularConcentracao(estado.participantes.map((p) => p.saldo)).map((f) => `
    <li>
      <div class="share-heading"><span class="share-label">${f.rotulo}</span><strong class="share-value">${porcentagem.format(f.fracao)} do dinheiro</strong></div>
      <span class="track" aria-hidden="true"><span class="fill" style="width:${100 * f.fracao}%"></span></span>
    </li>`).join('')

  desenharRodadaELideranca(estado.rodadas)
  const resultado = partida.resultado
  const aviso = $('vencedor')
  aviso.hidden = resultado === null
  if (resultado) aviso.textContent = mensagemVencedor(resultado.vencedor, totalInicial, resultado.motivo === 'maior-saldo' ? partida.limiteRodadas ?? undefined : undefined)
  const final = $('lideranca-final')
  const tabela = resultado ? tabelaLideranca(partida.lideranca(), 'lid-final-titulo') : ''
  final.hidden = tabela === ''
  final.innerHTML = tabela
  const estatisticas = resultado ? partida.estatisticas() : null
  $('estatisticas').hidden = estatisticas === null
  $('estat-corpo').innerHTML = estatisticas ? quadroRetratos(estatisticas, { prefixo: 'estat', unico: true }) : ''
  atualizarControles()
}

function mostrarSimulacao(c: FormularioConfig): void {
  estado = criarEstadoDaConfiguracao(c)
  partida = criarPartida(estado, { limiteRodadas: c.encerramento === 'limite' ? c.limiteRodadas : null }) // rastreador novo; o limite fica capturado
  totalInicial = estado.total
  regras = { transferencia: c.transferencia, saldoCorte: c.saldoCorte, baseTransferencia: c.baseTransferencia }
  definirExtras(false)
  rapido?.cancelar()
  reprodutor.reiniciar() // rodada zero, em pausa, 1×
  mostrarVelocidade()
  desenhar()
}

iniciar.addEventListener('click', () => {
  if (!avaliar().podeIniciar || experimento?.ativo) return
  $('relatorio').hidden = true
  mostrarSimulacao({ ...valores, cartoes: valores.cartoes.map((c) => ({ ...c })) })
  $('config').hidden = true
  $('simulacao').hidden = false
  window.scrollTo(0, 0)
})

$('mais').addEventListener('click', () => definirExtras(!$('barra').classList.contains('aberta')))
$('extras').addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && $('barra').classList.contains('aberta')) {
    definirExtras(false)
    $('mais').focus()
  }
})
$('resultado').addEventListener('click', irAoResultado)
$('parar').addEventListener('click', () => {
  rapido?.parar()
  $('reproduzir').focus()
})

$('rodada').addEventListener('click', () => {
  if (reprodutor.reproduzindo || rapido?.ativo) return
  estado = partida.avancar(regras, Math.random)
  desenhar()
})

$('reproduzir').addEventListener('click', () => {
  if (reprodutor.reproduzindo) reprodutor.pausar()
  else reprodutor.reproduzir()
  atualizarControles()
})

const veloSlider = $<HTMLInputElement>('velocidade')
const veloCampo = $<HTMLInputElement>('velocidade-valor')
const veloErro = $<HTMLParagraphElement>('velocidade-erro')

function mostrarVelocidade(): void {
  veloSlider.value = String(VELOCIDADES.indexOf(reprodutor.velocidade))
  veloSlider.setAttribute('aria-valuetext', `${reprodutor.velocidade}×`)
  veloCampo.value = String(reprodutor.velocidade)
  veloCampo.removeAttribute('aria-invalid')
  veloErro.textContent = ''
}

veloSlider.addEventListener('input', () => {
  reprodutor.definirVelocidade(VELOCIDADES[veloSlider.valueAsNumber]!)
  mostrarVelocidade()
})

veloCampo.addEventListener('input', () => {
  const msg = validarVelocidade(veloCampo.validity.badInput ? 'inválido' : veloCampo.value)
  if (msg) {
    // Mantém a última velocidade válida (slider e temporizador intactos).
    veloErro.textContent = msg
    veloCampo.setAttribute('aria-invalid', 'true')
    return
  }
  reprodutor.definirVelocidade(Number(veloCampo.value) as Velocidade)
  mostrarVelocidade()
})
veloCampo.addEventListener('blur', mostrarVelocidade)

$('voltar').addEventListener('click', () => {
  rapido?.cancelar()
  reprodutor.reiniciar()
  $('simulacao').hidden = true
  $('config').hidden = false
  if (ultimoRelatorio) {
    // Mostra de novo o último relatório, com o cenário capturado na época (não o do formulário atual).
    mostrarRelatorio(ultimoRelatorio)
    $('relatorio').hidden = false
  }
  iniciar.focus()
})

renderizarCartoes()

// ---- Experimento: repetições do modo Dois grupos ----
/** Cartão de um grupo no relatório: lista com rótulos à esquerda e valores à direita. */
function blocoGrupo(r: ResultadoGrupo, completo: boolean): string {
  const nome = r.grupo
  const linhas: [string, string][] = [
    ['Pessoas', `${inteiro.format(r.pessoas)} · ${formatarPercentual(r.pctPessoas)}`],
    ['Riqueza inicial', `${formatarCentavos(r.riquezaCentavos)} · ${formatarPercentual(r.parcelaInicial)}`],
    ['Saldo médio por pessoa', formatarCentavos(r.saldoMedioCentavos)],
    ...(completo ? ([['Vitórias', `${inteiro.format(r.vitorias)} · ${formatarPercentual(r.taxa)}`]] as [string, string][]) : []),
  ]
  return `
    <section class="rel-grupo" aria-label="Grupo ${nome}">
      <h3>${etiquetaGrupo(nome, 'aria-hidden="true"')} Grupo ${nome}</h3>
      <dl>
        ${linhas.map(([rotulo, valor]) => `<div><dt>${rotulo}</dt><dd>${valor}</dd></div>`).join('\n        ')}
      </dl>
    </section>`
}

interface OpcoesQuadro {
  /** Prefixo dos ids, para não repetir ids quando o relatório e as estatísticas existem na mesma página. */
  prefixo: string
  /** Partida individual: valores observados, sem contagem de execuções. */
  unico?: boolean
}

let proximoTooltip = 0

/**
 * Pessoas para reunir uma meta de riqueza: inteiro mais próximo. Quando a média do experimento é fracionária, o valor
 * recebe um tooltip curto com a média (passar o mouse, focar com o teclado ou tocar).
 */
function celulaPessoas(c: CelulaPessoas): string {
  const { texto, tooltip } = contagemParaExibir(c.pessoas)
  if (c.pessoas === null) return '<td>—</td>'
  if (tooltip === null) return `<td class="celula-pessoas"><strong class="qtd">${texto}</strong></td>`
  const id = `tip-${proximoTooltip++}`
  return `<td class="celula-pessoas"><span class="tip" tabindex="0" aria-describedby="${id}"><strong class="qtd">${texto}</strong><span class="tip-texto" role="tooltip" id="${id}">${tooltip}</span></span></td>`
}

interface OpcoesQuadro {
  /** Prefixo dos ids, para não repetir ids quando o relatório e as estatísticas existem na mesma página. */
  prefixo: string
  /** Partida individual: valores observados, sem contagem de execuções. */
  unico?: boolean
}

function quadroRetratos(q: QuadroRetratos, { prefixo, unico = false }: OpcoesQuadro): string {
  const fim = q.fim
  const cabecalhos = q.colunas.map((c) =>
    `<th scope="col">${c.limite === null ? c.rotulo : `${c.rotulo} restantes`}${c.coincideComFim ? '<span class="nota-fim">coincide com o fim</span>' : ''}</th>`).join('')
  const cabecalhoFim = fim
    ? `<th scope="col">Fim no limite${unico ? '' : `<span class="limite">${inteiro.format(fim.execucoes)} ${fim.execucoes === 1 ? 'execução' : 'execuções'}</span>`}</th>`
    : ''
  const celulaFim = (html: string) => (fim ? html : '')
  const celulaAtivos = (n: number | null): string => {
    const { texto, tooltip } = contagemParaExibir(n)
    if (n === null) return '<td>—</td>'
    if (tooltip === null) return `<td class="celula-pessoas"><strong class="qtd">${texto}</strong></td>`
    const id = `tip-${proximoTooltip++}`
    return `<td class="celula-pessoas"><span class="tip" tabindex="0" aria-describedby="${id}"><strong class="qtd">${texto}</strong><span class="tip-texto" role="tooltip" id="${id}">${tooltip}</span></span></td>`
  }
  const linhaAtivos = `
          <tr class="inicio-bloco">
            <th scope="row">Pessoas com saldo</th>
            ${[q.indicadores.ativos.inicial, ...q.indicadores.ativos.retratos].map(celulaAtivos).join('')}${celulaFim(celulaAtivos(fim?.ativos ?? null))}
          </tr>`
  const linhaMeta = (rotulo: string, d: { inicial: CelulaPessoas; retratos: CelulaPessoas[] }, f: CelulaPessoas | undefined, destaque: boolean) => `
          <tr class="inicio-bloco${destaque ? ' destaque' : ''}">
            <th scope="row">${rotulo}</th>
            ${[d.inicial, ...d.retratos].map(celulaPessoas).join('')}${celulaFim(f ? celulaPessoas(f) : '')}
          </tr>`
  const linhaPct = (rotulo: string, l: Linha, f: number | undefined, formatar: (v: number | null) => string) => `
          <tr class="inicio-bloco">
            <th scope="row">${rotulo}</th>
            <td>${formatar(l.inicial)}</td>
            ${l.retratos.map((v) => `<td>${formatar(v)}</td>`).join('')}${celulaFim(`<td>${formatar(f ?? null)}</td>`)}
          </tr>`
  const rodapeMedias = unico
    ? '<p class="rel-mediana">Valores observados nesta simulação.</p>'
    : q.execucoes === 0
      ? '<p class="rel-mediana">Sem execuções concluídas: os retratos posteriores ficam em "—".</p>'
      : ''
  const idTitulo = `${prefixo}-retratos-titulo`
  return `
    <section class="rel-retratos" aria-labelledby="${idTitulo}" id="${prefixo}-retratos">
      <h3 id="${idTitulo}">Evolução da concentração da riqueza</h3>
      <div class="tabela-rolavel" role="region" aria-label="Tabela Evolução da concentração da riqueza" tabindex="0">
        <table>
          <thead><tr><th scope="col">Indicador</th>${cabecalhos}${cabecalhoFim}</tr></thead>
          <tbody>${linhaAtivos}${linhaMeta('Pessoas para reunir 50% da riqueza', q.indicadores.p50, fim?.p50, true)}${linhaMeta('Pessoas para reunir 90% da riqueza', q.indicadores.p90, fim?.p90, false)}${linhaPct('1% dos mais ricos<span class="sub-rotulo">% da riqueza total</span>', q.indicadores.topo1, fim?.topo1, formatarPercentual)}${linhaPct(unico ? 'Rodada da medição' : 'Rodada da medição (mediana)', q.rodada, fim?.rodada, formatarMediana)}</tbody>
        </table>
      </div>
      ${rodapeMedias}
    </section>`
}

let proximaDica = 0

/** Tabela "Vitórias por pessoa" (grupo da linha ÷ grupo da coluna); só com dois ou mais grupos. */
function tabelaComparacao(c: Comparacao | null): string {
  if (c === null) return ''
  const cabecalhos = c.grupos.map((g) => `<th scope="col">${etiquetaGrupo(g, 'aria-hidden="true"')} Grupo ${g}</th>`).join('')
  const linhas = c.celulas.map((linha, i) => `
          <tr>
            <th scope="row">${etiquetaGrupo(c.grupos[i]!, 'aria-hidden="true"')} Grupo ${c.grupos[i]}</th>
            ${linha.map((cel) => {
              const id = `dica-${proximaDica++}`
              return `<td class="cel-comp${cel.destaque ? ' alta' : ''}"><span class="dica-alvo" tabindex="0" data-dica="${cel.tooltip}" aria-describedby="${id}"><strong>${cel.texto}</strong><span class="sr-only" id="${id}">${cel.tooltip}</span></span></td>`
            }).join('')}
          </tr>`).join('')
  return `
    <section class="rel-comparacao" aria-labelledby="comp-titulo">
      <h3 id="comp-titulo">Vitórias por pessoa</h3>
      <p class="caption">Grupo da linha ÷ grupo da coluna</p>
      <div class="tabela-rolavel" role="region" aria-label="Tabela Vitórias por pessoa" tabindex="0">
        <table>
          <thead><tr><th scope="col"><span class="sr-only">Grupo da linha</span></th>${cabecalhos}</tr></thead>
          <tbody>${linhas}</tbody>
        </table>
      </div>
    </section>`
}

// ---- Tooltip flutuante: posicionado na janela, sem ser cortado pela rolagem da tabela ----
const dicaFlutuante = $('dica-flutuante')

/** Alvo da dica visível e se ela veio do teclado (foco visível): só nesse caso a dica acompanha a rolagem automática. */
let alvoDica: HTMLElement | null = null
let dicaPorTeclado = false

/** Posiciona a dica flutuante junto a um retângulo (do alvo ou de um ponto do gráfico), dentro da janela. */
function posicionarDica(texto: string, r: { left: number; width: number; top: number; bottom: number }): void {
  dicaFlutuante.textContent = texto
  dicaFlutuante.hidden = false
  const w = dicaFlutuante.offsetWidth
  const h = dicaFlutuante.offsetHeight
  const margem = 8
  // Centraliza no valor e mantém a dica inteira dentro da janela (colunas das bordas incluídas).
  const esquerda = Math.min(Math.max(margem, r.left + r.width / 2 - w / 2), window.innerWidth - w - margem)
  const abaixo = r.bottom + 6
  dicaFlutuante.style.left = `${Math.max(margem, esquerda)}px`
  dicaFlutuante.style.top = `${abaixo + h + margem > window.innerHeight && r.top - h - 6 > margem ? r.top - h - 6 : abaixo}px`
}

function mostrarDica(alvo: HTMLElement, teclado = false): void {
  alvoDica = alvo
  dicaPorTeclado = teclado
  posicionarDica(alvo.dataset.dica ?? '', alvo.getBoundingClientRect())
}
function esconderDica(): void {
  dicaFlutuante.hidden = true
  alvoDica = null
}
const alvoDeDica = (e: Event): HTMLElement | null => (e.target as HTMLElement | null)?.closest?.<HTMLElement>('[data-dica]') ?? null

document.addEventListener('mouseover', (e) => { const a = alvoDeDica(e); if (a) mostrarDica(a) })
document.addEventListener('mouseout', (e) => { const a = alvoDeDica(e); if (a && !a.contains((e as MouseEvent).relatedTarget as Node | null)) esconderDica() })
document.addEventListener('focusin', (e) => { const a = alvoDeDica(e); if (a) mostrarDica(a, a.matches(':focus-visible')) })
document.addEventListener('focusout', (e) => { if (alvoDeDica(e)) esconderDica() })
document.addEventListener('click', (e) => { const a = alvoDeDica(e); if (a) mostrarDica(a); else esconderDica() }) // toque
// Esc fecha a dica sem mover o foco.
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') esconderDica() })
// Tab e Shift+Tab podem rolar a tabela até a célula focada: a dica do teclado é reposicionada junto à célula.
// Com mouse ou toque, rolar continua fechando a dica.
window.addEventListener('scroll', () => {
  if (alvoDica && dicaPorTeclado && document.activeElement === alvoDica) mostrarDica(alvoDica, true)
  else esconderDica()
}, true)

// ---- Liderança acumulada: tabela do relatório e barra do modal (mesmos totais) ----
const pontosFmt = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 })

/** Tabela "Rodadas na liderança": uma linha por grupo e o total (rodadas somadas de todas as execuções). */
function tabelaLideranca(l: Lideranca, idTitulo = 'lid-titulo'): string {
  if (l.grupos.length < 2) return ''
  // Mesmo cálculo da barra do modal: as parcelas vêm dos pontos de liderança, antes de arredondar a contagem exibida.
  const parcelas = parcelasDeLideranca(l)
  const linhas = l.grupos.map((g) => `
          <tr><th scope="row">${etiquetaGrupo(g, 'aria-hidden="true"')} Grupo ${g}</th><td>${pontosFmt.format(l.pontos[g] ?? 0)}</td><td>${formatarPercentualLideranca(parcelas?.[g] ?? null)}</td></tr>`).join('')
  return `
    <section class="rel-lideranca" aria-labelledby="${idTitulo}">
      <h3 id="${idTitulo}">Rodadas na liderança</h3>
      <table class="tabela-lideranca">
        <thead><tr><th scope="col"><span class="sr-only">Grupo</span></th><th scope="col">Rodadas</th><th scope="col">% das rodadas</th></tr></thead>
        <tbody>${linhas}
          <tr class="total"><th scope="row">Total</th><td>${pontosFmt.format(totalDeLideranca(l))}</td><td>${parcelas ? '100%' : '—'}</td></tr>
        </tbody>
      </table>
    </section>`
}

/** Barra "Liderança acumulada" do modal: cores dos grupos, nomes e percentuais na legenda. */
function desenharLiderancaModal(l: Lideranca | null): void {
  const parcelas = l ? parcelasDeLideranca(l) : null
  const barra = $('lid-barra')
  const legenda = $('lid-legenda')
  $('lid-vazio').hidden = parcelas !== null
  if (!l || !parcelas) {
    barra.innerHTML = ''
    legenda.innerHTML = ''
    barra.removeAttribute('aria-valuetext')
    return
  }
  barra.innerHTML = l.grupos.map((g) => `<span style="width:${100 * parcelas[g]!}%;background:${corDoGrupo(g)}"></span>`).join('')
  legenda.innerHTML = l.grupos.map((g) => `<li>${etiquetaGrupo(g, 'aria-hidden="true"')} Grupo ${g} <strong>${formatarPercentualLideranca(parcelas[g])}</strong></li>`).join('')
  barra.setAttribute('aria-valuetext', l.grupos.map((g) => `Grupo ${g} ${formatarPercentualLideranca(parcelas[g])}`).join(', '))
}

/** Explica como cada execução termina e o que as taxas, a comparação, a mediana e os retratos usam. */
function notaDaBase(r: Relatorio): string {
  if (r.limiteRodadas === null && r.porMaiorSaldo === 0) return ''
  return `<p class="caption nota-base">Cada execução termina com uma vitória: por eliminação, quando resta uma única pessoa com saldo (inclusive na última rodada permitida), ou por maior saldo, quando o limite de rodadas é atingido com mais de uma pessoa com saldo (empates no maior saldo são sorteados com chances iguais). Taxas de vitória, “Vitórias por pessoa” e mediana de rodadas usam os dois tipos. Em cada retrato (50%, 25% e 10%), entram só as execuções encerradas que chegaram àquele marco. Execuções interrompidas manualmente contam apenas em “Rodadas na liderança”, com as rodadas já jogadas.</p>`
}

function mostrarRelatorio(r: Relatorio): void {
  ultimoRelatorio = r
  $('rel-titulo').textContent = r.parcial ? 'Relatório parcial do experimento' : 'Relatório do experimento'
  // A contagem de execuções e a mediana ficam só no quadro do cenário; fora dele, só o aviso do relatório parcial.
  const aviso = $('rel-status')
  aviso.textContent = r.parcial ? 'Interrompido antes do fim: os indicadores usam apenas as execuções concluídas.' : ''
  aviso.hidden = !r.parcial
  $('rel-corpo').innerHTML = `
    <section class="rel-cenario" aria-label="Cenário geral">
      <h3>Cenário geral</h3>
      <dl class="cenario-grade">
        ${indicadoresDoCenario(r).map((i) => `<div class="cenario-item${i.valor.length > 10 ? ' longo' : ''}"><dt>${i.rotulo}</dt><dd>${i.valor}</dd></div>`).join('\n        ')}
      </dl>
    </section>
    ${notaDaBase(r)}
    <div class="rel-grupos">${r.resultados.map((g) => blocoGrupo(g, r.resultados.length >= 2)).join('')}</div>
    ${tabelaComparacao(compararVitorias(r))}
    ${tabelaLideranca(r.lideranca)}
    ${quadroRetratos(r.retratos, { prefixo: 'rel' })}`
}

const modal = $<HTMLDialogElement>('modal-exp')

let limiteDoModal: number | null = null

/** Atualiza o modal; a contagem só muda o texto quando o valor muda (evita repetir o anúncio do leitor de tela). */
function atualizarModal(feitas: number, total: number, execucao: number, rodada: number, lideranca: Lideranca | null = null): void {
  const contagem = `${inteiro.format(feitas)} de ${inteiro.format(total)} execuções processadas`
  if ($('modal-contagem').textContent !== contagem) $('modal-contagem').textContent = contagem
  const pct = total === 0 ? 0 : (100 * feitas) / total
  $('modal-preenchimento').style.width = `${pct}%`
  $('modal-barra').setAttribute('aria-valuenow', String(Math.round(pct)))
  desenharLiderancaModal(lideranca)
  $('modal-detalhe').textContent = `Execução ${inteiro.format(execucao)} · rodada ${inteiro.format(rodada)}${limiteDoModal === null ? '' : ` de ${inteiro.format(limiteDoModal)}`}`
}

/** Fecha o modal e leva a rolagem e o foco ao título do relatório. */
function concluirExperimento(relatorio: Relatorio): void {
  if (modal.open) modal.close()
  mostrarRelatorio(relatorio)
  $('relatorio').hidden = false
  atualizarBotao()
  const titulo = $('rel-titulo')
  titulo.focus({ preventScroll: true })
  titulo.scrollIntoView({ block: 'start' })
}

// Esc segue o mesmo fluxo de "Interromper" (o padrão do navegador, fechar o modal, é cancelado).
modal.addEventListener('cancel', (e) => {
  e.preventDefault()
  experimento?.parar()
})

$('experimento').addEventListener('click', () => {
  if (experimento?.ativo || !avaliar().podeExperimentar) return
  // Captura a configuração no clique: edições posteriores não afetam este experimento.
  const config = {
    grupos: gruposParaMotor(avaliar().distribuicao), // a mesma distribuição de "Iniciar"
    regras: { transferencia: valores.transferencia, saldoCorte: valores.saldoCorte, baseTransferencia: valores.baseTransferencia }, // capturadas no clique
    execucoes: valores.execucoes,
    limiteRodadas: valores.encerramento === 'limite' ? valores.limiteRodadas : null, // capturado no clique
  }
  limiteDoModal = config.limiteRodadas
  $('relatorio').hidden = true // o relatório anterior sai de cena até o novo ficar pronto
  atualizarModal(0, config.execucoes, 1, 0)
  experimento = iniciarExperimento({
    config,
    aleatorio: Math.random,
    aoProgresso: atualizarModal,
    aoTerminar: concluirExperimento,
  })
  atualizarBotao()
  modal.showModal() // modal: o foco fica dentro dele enquanto estiver aberto
  $('interromper').focus()
})

$('interromper').addEventListener('click', () => experimento?.parar())
