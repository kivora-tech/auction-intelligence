import { Module } from '@nestjs/common';
import { IngestionModule } from '../ingestion/ingestion.module.js';
import { PropertiesModule } from '../properties/properties.module.js';
import { DashboardController } from './dashboard.controller.js';
import { DashboardService } from './dashboard.service.js';

@Module({
  imports: [IngestionModule, PropertiesModule],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
