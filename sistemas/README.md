# Auction Intelligence — sistemas

Mesma estrutura e tecnologia do Sistema JBC, com a entrada de dados em arquitetura hexagonal.

| Pasta | O que é | Tecnologia |
|---|---|---|
| `auction-contrato/` | Contrato entre tela e API: só tipos (`@auction/shared`), um arquivo por assunto (comum, imóveis, simulador, coletas, painel, clientes, equipe) | TypeScript |
| `auction-api/` | API + jobs de coleta + agenda diária + linha de comando | NestJS 12, better-sqlite3 (SQL direto), vitest |
| `auction-web/` | Telas: Painel, Triagem, Ficha + Simulador, Clientes, Funil, Resumo do dia, Equipe, Coletas, Ficha para o cliente (impressão). As regras sem tela (formatos, filtros no endereço, imóvel, gráficos, Simular) têm testes (`npm test`) | React 19, Vite 8, TanStack Query, React Router, motion, vitest |

O banco fica em `auction-api/banco/auction.db`. As cópias locais das páginas lidas pelas coletas ficam
em `auction-api/dados/cache_web/` e os arquivos anexados em `auction-api/dados/anexos/` (os dois fora do git).

## Rodar

```bash
cd sistemas/auction-contrato && npm install && npm run build   # 1ª vez
cd ../auction-api && npm install
npm run banco:preparar          # cria banco/auction.db vazio (só na 1ª vez)
npm run dev                     # API em http://127.0.0.1:3100 (a agenda liga junto)
npm run equipe -- criar-dono    # o primeiro usuário, dono (só na 1ª vez; com a API já compilada)
cd ../auction-web && npm install && npm run dev   # tela em http://127.0.0.1:5174
```

O banco inteiro sai de um arquivo só, `auction-api/banco/estrutura.sql` (ponto zero de 12/12/2026,
sem migrações). `npm run banco:preparar` cria um banco vazio com ele e nunca substitui uma base existente.

## Pastas da API (`auction-api/src`)

| Pasta | O que é |
|---|---|
| `common/` | O que a API inteira usa: o relógio (`clock.ts`, fornecido a todos os módulos pelo `CommonModule`), o filtro que transforma erro de regra em resposta HTTP, a validação das entradas e, em `common/domain/`, as regras puras usadas por mais de um módulo: limpeza de texto e números (`normalize`), condições de pagamento (`payment`), horário das rotinas diárias (`daily-schedule`) e máscara de CPF/RG e nomes (`dados-pessoais`). Nada em `common/` depende de outro módulo: o filtro HTTP só conhece a base dos erros (`common/domain/errors.ts`), e cada módulo declara os seus a partir dela. |
| `database/` | Abre o banco SQLite (a estrutura vem de `banco/estrutura.sql`). |
| `ingestion/` | Coleta: fontes, agenda, execuções e a leitura sob demanda da página do imóvel na Caixa (hexágono, abaixo). |
| `properties/` | O imóvel visto pela equipe, em três partes: lista e filtros da triagem (`property-list.service.ts`), mudança de estágio (`screening.service.ts`) e ficha (`properties.service.ts`). As regras puras (item da lista, filtros, ressalvas de pagamento) ficam em `domain/`, com testes próprios, e o SQL comum em `imovel.sql.ts`. Tem também os riscos e a rota da página da Caixa (a leitura é da coleta). É a porta de leitura do imóvel para os outros módulos (`property-queries.ts`). |
| `simulations/` | Simulador de custos e retorno. |
| `clients/` | Clientes, match, funil, ficha para o cliente, resumo do dia. Um arquivo de teste por assunto; a montagem comum (banco, imóveis e clientes de exemplo) fica em `testing/clientes-de-teste.ts`. |
| `auth/` | Login (sempre ligado), equipe, o comando `npm run equipe` (criar o dono, senha nova) e o registro de atividade (cada módulo descreve as próprias ações num `atividade.ts` seu). |
| `dashboard/`, `health/` | Painel e estado da API. |

### Quem depende de quem

Os módulos ficam em camadas, e cada um só usa os de baixo. Assim não há dependência circular, e
quem está embaixo não sabe quem o usa:

```
 clients · dashboard · health     o que a tela pede (match, funil, resumo, painel)
 simulations                      simulador
 properties                       triagem, ficha e porta de leitura do imóvel
 auth · ingestion                 login e coleta
 common · database                base: relógio, regras puras, erros, banco
```

**Dono de cada tabela.** O topo de `banco/estrutura.sql` diz, tabela por tabela, o único módulo
que grava nela e quem mais pode lê-la direto. Quem não está na lista pede ao dono por uma função
com nome: o painel, o match dos clientes, o simulador e o registro de atividade pedem os dados do
imóvel ao `PropertyQueries` (em `properties/`), e o resumo do dia pergunta à coleta quando
terminou a última execução. Assim as regras de "ativo", "repetido" e "leilão encerrado" ficam num
lugar só. As exceções estão escritas lá, uma a uma: a triagem grava a coluna `imoveis.estagio` e a
ficha lê a última simulação salva. A leitura da página da Caixa (baixar e interpretar a página de
uma fonte) é da coleta, dona de `leituras_caixa` e `paginas_caixa`; a lista e a ficha leem a última
leitura direto. As tabelas da etapa Investigar ainda não têm dono (só o Python gravava nelas).

**Conferido em teste.** `src/arquitetura.spec.ts` lê o código (sem rodar a API) e falha se um
módulo gravar em tabela de outro, ler tabela que não pode, usar um módulo da mesma camada ou de
cima, ou se `common/` passar a depender de algum módulo. Mudou um dono no `estrutura.sql`, o
teste acompanha; módulo novo entra numa camada da lista `CAMADAS` do teste.

## Jobs de coleta (hexágono `auction-api/src/ingestion`)

```
 entrada (quem dispara)        aplicação (regras do job)            saída (o que o job usa)
 HTTP  IngestionController ─┐  JobRunner (1 job por fonte,       ┌─ PropertySource → adapters/sources/*
 Agenda IngestionScheduler ─┼─   parada a pedido, travas)        ├─ WebFetcher     → PoliteWebClient (robots,
 CLI   ingestion.cli       ─┘  RunIngestionJobUseCase (auditoria)│                     intervalo, cache)
                               CollectScopeUseCase (1 recorte)   ├─ IngestionRepository → SQLite
                               Refresh{Payment,Identity}UseCase  ├─ JobRunRepository    → SQLite
                               domain/ (puro: classifica, identidade, erros)
                                                                 └─ Clock (de common/)
```

- **Execução** = uma chamada do job (um recorte ou `todos`). Cada recorte vira uma linha em
  `coletas`, com andamento em `execucoes_recortes` e registro em `execucoes_registro`.
- Erro num recorte não derruba os outros. Só é falha total se nenhum recorte deu certo.
- Coleta incompleta (página que não abriu, `--limite`) **nunca** marca imóvel como "saiu da lista".
- Uma coleta por fonte de cada vez — também entre a API e a linha de comando (trava no banco).
- **Cada coleta pedida pela tela ou pela agenda roda num processo à parte**
  (`npm run job -- continuar <execução>`, aberto pela própria API). Reiniciar a API — o modo watch
  reinicia a cada arquivo salvo — ou desligá-la não corta a coleta: ela termina sozinha e fecha a
  auditoria no banco, e a tela acompanha pelo número da execução como antes. Em `dados/coletas/`
  ficam, por execução, `<id>.pid` (o processo, enquanto roda), `<id>.log` (o que ele escreveu) e o
  arquivo enviado pela tela (`<id>-<nome>`). Para rodar dentro da própria API, como antes:
  `COLETA_NO_PROCESSO=1`. O processo à parte usa o build (`dist/`): `npm run dev` já compila.
- Execução "rodando" cujo processo sumiu (máquina desligada, processo morto) é fechada como erro
  ao subir a API, a cada volta da agenda e antes de abrir outra coleta da mesma fonte.
- Parar: botão na tela (vale também para a coleta aberta no terminal) ou Ctrl+C no terminal; o job
  para entre uma página e outra e fecha a auditoria como `parada`. A leitura do CSV da Caixa não tem
  pausas: um pedido de parada no meio dela só é atendido no fim do recorte.
- Robô educado: respeita `robots.txt` e o `Crawl-delay`, uma requisição por vez por site, intervalo
  mínimo de 3 s. Site que bloqueia o robô não é contornado: a Caixa aceita o CSV
  baixado pelo navegador (Coletas → "Enviar arquivo").
- O que é baixado a cada coleta (Mega, Zuk, Soleon, Biasi): as **listas** de lotes vêm sempre do
  site, para nenhum lote novo ficar de fora; a **página de cada lote** usa a cópia local em
  `dados/cache_web/` enquanto ela tiver menos de 20 h (`COLETA_CACHE_HORAS`). Rodar de novo no mesmo
  dia baixa só as listas e os lotes novos; os lotes conhecidos são relidos na coleta do dia seguinte.
  A comparação com o banco (novo, alterado, saiu da lista, voltou) olha a coleta inteira.
- A cópia local é legível: `dados/cache_web/<site>/<2 letras>/<código do endereço>.html` (ou `.pdf`,
  `.csv`…, pelo tipo da resposta), e cada site tem um `indice.tsv` com data, arquivo e endereço de
  cada cópia — para achar a página de um lote, procure o endereço nele. Cópias com mais de 48 h
  (`COLETA_CACHE_LIMPEZA_HORAS`) são apagadas na primeira gravação de cada coleta; é só cópia de
  página, o banco não é tocado. As cópias do formato antigo (sem extensão) saem do mesmo jeito.
- Mega, Zuk, Soleon e Biasi seguem o mesmo roteiro (`adapters/sources/coleta-de-site.ts`), em duas
  fases: (1) as listas dão os endereços dos lotes; (2) cada lote é aberto e lido. Cada fonte só diz
  onde estão os lotes e como ler um lote; limite, avisos, coleta incompleta e andamento (no registro,
  a cada 25 lotes) são iguais para todas. Se havia lotes e nenhum pôde ser aproveitado, o recorte
  falha com "nenhum lote … pôde ser lido (o formato do site mudou?)", em vez de gravar uma coleta
  vazia. Lote descartado por não ser imóvel (ex.: veículo na Soleon) não conta como falha.
- `adapters/sources/equivalentes-python.ts` guarda, uma vez só e com testes, os comportamentos do
  Python que as fontes imitam (corte de texto, arredondamento, espaços, datas, endereços). Eles
  existem para a coleta gravar exatamente o que o sistema em Python gravava: sem isso, a coleta
  seguinte marcaria imóveis como "alterado" só por diferença de linguagem.

### Agenda diária

Fica na própria API (tela **Coletas**): cada agenda roda **no máximo uma vez por dia**, a partir do
horário; se a máquina estava desligada, roda assim que a API subir no mesmo dia. Qualquer execução
do dia (agenda, tela ou terminal, ok ou com erro) conta. Agenda inicial: Caixa SP 06:00, Mega Leilões SP 06:05, Zuk SP 06:10, Soleon todos 06:15,
Biasi SP 06:20.

Sem a API ligada, o cron do sistema pode rodar as agendas pela linha de comando:

```bash
cd sistemas/auction-api && npm run build
npm run job -- agenda-agora
```

### Linha de comando

```bash
npm run job -- fontes
npm run job -- executar caixa SP
npm run job -- executar soleon todos
npm run job -- executar caixa SP --arquivo ~/Downloads/Lista_imoveis_SP.csv
npm run job -- execucoes
npm run job -- execucao 12
```

Saída 0 = ok, 1 = erro (para o cron avisar). `continuar <id>` é o comando que a API usa para rodar,
num processo à parte, a coleta que ela abriu; não precisa ser chamado à mão.

### Fonte nova

1. Um arquivo em `auction-api/src/ingestion/adapters/sources/` implementando `PropertySource`
   (e `LinkImporter`, se lê oferta pelo link). Se a fonte lê um site, o `coletar()` chama
   `coletarSite()` de `coleta-de-site.ts` com duas funções: `acharLotes` (abre as listas com
   `listas.baixar`, `listas.abrir` ou `listas.paginar` e devolve os endereços dos lotes) e
   `lerLote` (lê a página de um lote; `null` se não for imóvel). Para comportamentos do Python,
   use `equivalentes-python.ts`.
2. Uma linha em `adapters/sources/index.ts`.
3. Teste com uma página de amostra em `auction-api/test/amostras/`, incluindo o bloco
   "contrato de fonte" (como nos testes das fontes atuais).
4. Uma agenda na tela Coletas (ou `POST /ingestion/schedules`).

## Clientes, funil e resumo do dia (`auction-api/src/clients`, `auth`)

Para quem oferece imóveis de leilão a uma carteira de clientes.

- **Clientes** (`/clientes`): perfil de busca (orçamento, cidades e bairros, tipo, área, quartos,
  financiamento, FGTS, aceita ocupado, desconto mínimo, modalidades, prazo, observação). **Sem CPF.**
  Arquivar em vez de apagar; cada edição guarda a versão anterior.
- **Match por cliente** (`/clientes/:id`): reaproveita o filtro da Triagem. Cada imóvel mostra o que
  confere, o que falta confirmar (com o trecho) e a próxima praça; os que ficaram de fora mostram o
  motivo. Débitos que ficam com o arrematante, valor alvo do banco acima do orçamento e venda de fração
  ou direitos tiram o imóvel da lista principal. "Desconto a confirmar" fica separado do desconto
  confirmado. "Não serve" vale só para aquele cliente.
- **Funil** (`/funil`): ofertado → interessado → visita/análise → lance → arrematado/perdido, por
  cliente × imóvel. Cada mudança é uma linha nova (desfazer volta uma etapa). Honorário em jogo =
  10% (ajustável por cliente) do lance ou da arrematação atual. Marca "veio do match". Clientes e funil
  saem em planilha (`export.csv`).
- **Ficha para o cliente** (`/imprimir/imoveis/:id?cliente=`): página para imprimir ou salvar em PDF,
  sem botões internos, com nomes de terceiros trocados por "[nome omitido]" e CPF/RG mascarados, mais
  o texto pronto para o WhatsApp. Nome da marca em `/ajustes`.
- **Alertas de risco** (por regra, não IA): débitos com valor, penhora, hipoteca, falência, valor alvo
  do banco e "quem paga: a confirmar", sempre com o trecho que prova; no card, na ficha e no match.
- **Resumo do dia** (`/resumo`): gerado pela própria API às 07:00 (ou assim que ela subir depois desse
  horário), por cliente e geral, com as praças do funil de 3 dias até o dia (D-3..D-0). Desliga com
  `RESUMO_ATIVO=0`. Não envia e-mail nem WhatsApp (seria um serviço externo, que precisa de aprovação):
  fica na tela para copiar ou imprimir.
- **Página da Caixa** (botão na ficha e no match): lê a página do imóvel **sob demanda**, um clique
  por vez, no máximo 30 leituras por dia no total, com o mesmo acesso educado das coletas (robots.txt
  e intervalo). Data da praça, despesas (condomínio/tributos) e "pode ter saído do site" passam para o
  funil, o resumo, a ficha do cliente e o texto do WhatsApp, com a data da leitura.
- **Login obrigatório**: a API pede login em tudo, menos `/health`, o estado do login e as rotas de
  entrar e sair. O primeiro dono nasce no terminal do computador onde a API roda
  (`npm run equipe -- criar-dono`, que pergunta nome, usuário e senha); os outros, pelo dono, na tela
  **Equipe**. Quem perdeu a senha recebe uma nova pelo terminal (`npm run equipe -- nova-senha <usuário>`;
  `npm run equipe -- usuarios` lista a equipe). Papéis dono e assistente, senha com `scrypt`
  (`node:crypto`), sessão de 14 dias, registro de quem mudou o quê (inclusive tentativas de login
  erradas). A API escuta só em `127.0.0.1` (`HOST=0.0.0.0` abre para a rede local).

## Rotas da API

| Rota | Para quê |
|---|---|
| `GET /health` | API no ar, banco aberto, agenda ligada |
| `GET /dashboard` | Painel: números, oportunidades, próximos leilões, quedas de preço, jobs |
| `GET /properties`, `/properties/options`, `/properties/:id` | Triagem e ficha |
| `POST /properties/:id/screening`, `/screening/undo` | Mudar estágio / desfazer (nada é apagado) |
| `GET /simulations/definitions`, `POST /simulations/preview` | Simulador |
| `GET`/`POST /properties/:id/simulation` | Simulação do imóvel (a última salva vale) |
| `GET /ingestion/sources` | Fontes, recortes, ativos, última execução |
| `GET`/`POST /ingestion/runs`, `GET /ingestion/runs/:id`, `POST /ingestion/runs/:id/cancel` | Jobs |
| `GET`/`POST /ingestion/schedules`, `PATCH /ingestion/schedules/:id` | Agenda diária |
| `GET /ingestion/collections` | Coletas gravadas (1 por recorte) |
| `POST /ingestion/import-link` | Importar uma oferta pelo link (Soleon, Biasi) |
| `GET`/`POST /clients`, `GET`/`PUT /clients/:id`, `POST /clients/:id/archive`, `/unarchive` | Clientes (arquivar, nunca apagar) |
| `GET /clients/:id/matches` | Match do cliente: lista principal, "confere tudo", "desconto a confirmar", fora e por quê |
| `POST /clients/:id/funnel`, `/funnel/undo` | Mudar etapa do funil / desfazer |
| `GET /funnel`, `GET /funnel/export.csv`, `GET /clients/export.csv` | Funil, honorário em jogo e planilhas |
| `GET /properties/:id/sheet` | Ficha para o cliente (nomes e CPF/RG ocultos) |
| `GET`/`POST /properties/:id/caixa-page` | Leitura sob demanda da página do imóvel na Caixa |
| `GET /summary/today`, `POST /summary` | Resumo do dia / gerar agora |
| `GET`/`PATCH /settings` | Marca e honorário padrão |
| `GET /auth/state`, `POST /auth/login`, `/auth/password`, `/auth/logout` | Login (o primeiro dono nasce no terminal: `npm run equipe -- criar-dono`) |
| `GET`/`POST /users`, `POST /users/:id/deactivate`, `GET /activity` | Equipe e registro de atividade |

Filtros de `GET /properties` (os mesmos valem em `/properties/options`, onde cada contagem respeita os
outros filtros ativos e não a si mesma, e as contagens por estágio batem com o total da lista):
`estagio`, `fontes`, `ufs` (ex.: `SP,MG`), `cidades` (nome inteiro, sem diferença de acento ou
maiúscula), `categorias`, `modalidades`, `tipo`, `preco_min`/`preco_max`, `desconto_min`,
`area_min`/`area_max` (área privativa; sem ela, total; sem ela, terreno), `area_terreno_min`,
`financiamento`/`fgts`/`parcelamento` (só o que a fonte diz expressamente), `sem_alertas`,
`mostrar_repetidos`, `mostrar_leiloes_encerrados`, `busca` (endereço, bairro, cidade, número do imóvel,
matrícula ou processo; acha também quem saiu da lista), `ordem`, `limite`, `deslocamento`.

## Regras que valem aqui (PRODUCT.md)

- Avaliação da fonte **não é** valor de mercado; desconto é sempre "sobre a avaliação da fonte".
- Condição de pagamento só vale o que está escrito na fonte, com o trecho que prova.
- Nada é apagado: triagem, histórico, simulações, clientes e funil viram linhas novas.
- CPF/RG mascarados em todo texto que a API devolve; na ficha do cliente, nomes de pessoas também.
  Limite conhecido: um nome todo em minúsculas, sem palavra-gatilho antes ("requerida por",
  "em nome de", "coproprietária"…), ainda escapa.
- Uma coleta por dia por recorte; respeitar `robots.txt` e limites dos sites. A lista da Caixa é
  baixada direto a cada coleta (sem cópia local): para reprocessar depois de mudar a leitura, use o
  arquivo (`npm run job -- executar caixa SP --arquivo lista.csv`), não uma coleta nova. A Caixa bloqueia quem baixa
  a mesma lista várias vezes no dia.
- Pedido sem resposta desiste em 30 s; um site travado não prende a coleta.
- Execução interrompida (parada pedida ou processo que caiu) guarda o que os recortes já concluídos
  gravaram e nunca marca ninguém como "saiu da lista".

## A refazer

A etapa Investigar (checklist, documentos e PDF, parecer com IA, tarefas) existia só no sistema antigo
em Python, que saiu do projeto em 12/12/2026. O que ela fazia e as decisões já tomadas estão no
[README da raiz](../README.md#a-refazer-na-api). Os dados dela continuam no banco.

## Verificação

```bash
cd sistemas/auction-api && npm run typecheck && npm run lint && npm test && npm run build
cd ../auction-web && npm test && npm run build && npm run lint
```
