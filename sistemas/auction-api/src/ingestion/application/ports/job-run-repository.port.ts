/**
 * Porta de saída: auditoria e agenda dos jobs de coleta.
 * Uma "execução" é 1 chamada do job (um recorte ou "todos"); cada recorte tem o seu andamento.
 */
import type {
  CollectionEntry,
  JobLogLevel,
  JobRun,
  JobRunDetail,
  JobSchedule,
} from '@auction/shared';
import type { CollectionWriteResult } from './ingestion-repository.port.js';

export interface JobTotals {
  total: number;
  novos: number;
  alterados: number;
  saidos: number;
  avisos: number;
}

export interface ScheduleRow {
  agenda_id: number;
  fonte: string;
  escopo: string;
  horario: string;
  ativo: 0 | 1;
}

/** Texto gravado no recorte que estava rodando quando a parada foi pedida (a tela mostra "parado"). */
export const RECORTE_PARADO = 'interrompido a pedido';

export interface JobRunRepository {
  iniciar(
    fonte: string,
    escopo: string,
    origem: string,
    recortes: string[],
    agora: string,
  ): number;
  iniciarRecorte(execucaoId: number, recorte: string, agora: string): void;
  concluirRecorte(
    execucaoId: number,
    recorte: string,
    resultado: CollectionWriteResult,
    agora: string,
  ): void;
  falharRecorte(
    execucaoId: number,
    recorte: string,
    erro: string,
    agora: string,
  ): void;
  /** Fecha como ok. `erro` aqui é só aviso de falha parcial (ex.: 2 de 35 recortes falharam). */
  concluir(
    execucaoId: number,
    totais: JobTotals,
    erro: string | null,
    agora: string,
  ): void;
  /** Fecha como falha total (nenhum recorte deu certo, ou interrompida). */
  /**
   * Fecha sem sucesso. `parada`: interrompida a pedido (não é erro). Em ambos os casos os totais
   * passam a ser a soma dos recortes que terminaram.
   */
  falhar(
    execucaoId: number,
    erro: string,
    agora: string,
    status?: 'erro' | 'parada',
  ): void;
  /** Lotes lidos do recorte em andamento (a tela mostra "325 de 483 lotes"). */
  andamentoRecorte(
    execucaoId: number,
    recorte: string,
    lidos: number,
    total: number,
  ): void;
  registrar(
    execucaoId: number,
    nivel: JobLogLevel,
    mensagem: string,
    agora: string,
  ): void;

  /** Execução aberta desta fonte iniciada a partir de `desde` (em qualquer processo). */
  abertaDaFonte(fonte: string, desde: string): JobRun | null;
  /** Execuções com status "rodando", em qualquer processo. */
  abertas(): { id: number; iniciada_em: string }[];

  buscar(execucaoId: number): JobRunDetail | null;
  listar(filtro: { fonte?: string; status?: string; limite: number }): JobRun[];
  ultimaPorFonte(): Map<string, JobRun>;
  /** Quando terminou a última execução que deu certo (qualquer fonte); null: nenhuma ainda. */
  ultimaConcluida(): string | null;
  /** Última execução ok (ou rodando) desta fonte/escopo a partir de `desde` (agenda: 1x por dia). */
  rodouDesde(fonte: string, escopo: string, desde: string): boolean;

  agendas(): ScheduleRow[];
  agenda(agendaId: number): ScheduleRow | null;
  criarAgenda(
    fonte: string,
    escopo: string,
    horario: string,
    agora: string,
  ): number;
  alterarAgenda(
    agendaId: number,
    dados: { horario?: string; ativo?: 0 | 1 },
  ): void;
  ultimaExecucaoDe(fonte: string, escopo: string): JobRun | null;

  /** Coletas gravadas (1 por recorte), mais recentes primeiro. */
  listarColetas(filtro: { fonte?: string; limite: number }): CollectionEntry[];
}

export const JOB_RUN_REPOSITORY = Symbol('JOB_RUN_REPOSITORY');

/** Agenda completa para a tela (montada pelo caso de uso, com a próxima execução). */
export type { JobSchedule };
