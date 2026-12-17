import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AuthModule } from './auth/auth.module.js';
import { ClientsModule } from './clients/clients.module.js';
import { CommonModule } from './common/common.module.js';
import { DashboardModule } from './dashboard/dashboard.module.js';
import { DatabaseModule } from './database/database.module.js';
import { HealthController } from './health/health.controller.js';
import { IngestionModule } from './ingestion/ingestion.module.js';
import { PropertiesModule } from './properties/properties.module.js';
import { SimulationsModule } from './simulations/simulations.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    DatabaseModule,
    CommonModule,
    IngestionModule,
    PropertiesModule,
    SimulationsModule,
    DashboardModule,
    ClientsModule,
    AuthModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
