/**
 * Adaptador de entrada: a agenda diária dos jobs, dentro da API.
 * A cada 30 s confere as agendas ativas e dispara as que estão na hora (regra em
 * common/domain/daily-schedule.ts: no máximo 1x por dia por fonte/escopo, recupera o dia se a máquina
 * estava desligada no horário). Desligada com AGENDA_ATIVA=0 (ex.: quando o cron do sistema
 * roda o CLI no lugar dela).
 */
import {
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { estaNaHora } from '../../../common/domain/daily-schedule.js';
import { IngestionCatalog } from '../../application/ingestion-catalog.js';
import { JobRunner } from '../../application/job-runner.js';
import { CLOCK, type Clock } from '../../../common/clock.js';
import {
  JOB_RUN_REPOSITORY,
  type JobRunRepository,
} from '../../application/ports/job-run-repository.port.js';

const INTERVALO_MS = 30_000;

@Injectable()
export class IngestionScheduler
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger('Agenda');
  private timer: NodeJS.Timeout | null = null;
  private primeira: NodeJS.Timeout | null = null;
  readonly ligada: boolean;

  constructor(
    config: ConfigService,
    private readonly runner: JobRunner,
    private readonly catalogo: IngestionCatalog,
    @Inject(JOB_RUN_REPOSITORY) private readonly execucoes: JobRunRepository,
    @Inject(CLOCK) private readonly relogio: Clock,
  ) {
    this.ligada = String(config.get('AGENDA_ATIVA') ?? '1') !== '0';
  }

  onApplicationBootstrap(): void {
    if (!this.ligada) {
      this.logger.log('Agenda desligada (AGENDA_ATIVA=0).');
      return;
    }
    this.logger.log('Agenda ligada: confere as coletas a cada 30 s.');
    this.primeira = setTimeout(() => this.conferir(), 5_000);
    this.timer = setInterval(() => this.conferir(), INTERVALO_MS);
    this.timer.unref();
  }

  /** Dispara o que estiver na hora. Devolve as execuções abertas. */
  conferir(): number[] {
    // coleta cujo processo caiu sem fechar a execução: fecha como erro e libera a fonte
    const orfas = this.runner.fecharOrfas();
    if (orfas)
      this.logger.warn(
        `${orfas} execução(ões) sem processo vivo fechada(s) como erro.`,
      );
    const abertas: number[] = [];
    for (const a of this.execucoes.agendas()) {
      if (a.ativo !== 1) continue;
      if (this.runner.emExecucao(a.fonte)) continue;
      if (
        !estaNaHora(a.horario, this.relogio.now(), this.catalogo.rodouHoje(a))
      )
        continue;
      try {
        const run = this.runner.iniciar({
          fonte: a.fonte,
          escopo: a.escopo,
          origem: 'agenda',
        });
        abertas.push(run.id);
        this.logger.log(
          `Disparou ${a.fonte}/${a.escopo || 'único'} (execução ${run.id}).`,
        );
      } catch (e) {
        this.logger.warn(
          `Agenda ${a.agenda_id} (${a.fonte}/${a.escopo}) não disparou: ${(e as Error).message}`,
        );
      }
    }
    return abertas;
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    if (this.primeira) clearTimeout(this.primeira);
  }
}
