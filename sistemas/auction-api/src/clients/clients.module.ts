import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { IngestionModule } from '../ingestion/ingestion.module.js';
import { PropertiesModule } from '../properties/properties.module.js';
import { SimulationsModule } from '../simulations/simulations.module.js';
import { AtividadeDosClientes } from './atividade.js';
import {
  ClientSheetController,
  ClientsController,
  FunnelController,
  SettingsController,
} from './clients.controller.js';
import { ClientsStore } from './clients.store.js';
import { FunnelService } from './funnel.service.js';
import { MatchingService } from './matching.service.js';
import { SettingsService } from './settings.service.js';
import { SheetService } from './sheet.service.js';
import { SummaryController } from './summary.controller.js';
import { SummaryScheduler } from './summary.scheduler.js';
import { SummaryService } from './summary.service.js';

@Module({
  imports: [AuthModule, IngestionModule, PropertiesModule, SimulationsModule],
  controllers: [
    ClientsController,
    FunnelController,
    SettingsController,
    ClientSheetController,
    SummaryController,
  ],
  providers: [
    ClientsStore,
    SettingsService,
    MatchingService,
    FunnelService,
    SheetService,
    SummaryService,
    SummaryScheduler,
    AtividadeDosClientes,
  ],
})
export class ClientsModule {}
