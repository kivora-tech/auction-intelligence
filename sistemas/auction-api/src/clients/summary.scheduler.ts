/**
 * Agenda do resumo do dia: a cada minuto confere se já passou das 07:00 e se o resumo de hoje
 * ainda não foi gerado pela agenda (a mesma regra das coletas: uma vez por dia, recupera o dia
 * se a máquina estava desligada no horário). Desligada com RESUMO_ATIVO=0.
 */
import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Inject } from '@nestjs/common';
import { CLOCK, type Clock } from '../common/clock.js';
import { estaNaHora } from '../common/domain/daily-schedule.js';
import { SummaryService } from './summary.service.js';

export const HORARIO_RESUMO = '07:00';
const INTERVALO_MS = 60_000;

@Injectable()
export class SummaryScheduler
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger('Resumo');
  private timer: NodeJS.Timeout | null = null;
  private primeira: NodeJS.Timeout | null = null;
  readonly ligada: boolean;

  constructor(
    config: ConfigService,
    private readonly resumos: SummaryService,
    @Inject(CLOCK) private readonly relogio: Clock,
  ) {
    this.ligada = String(config.get('RESUMO_ATIVO') ?? '1') !== '0';
  }

  onApplicationBootstrap(): void {
    if (!this.ligada) {
      this.logger.log('Resumo do dia desligado (RESUMO_ATIVO=0).');
      return;
    }
    this.primeira = setTimeout(() => this.conferir(), 8_000);
    this.timer = setInterval(() => this.conferir(), INTERVALO_MS);
    this.timer.unref();
  }

  /** Gera o resumo se estiver na hora. Devolve se gerou. */
  conferir(): boolean {
    if (
      !estaNaHora(
        HORARIO_RESUMO,
        this.relogio.now(),
        this.resumos.agendaRodouHoje(),
      )
    )
      return false;
    try {
      const r = this.resumos.gerar('agenda');
      this.logger.log(
        `Resumo do dia ${r.dia} gerado: ${r.lembretes.length} lembrete(s) de praça.`,
      );
      return true;
    } catch (e) {
      this.logger.warn(`Resumo do dia não foi gerado: ${(e as Error).message}`);
      return false;
    }
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    if (this.primeira) clearTimeout(this.primeira);
  }
}
