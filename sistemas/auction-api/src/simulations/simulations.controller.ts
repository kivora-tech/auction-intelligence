import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import type {
  GetPropertySimulationResponse,
  GetSimulationDefinitionsResponse,
  PreviewSimulationResponse,
  SavePropertySimulationResponse,
} from '@auction/shared';
import { SimulationDto } from './simulations.dto.js';
import { SimulationsService } from './simulations.service.js';

@Controller()
export class SimulationsController {
  constructor(private readonly simulacoes: SimulationsService) {}

  @Get('simulations/definitions')
  definitions(): GetSimulationDefinitionsResponse {
    return this.simulacoes.definicoes();
  }

  @Post('simulations/preview')
  @HttpCode(200)
  preview(@Body() body: SimulationDto): PreviewSimulationResponse {
    return this.simulacoes.calcular(body.premissas);
  }

  @Get('properties/:id/simulation')
  get(@Param('id', ParseIntPipe) id: number): GetPropertySimulationResponse {
    return this.simulacoes.doImovel(id);
  }

  @Post('properties/:id/simulation')
  @HttpCode(200)
  save(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: SimulationDto,
  ): SavePropertySimulationResponse {
    return this.simulacoes.salvar(id, body.premissas);
  }
}
