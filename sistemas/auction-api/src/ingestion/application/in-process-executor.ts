/**
 * Executor que roda a coleta no próprio processo (linha de comando e testes; na API só com
 * COLETA_NO_PROCESSO=1). Parada a pedido entre uma página e outra; no desligamento, pede a parada
 * de tudo e espera fechar a auditoria.
 */
import { JobCancelledError } from '../domain/errors.js';
import type {
  JobExecution,
  JobExecutor,
  ProcessRegistry,
} from './ports/job-executor.port.js';
import type {
  RunIngestionJobUseCase,
  RunJobResult,
} from './run-ingestion-job.use-case.js';

interface Andamento {
  controle: AbortController;
  promessa: Promise<RunJobResult | null>;
}

export class InProcessExecutor implements JobExecutor {
  private readonly andamento = new Map<number, Andamento>();

  constructor(
    private readonly job: RunIngestionJobUseCase,
    private readonly processos: ProcessRegistry,
    private readonly avisar: (mensagem: string) => void = () => undefined,
  ) {}

  pronto(): string | null {
    return null;
  }

  rodar(p: JobExecution): void {
    const controle = new AbortController();
    // outra API ou outra linha de comando sabem que esta execução está viva
    this.processos.registrar(p.execucao, process.pid);
    const promessa = this.job
      .executar(p.fonte, p.escopo, p.origem, {
        execucaoId: p.execucao,
        arquivo: p.arquivo,
        nomeArquivo: p.nomeArquivo,
        limite: p.limite,
        eco: p.eco,
        sinal: controle.signal,
      })
      .catch((e: unknown) => {
        // o caso de uso já audita; aqui só não deixa a promessa solta derrubar o processo
        this.avisar(
          `job ${p.fonte.nome}/${p.escopo} terminou com erro: ${e instanceof Error ? e.message : String(e)}`,
        );
        return null;
      })
      .finally(() => {
        this.andamento.delete(p.execucao);
        this.processos.esquecer(p.execucao);
      });
    this.andamento.set(p.execucao, { controle, promessa });
  }

  rodando(execucao: number): boolean {
    return this.andamento.has(execucao);
  }

  parar(execucao: number, motivo: string): boolean {
    const a = this.andamento.get(execucao);
    if (!a) return false;
    a.controle.abort(new JobCancelledError(motivo));
    return true;
  }

  async aguardar(execucao: number): Promise<RunJobResult | null> {
    return (await this.andamento.get(execucao)?.promessa) ?? null;
  }

  async pararTudo(motivo: string, limiteMs = 5000): Promise<void> {
    const abertas = [...this.andamento.values()];
    for (const a of abertas) a.controle.abort(new JobCancelledError(motivo));
    await Promise.race([
      Promise.allSettled(abertas.map((a) => a.promessa)),
      new Promise((ok) => setTimeout(ok, limiteMs)),
    ]);
  }
}
