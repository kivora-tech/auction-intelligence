import { Controller, Get } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { GetHealthResponse } from '@auction/shared';
import { Publica } from '../auth/auth.decorators.js';
import { DatabaseService } from '../database/database.service.js';
import { IngestionScheduler } from '../ingestion/adapters/scheduler/ingestion-scheduler.js';

const VERSAO = '0.1.0';

/** "API no ar" da barra lateral. */
@Publica()
@Controller('health')
export class HealthController {
  constructor(
    private readonly banco: DatabaseService,
    private readonly agenda: IngestionScheduler,
    private readonly config: ConfigService,
  ) {}

  @Get()
  getHealth(): GetHealthResponse {
    return {
      ok: true,
      versao: VERSAO,
      banco: this.banco.caminho,
      agenda: this.agenda.ligada,
      // a agenda do resumo (07:00) é outra: liga e desliga com RESUMO_ATIVO, não com AGENDA_ATIVA
      resumo: String(this.config.get('RESUMO_ATIVO') ?? '1') !== '0',
    };
  }
}
