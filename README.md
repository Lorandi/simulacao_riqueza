# Distribuição de riqueza

Simulador interativo para explorar como a riqueza se concentra ou se redistribui quando as pessoas participam de duelos aleatórios. Você pode acompanhar uma partida rodada a rodada ou repetir o mesmo cenário várias vezes e comparar os resultados por grupo de origem.

O simulador roda no navegador. É um modelo com regras próprias para explorar cenários hipotéticos.

## Como rodar

Use Node.js 24 e npm. Execute os comandos abaixo na pasta que contém este README e o `package.json`.

```sh
npm ci
npm run dev
```

Abra a URL exibida pelo Vite no terminal, normalmente [http://localhost:5173](http://localhost:5173).

| Comando | O que faz |
| --- | --- |
| `npm test` | Executa os testes automatizados. |
| `npm run build` | Verifica os tipos e gera a versão estática em `dist/`. |
| `npm run preview` | Abre uma prévia local do build. Execute o build primeiro. |

No Windows, use `npm.cmd` nos comandos caso o PowerShell bloqueie o script `npm.ps1`.

## Configurar um cenário

A **riqueza inicial total** é o número de pessoas multiplicado pelo saldo inicial médio. Divida a população e a riqueza entre até 26 grupos identificados de A a Z. Cada grupo recebe dois percentuais, um para a quantidade de pessoas e outro para a parcela da riqueza. O último grupo recebe automaticamente o restante até 100% em cada campo.

A aplicação converte as parcelas em pessoas inteiras e centavos, preservando os totais. A riqueza destinada a cada grupo é dividida da forma mais uniforme possível entre seus integrantes. Cada grupo precisa ter pelo menos uma pessoa, e o saldo individual inicial deve ficar entre R$ 1 e R$ 100.000.

| Configuração | Padrão | Valores aceitos |
| --- | --- | --- |
| Total de pessoas | 100 | 2 a 1.000 |
| Saldo inicial médio por pessoa | R$ 100 | R$ 1 a R$ 100.000, em reais inteiros |
| Transferência | 20% | 1% a 100%, em percentuais inteiros |
| Base da transferência | O menor saldo da dupla | O menor saldo da dupla ou o saldo de quem perdeu |
| Saldo de corte | R$ 10 | R$ 1 a R$ 99, em reais inteiros |
| Encerramento | Até restar um vencedor | Sem limite ou com um máximo de rodadas por execução |
| Máximo de rodadas | 10.000 ao selecionar a opção | Inteiro positivo, por execução |
| Execuções do experimento | 100 | 1 a 1.000 |

## Como funciona uma partida

1. A cada rodada, as pessoas com saldo positivo são embaralhadas e formam duplas. Se o número de pessoas for ímpar, uma delas fica fora dos duelos daquela rodada.
2. Cada dupla joga um duelo com 50% de chance de vitória para cada pessoa.
3. Quem perde transfere para quem vence o percentual configurado do **menor saldo da dupla** ou do **próprio saldo**, conforme a regra escolhida. A base é calculada com os saldos anteriores ao duelo e o valor é arredondado ao centavo mais próximo.
4. Se o saldo restante de quem perdeu ficar igual ou abaixo do saldo de corte, a pessoa entrega todo o saldo ao vencedor e sai da partida. A riqueza total permanece a mesma.

Quando resta uma única pessoa com saldo, ela vence **por eliminação**. Se a rodada máxima for atingida com várias pessoas ainda no jogo, vence **por maior saldo no limite** quem estiver na primeira posição. Em caso de empate no topo, há um sorteio uniforme entre as pessoas empatadas. O encerramento pelo limite preserva os saldos finais.

Por exemplo, entre duas pessoas com R$ 100 e R$ 500, uma transferência de 20% do **menor saldo** vale R$ 20 nos dois sentidos. Usando o **saldo de quem perdeu**, a pessoa que tem R$ 100 paga R$ 20 se perder, e a que tem R$ 500 paga R$ 100 se perder.

## Modos de uso

- **Iniciar simulação** abre uma partida individual. Use **Jogar uma rodada**, **Reproduzir** ou **Ir ao resultado**. A reprodução oferece as velocidades de 1×, 2×, 5× e 10×. A tela mostra o ranking de saldos, o número de pessoas restantes e eliminadas, a concentração da riqueza e, com vários grupos, quem lidera a rodada. Você pode parar o avanço rápido e retomá-lo da rodada atual.
- **Rodar experimento** repete o mesmo cenário a partir dos saldos iniciais. O modal mostra quantas execuções foram processadas, a rodada atual e a liderança acumulada. Se você interromper, o relatório parcial usa as execuções encerradas para as estatísticas de vitória e inclui as rodadas já jogadas da execução em andamento na liderança acumulada.

## Como ler os resultados

### Vitórias e liderança por grupo

Os cartões do experimento mostram o tamanho e a riqueza inicial de cada grupo. Com vários grupos, também mostram a quantidade e a taxa de vitórias.

- **Vitórias por pessoa** divide as vitórias de cada grupo pelo número de execuções encerradas e pelo tamanho inicial do grupo. A tabela apresenta a razão da taxa do grupo da linha pela taxa do grupo da coluna. Uma célula de **2×** indica que a taxa por pessoa do grupo da linha foi o dobro da taxa do grupo da coluna. O traço **—** indica que falta uma taxa de referência positiva para calcular a razão.
- **Rodadas na liderança** contabiliza o grupo de origem da pessoa mais rica ao fim de cada rodada jogada. Empates no maior saldo dividem o ponto entre as pessoas empatadas. O percentual é a parcela de pontos do grupo sobre o total de rodadas observadas. Liderar uma rodada e vencer uma execução são medidas distintas.

### Evolução da concentração da riqueza

A tabela compara o estado inicial com os retratos da primeira rodada em que restam até **50%, 25% e 10%** da população inicial com saldo. Ela reúne os seguintes indicadores.

- o número de pessoas com saldo positivo
- o menor número de pessoas que, juntas, reúnem 50% ou 90% da riqueza
- a parcela da riqueza em mãos do 1% mais rico, usando a população inicial como referência para o tamanho da faixa
- a rodada da medição, apresentada como mediana no experimento

Cada retrato intermediário do experimento usa apenas as execuções encerradas que alcançaram aquele marco. Quando nenhuma chegou, a coluna fica com **—**. Se uma execução terminar no limite de rodadas com várias pessoas ainda com saldo, seus indicadores finais entram em **Fim no limite**. No experimento, o cabeçalho dessa coluna informa quantas execuções entraram na média.

## Cenário de exemplo

Configure **100 pessoas** com **R$ 200** de saldo inicial médio. Adicione o Grupo B e atribua ao Grupo A **50% das pessoas** e **75% da riqueza**. O Grupo B recebe automaticamente os 50% restantes das pessoas e os 25% restantes da riqueza. O saldo médio inicial fica em R$ 300 no Grupo A e R$ 100 no Grupo B.

Para comparar as duas regras de transferência, rode 20 execuções com 20% de transferência, saldo de corte de R$ 10 e limite de 1.000 rodadas. Depois troque a base da transferência e rode o mesmo cenário novamente. Compare **Vitórias por pessoa**, **Rodadas na liderança** e os retratos de concentração. Os sorteios podem produzir resultados diferentes em cada lote.

## Organização do código

A interface usa TypeScript, HTML e CSS. Vite executa o servidor de desenvolvimento e gera o build estático. Vitest executa os testes.

| Arquivo | Responsabilidade |
| --- | --- |
| [`src/main.ts`](src/main.ts) | Formulário, controles, ranking e relatórios. |
| [`src/distribuicao.ts`](src/distribuicao.ts) | Distribuição inicial de pessoas e riqueza entre os grupos. |
| [`src/rodada.ts`](src/rodada.ts) | Formação das duplas, sorteio dos duelos e transferências. |
| [`src/partida.ts`](src/partida.ts) e [`src/experimento.ts`](src/experimento.ts) | Encerramento da partida individual, repetições e resultados do experimento. |
| [`src/lideranca.ts`](src/lideranca.ts) e [`src/retratos.ts`](src/retratos.ts) | Indicadores de liderança e concentração da riqueza. |
