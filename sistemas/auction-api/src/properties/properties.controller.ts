/**
 * Triagem e ficha dos imóveis.
 */
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import type {
  GetPropertiesResponse,
  GetPropertyOptionsResponse,
  GetPropertyResponse,
  ScreenPropertyResponse,
  UndoScreeningResponse,
} from '@auction/shared';
import { GetPropertiesQueryDto, ScreenPropertyDto } from './properties.dto.js';
import { PropertiesService } from './properties.service.js';
import { PropertyListService } from './property-list.service.js';
import { ScreeningService } from './screening.service.js';

@Controller('properties')
export class PropertiesController {
  constructor(
    private readonly imoveis: PropertiesService,
    private readonly lista: PropertyListService,
    private readonly triagem: ScreeningService,
  ) {}

  @Get()
  list(@Query() query: GetPropertiesQueryDto): GetPropertiesResponse {
    return this.lista.listar(query);
  }

  @Get('options')
  options(@Query() query: GetPropertiesQueryDto): GetPropertyOptionsResponse {
    return this.lista.opcoes(query);
  }

  @Get(':id')
  get(@Param('id', ParseIntPipe) id: number): GetPropertyResponse {
    return this.imoveis.ficha(id);
  }

  @Post(':id/screening')
  @HttpCode(200)
  screen(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: ScreenPropertyDto,
  ): ScreenPropertyResponse {
    return this.triagem.triar(id, body.para, body.nota);
  }

  @Post(':id/screening/undo')
  @HttpCode(200)
  undo(@Param('id', ParseIntPipe) id: number): UndoScreeningResponse {
    return this.triagem.desfazer(id);
  }
}
