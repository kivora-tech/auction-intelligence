/**
 * Adaptador de entrada HTTP do hexágono de coleta: a tela dispara, acompanha e agenda os jobs.
 */
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import type {
  CancelJobRunResponse,
  CreateJobScheduleResponse,
  GetCollectionsResponse,
  GetJobRunResponse,
  GetJobRunsResponse,
  GetJobSchedulesResponse,
  GetSourcesResponse,
  ImportLinkResponse,
  StartJobRunResponse,
  UpdateJobScheduleResponse,
} from '@auction/shared';
import { ImportLinkUseCase } from '../../application/import-link.use-case.js';
import { IngestionCatalog } from '../../application/ingestion-catalog.js';
import { JobRunner } from '../../application/job-runner.js';
import {
  JOB_RUN_REPOSITORY,
  type JobRunRepository,
} from '../../application/ports/job-run-repository.port.js';
import {
  CreateJobScheduleDto,
  GetCollectionsQueryDto,
  GetJobRunsQueryDto,
  ImportLinkDto,
  StartJobRunDto,
  UpdateJobScheduleDto,
} from './ingestion.dto.js';

@Controller('ingestion')
export class IngestionController {
  constructor(
    private readonly runner: JobRunner,
    private readonly catalogo: IngestionCatalog,
    private readonly importar: ImportLinkUseCase,
    @Inject(JOB_RUN_REPOSITORY) private readonly execucoes: JobRunRepository,
  ) {}

  @Get('sources')
  getSources(): GetSourcesResponse {
    return this.catalogo.fontes();
  }

  @Get('runs')
  getRuns(@Query() q: GetJobRunsQueryDto): GetJobRunsResponse {
    return this.execucoes.listar({
      fonte: q.fonte,
      status: q.status,
      limite: q.limite ?? 50,
    });
  }

  @Get('runs/:id')
  getRun(@Param('id', ParseIntPipe) id: number): GetJobRunResponse {
    const r = this.execucoes.buscar(id);
    if (!r) throw new NotFoundException(`Execução ${id} não encontrada`);
    return r;
  }

  @Post('runs')
  startRun(@Body() dto: StartJobRunDto): StartJobRunResponse {
    return this.runner.iniciar({
      fonte: dto.fonte,
      escopo: dto.escopo,
      origem: 'tela',
      arquivo: dto.arquivo_base64
        ? Buffer.from(dto.arquivo_base64, 'base64')
        : undefined,
      nomeArquivo: dto.nome_arquivo,
    });
  }

  @Post('runs/:id/cancel')
  @HttpCode(200)
  cancelRun(@Param('id', ParseIntPipe) id: number): CancelJobRunResponse {
    const r = this.execucoes.buscar(id);
    if (!r) throw new NotFoundException(`Execução ${id} não encontrada`);
    this.runner.parar(id);
    return this.execucoes.buscar(id)!;
  }

  @Get('schedules')
  getSchedules(): GetJobSchedulesResponse {
    return this.catalogo.agendas();
  }

  @Post('schedules')
  createSchedule(@Body() dto: CreateJobScheduleDto): CreateJobScheduleResponse {
    return this.catalogo.criarAgenda(dto.fonte, dto.escopo, dto.horario);
  }

  @Patch('schedules/:id')
  updateSchedule(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateJobScheduleDto,
  ): UpdateJobScheduleResponse {
    const a = this.catalogo.alterarAgenda(id, {
      horario: dto.horario,
      ativo: dto.ativo,
    });
    if (!a) throw new NotFoundException(`Agenda ${id} não encontrada`);
    return a;
  }

  @Get('collections')
  getCollections(@Query() q: GetCollectionsQueryDto): GetCollectionsResponse {
    return this.execucoes.listarColetas({
      fonte: q.fonte,
      limite: q.limite ?? 50,
    });
  }

  @Post('import-link')
  importLink(@Body() dto: ImportLinkDto): Promise<ImportLinkResponse> {
    return this.importar.executar(dto.url);
  }
}
