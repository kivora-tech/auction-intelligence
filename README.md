# Auction Intelligence

Ferramenta local para achar, triar e analisar imóveis de leilão no Brasil e oferecê-los aos
clientes de quem trabalha com leilão. Regras do produto em [PRODUCT.md](PRODUCT.md); sistema
visual em [DESIGN.md](DESIGN.md).

## Estrutura

| Pasta | O que é |
|---|---|
| [`sistemas/`](sistemas/README.md) | O sistema: `auction-contrato` (tipos compartilhados), `auction-api` (NestJS + SQLite: coletas, agenda, triagem, clientes, funil) e `auction-web` (React). Como rodar e a arquitetura estão no README dela. |
| `PRODUCT.md`, `DESIGN.md`, `.impeccable/` | Regras do produto e sistema visual. |
| `lixo/` | O que saiu do projeto, fora do git: o sistema antigo em Python, as migrações, as cópias do banco e, em `lixo/documentos/`, os relatórios, capturas de tela, auditorias e a simulação de venda. |

## Fontes e autorização de coleta

Uma coleta por dia por recorte, respeitando `robots.txt` e o intervalo entre pedidos.

- **caixa**: lista pública da Caixa (CSV por estado). A lista é baixada direto a cada coleta; para
  reprocessar, use o arquivo (`--arquivo`), nunca uma coleta nova: a Caixa bloqueia quem baixa a
  mesma lista várias vezes no dia.
- **megaleiloes**: Mega Leilões, judiciais e extrajudiciais (Santander, Bradesco, Itaú...). Coleta
  diária liberada pelo Mateus em 15/11/2026, depois de conferir robots.txt e regulamento. O servidor
  de arquivos da Mega (cdn1) proíbe robôs: edital e matrícula são baixados pela pessoa.
- **soleon**: 35 leiloeiros da plataforma Soleon (achados pela lista da JUCESP). Recorte = site do
  leiloeiro. Coleta diária liberada pelo Mateus em 15/11/2026 (robots.txt permite; a plataforma não
  publica termos de uso). PDFs em servidor que proíbe robôs: ficam como links.
- **biasi**: Biasi Leilões, leilões e vendas diretas de bancos (Santander, Itaú, Sicoob...). Recorte
  = UF. Incluída em 11/12/2026: robots.txt permite tudo e os termos de uso não falam de coleta
  (mapa de fontes de 15/11, conferido de novo). Edital e matrícula em cdn-biasi.blueintra.com, sem
  robots.txt.

## Decisões sobre IA e documentos (para refazer na API)

- **Parecer preliminar com IA** (aprovado em 15/11/2026): roda só no clique; lê a descrição do lote e
  os PDFs e sugere a situação de cada item, os riscos e o que falta apurar, sempre com documento,
  página e trecho. O trecho é conferido no texto por regra fixa; o que não existir aparece como "não
  confirmado". CPF e RG mascarados antes do envio. Nada é marcado sozinho.
- **PDF escaneado** (aprovado em 15/11/2026): a IA transcreve página por página, uma vez só. A imagem
  vai inteira (não dá para mascarar antes); a transcrição guardada tem CPF e RG mascarados.
- **Custo da IA** (decisão do Mateus, 16/11/2026, após teste comparativo): parecer com
  `claude-sonnet-5-5` (esforço médio), ~US$ 0,08–0,15 por imóvel; regras gerais de cada edital
  coletivo (Caixa) lidas uma vez com `claude-opus-5-5`, ~US$ 0,26 por edital, reaproveitadas por todos
  os imóveis dele; transcrição com `claude-haiku-5-5`, < US$ 0,01 por matrícula.
- **Documentos automáticos ao marcar "Para analisar"** (decisão do Mateus, 15/11/2026): o sistema baixa
  sozinho os documentos publicados pela fonte. É download sob demanda, um pedido por documento e só
  para imóveis escolhidos por uma pessoa: nesse caso o robots.txt do servidor de arquivos não impede
  o pedido (Mega, Soleon), mas o ritmo e a identificação continuam valendo.
- **Leitor de PDF**: pdf.js 4.10.38 (Mozilla, Apache 2.0), aprovado pelo Mateus.

## A refazer na API

A etapa **Investigar** existia só no sistema em Python (hoje em `lixo/python/` e no histórico do git,
commit `f44025a` da branch `fonte-biasi`):

- checklist de 7 itens (tipo de leilão, edital, matrícula, ocupação, IPTU, condomínio, vistoria), com
  situação, nota e histórico;
- documentos: download automático ao marcar "Para analisar", anexo manual, edital coletivo da Caixa
  ligado a todos os imóveis citados nele, texto de cada página e busca de trechos;
- leitor de PDF ao lado da análise, com o trecho citado em destaque;
- parecer com IA, regras do edital coletivo e transcrição de PDF escaneado;
- revisão item a item e tarefas "A apurar".

Das tabelas dela, o banco da API guarda só `anexos` e `anexo_paginas` (um edital anexado, cujo texto
a coleta usa nas condições de pagamento); as outras, vazias ou sem uso, saíram em 13/12/2026 e o
Investigar novo cria as que precisar. Os arquivos anexados ficam em
`sistemas/auction-api/dados/anexos/` (fora do git). O desenho do Investigar novo está em
`lixo/documentos/planos/2026-12-13-investigar-desenho.md`.
