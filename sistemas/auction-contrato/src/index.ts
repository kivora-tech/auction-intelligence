/**
 * Contrato do Auction Intelligence: as entidades, como saem da API, e o que vai e volta em cada rota.
 *
 * Padrão de nomes (igual ao Sistema JBC):
 * - tipos, rotas, classes e arquivos em inglês;
 * - campos do JSON e colunas do banco em português (`id_fonte`, `valor_avaliacao`, `estagio`).
 *
 * Vocabulário: imóvel = property, fonte = source, recorte = scope, coleta = collection
 * (1 por recorte), execução = job run (1 chamada do job: um recorte ou "todos"),
 * agenda = schedule, triagem = screening, estágio = stage, praça = auction round,
 * ficha = dossier, condições de pagamento = payment conditions.
 *
 * Contrato das rotas da API: para cada endpoint, o que vai (Request / Query)
 * e o que volta (Response).
 *
 * Padrão de nomes: <Verbo><Recurso><Request|Query|Response>
 * - GET   /properties            → GetPropertiesQuery, GetPropertiesResponse
 * - GET   /properties/:id        → GetPropertyResponse
 * - POST  /ingestion/runs        → StartJobRunRequest, StartJobRunResponse
 * - PATCH /ingestion/schedules/:id → UpdateJobScheduleRequest, UpdateJobScheduleResponse
 *
 * A API roda só nesta máquina (127.0.0.1) por padrão e não pede login.
 *
 * Um arquivo por assunto: comum, imóveis, simulador, coletas, painel, clientes e equipe. Cada um
 * tem os tipos das tabelas (entidades) e os de cada rota (Request / Query / Response).
 */
export type * from './comum.js';
export type * from './imoveis.js';
export type * from './simulador.js';
export type * from './coletas.js';
export type * from './painel.js';
export type * from './clientes.js';
export type * from './equipe.js';
