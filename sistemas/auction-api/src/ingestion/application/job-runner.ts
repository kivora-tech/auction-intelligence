/**
 * Serviço de aplicação que abre, acompanha e para as coletas:
 * - um job por fonte de cada vez, em qualquer processo (o mesmo site não recebe duas varreduras juntas);
 * - fontes diferentes rodam em paralelo (cada site tem o seu ritmo no WebFetcher);
 * - quem roda é o executor: na API, um processo à parte, que segue vivo se a API reiniciar;
 *   na linha de comando e nos testes, o próprio processo;
 * - uma execução "rodando" cujo processo não existe mais é fechada como erro.
 * Quem chama (tela, agenda) não espera o job: recebe a execução aberta e acompanha pelo id.
 */
import type { JobLogLevel, JobRun } from '@auction/shared';
import { InvalidInputError } from '../domain/errors.js';
import { isoLocal, type Clock } from '../../common/clock.js';
import type {
  JobExecution,
  JobExecutor,
  ProcessRegistry,
} from './ports/job-executor.port.js';
import type { JobRunRepository } from './ports/job-run-repository.port.js';
import type { PropertySource } from './ports/property-source.port.js';
import {
  RunIngestionJobUseCase,
  type RunJobResult,
} from './run-ingestion-job.use-case.js';

/** Execução aberta há mais que isto é tida como abandonada e não trava a fonte. */
const JANELA_TRAVA_MS = 12 * 3600_000;

/**
 * Tempo que um processo de coleta recém-aberto tem para se registrar (o intermediário da API grava
 * o número dele em instantes); antes disso, a execução não é tida como órfã.
 */
const PRAZO_PARA_SUBIR_MS = 60_000;

/** Motivo gravado quando o processo da coleta some no meio. */
const MOTIVO_ORFA =
  'interrompida: o processo da coleta parou durante a execução';

export interface StartJobInput {
  fonte: string;
  escopo: string;
  origem: string;
  arquivo?: Buffer;
  nomeArquivo?: string;
  /** Corta o número de imóveis (testes); a coleta não conta como completa. */
  limite?: number;
  /** Eco do registro (terminal da linha de comando). */
  eco?: (nivel: JobLogLevel, mensagem: string) => void;
}

export interface JobRunnerDeps {
  fontes: PropertySource[];
  job: RunIngestionJobUseCase;
  execucoes: JobRunRepository;
  executor: JobExecutor;
  processos: ProcessRegistry;
  relogio?: Clock;
  avisar?: (nivel: JobLogLevel, mensagem: string) => void;
}

export class JobRunner {
  private readonly fontes: Map<string, PropertySource>;
  private readonly job: RunIngestionJobUseCase;
  private readonly execucoes: JobRunRepository;
  private readonly executor: JobExecutor;
  private readonly processos: ProcessRegistry;
  private readonly relogio: Clock;
  private readonly avisar: (nivel: JobLogLevel, mensagem: string) => void;

  constructor(d: JobRunnerDeps) {
    this.fontes = new Map(d.fontes.map((f) => [f.nome, f]));
    this.job = d.job;
    this.execucoes = d.execucoes;
    this.executor = d.executor;
    this.processos = d.processos;
    this.relogio = d.relogio ?? { now: () => new Date() };
    this.avisar = d.avisar ?? (() => undefined);
  }

  fonte(nome: string): PropertySource {
    const f = this.fontes.get(nome);
    if (!f) {
      throw new InvalidInputError(
        `fonte desconhecida: ${nome}. Disponíveis: ${[...this.fontes.keys()].sort().join(', ')}`,
      );
    }
    return f;
  }

  listarFontes(): PropertySource[] {
    return [...this.fontes.values()];
  }

  private agora(): string {
    return isoLocal(this.relogio.now());
  }

  private desde(): string {
    return isoLocal(new Date(this.relogio.now().getTime() - JANELA_TRAVA_MS));
  }

  /** Roda neste processo ou num processo que ainda existe. */
  private viva(execucao: number): boolean {
    return this.executor.rodando(execucao) || this.processos.vivo(execucao);
  }

  /** Viva, ou aberta há tão pouco que o processo dela ainda pode estar subindo. */
  private ativa(a: { id: number; iniciada_em: string }): boolean {
    const subindo = isoLocal(
      new Date(this.relogio.now().getTime() - PRAZO_PARA_SUBIR_MS),
    );
    return this.viva(a.id) || a.iniciada_em >= subindo;
  }

  /** Há coleta desta fonte rodando agora, em qualquer processo? */
  emExecucao(fonte: string): boolean {
    const aberta = this.execucoes.abertaDaFonte(fonte, this.desde());
    return !!aberta && this.ativa(aberta);
  }

  /** Abre a execução e devolve logo; o job continua em segundo plano. */
  iniciar(entrada: StartJobInput): JobRun {
    const fonte = this.fonte(entrada.fonte);
    const escopo = (entrada.escopo ?? '').trim();
    if (escopo === 'todos' && !fonte.recortes().length) {
      throw new InvalidInputError(
        `a fonte ${fonte.nome} não se divide em recortes: use o escopo vazio`,
      );
    }
    try {
      RunIngestionJobUseCase.alvos(fonte, escopo);
    } catch (e) {
      throw new InvalidInputError(e instanceof Error ? e.message : String(e));
    }
    if (entrada.arquivo && escopo === 'todos') {
      throw new InvalidInputError(
        'arquivo enviado vale para um recorte só, não para "todos"',
      );
    }
    if (entrada.arquivo && !fonte.aceitaArquivo) {
      throw new InvalidInputError(
        `a fonte ${fonte.rotulo} não lê arquivo enviado`,
      );
    }
    const naoPronto = this.executor.pronto();
    if (naoPronto) throw new InvalidInputError(naoPronto);
    // uma execução presa por um processo que morreu não segura a fonte
    this.fecharOrfas();
    const outra = this.execucoes.abertaDaFonte(fonte.nome, this.desde());
    if (outra) {
      throw new InvalidInputError(
        `já existe uma coleta de ${fonte.rotulo} em andamento (execução ${outra.id}, origem ${outra.origem}): aguarde terminar ou pare a atual`,
      );
    }

    const execucao = this.job.abrir(fonte, escopo, entrada.origem);
    this.rodar({
      execucao,
      fonte,
      escopo,
      origem: entrada.origem,
      arquivo: entrada.arquivo,
      nomeArquivo: entrada.nomeArquivo,
      limite: entrada.limite,
      eco: entrada.eco,
    });
    this.avisar(
      'info',
      `job ${fonte.nome}/${escopo || 'único'} iniciado (execução ${execucao}, origem ${entrada.origem})`,
    );
    return this.execucoes.buscar(execucao)!;
  }

  /**
   * Roda uma execução que outro processo abriu (a API abre; a linha de comando `continuar`
   * roda). Recusa a que já terminou.
   */
  continuar(
    execucao: number,
    extra: Pick<
      JobExecution,
      'arquivo' | 'nomeArquivo' | 'limite' | 'eco'
    > = {},
  ): JobRun {
    const d = this.execucoes.buscar(execucao);
    if (!d) throw new InvalidInputError(`execução ${execucao} não encontrada`);
    if (d.status !== 'rodando') {
      throw new InvalidInputError(
        `a execução ${execucao} já terminou (${d.status})`,
      );
    }
    this.rodar({
      execucao,
      fonte: this.fonte(d.fonte),
      escopo: d.escopo,
      origem: d.origem,
      ...extra,
    });
    return d;
  }

  private rodar(pedido: JobExecution): void {
    try {
      this.executor.rodar(pedido);
    } catch (e) {
      const msg = `a coleta não começou: ${e instanceof Error ? e.message : String(e)}`;
      this.fechar(pedido.execucao, msg);
      throw new InvalidInputError(msg);
    }
  }

  /**
   * Pede para parar; a execução fecha como `parada` (não é erro). Vale também para a que roda
   * em outro processo (a coleta aberta pela API, a linha de comando).
   */
  parar(execucao: number, motivo = 'execução interrompida a pedido'): boolean {
    if (this.executor.parar(execucao, motivo)) return true;
    return this.processos.pedirParada(execucao);
  }

  /** Espera uma execução deste processo terminar (CLI e testes). */
  aguardar(execucao: number): Promise<RunJobResult | null> {
    return this.executor.aguardar(execucao);
  }

  /**
   * Fecha como erro as execuções "rodando" cujo processo não existe mais (passado o minuto que um
   * processo novo tem para se registrar), ou abertas há mais de 12 h. Roda ao subir a API, a cada
   * volta da agenda e antes de abrir uma coleta.
   */
  fecharOrfas(motivo = MOTIVO_ORFA): number {
    const desde = this.desde();
    let n = 0;
    for (const a of this.execucoes.abertas()) {
      if (a.iniciada_em >= desde && this.ativa(a)) continue;
      this.fechar(a.id, motivo);
      n += 1;
    }
    return n;
  }

  private fechar(execucao: number, motivo: string): void {
    const agora = this.agora();
    this.execucoes.falhar(execucao, motivo, agora);
    this.execucoes.registrar(
      execucao,
      'erro',
      `${motivo.charAt(0).toUpperCase()}${motivo.slice(1)}.`,
      agora,
    );
    this.processos.esquecer(execucao);
  }

  /** Desligamento: o executor decide (no processo: para tudo; em processo à parte: nada). */
  pararTudo(motivo: string, limiteMs = 5000): Promise<void> {
    return this.executor.pararTudo(motivo, limiteMs);
  }
}
