/**
 * Tipos comuns do contrato (datas, sim/não, erro da API) e a rota de saúde. Ver index.ts.
 */

/** Data e hora local, `AAAA-MM-DDTHH:MM:SS` (ou `AAAA-MM-DDTHH:MM` nas praças). */
export type DateTimeString = string;
/** Data `AAAA-MM-DD`. */
export type DateString = string;
/** Horário `HH:MM` (hora local da máquina). */
export type TimeString = string;
/** 0 = não, 1 = sim (colunas booleanas do SQLite). */
export type Flag = 0 | 1;

/** Corpo de erro devolvido pela API. */
export interface ApiError {
  statusCode: number;
  message: string | string[];
  error?: string;
}

// ---------------------------------------------------------------------------
// Saúde

/** GET /health */
export interface GetHealthResponse {
  ok: true;
  versao: string;
  /** Caminho do banco aberto. */
  banco: string;
  /** A agenda dos jobs está ligada nesta API. */
  agenda: boolean;
  /** A agenda do resumo do dia (07:00) está ligada nesta API (é outra agenda). */
  resumo: boolean;
}
