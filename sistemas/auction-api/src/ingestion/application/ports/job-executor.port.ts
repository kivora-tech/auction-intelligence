/**
 * Portas de saída: onde a coleta roda e como saber se o processo que a roda está vivo.
 *
 * - JobExecutor: roda uma execução já aberta. Na API, num processo à parte (a coleta não para
 *   quando a API reinicia); na linha de comando e nos testes, no próprio processo.
 * - ProcessRegistry: qual processo do sistema roda cada execução (uma API reiniciada, outra
 *   linha de comando ou a tela precisam saber se a coleta segue viva e como pedir a parada).
 */
import type { JobLogLevel } from '@auction/shared';
import type { PropertySource } from './property-source.port.js';
import type { RunJobResult } from '../run-ingestion-job.use-case.js';

export interface JobExecution {
  execucao: number;
  fonte: PropertySource;
  escopo: string;
  origem: string;
  arquivo?: Buffer;
  nomeArquivo?: string;
  /** Corta o número de imóveis (testes); a coleta não conta como completa. */
  limite?: number;
  /** Eco do registro (terminal da linha de comando). */
  eco?: (nivel: JobLogLevel, mensagem: string) => void;
}

export interface JobExecutor {
  /** Motivo para não conseguir rodar agora (ex.: falta o build); null = pronto. */
  pronto(): string | null;
  /** Começa a rodar a execução aberta e devolve logo. */
  rodar(pedido: JobExecution): void;
  /** Está rodando por este executor, neste processo? */
  rodando(execucao: number): boolean;
  /** Pede parada do que roda por este executor; false se a execução não é dele. */
  parar(execucao: number, motivo: string): boolean;
  /** Espera terminar (só para o que roda neste processo; null nos outros casos). */
  aguardar(execucao: number): Promise<RunJobResult | null>;
  /** Desligamento do processo: o que fazer com o que está rodando. */
  pararTudo(motivo: string, limiteMs?: number): Promise<void>;
}

export interface ProcessRegistry {
  registrar(execucao: number, pid: number): void;
  esquecer(execucao: number): void;
  /** O processo registrado para a execução ainda existe? */
  vivo(execucao: number): boolean;
  /** Manda ao processo o pedido de parada (o mesmo do Ctrl+C); false se não há processo vivo. */
  pedirParada(execucao: number): boolean;
}

export const JOB_EXECUTOR = Symbol('JOB_EXECUTOR');
export const PROCESS_REGISTRY = Symbol('PROCESS_REGISTRY');
