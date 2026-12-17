import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { IngestionModule } from '../ingestion/ingestion.module.js';
import { AtividadeDosImoveis } from './atividade.js';
import { CaixaPageController } from './caixa-page.controller.js';
import { PropertiesController } from './properties.controller.js';
import { PropertiesService } from './properties.service.js';
import { PropertyListService } from './property-list.service.js';
import { PropertyQueries } from './property-queries.js';
import { ScreeningService } from './screening.service.js';

@Module({
  imports: [AuthModule, IngestionModule],
  controllers: [PropertiesController, CaixaPageController],
  providers: [
    PropertiesService,
    PropertyListService,
    ScreeningService,
    PropertyQueries,
    AtividadeDosImoveis,
  ],
  exports: [PropertiesService, PropertyListService, PropertyQueries],
})
export class PropertiesModule {}
