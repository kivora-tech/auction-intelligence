-- =============================================================================
-- Auction Intelligence: estrutura do banco (SQLite), ponto zero de 12/12/2026
--
-- Arquivo único: cria o banco inteiro como ele está hoje, sem migrações.
--   npm run banco:preparar   banco vazio com esta estrutura
-- Tudo é CREATE ... IF NOT EXISTS e INSERT OR IGNORE: rodar de novo não muda nada.
--
-- Partes:
--   1. Imóveis, coletas e análise (mesmos nomes e colunas do sistema antigo em Python, de onde
--      vieram os dados iniciais).
--   2. Jobs de coleta da API (hexágono ingestion).
--   3. Clientes, funil, resumo do dia e leituras da Caixa.
--   4. Equipe: login e registro de atividade.
--   5. Valores iniciais (agenda diária e honorário padrão).
--
-- Dono de cada tabela: o único módulo de src/ que grava nela. Quem mais precisa do dado pede ao
-- dono (uma função dele), sem escrever o próprio SQL; "lê:" lista quem pode ler a tabela direto.
-- O módulo properties é a porta de leitura do imóvel para o resto da API (painel, match,
-- simulador, resumo). Conferido por src/arquitetura.spec.ts: mudou aqui, muda lá junto.
--
--   tabela                dono                              lê direto
--   imoveis               ingestion, properties:estagio     lê: properties
--   historico             ingestion                         lê: properties
--   leiloes               ingestion                         lê: properties
--   pracas                ingestion                         lê: properties
--   documentos_fonte      ingestion                         lê: properties
--   condicoes_pagamento   ingestion                         lê: properties
--   grupos_imovel         ingestion                         lê: properties
--   pagamento_imovel      ingestion                         lê: properties
--   coletas               ingestion
--   execucoes_coleta      ingestion
--   agendas_coleta        ingestion
--   execucoes_recortes    ingestion
--   execucoes_registro    ingestion
--   paginas_caixa         ingestion
--   leituras_caixa        ingestion                         lê: properties
--   triagens              properties
--   simulacoes            simulations                       lê: properties
--   clientes              clients
--   clientes_alteracoes   clients
--   funil_eventos         clients
--   ajustes               clients
--   resumos_dia           clients
--   usuarios              auth
--   sessoes               auth
--   atividade             auth
--   anexos                -                                 lê: ingestion
--   anexo_paginas         -                                 lê: ingestion
--
-- Exceções, uma a uma:
-- - imoveis.estagio é a etapa da triagem: gravada por properties, o resto da linha pela coleta.
-- - simulacoes: a ficha do imóvel mostra a última simulação salva.
-- - "-": anexos e o texto de cada página deles, gravados só pelo sistema em Python (há um edital
--   anexado). A coleta lê o texto dos editais para as condições de pagamento. Ganham dono quando o
--   Investigar for refeito na API, que cria então as tabelas que precisar.
--
-- Regras (iguais às do Sistema JBC):
-- - Nada é apagado por pessoa: triagens, simulações, clientes, funil e atividade são histórico. As tabelas derivadas (condicoes_pagamento, grupos_imovel, pagamento_imovel)
--   são refeitas.
-- - Datas: TEXT 'AAAA-MM-DDTHH:MM:SS' na hora local; praças 'AAAA-MM-DDTHH:MM'.
-- - Dinheiro: REAL em reais, como veio da fonte.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Imóveis, coletas e análise
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS imoveis (
  id INTEGER PRIMARY KEY,
  fonte TEXT NOT NULL, id_fonte TEXT NOT NULL, recorte TEXT,
  uf TEXT, cidade TEXT, bairro TEXT, endereco TEXT,
  preco REAL, valor_avaliacao REAL, desconto_pct REAL, modalidade TEXT,
  tipo TEXT, area_privativa REAL, area_terreno REAL, area_total REAL, descricao TEXT, link TEXT, data_fonte TEXT,
  categoria TEXT, alertas TEXT,
  chave_endereco TEXT,
  situacao TEXT NOT NULL DEFAULT 'ativo',      -- ativo | saiu_da_lista
  estagio TEXT NOT NULL DEFAULT 'identificado', -- identificado | analisar | depois | descartado
  primeira_vez TEXT NOT NULL, ultima_vez TEXT NOT NULL,
  UNIQUE (fonte, id_fonte)
);
CREATE INDEX IF NOT EXISTS ix_imoveis_chave ON imoveis (chave_endereco);
CREATE TABLE IF NOT EXISTS historico (
  id INTEGER PRIMARY KEY, imovel_id INTEGER NOT NULL REFERENCES imoveis(id),
  coleta_id INTEGER NOT NULL, quando TEXT NOT NULL,
  evento TEXT NOT NULL,                         -- novo | alterado | saiu_da_lista | voltou
  campo TEXT, valor_antigo TEXT, valor_novo TEXT
);
CREATE TABLE IF NOT EXISTS triagens (            -- toda mudança de estágio; nunca apagar
  id INTEGER PRIMARY KEY, imovel_id INTEGER NOT NULL REFERENCES imoveis(id),
  de TEXT NOT NULL, para TEXT NOT NULL, nota TEXT, quando TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_triagens_imovel ON triagens (imovel_id);
CREATE TABLE IF NOT EXISTS anexos (              -- arquivos enviados à mão (matrícula, edital...)
  id INTEGER PRIMARY KEY, imovel_id INTEGER NOT NULL REFERENCES imoveis(id),
  tipo TEXT NOT NULL, nome_original TEXT NOT NULL, arquivo TEXT NOT NULL,
  tamanho INTEGER NOT NULL, sha256 TEXT NOT NULL, quando TEXT NOT NULL, leitura TEXT
);
CREATE INDEX IF NOT EXISTS ix_anexos_imovel ON anexos (imovel_id);
CREATE TABLE IF NOT EXISTS anexo_paginas (       -- texto extraído de cada página dos PDFs
  anexo_id INTEGER NOT NULL REFERENCES anexos(id), pagina INTEGER NOT NULL, texto TEXT NOT NULL,
  PRIMARY KEY (anexo_id, pagina)
);
CREATE TABLE IF NOT EXISTS simulacoes (          -- simulações salvas; a mais recente vale
  id INTEGER PRIMARY KEY, imovel_id INTEGER NOT NULL REFERENCES imoveis(id),
  premissas TEXT NOT NULL, resultado TEXT NOT NULL, quando TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_simulacoes_imovel ON simulacoes (imovel_id);
CREATE TABLE IF NOT EXISTS leiloes (             -- dados de leilão do anúncio, como vieram da fonte
  imovel_id INTEGER PRIMARY KEY REFERENCES imoveis(id),
  tipo_venda TEXT, leilao TEXT, lote TEXT, comitente TEXT, leiloeiro TEXT, ocupacao TEXT,
  matricula TEXT, cartorio TEXT, processo TEXT, vara TEXT, comissao_pct REAL, incremento REAL
);
CREATE TABLE IF NOT EXISTS pracas (
  imovel_id INTEGER NOT NULL REFERENCES imoveis(id), numero INTEGER NOT NULL,
  data TEXT, valor REAL, PRIMARY KEY (imovel_id, numero)
);
CREATE INDEX IF NOT EXISTS ix_pracas_data ON pracas (data);
CREATE TABLE IF NOT EXISTS documentos_fonte (    -- links de edital/matrícula publicados pela fonte
  imovel_id INTEGER NOT NULL REFERENCES imoveis(id), tipo TEXT NOT NULL, url TEXT NOT NULL, rotulo TEXT,
  PRIMARY KEY (imovel_id, url)
);
CREATE TABLE IF NOT EXISTS paginas_caixa (        -- página do imóvel na Caixa, lida sob demanda (texto das formas de pagamento)
  imovel_id INTEGER PRIMARY KEY REFERENCES imoveis(id), url TEXT NOT NULL, quando TEXT NOT NULL,
  situacao_site TEXT, formas TEXT, despesas TEXT, erro TEXT
);
CREATE TABLE IF NOT EXISTS condicoes_pagamento (  -- evidências de condição de pagamento (derivadas: refeitas a cada leitura)
  id INTEGER PRIMARY KEY, imovel_id INTEGER NOT NULL REFERENCES imoveis(id),
  condicao TEXT NOT NULL, valor TEXT NOT NULL, trecho TEXT NOT NULL,
  origem TEXT NOT NULL, referencia TEXT, geral INTEGER NOT NULL DEFAULT 0, quando TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_condicoes_imovel ON condicoes_pagamento (imovel_id);
CREATE TABLE IF NOT EXISTS grupos_imovel (        -- mesmo imóvel anunciado em portais diferentes (derivado: refeito a cada coleta)
  imovel_id INTEGER PRIMARY KEY REFERENCES imoveis(id), grupo INTEGER NOT NULL, motivo TEXT NOT NULL, quando TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_grupos_grupo ON grupos_imovel (grupo);
CREATE TABLE IF NOT EXISTS pagamento_imovel (     -- resumo consolidado por imóvel, para filtro e selos
  imovel_id INTEGER PRIMARY KEY REFERENCES imoveis(id),
  financiamento TEXT NOT NULL, fgts TEXT NOT NULL, parcelamento TEXT NOT NULL, a_vista TEXT NOT NULL,
  somente_a_vista INTEGER NOT NULL DEFAULT 0, quando TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS coletas (
  id INTEGER PRIMARY KEY, fonte TEXT, recorte TEXT, origem TEXT, quando TEXT,
  total INTEGER, novos INTEGER, alterados INTEGER, saidos INTEGER, avisos INTEGER
);
CREATE TABLE IF NOT EXISTS execucoes_coleta (   -- auditoria do job (1 linha = 1 chamada do script/tela,
  id INTEGER PRIMARY KEY,                       -- não 1 por recorte como em "coletas")
  fonte TEXT NOT NULL, escopo TEXT NOT NULL, origem TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'rodando',       -- rodando | ok | erro | parada
  iniciada_em TEXT NOT NULL, concluida_em TEXT,
  total INTEGER, novos INTEGER, alterados INTEGER, saidos INTEGER, avisos INTEGER,
  erro TEXT
);

-- -----------------------------------------------------------------------------
-- 2. Jobs de coleta da API
--   execucoes_coleta (acima) = 1 chamada do job (um recorte ou "todos")
--   agendas_coleta      agenda diária por fonte/escopo (roda no máximo 1x por dia, a partir do horário)
--   execucoes_recortes  andamento de cada recorte dentro de uma execução (lotes_* = lotes lidos/total)
--   execucoes_registro  registro (log) do que o job foi contando
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS agendas_coleta (
  agenda_id INTEGER PRIMARY KEY,
  fonte     TEXT NOT NULL,
  escopo    TEXT NOT NULL,
  horario   TEXT NOT NULL CHECK (horario GLOB '[0-2][0-9]:[0-5][0-9]' AND horario <= '23:59'),
  ativo     INTEGER NOT NULL DEFAULT 1 CHECK (ativo IN (0, 1)),
  criada_em TEXT NOT NULL,
  UNIQUE (fonte, escopo)
);

CREATE TABLE IF NOT EXISTS execucoes_recortes (
  execucao_id  INTEGER NOT NULL REFERENCES execucoes_coleta(id),
  recorte      TEXT NOT NULL,
  ordem        INTEGER NOT NULL,
  status       TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'rodando', 'ok', 'erro')),
  coleta_id    INTEGER REFERENCES coletas(id),
  total        INTEGER,
  novos        INTEGER,
  alterados    INTEGER,
  saidos       INTEGER,
  avisos       INTEGER,
  erro         TEXT,
  iniciado_em  TEXT,
  concluido_em TEXT,
  lotes_lidos  INTEGER,
  lotes_total  INTEGER,
  PRIMARY KEY (execucao_id, recorte)
);
CREATE INDEX IF NOT EXISTS idx_execucoes_recortes_coleta ON execucoes_recortes (coleta_id);

CREATE TABLE IF NOT EXISTS execucoes_registro (
  id          INTEGER PRIMARY KEY,
  execucao_id INTEGER NOT NULL REFERENCES execucoes_coleta(id),
  quando      TEXT NOT NULL,
  nivel       TEXT NOT NULL CHECK (nivel IN ('info', 'aviso', 'erro')),
  mensagem    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_registro_execucao ON execucoes_registro (execucao_id, id);
CREATE INDEX IF NOT EXISTS ix_execucoes_fonte ON execucoes_coleta (fonte, escopo, id);
CREATE INDEX IF NOT EXISTS ix_historico_imovel ON historico (imovel_id, id);
CREATE INDEX IF NOT EXISTS ix_historico_coleta ON historico (coleta_id);
CREATE INDEX IF NOT EXISTS ix_imoveis_situacao ON imoveis (situacao, estagio);

-- -----------------------------------------------------------------------------
-- 3. Clientes, funil, resumo do dia e leituras da Caixa
--   clientes             desejo de cada cliente (sem CPF); arquivar em vez de apagar
--   clientes_alteracoes  o cadastro como era antes de cada edição, arquivamento ou reativação
--   funil_eventos        cada mudança de etapa de um imóvel para um cliente é uma linha nova
--                        (a etapa atual é a da linha mais recente do par cliente × imóvel)
--                        veio_do_match: 1 = casava com o cliente quando foi ofertado;
--                        0 = ofertado fora do match; NULL = sem registro
--                        usuario: nome de quem fez a mudança (copiado de usuarios.nome)
--   ajustes              marca na ficha do cliente e honorário padrão (chave/valor)
--   resumos_dia          resumo do dia (07:00 pela agenda da API ou pelo botão); conteudo em JSON
--   leituras_caixa       leitura da página do imóvel na Caixa, um imóvel por clique
--                        (datas, valores, formas e despesas em JSON)
-- Listas (cidades, bairros, categorias) ficam em JSON, como texto.
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS clientes (
  id                    INTEGER PRIMARY KEY,
  nome                  TEXT NOT NULL CHECK (length(trim(nome)) BETWEEN 1 AND 60),
  telefone              TEXT,
  perfil                TEXT NOT NULL CHECK (perfil IN ('familia', 'renda', 'revenda', 'comercial', 'outro')),
  orcamento_max         REAL,
  desembolso_max        REAL,
  cidades               TEXT NOT NULL DEFAULT '[]',
  bairros               TEXT NOT NULL DEFAULT '[]',
  bairros_excluidos     TEXT NOT NULL DEFAULT '[]',
  categorias            TEXT NOT NULL DEFAULT '[]',
  area_min              REAL,
  area_max              REAL,
  quartos_min           INTEGER,
  vagas_min             INTEGER,
  precisa_financiamento INTEGER NOT NULL DEFAULT 0 CHECK (precisa_financiamento IN (0, 1)),
  usa_fgts              INTEGER NOT NULL DEFAULT 0 CHECK (usa_fgts IN (0, 1)),
  aceita_parcelado      INTEGER NOT NULL DEFAULT 0 CHECK (aceita_parcelado IN (0, 1)),
  aceita_ocupado        INTEGER NOT NULL DEFAULT 0 CHECK (aceita_ocupado IN (0, 1)),
  aceita_judicial       INTEGER NOT NULL DEFAULT 1 CHECK (aceita_judicial IN (0, 1)),
  desconto_min          REAL,
  prazo                 TEXT,
  observacao            TEXT,
  honorario_pct         REAL,
  arquivado             INTEGER NOT NULL DEFAULT 0 CHECK (arquivado IN (0, 1)),
  arquivado_em          TEXT,
  criado_em             TEXT NOT NULL,
  atualizado_em         TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_clientes_arquivado ON clientes (arquivado, nome);

CREATE TABLE IF NOT EXISTS clientes_alteracoes (
  id         INTEGER PRIMARY KEY,
  cliente_id INTEGER NOT NULL REFERENCES clientes(id),
  acao       TEXT NOT NULL CHECK (acao IN ('editado', 'arquivado', 'reativado')),
  antes      TEXT NOT NULL,
  quando     TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_clientes_alteracoes ON clientes_alteracoes (cliente_id, id);

CREATE TABLE IF NOT EXISTS funil_eventos (
  id            INTEGER PRIMARY KEY,
  cliente_id    INTEGER NOT NULL REFERENCES clientes(id),
  imovel_id     INTEGER NOT NULL REFERENCES imoveis(id),
  etapa         TEXT NOT NULL CHECK (etapa IN ('ofertado', 'interessado', 'visita', 'lance', 'arrematado', 'perdido', 'descartado', 'reaberto')),
  valor         REAL,
  motivo        TEXT,
  nota          TEXT,
  quando        TEXT NOT NULL,
  veio_do_match INTEGER CHECK (veio_do_match IN (0, 1)),
  usuario       TEXT
);
CREATE INDEX IF NOT EXISTS ix_funil_cliente ON funil_eventos (cliente_id, imovel_id, id);
CREATE INDEX IF NOT EXISTS ix_funil_imovel ON funil_eventos (imovel_id);

CREATE TABLE IF NOT EXISTS ajustes (
  chave         TEXT PRIMARY KEY,
  valor         TEXT,
  atualizado_em TEXT NOT NULL
);

-- "Novos ou alterados desde ontem" de cada cliente: mudanças e entradas por data.
CREATE INDEX IF NOT EXISTS ix_historico_quando ON historico (quando);
CREATE INDEX IF NOT EXISTS ix_imoveis_primeira_vez ON imoveis (primeira_vez);

CREATE TABLE IF NOT EXISTS resumos_dia (
  id        INTEGER PRIMARY KEY,
  dia       TEXT NOT NULL,
  gerado_em TEXT NOT NULL,
  origem    TEXT NOT NULL CHECK (origem IN ('agenda', 'manual')),
  conteudo  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_resumos_dia ON resumos_dia (dia, id);

CREATE TABLE IF NOT EXISTS leituras_caixa (
  id              INTEGER PRIMARY KEY,
  imovel_id       INTEGER NOT NULL REFERENCES imoveis(id),
  url             TEXT NOT NULL,
  quando          TEXT NOT NULL,
  situacao_site   TEXT,
  ocupacao        TEXT CHECK (ocupacao IN ('ocupado', 'desocupado', 'nao_informado')),
  ocupacao_trecho TEXT,
  datas           TEXT,
  valor_avaliacao REAL,
  valores         TEXT,
  modalidade      TEXT,
  edital          TEXT,
  formas          TEXT,
  despesas        TEXT,
  erro            TEXT,
  usuario         TEXT
);
CREATE INDEX IF NOT EXISTS ix_leituras_caixa ON leituras_caixa (imovel_id, id);

-- -----------------------------------------------------------------------------
-- 4. Equipe: login e registro de atividade
--   Todo pedido pede login (menos saúde da API, estado do login, entrar e sair). O primeiro dono
--   nasce no terminal (npm run equipe -- criar-dono); os outros, pelo dono, na tela Equipe.
--   usuarios.senha   "scrypt$N$r$p$sal$hash" (node:crypto, sal aleatório por usuário)
--   sessoes          só o hash SHA-256 do token fica no banco (o token vive no navegador)
--   atividade        quem mudou o quê (clientes, funil, ajustes, triagem, simulação, coletas, equipe e login)
--   Usuário sai com ativo = 0; sessão encerrada ganha encerrada_em.
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS usuarios (
  id        INTEGER PRIMARY KEY,
  nome      TEXT NOT NULL,
  login     TEXT NOT NULL UNIQUE COLLATE NOCASE,
  papel     TEXT NOT NULL CHECK (papel IN ('dono', 'assistente')),
  senha     TEXT NOT NULL,
  ativo     INTEGER NOT NULL DEFAULT 1 CHECK (ativo IN (0, 1)),
  criado_em TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessoes (
  token_hash   TEXT PRIMARY KEY,
  usuario_id   INTEGER NOT NULL REFERENCES usuarios (id),
  criada_em    TEXT NOT NULL,
  expira_em    TEXT NOT NULL,
  encerrada_em TEXT
);
CREATE INDEX IF NOT EXISTS ix_sessoes_usuario ON sessoes (usuario_id);

CREATE TABLE IF NOT EXISTS atividade (
  id         INTEGER PRIMARY KEY,
  quando     TEXT NOT NULL,
  usuario_id INTEGER REFERENCES usuarios (id),
  usuario    TEXT,
  acao       TEXT NOT NULL,
  caminho    TEXT NOT NULL,
  detalhe    TEXT
);
CREATE INDEX IF NOT EXISTS ix_atividade_quando ON atividade (quando);

-- -----------------------------------------------------------------------------
-- 5. Valores iniciais
-- -----------------------------------------------------------------------------

-- Agenda diária inicial (Caixa SP, Mega SP, Zuk SP, Soleon todos, Biasi SP).
INSERT OR IGNORE INTO agendas_coleta (fonte, escopo, horario, ativo, criada_em) VALUES
  ('caixa',       'SP',    '06:00', 1, strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime')),
  ('megaleiloes', 'SP',    '06:05', 1, strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime')),
  ('zuk',         'SP',    '06:10', 1, strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime')),
  ('soleon',      'todos', '06:15', 1, strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime')),
  ('biasi',       'SP',    '06:20', 1, strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime'));

-- Honorário padrão do funil: 10% do lance ou da arrematação.
INSERT OR IGNORE INTO ajustes (chave, valor, atualizado_em) VALUES
  ('honorario_pct_padrao', '10', strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime'));
