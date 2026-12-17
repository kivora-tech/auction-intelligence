import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { PropertiesModule } from '../properties/properties.module.js';
import { AtividadeDasSimulacoes } from './atividade.js';
import { SimulationsController } from './simulations.controller.js';
import { SimulationsService } from './simulations.service.js';

@Module({
  imports: [AuthModule, PropertiesModule],
  controllers: [SimulationsController],
  providers: [SimulationsService, AtividadeDasSimulacoes],
  exports: [SimulationsService],
})
export class SimulationsModule {}
