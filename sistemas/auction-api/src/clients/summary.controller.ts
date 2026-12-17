/** Resumo do dia: o de hoje (gerado às 07:00) e gerar agora. */
import { Controller, Get, HttpCode, Post } from '@nestjs/common';
import type {
  GenerateDailySummaryResponse,
  GetDailySummaryResponse,
} from '@auction/shared';
import { IngestionScheduler } from '../ingestion/adapters/scheduler/ingestion-scheduler.js';
import { HORARIO_RESUMO, SummaryScheduler } from './summary.scheduler.js';
import { SummaryService } from './summary.service.js';

@Controller('summary')
export class SummaryController {
  constructor(
    private readonly resumos: SummaryService,
    private readonly agenda: SummaryScheduler,
    private readonly coletas: IngestionScheduler,
  ) {}

  @Get('today')
  hoje(): GetDailySummaryResponse {
    return {
      resumo: this.resumos.deHoje(),
      horario: this.agenda.ligada ? HORARIO_RESUMO : null,
      ultima_automatica: this.resumos.ultimaAutomatica(),
      coletas_automaticas: this.coletas.ligada,
    };
  }

  @Post()
  @HttpCode(201)
  gerar(): GenerateDailySummaryResponse {
    return this.resumos.gerar('manual');
  }
}
