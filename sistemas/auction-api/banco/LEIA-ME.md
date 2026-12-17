# Banco da API (SQLite)

- `estrutura.sql` — **o banco inteiro**, ponto zero de 12/12/2026: todas as tabelas, índices e
  valores iniciais num arquivo só, sem migrações. Tudo é `CREATE ... IF NOT EXISTS` e
  `INSERT OR IGNORE`: rodar de novo não muda nada.
- `auction.db` — o banco da API (não vai para o git). Caminho em `DB_PATH` no `.env`.
- [`DICIONARIO.md`](DICIONARIO.md) — cada tabela e cada campo: o que guarda, quem grava, quando muda
  e como as tabelas se ligam.

## Criar o banco

```bash
npm run banco:preparar    # banco vazio, só com a estrutura
```

Nunca substitui uma base que já existe. A API só abre o banco: não cria nem altera tabelas.
Depois, crie o primeiro usuário (o dono): `npm run build && npm run equipe -- criar-dono`.

## O que tem no `estrutura.sql`

| Parte | Tabelas |
|---|---|
| 1. Imóveis, coletas e análise | `imoveis`, `historico`, `triagens`, `anexos`, `anexo_paginas`, `simulacoes`, `leiloes`, `pracas`, `documentos_fonte`, `paginas_caixa`, `condicoes_pagamento`, `grupos_imovel`, `pagamento_imovel`, `coletas`, `execucoes_coleta` |
| 2. Jobs de coleta | `agendas_coleta`, `execucoes_recortes`, `execucoes_registro` |
| 3. Clientes e funil | `clientes`, `clientes_alteracoes`, `funil_eventos`, `ajustes`, `resumos_dia`, `leituras_caixa` |
| 4. Equipe | `usuarios`, `sessoes`, `atividade` |
| 5. Valores iniciais | agenda diária (Caixa, Mega, Zuk, Soleon, Biasi) e honorário padrão de 10% |

## Regras

- Nada é apagado: triagem, histórico, simulações, clientes, funil, execuções e atividade só ganham
  linhas novas.
