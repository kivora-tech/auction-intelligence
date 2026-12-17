/**
 * Coletas (hexágono `ingestion` da API): fontes, execuções, agendas e coletas por recorte.
 */
import type { DateTimeString, Flag, TimeString } from './comum.js';

// ---------------------------------------------------------------------------
// Jobs de entrada de dados (hexágono `ingestion` da API)

/** `parada`: interrompida a pedido (botão Parar, Ctrl+C, API desligada). Não é erro: o que os
 * recortes concluídos gravaram fica; o recorte em andamento é descartado. */
export type JobRunStatus = 'rodando' | 'ok' | 'erro' | 'parada';
/** Quem disparou: a agenda da API, a tela, a linha de comando (cron do sistema) ou o Python antigo. */
export type JobRunOrigin = 'agenda' | 'tela' | 'cli' | 'manual' | string;
/** `parado`: o recorte estava rodando quando a parada foi pedida (nada dele foi gravado). */
export type JobScopeStatus = 'pendente' | 'rodando' | 'ok' | 'erro' | 'parado';
export type JobLogLevel = 'info' | 'aviso' | 'erro';

/** Uma execução do job de coleta (1 chamada: um recorte ou "todos"). */
export interface JobRun {
  id: number;
  fonte: string;
  escopo: string;
  origem: JobRunOrigin;
  status: JobRunStatus;
  iniciada_em: DateTimeString;
  concluida_em: DateTimeString | null;
  total: number | null;
  novos: number | null;
  alterados: number | null;
  saidos: number | null;
  avisos: number | null;
  /** Falha total, ou aviso de falha parcial (ex.: 2 de 35 recortes falharam) com status ok. */
  erro: string | null;
  /** Duração em segundos (até agora, se rodando). */
  duracao_s: number | null;
  /** Progresso por recorte (feitos / total), quando conhecido. */
  recortes_feitos: number;
  recortes_total: number;
}

/** Andamento de cada recorte dentro de uma execução. */
export interface JobRunScope {
  recorte: string;
  status: JobScopeStatus;
  total: number | null;
  novos: number | null;
  alterados: number | null;
  saidos: number | null;
  avisos: number | null;
  erro: string | null;
  iniciado_em: DateTimeString | null;
  concluido_em: DateTimeString | null;
  /** Lotes (páginas de oferta) lidos e a ler neste recorte, para quem lê lote a lote; senão null. */
  lotes_lidos: number | null;
  lotes_total: number | null;
}

/** Linha do registro de uma execução (o que o job foi contando). */
export interface JobRunLogLine {
  id: number;
  quando: DateTimeString;
  nivel: JobLogLevel;
  mensagem: string;
}

export interface JobRunDetail extends JobRun {
  recortes: JobRunScope[];
  registro: JobRunLogLine[];
}

/** Agenda diária de uma fonte/escopo: roda no máximo 1 vez por dia, a partir do horário. */
export interface JobSchedule {
  agenda_id: number;
  fonte: string;
  escopo: string;
  horario: TimeString;
  ativo: Flag;
  /** Próximo disparo previsto (null se inativa). */
  proxima_execucao: DateTimeString | null;
  ultima_execucao: JobRun | null;
}

/** Uma fonte de imóveis registrada na API (adaptador da porta PropertySource). */
export interface SourceInfo {
  nome: string;
  rotulo: string;
  descricao: string;
  /** Partes em que a fonte se divide (UFs, sites). Vazia = um recorte só, ''. */
  recortes: string[];
  /** Aceita "todos" (roda todos os recortes, um por vez). */
  aceita_todos: boolean;
  /** Importa um imóvel avulso pelo link da oferta. */
  importa_link: boolean;
  /** Sites (sem "www.") cujos links de oferta a fonte importa. Vazio se não importa link. */
  sites_link: string[];
  /** Aceita um arquivo baixado pelo navegador (ex.: CSV da Caixa). */
  aceita_arquivo: boolean;
  imoveis_ativos: number;
  ultima_execucao: JobRun | null;
  em_execucao: boolean;
}

/** Uma coleta gravada (1 por recorte), com os contadores de mudança. */
export interface CollectionEntry {
  id: number;
  /** Execução do job que gravou esta coleta (null nas coletas antigas, do Python). */
  execucao_id: number | null;
  fonte: string;
  recorte: string;
  origem: string;
  quando: DateTimeString;
  total: number | null;
  novos: number | null;
  alterados: number | null;
  saidos: number | null;
  avisos: number | null;
}

// ---------------------------------------------------------------------------
// Jobs de entrada de dados

/** GET /ingestion/sources */
export type GetSourcesResponse = SourceInfo[];

/** GET /ingestion/runs */
export interface GetJobRunsQuery {
  fonte?: string;
  status?: JobRunStatus;
  limite?: number;
}
export type GetJobRunsResponse = JobRun[];

/** GET /ingestion/runs/:id */
export type GetJobRunResponse = JobRunDetail;

/**
 * POST /ingestion/runs — dispara o job agora, em segundo plano.
 * `escopo`: um recorte da fonte (ex.: "SP") ou "todos".
 * `arquivo_base64`: conteúdo baixado pelo navegador (ex.: CSV da Caixa quando o site bloqueia o robô).
 */
export interface StartJobRunRequest {
  fonte: string;
  escopo: string;
  arquivo_base64?: string;
  nome_arquivo?: string;
}
export type StartJobRunResponse = JobRun;

/** POST /ingestion/runs/:id/cancel — pede para parar (entre uma página e outra). */
export type CancelJobRunResponse = JobRun;

/** GET /ingestion/schedules */
export type GetJobSchedulesResponse = JobSchedule[];

/** POST /ingestion/schedules */
export interface CreateJobScheduleRequest {
  fonte: string;
  escopo: string;
  horario: TimeString;
}
export type CreateJobScheduleResponse = JobSchedule;

/** PATCH /ingestion/schedules/:id */
export interface UpdateJobScheduleRequest {
  horario?: TimeString;
  ativo?: Flag;
}
export type UpdateJobScheduleResponse = JobSchedule;

/** GET /ingestion/collections */
export interface GetCollectionsQuery {
  fonte?: string;
  limite?: number;
}
export type GetCollectionsResponse = CollectionEntry[];

/** POST /ingestion/import-link — lê uma oferta pelo link e grava como anúncio. */
export interface ImportLinkRequest {
  url: string;
}
export interface ImportLinkResponse {
  id: number;
  fonte: string;
  id_fonte: string;
  avisos: string[];
}
