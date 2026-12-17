/**
 * Montagem do hexágono de coleta (composition root): o único lugar que escolhe os adaptadores
 * concretos e liga cada porta. Domínio e aplicação não conhecem Nest, SQLite nem a rede.
 *
 *   entrada (driving)                     centro                          saída (driven)
 *   ─────────────────                     ──────                          ──────────────
 *   HTTP  IngestionController  ─┐   application/  JobRunner             ┌─ PropertySource  → adapters/sources/*
 *   Agenda IngestionScheduler  ─┼─▶              RunIngestionJob  ─────┼─ WebFetcher      → adapters/web/polite-web-client
 *   CLI   ingestion.cli        ─┘                CollectScope / ...    ├─ IngestionRepository → adapters/persistence/sqlite-*
 *                                   domain/      regras puras          ├─ JobRunRepository / Clock
 *                                                                       └─ JobExecutor → adapters/process/* (a coleta
 *                                                                          roda num processo à parte: `cli continuar`)
 */
import {
  Logger,
  Module,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isAbsolute, resolve } from 'node:path';
import { PASTA_API } from '../database/database.service.js';
import { CollectScopeUseCase } from './application/collect-scope.use-case.js';
import { ImportLinkUseCase } from './application/import-link.use-case.js';
import { IngestionCatalog } from './application/ingestion-catalog.js';
import { CaixaPageUseCase } from './application/caixa-page.use-case.js';
import { InProcessExecutor } from './application/in-process-executor.js';
import { JobRunner } from './application/job-runner.js';
import { CLOCK, type Clock } from '../common/clock.js';
import {
  INGESTION_REPOSITORY,
  type IngestionRepository,
} from './application/ports/ingestion-repository.port.js';
import {
  CAIXA_PAGE_READER,
  CAIXA_PAGE_REPOSITORY,
  type CaixaPageReader,
  type CaixaPageRepository,
} from './application/ports/caixa-page.port.js';
import {
  JOB_EXECUTOR,
  PROCESS_REGISTRY,
  type JobExecutor,
  type ProcessRegistry,
} from './application/ports/job-executor.port.js';
import {
  JOB_RUN_REPOSITORY,
  type JobRunRepository,
} from './application/ports/job-run-repository.port.js';
import {
  PROPERTY_SOURCES,
  type PropertySource,
} from './application/ports/property-source.port.js';
import {
  WEB_FETCHER,
  type WebFetcher,
} from './application/ports/web-fetcher.port.js';
import {
  RefreshIdentityUseCase,
  RefreshPaymentUseCase,
} from './application/refresh-derived.use-case.js';
import { RunIngestionJobUseCase } from './application/run-ingestion-job.use-case.js';
import { IngestionController } from './adapters/http/ingestion.controller.js';
import { SqliteCaixaPageRepository } from './adapters/persistence/sqlite-caixa-page.repository.js';
import { SqliteIngestionRepository } from './adapters/persistence/sqlite-ingestion.repository.js';
import { SqliteJobRunRepository } from './adapters/persistence/sqlite-job-run.repository.js';
import { PidFolderRegistry } from './adapters/process/pid-folder.registry.js';
import { SeparateProcessExecutor } from './adapters/process/separate-process.executor.js';
import { IngestionScheduler } from './adapters/scheduler/ingestion-scheduler.js';
import { CaixaPageWebReader } from './adapters/sources/caixa-page.reader.js';
import { criarFontes } from './adapters/sources/index.js';
import { PoliteWebClient } from './adapters/web/polite-web-client.js';

/** Pasta relativa à pasta do projeto (ou absoluta). */
function pasta(valor: string): string {
  return isAbsolute(valor) ? valor : resolve(PASTA_API, valor);
}

/** Processos, registros e arquivos enviados das coletas em andamento. */
function pastaDeProcessos(config: ConfigService): string {
  return pasta(config.get<string>('COLETA_PROCESSOS_DIR') || 'dados/coletas');
}

const logger = new Logger('Coleta');

@Module({
  controllers: [IngestionController],
  providers: [
    {
      provide: WEB_FETCHER,
      inject: [ConfigService],
      useFactory: (config: ConfigService): WebFetcher =>
        new PoliteWebClient({
          intervalo: Number(config.get('COLETA_INTERVALO_S') ?? 3),
          pastaCache: pasta(
            config.get<string>('COLETA_CACHE_DIR') || 'dados/cache_web',
          ),
          validadeCacheHoras: Number(config.get('COLETA_CACHE_HORAS') ?? 20),
          limpezaCacheHoras: Number(
            config.get('COLETA_CACHE_LIMPEZA_HORAS') ?? 48,
          ),
        }),
    },
    {
      provide: PROPERTY_SOURCES,
      inject: [WEB_FETCHER],
      useFactory: (web: WebFetcher) => criarFontes(web),
    },
    { provide: INGESTION_REPOSITORY, useClass: SqliteIngestionRepository },
    { provide: CAIXA_PAGE_REPOSITORY, useClass: SqliteCaixaPageRepository },
    {
      provide: CAIXA_PAGE_READER,
      inject: [WEB_FETCHER],
      useFactory: (web: WebFetcher): CaixaPageReader =>
        new CaixaPageWebReader(web),
    },
    { provide: JOB_RUN_REPOSITORY, useClass: SqliteJobRunRepository },
    {
      provide: RefreshPaymentUseCase,
      inject: [INGESTION_REPOSITORY],
      useFactory: (repo: IngestionRepository) =>
        new RefreshPaymentUseCase(repo),
    },
    {
      provide: RefreshIdentityUseCase,
      inject: [INGESTION_REPOSITORY],
      useFactory: (repo: IngestionRepository) =>
        new RefreshIdentityUseCase(repo),
    },
    {
      provide: CollectScopeUseCase,
      inject: [
        INGESTION_REPOSITORY,
        RefreshPaymentUseCase,
        RefreshIdentityUseCase,
        CLOCK,
      ],
      useFactory: (
        repo: IngestionRepository,
        pg: RefreshPaymentUseCase,
        id: RefreshIdentityUseCase,
        clock: Clock,
      ) => new CollectScopeUseCase(repo, pg, id, clock),
    },
    {
      provide: RunIngestionJobUseCase,
      inject: [CollectScopeUseCase, JOB_RUN_REPOSITORY, CLOCK],
      useFactory: (
        coletar: CollectScopeUseCase,
        execucoes: JobRunRepository,
        clock: Clock,
      ) => new RunIngestionJobUseCase(coletar, execucoes, clock),
    },
    {
      provide: PROCESS_REGISTRY,
      inject: [ConfigService],
      useFactory: (config: ConfigService): ProcessRegistry =>
        new PidFolderRegistry(pastaDeProcessos(config)),
    },
    {
      // Na API, cada coleta roda num processo à parte (não para quando a API reinicia);
      // na linha de comando, ou com COLETA_NO_PROCESSO=1, roda no próprio processo.
      provide: JOB_EXECUTOR,
      inject: [ConfigService, RunIngestionJobUseCase, PROCESS_REGISTRY],
      useFactory: (
        config: ConfigService,
        job: RunIngestionJobUseCase,
        processos: ProcessRegistry,
      ): JobExecutor =>
        process.env.AUCTION_CLI === '1' ||
        String(config.get('COLETA_NO_PROCESSO') ?? '0') === '1'
          ? new InProcessExecutor(job, processos, (m) => logger.error(m))
          : new SeparateProcessExecutor({
              pastaApi: PASTA_API,
              pastaProcessos: pastaDeProcessos(config),
            }),
    },
    {
      provide: JobRunner,
      inject: [
        PROPERTY_SOURCES,
        RunIngestionJobUseCase,
        JOB_RUN_REPOSITORY,
        JOB_EXECUTOR,
        PROCESS_REGISTRY,
        CLOCK,
      ],
      useFactory: (
        fontes: PropertySource[],
        job: RunIngestionJobUseCase,
        execucoes: JobRunRepository,
        executor: JobExecutor,
        processos: ProcessRegistry,
        relogio: Clock,
      ) =>
        new JobRunner({
          fontes,
          job,
          execucoes,
          executor,
          processos,
          relogio,
          avisar: (nivel, msg) =>
            nivel === 'erro' ? logger.error(msg) : logger.log(msg),
        }),
    },
    {
      provide: ImportLinkUseCase,
      inject: [
        PROPERTY_SOURCES,
        INGESTION_REPOSITORY,
        RefreshPaymentUseCase,
        RefreshIdentityUseCase,
        CLOCK,
      ],
      useFactory: (
        fontes: PropertySource[],
        repo: IngestionRepository,
        pg: RefreshPaymentUseCase,
        id: RefreshIdentityUseCase,
        clock: Clock,
      ) => new ImportLinkUseCase(fontes, repo, pg, id, clock),
    },
    {
      provide: IngestionCatalog,
      inject: [JobRunner, INGESTION_REPOSITORY, JOB_RUN_REPOSITORY, CLOCK],
      useFactory: (
        runner: JobRunner,
        repo: IngestionRepository,
        execucoes: JobRunRepository,
        clock: Clock,
      ) => new IngestionCatalog(runner, repo, execucoes, clock),
    },
    {
      provide: CaixaPageUseCase,
      inject: [
        CAIXA_PAGE_REPOSITORY,
        CAIXA_PAGE_READER,
        RefreshPaymentUseCase,
        CLOCK,
      ],
      useFactory: (
        repo: CaixaPageRepository,
        leitor: CaixaPageReader,
        pagamento: RefreshPaymentUseCase,
        relogio: Clock,
      ) => new CaixaPageUseCase(repo, leitor, pagamento, relogio),
    },
    IngestionScheduler,
  ],
  exports: [
    CaixaPageUseCase,
    JobRunner,
    IngestionCatalog,
    IngestionScheduler,
    RunIngestionJobUseCase,
    RefreshPaymentUseCase,
    JOB_RUN_REPOSITORY,
    PROPERTY_SOURCES,
    WEB_FETCHER,
  ],
})
export class IngestionModule
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  constructor(private readonly runner: JobRunner) {}

  /** Execução que ficou "rodando" sem processo vivo (caiu no meio): fecha como erro. */
  onApplicationBootstrap(): void {
    // a linha de comando não fecha execuções de outros processos ao subir
    if (process.env.AUCTION_CLI === '1') return;
    const n = this.runner.fecharOrfas();
    if (n)
      logger.warn(`${n} execução(ões) interrompida(s) fechada(s) como erro.`);
  }

  async onApplicationShutdown(): Promise<void> {
    await this.runner.pararTudo(
      'interrompida: a API foi desligada durante a execução',
    );
  }
}
