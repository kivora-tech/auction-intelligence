# Dicionário de dados

Todas as tabelas do banco (`banco/auction.db`, estrutura em `estrutura.sql`), cada campo, o que ele
guarda, quem grava e quando muda. Escrito em 13/12/2026, com o banco limpo: 27 tabelas, 239 colunas.

## Como ler

- **Dono:** o único módulo da API (`src/<módulo>/`) que grava na tabela. Quem mais precisa do dado
  pede ao dono; `src/arquitetura.spec.ts` confere isso a cada rodada de testes.
- **Como as linhas mudam:**
  - *só ganha linhas*: nada é apagado nem alterado (histórico);
  - *atualizada no lugar*: a linha é reescrita (o valor anterior se perde, salvo onde dito);
  - *refeita*: o sistema apaga e calcula de novo a partir do que está gravado (tabelas derivadas).
- **Formatos:**
  - datas são texto `AAAA-MM-DDTHH:MM:SS` na hora local do computador; praças usam `AAAA-MM-DDTHH:MM`;
  - dinheiro é número em reais (`R$`), como veio da fonte;
  - área é número em m²; porcentagem é número de 0 a 100 (`36.27` = 36,27%);
  - sim/não é `0` ou `1`;
  - listas guardadas como texto JSON (`["a","b"]`).
- **"A coleta"** é o job que baixa uma fonte (Caixa, Mega Leilões, Zuk, Soleon, Biasi). Cada fonte se
  divide em **recortes**: a UF (`SP`) ou, na Soleon, o site do leiloeiro (`glleiloes.com.br`).
- Os números entre parênteses ("hoje: …") são de 13/12/2026.

## Ligações

```mermaid
erDiagram
  imoveis ||--o{ historico : "mudanças"
  coletas ||--o{ historico : "gerou"
  imoveis ||--o| leiloes : "dados do leilão"
  imoveis ||--o{ pracas : "praças"
  imoveis ||--o{ documentos_fonte : "links da fonte"
  imoveis ||--o{ triagens : "estágios"
  imoveis ||--o{ simulacoes : "simulações"
  imoveis ||--o{ anexos : "arquivos"
  anexos ||--o{ anexo_paginas : "texto por página"
  imoveis ||--o| paginas_caixa : "formas de pagamento"
  imoveis ||--o{ leituras_caixa : "leituras da página"
  imoveis ||--o{ condicoes_pagamento : "provas"
  imoveis ||--o| pagamento_imovel : "resumo"
  imoveis ||--o| grupos_imovel : "mesmo imóvel"
  execucoes_coleta ||--o{ execucoes_recortes : "recortes"
  execucoes_coleta ||--o{ execucoes_registro : "registro"
  coletas |o--o{ execucoes_recortes : "resultado"
  agendas_coleta ||..o{ execucoes_coleta : "dispara"
  clientes ||--o{ clientes_alteracoes : "antes de mudar"
  clientes ||--o{ funil_eventos : "funil"
  imoveis ||--o{ funil_eventos : "ofertado a"
  usuarios ||--o{ sessoes : "logins"
  usuarios ||--o{ atividade : "fez"
```

Linha cheia: chave estrangeira declarada no banco. Linha pontilhada (agenda → execução): ligação só
pelo par fonte + escopo. Outras ligações sem chave declarada estão escritas no campo
(`historico.coleta_id`, `grupos_imovel.grupo`, `funil_eventos.usuario`, `leituras_caixa.usuario`).

Sem ligação com outras tabelas: `ajustes` e `resumos_dia` (o JSON do resumo cita clientes e imóveis
pelo número).

---

## 1. O imóvel

### imoveis

Um anúncio de uma fonte. É o centro do banco: quase todas as tabelas apontam para ele.

- **Dono:** ingestion (a coleta). Exceção: a coluna `estagio` é da triagem (properties).
- **Como as linhas mudam:** a coleta insere o anúncio na primeira vez e o **atualiza no lugar** a
  cada coleta em que ele aparece. Nunca é apagado: quem sai da lista só muda `situacao`.
- **Únicos:** o par `fonte` + `id_fonte`.
- **Hoje:** 5.316 imóveis, todos ativos.

| Campo | O que é e como muda |
|---|---|
| `id` | Número do imóvel no sistema. Nasce na primeira coleta que traz o anúncio e nunca muda. É o que aparece na URL da ficha (`/imoveis/3661`). |
| `fonte` | De onde veio: `caixa`, `megaleiloes`, `zuk`, `soleon` ou `biasi`. Nunca muda. |
| `id_fonte` | Número do imóvel na fonte. Caixa: o número do imóvel (13 dígitos; alguns antigos com 8). Mega: o código do lote (`X132103`). Zuk: `leilão-lote` (`38401-240169`). Soleon: `site:item` (`glleiloes.com.br:5089`). Biasi: o número do lote. Nunca muda. |
| `recorte` | O recorte da coleta que viu o anúncio: a UF, ou o site na Soleon. Diz o alcance do "saiu da lista": só uma coleta do mesmo recorte pode marcar o imóvel como saído. Reescrito a cada coleta. Na importação por link, recebe a UF do imóvel. |
| `uf`, `cidade`, `bairro`, `endereco` | Onde fica, como a fonte publicou. Nos sites, a cidade vem em maiúsculas e sem acento; a tela mostra o nome oficial do município. Reescritos a cada coleta. Na tela, CPF ou RG que apareçam no endereço saem mascarados. |
| `preco` | O valor pedido hoje: lance mínimo da praça atual, ou preço de venda na venda direta. Caixa: coluna "Preço" do CSV. Mega: "Valor inicial". Zuk: o valor da próxima praça (ou da última, se todas passaram). Soleon: lance inicial. Biasi: "Lance Inicial". Ilegível = vazio. **Monitorado:** se mudar, entra uma linha `alterado` no histórico (é assim que o sistema vê uma queda de preço). |
| `valor_avaliacao` | A avaliação que a fonte publica. Caixa, Mega e Soleon publicam; Zuk e Biasi não (fica vazio). Monitorado. |
| `desconto_pct` | Desconto sobre a avaliação, em %. Caixa e Zuk: o número que o site mostra. Mega e Soleon: calculado, `(1 − preço ÷ avaliação) × 100`. Biasi: vazio. Monitorado. Quando a fonte publica o desconto sem a avaliação (Zuk), a tela diz isso em vez de inventar a base. |
| `modalidade` | Como é vendido. Caixa: `Leilão SFI - Edital Único`, `Venda Direta Online`, `Licitação Aberta`, `Venda Online`. Sites: `Judicial`, `Extrajudicial`, `Venda Direta` ou `Leilão` (sem selo). Monitorado. A tela troca "Lance mínimo" por "Preço de venda" quando a modalidade é venda direta ou online. |
| `tipo` | O tipo como a fonte escreveu (`apartamento`, `casa`, `predio comercial`…), em minúsculas e sem acento. Reescrito a cada coleta. |
| `area_privativa`, `area_terreno`, `area_total` | Áreas em m², lidas da descrição ou da página. Zero na fonte vira vazio. A Biasi converte hectares. A "área principal" que filtros e o match usam é a privativa; sem ela, a total; sem ela, a do terreno. |
| `descricao` | O texto do anúncio. Caixa: a coluna Descrição. Sites: título, descrição e campos da página juntos (até 4 a 6 mil caracteres). É daqui que saem as condições de pagamento de origem "anúncio", os riscos, quartos e vagas. Nunca sai como veio: CPF e RG são mascarados ao mostrar. |
| `link` | Endereço do anúncio na fonte. |
| `data_fonte` | Caixa: a data de geração da lista (`DD/MM/AAAA`). Sites: a data em que a página foi lida. Só informativo. |
| `categoria` | Calculada pela coleta a partir do `tipo`: `apartamento`, `casa` (casa, sobrado), `terreno` (terreno, gleba), `comercial` (loja, sala, galpão, prédio, salão), `rural` ou `outros` (vaga de garagem e tipos fora da lista). Usada nos filtros e no match. |
| `alertas` | Avisos de dado estranho, calculados pela coleta, separados por vírgula: `preco_ausente`, `sem_area`, `area_suspeita` (área de até 10 m² que não é vaga), `area_terreno_suspeita` (terreno de até 1 m²), `terreno_com_construcao` (terreno com área construída ou cômodos na descrição). Vazio quando não há. O filtro "sem alertas" da triagem esconde quem tem algum. |
| `chave_endereco` | O endereço normalizado (`uf\|cidade\|endereço`, sem acento, abreviações expandidas: `r` → `rua`, `av` → `avenida`…). Serve para achar o mesmo imóvel em portais diferentes. |
| `situacao` | `ativo` ou `saiu_da_lista`. Nasce `ativo`. **Vira `saiu_da_lista`** quando uma coleta **completa** do mesmo recorte, que trouxe pelo menos um imóvel, não traz mais esse anúncio (entra `saiu_da_lista` no histórico). **Volta a `ativo`** quando o anúncio reaparece numa coleta ou numa importação por link (entra `voltou` no histórico). Coleta incompleta (página que não abriu, limite, parada) nunca marca ninguém como saído. A triagem e os filtros mostram só os ativos. |
| `estagio` | **O estágio da triagem.** Nasce `identificado` (aba **Fila**). Quando a pessoa clica num botão da triagem — no card da lista, pelas teclas ou na barra "Triagem" da ficha — o estágio muda e entra uma linha em `triagens` na mesma hora: **Analisar** (tecla A) → `analisar` (aba "Para analisar"); **Depois** (tecla D) → `depois`; **Descartar** (tecla X) → `descartado` (sai do match de todos os clientes); **Voltar à fila** → `identificado`. Qualquer estágio vai para qualquer outro. **Desfazer** (aviso depois da triagem ou tecla U) volta ao estágio anterior com uma linha nova. A coleta nunca mexe neste campo. Hoje: 3 em `analisar`. |
| `primeira_vez` | Quando o anúncio apareceu pela primeira vez (a hora da coleta). Nunca muda. "Novos hoje" e "novos desde ontem" contam por aqui. |
| `ultima_vez` | A última coleta que trouxe o anúncio, mesmo sem mudança. Não muda quando ele sai da lista. |

### historico

O que mudou em cada anúncio, coleta a coleta.

- **Dono:** ingestion. **Só ganha linhas.**
- **Ligações:** `imovel_id` → `imoveis.id`; `coleta_id` → `coletas.id` (sem chave declarada).
- **Quem lê:** a ficha (histórico de preço, linha do tempo) e o painel (quedas de preço, entradas e saídas).
- **Hoje:** 5.316 linhas, todas `novo` (a base foi recriada em 11-12/12).

| Campo | O que é e como muda |
|---|---|
| `id` | Ordem dos eventos. |
| `imovel_id` | O anúncio. |
| `coleta_id` | A coleta (recorte ou importação por link) que viu a mudança. |
| `quando` | A hora dessa coleta. |
| `evento` | `novo`: o anúncio apareceu pela primeira vez. `alterado`: um campo monitorado mudou (uma linha por campo). `saiu_da_lista`: uma coleta completa do recorte não o trouxe mais. `voltou`: estava fora e reapareceu. |
| `campo` | Só em `alterado`: `preco`, `valor_avaliacao`, `desconto_pct` ou `modalidade`. Mudanças em outros campos não geram histórico. |
| `valor_antigo`, `valor_novo` | Só em `alterado`, como texto (número inteiro sai como `150000.0`, igual ao sistema antigo, para as coletas novas não marcarem tudo como alterado). Uma linha `preco` com o valor novo menor é uma **queda de preço**. |

### leiloes

Os dados do leilão como a fonte publicou. Uma linha por anúncio de leiloeiro (Mega, Zuk, Soleon,
Biasi); a Caixa não tem.

- **Dono:** ingestion. **Refeita por anúncio:** a linha é substituída inteira a cada coleta que traz o
  anúncio. Texto não informado fica vazio (`''`).
- **Ligações:** `imovel_id` → `imoveis.id` (um para um).
- **Hoje:** 1.691 linhas.

| Campo | O que é |
|---|---|
| `imovel_id` | O anúncio. |
| `tipo_venda` | Judicial, Extrajudicial ou Venda Direta, como a fonte disse. |
| `leilao`, `lote` | Número do leilão e do lote na fonte (`ML35282`, `Lote 001`). |
| `comitente` | Quem vende (banco, vara, empresa). |
| `leiloeiro` | O leiloeiro (na Zuk e na Biasi, o próprio portal). |
| `ocupacao` | `ocupado`, `desocupado` ou vazio (não informado), lido do selo da página ou da descrição. É o que a tela chama de "ocupação segundo a fonte" e o que o filtro e o match usam. Hoje: 627 ocupados, 79 desocupados, 985 sem informação. |
| `matricula`, `cartorio` | Matrícula e cartório de registro, como escritos. Com o município, são a identidade do imóvel para achar o mesmo anúncio em outro portal. |
| `processo`, `vara` | Processo judicial e vara (Mega e Zuk). A busca da triagem acha por número de processo ou de matrícula. |
| `comissao_pct` | Comissão do leiloeiro em %. O simulador usa como padrão. |
| `incremento` | Incremento mínimo do lance, em R$. |

### pracas

As praças (datas e lances mínimos) de cada leilão.

- **Dono:** ingestion. **Refeita por anúncio:** a cada coleta, as praças do anúncio são apagadas e
  gravadas de novo como a fonte mostra.
- **Ligações:** `imovel_id` → `imoveis.id`. Únicos: `imovel_id` + `numero`.
- **Hoje:** 2.723 praças.

| Campo | O que é |
|---|---|
| `imovel_id` | O anúncio. |
| `numero` | 1ª, 2ª, 3ª praça (praça única = 1). |
| `data` | Data e hora da praça (`2026-12-14T10:00`). A "próxima praça" é a primeira com data a partir de agora; sem nenhuma futura, o leilão está **encerrado** e o imóvel some da triagem (a não ser com "mostrar encerrados"). Para a Caixa, que não publica praças, a próxima praça vem da leitura da página (`leituras_caixa`). |
| `valor` | Lance mínimo daquela praça, em R$ (pode faltar em algumas fontes). |

### documentos_fonte

Links de edital, matrícula e laudo que a fonte publica. O sistema guarda o link, não o arquivo.

- **Dono:** ingestion. **Refeita por anúncio** para os leiloeiros (a cada coleta). Além disso, a coleta
  liga ao imóvel da Caixa o edital que um leiloeiro publicou para o mesmo número (só acrescenta).
- **Ligações:** `imovel_id` → `imoveis.id`. Únicos: `imovel_id` + `url`.
- **Hoje:** 4.103 links. 1.070 deles são editais da Caixa ("Edital NNNN/NNNN (Caixa)") ligados pelo
  sistema antigo; a API atual não grava esse tipo, mas mostra na ficha.
- **Na ficha:** aparece em "Documentos da fonte". Para a Caixa, a ficha acrescenta a matrícula pelo
  endereço previsível do site (esse link não é gravado).

| Campo | O que é |
|---|---|
| `imovel_id` | O anúncio. |
| `tipo` | `edital`, `matricula` ou `laudo`. |
| `url` | O endereço do documento na fonte. |
| `rotulo` | O texto do link no site (`Edital de venda`, `Matrícula.pdf`). |

### anexos

Arquivos anexados a um imóvel (edital, matrícula, laudo, foto). **Gravados só pelo sistema antigo em
Python**; a API atual não anexa (isso volta com a etapa Investigar).

- **Dono:** nenhum ainda (o Investigar novo será). **Quem lê:** a coleta, para as condições de
  pagamento do edital.
- **Ligações:** `imovel_id` → `imoveis.id`; `anexo_paginas.anexo_id` aponta para cá.
- **Hoje:** 1 anexo: o edital do imóvel 3661 (26 páginas lidas).

| Campo | O que é |
|---|---|
| `id` | Número do anexo. As provas de pagamento citam como `anexo:<id>:p<página>`. |
| `imovel_id` | O imóvel. |
| `tipo` | `matricula`, `edital`, `laudo`, `foto` ou `outro`. Só `edital` entra nas condições de pagamento. |
| `nome_original` | O nome do arquivo como foi anexado. Edital coletivo da Caixa leva "(Caixa)" no nome e fica fora das condições de pagamento (a tabela dele lista centenas de imóveis). |
| `arquivo` | Onde está no disco, dentro de `dados/anexos/`: `<imóvel>/<código do conteúdo>.pdf` (o nome nunca vem de quem anexou). |
| `tamanho` | Tamanho em bytes. |
| `sha256` | Código do conteúdo: o mesmo arquivo anexado duas vezes no mesmo imóvel não duplica. |
| `quando` | Quando foi anexado. |
| `leitura` | Como foi a leitura do texto: `lido` (PDF com texto), `sem_texto` (provável escaneado), `imagem` (PNG/JPG), `erro`, `desligada` (o leitor não estava instalado) ou `transcrito_ia` (texto copiado pela IA de um PDF escaneado). |

### anexo_paginas

O texto de cada página dos PDFs anexados.

- **Dono:** nenhum ainda (gravado pelo sistema antigo). **Quem lê:** a coleta (condições de
  pagamento do edital).
- **Ligações:** `anexo_id` → `anexos.id`. Únicos: `anexo_id` + `pagina`.
- **Hoje:** 26 páginas, do edital do imóvel 3661.

| Campo | O que é |
|---|---|
| `anexo_id` | O anexo. |
| `pagina` | Número da página (a primeira é 1). |
| `texto` | O texto extraído da página. As condições de pagamento leem parágrafo por parágrafo; um edital em que alguma página lista dois ou mais números de imóvel é tratado como coletivo e pulado inteiro. |

---

## 2. Calculado pelo sistema

Estas tabelas são **refeitas** pela coleta a partir do que está gravado. Nada aqui é digitado por
pessoas, e não há IA: são regras fixas.

### condicoes_pagamento

As **provas** de cada condição de pagamento: cada linha é uma frase da fonte que diz se o imóvel
aceita (ou não) financiamento, FGTS, parcelamento ou à vista.

- **Dono:** ingestion. **Refeita:** para cada imóvel, apaga e grava de novo.
- **Quando é refeita:** depois de cada recorte coletado (todos os imóveis da fonte), depois de uma
  importação por link (aquele imóvel) e depois de uma leitura bem-sucedida da página da Caixa.
- **De onde vêm as frases:** a descrição do anúncio (origem `anuncio`), as formas de pagamento da
  página da Caixa (`pagina_fonte`, tratada como lista fechada: forma ausente = não aceita) e o texto
  dos editais anexados (`edital`).
- **Ligações:** `imovel_id` → `imoveis.id`.
- **Hoje:** 3.651 provas (3.609 de anúncio, 38 do edital anexado, 4 da página da Caixa).

| Campo | O que é |
|---|---|
| `id` | Muda a cada recálculo. |
| `imovel_id` | O imóvel. |
| `condicao` | `financiamento`, `fgts`, `parcelamento`, `a_vista` ou `restricao` (exigência ou frase condicional: "entrada mínima", "desde que", "sujeito a análise", "somente para os lotes que permitirem"). |
| `valor` | `permitido`, `nao_permitido` ou `nao_informado`. "Somente à vista" ou "somente recursos próprios" gera à vista permitido e financiamento e parcelamento não permitidos. Frase condicional não vira "permitido": fica restrição. |
| `trecho` | A frase original que prova (até 320 caracteres). É o que a ficha mostra como prova. CPF e RG saem mascarados na tela. |
| `origem` | `anuncio`, `pagina_fonte` ou `edital`. |
| `referencia` | Onde está a frase: o link do anúncio, o endereço da página da Caixa, ou `anexo:<id>:p<página>`. |
| `geral` | `1` quando a frase fala de todos os lotes do leilão ou do vendedor (e não deste imóvel). Na consolidação, frase específica do imóvel vale mais que frase geral. |
| `quando` | Hora do recálculo. |

### pagamento_imovel

O **resumo** das condições de cada imóvel, usado nos filtros de pagamento, nos selos dos cards e no match.

- **Dono:** ingestion. **Refeita** junto com `condicoes_pagamento` (uma linha por imóvel).
- **Ligações:** `imovel_id` → `imoveis.id` (um para um).

| Campo | O que é e como é decidido |
|---|---|
| `imovel_id` | O imóvel. |
| `financiamento`, `fgts`, `parcelamento`, `a_vista` | `permitido`, `nao_permitido`, `nao_informado` ou `conflito`. Regra: vale a origem mais específica que disse algo (página da Caixa > anúncio > edital); dentro dela, frase do imóvel vale mais que frase geral; se sobrarem "sim" e "não", é `conflito` ("fontes divergem" na tela). À vista só pode ser `permitido` ou `nao_informado`. |
| `somente_a_vista` | `1` quando à vista é permitido, financiamento e parcelamento não são e o FGTS não é permitido. Na tela: "Só à vista". |
| `quando` | Hora do recálculo. |

### grupos_imovel

O **mesmo imóvel anunciado em portais diferentes**. Só quem tem par ganha linha.

- **Dono:** ingestion. **Refeita:** a tabela inteira é recalculada depois de cada recorte e de cada
  importação por link, só com imóveis ativos.
- **Ligações:** `imovel_id` → `imoveis.id`; `grupo` → `imoveis.id` (sem chave declarada).
- **Hoje:** 0 grupos. Há 7 pares com o mesmo endereço em fontes diferentes, mas com matrículas
  diferentes, então não se juntam.
- **Na tela:** a triagem mostra o grupo uma vez só (o de menor número), com "também em" os outros
  portais; "mostrar repetidos" mostra todos.

| Campo | O que é |
|---|---|
| `imovel_id` | Um anúncio do grupo. |
| `grupo` | O menor número de imóvel do grupo (o "representante"). Grupos juntam pares em cadeia. |
| `motivo` | Por que é o mesmo imóvel, do mais forte ao mais fraco: `matricula` (mesma matrícula, município e número de cartório), `matricula_provavel` (mesma matrícula e município, cartório faltando de um lado, e área até 5% diferente ou mesmo endereço), `endereco` (sem matrícula dos dois lados, mesmo endereço com número). Anúncios da mesma fonte nunca são comparados entre si; matrículas diferentes nunca se juntam. |
| `quando` | Hora do recálculo. |

### paginas_caixa

A cópia das **formas de pagamento** lidas na página do imóvel no site da Caixa, que alimenta as
condições de pagamento (origem `pagina_fonte`).

- **Dono:** ingestion. **Atualizada no lugar:** uma linha por imóvel, reescrita a cada leitura
  bem-sucedida da página (botão "Ler página da Caixa"). Leitura com erro não apaga a cópia boa.
- **Ligações:** `imovel_id` → `imoveis.id` (só imóveis da Caixa).
- **Hoje:** 2 linhas, do sistema antigo.

| Campo | O que é |
|---|---|
| `imovel_id` | O imóvel. |
| `url` | A página do imóvel na Caixa. |
| `quando` | Quando foi lida. |
| `situacao_site` | O aviso da página, quando há ("Imóvel em disputa"). |
| `formas` | Lista JSON das formas de pagamento aceitas, como a página escreve. |
| `despesas` | Lista JSON das regras de despesas (condomínio, tributos). |
| `erro` | Só no legado: a API atual não grava leitura com erro aqui. |

### leituras_caixa

Cada **leitura da página do imóvel na Caixa**, feita quando alguém clica em "Ler página da Caixa" na
ficha ou no match.

- **Dono:** ingestion. **Só ganha linhas.** Vale a mais recente.
- **Limites:** só imóveis da Caixa; uma leitura boa por imóvel a cada 24 h (com erro, pode tentar de
  novo); no máximo 30 leituras por dia somando todos; uma por vez.
- **Efeitos de uma leitura boa:** grava também em `paginas_caixa` e recalcula as condições de
  pagamento do imóvel. A data da praça lida vira a "próxima praça" do imóvel (a lista da Caixa não
  publica a data), e passa para o match, o funil, o resumo do dia e a ficha do cliente.
- **Ligações:** `imovel_id` → `imoveis.id`.
- **Hoje:** nenhuma.

| Campo | O que é |
|---|---|
| `id` | Ordem das leituras. |
| `imovel_id` | O imóvel. |
| `url`, `quando` | A página e a hora da leitura. |
| `situacao_site` | Aviso da página ("Imóvel em disputa"); quando diz que o imóvel pode ter saído do site, o card mostra isso. |
| `ocupacao`, `ocupacao_trecho` | `ocupado`, `desocupado` ou `nao_informado`, e a frase da página que diz isso. |
| `datas` | Lista JSON das datas de leilão da página (`[{rotulo, data}]`). |
| `valor_avaliacao` | A avaliação que a página mostra. |
| `valores` | Lista JSON dos valores mínimos por leilão (`[{rotulo, valor}]`). |
| `modalidade`, `edital` | A modalidade e o número do edital, como a página escreve. |
| `formas`, `despesas` | Iguais a `paginas_caixa`. As despesas viram tetos em R$ na ficha do cliente quando dizem "até X% do valor de avaliação". |
| `erro` | A falha (site fora do ar, robots.txt, formato); com erro, os outros campos ficam vazios. |
| `usuario` | Nome de quem pediu a leitura (copiado de `usuarios.nome`). |

---

## 3. Coletas

### coletas

Uma linha por **recorte gravado** (e uma por importação por link). É o resultado de uma coleta.

- **Dono:** ingestion. **Só ganha linhas** (os totais são completados na mesma transação).
- **Ligações:** `historico.coleta_id` e `execucoes_recortes.coleta_id` apontam para cá.
- **Hoje:** 89 linhas.

| Campo | O que é |
|---|---|
| `id` | Número da coleta. |
| `fonte`, `recorte` | Fonte e recorte coletados (na importação por link, a UF do imóvel). |
| `origem` | De onde veio a lista: o endereço da listagem no site, o nome do arquivo CSV enviado, ou o link importado. |
| `quando` | A hora da coleta (a mesma de `historico.quando`, `primeira_vez` e `ultima_vez`). |
| `total` | Quantos anúncios a fonte devolveu. |
| `novos`, `alterados`, `saidos` | Quantos entraram, quantos mudaram (ou voltaram) e quantos saíram da lista. |
| `avisos` | Quantos avisos a fonte e a classificação deram (lote que não abriu, tipo fora da lista…). |

### execucoes_coleta

Uma linha por **execução do job**: cada vez que a agenda, a tela ou o terminal pede uma coleta (de um
recorte ou de "todos"). É o que a tela **Coletas** mostra.

- **Dono:** ingestion. A linha é aberta antes de rodar e fechada no fim; nunca é apagada.
- **Como roda:** a coleta pedida pela agenda ou pela tela roda num processo à parte (o registro dele
  fica em `dados/coletas/<id>.log`); reiniciar ou desligar a API não a interrompe.
- **Trava:** uma coleta por fonte de cada vez (uma execução `rodando` da mesma fonte impede outra).
- **Agenda:** qualquer execução do dia (de qualquer origem e status) conta como "já rodou hoje".
- **Ligações:** `execucoes_recortes` e `execucoes_registro` apontam para cá.

| Campo | O que é e como muda |
|---|---|
| `id` | Número da execução (a tela abre em `/coletas/<id>`). |
| `fonte` | A fonte. |
| `escopo` | Um recorte (`SP`, `glleiloes.com.br`) ou `todos` (cada recorte da fonte, um por vez). |
| `origem` | Quem pediu: `agenda` (horário diário), `tela` (botão "Coletar agora" ou envio da lista da Caixa), `cli` (terminal, `npm run job`), `manual` (legado do sistema antigo). |
| `status` | **Nasce `rodando`.** Termina em: `ok` (pelo menos um recorte deu certo); `erro` (nenhum recorte deu certo, ou o processo da coleta sumiu sem fechar — conferido ao subir a API, a cada volta da agenda e antes de abrir outra coleta, depois de um minuto para o processo subir —, ou aberta há mais de 12 h); `parada` (alguém pediu para parar: botão Parar, Ctrl+C no terminal). |
| `iniciada_em`, `concluida_em` | Início e fim (vazio enquanto roda). |
| `total`, `novos`, `alterados`, `saidos`, `avisos` | Soma dos recortes que deram certo (vazio enquanto roda). |
| `erro` | Em `ok`: falhas parciais (`"RJ: o site respondeu 503"`). Em `erro`: as mensagens dos recortes ou o motivo. Em `parada`: o motivo e o que foi gravado ("nada foi gravado: o recorte em andamento foi descartado"). |

### execucoes_recortes

O **andamento de cada recorte** dentro de uma execução ("Recorte 3/35: glleiloes.com.br, 325 de 483 lotes").

- **Dono:** ingestion. Todas as linhas nascem ao abrir a execução e são atualizadas no lugar.
- **Ligações:** `execucao_id` → `execucoes_coleta.id`; `coleta_id` → `coletas.id`. Únicos:
  `execucao_id` + `recorte`.

| Campo | O que é e como muda |
|---|---|
| `execucao_id`, `recorte` | A execução e o recorte. |
| `ordem` | A ordem em que os recortes rodam (1, 2, 3…). |
| `status` | `pendente` → `rodando` → `ok` ou `erro`. Parada a pedido grava `erro` com o texto "interrompido a pedido", que a tela mostra como "parado". Recortes que não chegaram a começar ficam `pendente`. |
| `coleta_id` | A coleta gravada (só em `ok`). |
| `total`, `novos`, `alterados`, `saidos`, `avisos` | O resultado do recorte (só em `ok`). |
| `erro` | A falha do recorte. |
| `iniciado_em`, `concluido_em` | Início e fim do recorte. |
| `lotes_lidos`, `lotes_total` | Quantos lotes já foram lidos de quantos (sites); a tela mostra a barra de progresso. Gravado no máximo uma vez por segundo. A Caixa (um CSV só) não usa. |

### execucoes_registro

O **registro** (log) do que a coleta foi contando.

- **Dono:** ingestion. **Só ganha linhas.** A tela mostra as últimas 800 de cada execução.
- **Ligações:** `execucao_id` → `execucoes_coleta.id`.

| Campo | O que é |
|---|---|
| `id` | Ordem. |
| `execucao_id` | A execução. |
| `quando` | Hora. |
| `nivel` | `info`, `aviso` ou `erro`. Depois de 2.000 linhas numa execução, novas `info` são descartadas; avisos e erros sempre entram. |
| `mensagem` | O texto: início, recorte, andamento ("25/483 lotes lidos"), até 40 avisos por recorte, resumo, parada, conclusão. |

### agendas_coleta

O **horário diário** de cada coleta automática.

- **Dono:** ingestion. As 5 agendas iniciais vêm do `estrutura.sql`; a tela Coletas cria novas e liga,
  desliga ou muda o horário. Nada é apagado.
- **Ligação:** com `execucoes_coleta` pelo par `fonte` + `escopo` (sem chave declarada).
- **Quando dispara:** a agenda ativa roda a partir do horário, **no máximo uma vez por dia**: se já
  houve execução daquela fonte e escopo desde 00:00, não roda; se a máquina estava desligada no
  horário, roda assim que a API subir no mesmo dia. A API confere a cada 30 s (desliga com
  `AGENDA_ATIVA=0`); sem a API, o cron do sistema pode usar `npm run job -- agenda-agora`.
- **Hoje:** Caixa SP 06:00, Mega Leilões SP 06:05, Zuk SP 06:10, Soleon todos 06:15, Biasi SP 06:20.

| Campo | O que é |
|---|---|
| `agenda_id` | Número da agenda. |
| `fonte`, `escopo` | O que coletar (o par é único). |
| `horario` | `HH:MM`, hora local. |
| `ativo` | `1` liga, `0` desliga. |
| `criada_em` | Quando foi criada. |

---

## 4. Trabalho da equipe com o imóvel

### triagens

**Cada mudança de estágio** de um imóvel na triagem.

- **Dono:** properties (a triagem). **Só ganha linhas.** Na mesma transação, a triagem muda
  `imoveis.estagio`.
- **Ligações:** `imovel_id` → `imoveis.id`.
- **Hoje:** 3 linhas (`identificado` → `analisar`).

| Campo | O que é e como muda |
|---|---|
| `id` | Ordem. O "Desfazer" olha a mais recente do imóvel. |
| `imovel_id` | O imóvel. |
| `de` | O estágio antes do clique. |
| `para` | O estágio depois: `identificado` (Voltar à fila), `analisar` (Analisar), `depois` (Depois) ou `descartado` (Descartar). Clicar no estágio em que o imóvel já está é recusado. **Desfazer** grava uma linha nova com `para` = o `de` da última, e só funciona se o imóvel ainda está no estágio daquela última linha. Na tabela, a linha do desfazer é igual a uma mudança comum; o registro de atividade diz "Triagem: desfez". |
| `nota` | Uma observação da pessoa (até 1.000 caracteres). A API aceita, mas a tela atual não tem campo para isso: hoje fica sempre vazia. |
| `quando` | Hora do clique. |

### simulacoes

**Simulações salvas** de custos e retorno de um imóvel (aba **Simular** da ficha).

- **Dono:** simulations. **Só ganha linhas.** Vale a mais recente.
- **Quando entra uma linha:** botão **"Salvar simulação"** (a tela não salva se faltar o lance ou se
  nada mudou). A prévia que se atualiza enquanto a pessoa digita não grava nada.
- **Sem simulação salva:** a tela parte do padrão do imóvel: lance = preço da fonte, área = a
  privativa (ou a total), comissão = a do leilão.
- **Ligações:** `imovel_id` → `imoveis.id`.
- **Hoje:** nenhuma.

| Campo | O que é |
|---|---|
| `id`, `imovel_id` | A simulação e o imóvel. |
| `premissas` | JSON com as 22 premissas, já conferidas: `lance`; `comissao_leiloeiro_pct` (padrão 5), `itbi_pct` (3), `registro_pct` (1,5); `debitos`, `desocupacao`; `reforma_total` ou `reforma_m2` × `area_reforma`; `custo_mensal` e `prazo_meses` (12, de 1 a 120); `valor_venda`, `corretagem_pct` (6), `ir_pct` (15); `meta_roi_pct` (opcional; dá o lance máximo); compra `vista`, `parcelado` ou `financiado`, com `entrada_pct` (20), `parcelas` (12), `juros_mes_pct`, `correcao_pct`, `sistema_amortizacao` (`SAC` ou `PRICE`) e `periodo_correcao` (`mensal` ou `anual`). Os padrões são exemplos a confirmar, não verdade. |
| `resultado` | JSON com o resultado no momento de salvar: custos, investimento, venda (lucro, retorno %, TIR), lance máximo, financiamento mês a mês, curva de retorno no tempo e avisos. **Só registro:** a tela sempre recalcula a partir das premissas. |
| `quando` | Hora do salvamento. |

---

## 5. Clientes e funil

### clientes

O **cliente** de quem usa o sistema e **o que ele procura** (o desejo). Não guarda CPF.

- **Dono:** clients. **Atualizada no lugar**, mas antes de cada edição, arquivamento ou reativação o
  cadastro anterior vai para `clientes_alteracoes`. Cliente nunca é apagado: é arquivado.
- **Telas:** "Cadastrar cliente", "Gravar alterações" (troca o desejo inteiro), "Arquivar" e "Reativar".
- **O match diário:** cidades e categorias filtram primeiro, com os mesmos filtros da triagem (ativo,
  sem repetidos, sem leilão encerrado). Depois, cada critério que a fonte **contradiz** tira o imóvel
  da lista ("fora: …"); o que a fonte **não informa** fica "a confirmar". Imóvel descartado na triagem
  ou já no funil daquele cliente não é sugerido de novo.
- **Hoje:** nenhum cliente.

| Campo | O que é e o que faz no match |
|---|---|
| `id` | Número do cliente. |
| `nome` | De 1 a 60 caracteres. |
| `telefone` | Contato (WhatsApp), texto livre. Não entra no match. |
| `perfil` | `familia` (morar), `renda` (alugar), `revenda`, `comercial` ou `outro`. Só rótulo: não entra no match. |
| `orcamento_max` | O lance máximo que o cliente aceita. Sai da lista o imóvel cujo preço — ou preço + débitos que ficam com quem arremata, ou o valor alvo do banco — passa disso. Preço não informado fica "a confirmar". |
| `desembolso_max` | Quanto o cliente pode tirar do bolso. Referência para a conversa: não filtra. |
| `cidades` | Lista JSON de cidades (nome inteiro, sem acento nem maiúscula). Vazia = qualquer cidade. |
| `bairros` | Lista JSON: basta parte do nome. Bairro fora da lista tira o imóvel; bairro não informado fica "a confirmar". |
| `bairros_excluidos` | Lista JSON: bairro que contém um destes nomes sai da lista (conferido antes de `bairros`). |
| `categorias` | Lista JSON (`apartamento`, `casa`, `terreno`, `comercial`, `rural`, `outros`). Vazia = qualquer tipo. |
| `area_min`, `area_max` | Faixa da área principal, em m². Fora da faixa, sai; sem área, "a confirmar". |
| `quartos_min`, `vagas_min` | Mínimo de quartos e vagas, lidos da descrição do anúncio. Menos que o pedido, sai; não dito, "a confirmar". Zero ou vazio = sem critério. |
| `precisa_financiamento` | `1`: sai o imóvel só à vista, o que a fonte diz que não financia (a menos que aceite parcelado e o cliente também) e a venda de fração ou direitos. |
| `usa_fgts` | `1`: sai o imóvel só à vista, o que a fonte diz que não aceita FGTS e a fração ou direitos. |
| `aceita_parcelado` | `1`: parcelamento serve no lugar do financiamento. Só vale junto com `precisa_financiamento`. |
| `aceita_ocupado` | `0` (padrão): imóvel ocupado sai; ocupação não informada fica "a confirmar". `1`: ocupado serve. |
| `aceita_judicial` | `1` (padrão): leilão judicial serve. `0`: sai o imóvel com modalidade judicial. |
| `desconto_min` | Desconto mínimo em %. Sai o imóvel com desconto (ou desconto real, descontados os débitos) abaixo disso. Sem avaliação publicada, o desconto fica "a confirmar" e o imóvel vai para um grupo separado. |
| `prazo` | Até quando o cliente quer comprar (`AAAA-MM-DD`). Nunca tira o imóvel: praça depois do prazo fica "a confirmar". |
| `observacao` | Nota livre (até 1.000 caracteres), gravada com CPF e RG mascarados. Não entra no match. |
| `honorario_pct` | O honorário deste cliente em %. Vazio = o padrão de `ajustes`. |
| `arquivado`, `arquivado_em` | Arquivar grava `1` e a hora; reativar volta a `0`. Arquivado não roda match, sai da lista e do resumo do dia e não pode ter o funil mexido; continua na planilha exportada. |
| `criado_em`, `atualizado_em` | Cadastro e última mudança. |

### clientes_alteracoes

O cadastro do cliente **como era antes** de cada mudança.

- **Dono:** clients. **Só ganha linhas.** Hoje nenhuma tela lê (é o registro para conferência).
- **Ligações:** `cliente_id` → `clientes.id`.

| Campo | O que é |
|---|---|
| `id`, `cliente_id` | A alteração e o cliente. |
| `acao` | `editado` (Gravar alterações), `arquivado` ou `reativado`. O cadastro inicial não gera linha. |
| `antes` | O cliente inteiro, em JSON, como estava antes da mudança. O "depois" é a linha seguinte (ou o cadastro atual). |
| `quando` | Hora da mudança. |

### funil_eventos

**Cada passo de um imóvel no funil de um cliente.** A etapa atual de um par cliente × imóvel é lida
dessas linhas.

- **Dono:** clients. **Só ganha linhas**; desfazer também é uma linha nova.
- **Ligações:** `cliente_id` → `clientes.id`; `imovel_id` → `imoveis.id`; `usuario` é o nome de quem
  fez (sem chave declarada).
- **Como a etapa atual é lida:** as linhas do par formam uma pilha; cada mudança de etapa empilha; uma
  linha de "Desfeito" tira a do topo; uma linha só de nota não entra na pilha. A etapa atual é o topo.
- **As ações da tela:**
  - **Ofertar para {cliente}** (nas sugestões do match ou na ficha do imóvel) → `ofertado`.
  - **Não serve para {cliente}** (nas sugestões, com motivo opcional) → `descartado`.
  - **Mudar etapa** → `ofertado`, `interessado`, `visita`, `lance`, `arrematado` ou `perdido`; em
    Lance, também **Lance novo** (com valor).
  - **Voltar às sugestões** (na lista "Descartados só para {cliente}") → `reaberto`.
  - **Desfazer** → volta um passo.
  - O imóvel que entra no funil de um cliente sai das sugestões dele (menos em `reaberto`).
- **Honorário:** não é gravado; é calculado a cada leitura: a base é o valor mais recente da oferta
  (lance ou arrematação; sem valor, o preço atual da fonte, marcado como estimativa) × o honorário do
  cliente (ou o padrão de `ajustes`). Por isso, mudar o percentual ou o preço muda o honorário
  mostrado.
- **Hoje:** nenhuma linha.

| Campo | O que é e como muda |
|---|---|
| `id`, `cliente_id`, `imovel_id` | O passo, o cliente e o imóvel. |
| `etapa` | `ofertado` (Ofertado), `interessado` (Interessado), `visita` (Visita / análise), `lance` (Lance) — ofertas em aberto; `arrematado` (Arrematado), `perdido` (Perdido), `descartado` (Não serve, só para este cliente), `reaberto` (De volta às sugestões) — encerram a oferta: a próxima mudança começa uma oferta nova. A API não impõe ordem entre as etapas. |
| `valor` | Em `lance`: o valor do lance (obrigatório no "Lance novo"; o lance anterior fica no histórico). Em `arrematado`: o valor da arrematação. É a base do honorário. |
| `motivo` | Por que perdeu (`perdido`) ou por que não serve (`descartado`), até 200 caracteres. |
| `nota` | Observação de quem mudou (até 1.000 caracteres, CPF e RG mascarados). Uma linha com a mesma etapa, sem valor nem motivo e com nota é **só nota**: não muda a etapa. Nas linhas de desfazer, o sistema escreve `Desfeito: voltou de X para Y` (e `lance de R$ N cancelado`, quando for o caso). |
| `quando` | Hora. |
| `veio_do_match` | Calculado quando começa uma oferta nova: `1` se o imóvel casava com o desejo do cliente naquele momento, `0` se foi ofertado fora do match. Vazio nas outras linhas. Aparece na planilha do funil. |
| `usuario` | Nome de quem fez a mudança (copiado de `usuarios.nome`). |

### ajustes

Configurações do escritório, no formato chave = valor.

- **Dono:** clients. **Atualizada no lugar**: o valor anterior se perde (o registro de atividade diz
  quem mudou e quais chaves). Botão "Gravar ajustes" na tela **Ajustes**; qualquer pessoa logada pode mudar.

| Chave (`chave`) | O que o `valor` guarda |
|---|---|
| `honorario_pct_padrao` | Honorário padrão do funil, em % (nasce `10`). Vale para cliente sem honorário próprio. |
| `marca_nome` | Nome do escritório no topo da ficha para o cliente (até 80 caracteres). |
| `marca_contato` | Telefone, site ou e-mail no rodapé da ficha para o cliente (até 120 caracteres). |

`atualizado_em`: quando a chave foi gravada pela última vez.

### resumos_dia

O **resumo do dia**: imóveis novos para cada cliente e lembretes de praça do funil.

- **Dono:** clients. **Só ganha linhas.** A tela mostra o mais recente do dia.
- **Quando é gerado:** pela agenda da API a partir das **07:00**, uma vez por dia (se a máquina estava
  desligada, assim que a API subir; desliga com `RESUMO_ATIVO=0`), ou pelo botão **"Gerar agora"**
  (cada clique gera um novo).

| Campo | O que é |
|---|---|
| `id` | Ordem. |
| `dia` | O dia do resumo (`AAAA-MM-DD`). |
| `gerado_em` | Hora da geração. |
| `origem` | `agenda` (07:00) ou `manual` (botão). |
| `conteudo` | JSON com: o período ("desde ontem"), a primeira e a última coleta; os **lembretes** (imóveis do funil em etapa aberta com praça em até 3 dias, com cliente, etapa e valores); por **cliente** ativo, os novos que casam, os que já conferem, as ofertas abertas e o honorário em jogo; e o **texto** pronto para copiar. |

---

## 6. Equipe

O login é sempre obrigatório. O primeiro dono nasce no terminal do computador onde a API roda
(`npm run equipe -- criar-dono`); os outros, pelo dono, na tela **Equipe**.

### usuarios

Quem entra no sistema.

- **Dono:** auth. **Atualizada no lugar** (senha, ativo); nunca apagada: quem sai é desativado.
- **Hoje:** 1 dono.

| Campo | O que é e como muda |
|---|---|
| `id` | Número do usuário. |
| `nome` | De 2 a 80 caracteres. Copiado para o registro de atividade, o funil e as leituras da Caixa. |
| `login` | O usuário para entrar: de 3 a 40 letras, números, ponto, hífen ou sublinhado; único, sem diferença entre maiúscula e minúscula (nem de usuário desativado). |
| `papel` | `dono`: tudo, mais a tela Equipe (cadastrar e desativar pessoas) e o registro de atividade. `assistente`: todo o resto (triagem, fichas, simulação, clientes, funil, coletas, ajustes). Não há como trocar o papel depois. |
| `senha` | Nunca a senha: só um código dela (`scrypt` com sal próprio). Pelo menos 8 caracteres. Muda quando a pessoa troca a própria senha (pedindo a atual) ou pelo terminal (`npm run equipe -- nova-senha <usuário>`, para quem esqueceu). |
| `ativo` | `1` ao criar. **Desativar** (só o dono, e nunca a si mesmo) grava `0` e encerra as sessões abertas da pessoa na hora. Não há reativação. |
| `criado_em` | Quando foi criado. |

Cinco senhas erradas seguidas travam o login daquele usuário por 15 minutos (a trava fica na
memória da API, não no banco).

### sessoes

Cada **login**. O navegador guarda um código (token); o banco guarda só o código do código.

- **Dono:** auth. Cada login grava uma linha; depois só `encerrada_em` muda.
- **Ligações:** `usuario_id` → `usuarios.id`.

| Campo | O que é e como muda |
|---|---|
| `token_hash` | O código SHA-256 do token. O token em si só existe no navegador (vai no cabeçalho `Authorization`). |
| `usuario_id` | Quem entrou. |
| `criada_em` | Hora do login. |
| `expira_em` | 14 dias depois do login, sem renovação. Vencida, a pessoa entra de novo. |
| `encerrada_em` | Preenchida quando a pessoa clica em **Sair**, quando troca a própria senha (encerra as outras sessões dela), quando a senha é trocada pelo terminal ou quando a pessoa é desativada (encerram todas). |

### atividade

O **registro de quem mudou o quê** (tela Equipe, só o dono vê).

- **Dono:** auth. **Só ganha linhas.**
- **Ligações:** `usuario_id` → `usuarios.id`.
- **O que entra:** só pedidos que mudam algo e deram certo, descritos pelo módulo dono da ação:
  - clientes: cadastrou, alterou o desejo, arquivou, reativou; funil ("Funil: Lance" com cliente,
    imóvel, valor, motivo e nota; "Funil: nota"; "Funil: desfez a última mudança"); mudou os ajustes;
    gerou o resumo do dia;
  - imóveis: "Triagem" (imóvel → estágio), "Triagem: desfez", "Leu a página da Caixa";
  - simulações: "Salvou simulação";
  - coletas e equipe: iniciou e cancelou coleta, mudou a agenda, importou anúncio por link, cadastrou
    e desativou pessoa;
  - login: entrou, login recusado, login travado, trocou a própria senha, troca recusada;
  - terminal: criou um dono, trocou a senha.
- **O que não entra:** leituras (abrir telas), a prévia do simulador, sair, as coletas e o resumo
  disparados pela agenda, pedidos que deram erro (menos os de login e senha). A senha digitada nunca
  é gravada.

| Campo | O que é |
|---|---|
| `id` | Ordem. |
| `quando` | Hora (gravada depois que a ação deu certo). |
| `usuario_id`, `usuario` | Quem fez (o número e o nome, copiado). Vazios nas tentativas de login e nas ações pelo terminal (a tela mostra "tentativa de entrar" ou "terminal"). |
| `acao` | O que foi feito ("Funil: Lance", "Triagem", "Entrou"). |
| `caminho` | A rota da API (`/clients/3/funnel`) ou `terminal`. |
| `detalhe` | O complemento ("Maria · imóvel 12 (Centro, Sorocaba) · R$ 250.000"). |
