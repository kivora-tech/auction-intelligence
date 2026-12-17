/**
 * Clientes do consultor, o match diário de cada um, o funil com honorário e os ajustes.
 */
import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { UsuarioLogado } from '../auth/auth.decorators.js';
import type {
  AppUser,
  ArchiveClientResponse,
  ExportCsvResponse,
  GetClientMatchesResponse,
  GetClientResponse,
  GetClientSheetResponse,
  GetClientsResponse,
  GetFunnelResponse,
  GetSettingsResponse,
  MoveFunnelResponse,
  SaveClientResponse,
  UndoFunnelResponse,
  UpdateSettingsResponse,
} from '@auction/shared';
import {
  GetClientMatchesQueryDto,
  GetClientSheetQueryDto,
  GetClientsQueryDto,
  GetFunnelQueryDto,
  MoveFunnelDto,
  SaveClientDto,
  UndoFunnelDto,
  UpdateSettingsDto,
} from './clients.dto.js';
import { ClientsStore } from './clients.store.js';
import { csvClientes, csvFunil } from './exportacao.js';
import { FunnelService } from './funnel.service.js';
import { MatchingService } from './matching.service.js';
import { SettingsService } from './settings.service.js';
import { SheetService } from './sheet.service.js';

@Controller('clients')
export class ClientsController {
  constructor(
    private readonly clientes: ClientsStore,
    private readonly match: MatchingService,
    private readonly funil: FunnelService,
  ) {}

  @Get()
  list(@Query() q: GetClientsQueryDto): GetClientsResponse {
    return this.clientes.listar(Boolean(q.arquivados)).map((c) => ({
      ...c,
      match: c.arquivado ? null : this.match.resumo(c),
      funil: this.funil.resumo(c),
    }));
  }

  // antes de ':id' (senão "export.csv" cai no ParseIntPipe)
  @Get('export.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="clientes.csv"')
  exportar(): ExportCsvResponse {
    return csvClientes(this.clientes.listar(true));
  }

  @Post()
  create(@Body() body: SaveClientDto): SaveClientResponse {
    return this.clientes.criar(body);
  }

  @Get(':id')
  get(@Param('id', ParseIntPipe) id: number): GetClientResponse {
    return this.clientes.obter(id);
  }

  @Put(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: SaveClientDto,
  ): SaveClientResponse {
    return this.clientes.atualizar(id, body);
  }

  @Post(':id/archive')
  @HttpCode(200)
  archive(@Param('id', ParseIntPipe) id: number): ArchiveClientResponse {
    return this.clientes.arquivar(id, true);
  }

  @Post(':id/unarchive')
  @HttpCode(200)
  unarchive(@Param('id', ParseIntPipe) id: number): ArchiveClientResponse {
    return this.clientes.arquivar(id, false);
  }

  @Get(':id/matches')
  matches(
    @Param('id', ParseIntPipe) id: number,
    @Query() q: GetClientMatchesQueryDto,
  ): GetClientMatchesResponse {
    return this.match.listar(id, q);
  }

  @Post(':id/funnel')
  @HttpCode(200)
  move(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: MoveFunnelDto,
    @UsuarioLogado() quem: AppUser | null,
  ): MoveFunnelResponse {
    return this.funil.mover(id, body, quem && { nome: quem.nome });
  }

  @Post(':id/funnel/undo')
  @HttpCode(200)
  undo(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: UndoFunnelDto,
    @UsuarioLogado() quem: AppUser | null,
  ): UndoFunnelResponse {
    return this.funil.desfazer(id, body.imovel_id, quem && { nome: quem.nome });
  }
}

@Controller('funnel')
export class FunnelController {
  constructor(private readonly funil: FunnelService) {}

  @Get()
  get(@Query() q: GetFunnelQueryDto): GetFunnelResponse {
    return this.funil.painel(q.cliente);
  }

  @Get('export.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="funil.csv"')
  exportar(): ExportCsvResponse {
    return csvFunil(this.funil.exportar());
  }
}

@Controller('settings')
export class SettingsController {
  constructor(private readonly ajustes: SettingsService) {}

  @Get()
  get(): GetSettingsResponse {
    return this.ajustes.ler();
  }

  @Patch()
  update(@Body() body: UpdateSettingsDto): UpdateSettingsResponse {
    return this.ajustes.atualizar(body);
  }
}

@Controller('properties')
export class ClientSheetController {
  constructor(private readonly fichas: SheetService) {}

  @Get(':id/sheet')
  sheet(
    @Param('id', ParseIntPipe) id: number,
    @Query() q: GetClientSheetQueryDto,
  ): GetClientSheetResponse {
    return this.fichas.ficha(id, q.cliente, Boolean(q.sem_link));
  }
}
