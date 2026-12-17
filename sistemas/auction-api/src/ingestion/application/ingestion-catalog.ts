/**
 * Consultas do controle dos jobs: fontes registradas com o seu estado e as agendas com a
 * próxima execução. Também valida e grava mudanças na agenda.
 */
import type { JobSchedule, SourceInfo } from '@auction/shared';
import { InvalidInputError } from '../domain/errors.js';
import {
  horarioValido,
  inicioDoDia,
  proximaExecucao,
} from '../../common/domain/daily-schedule.js';
import type { JobRunner } from './job-runner.js';
import type { Clock } from '../../common/clock.js';
import { isoLocal } from '../../common/clock.js';
import type { IngestionRepository } from './ports/ingestion-repository.port.js';
import type {
  JobRunRepository,
  ScheduleRow,
} from './ports/job-run-repository.port.js';
import { isLinkImporter } from './ports/property-source.port.js';
import { RunIngestionJobUseCase } from './run-ingestion-job.use-case.js';

export class IngestionCatalog {
  constructor(
    private readonly runner: JobRunner,
    private readonly repo: IngestionRepository,
    private readonly execucoes: JobRunRepository,
    private readonly relogio: Clock,
  ) {}

  fontes(): SourceInfo[] {
    const ativos = this.repo.contarAtivosPorFonte();
    const ultimas = this.execucoes.ultimaPorFonte();
    return this.runner.listarFontes().map((f) => ({
      nome: f.nome,
      rotulo: f.rotulo,
      descricao: f.descricao,
      recortes: f.recortes(),
      aceita_todos: f.recortes().length > 1,
      importa_link: isLinkImporter(f),
      sites_link: isLinkImporter(f) ? f.sitesDoLink() : [],
      aceita_arquivo: Boolean(f.aceitaArquivo),
      imoveis_ativos: ativos.get(f.nome) ?? 0,
      ultima_execucao: ultimas.get(f.nome) ?? null,
      em_execucao: this.runner.emExecucao(f.nome),
    }));
  }

  /** A agenda deve disparar agora? (sem contar se a fonte já está rodando) */
  rodouHoje(a: Pick<ScheduleRow, 'fonte' | 'escopo'>): boolean {
    return this.execucoes.rodouDesde(
      a.fonte,
      a.escopo,
      isoLocal(inicioDoDia(this.relogio.now())),
    );
  }

  agenda(a: ScheduleRow): JobSchedule {
    const proxima = proximaExecucao(
      a.horario,
      this.relogio.now(),
      this.rodouHoje(a),
      a.ativo === 1,
    );
    return {
      agenda_id: a.agenda_id,
      fonte: a.fonte,
      escopo: a.escopo,
      horario: a.horario,
      ativo: a.ativo,
      proxima_execucao: proxima ? isoLocal(proxima) : null,
      ultima_execucao: this.execucoes.ultimaExecucaoDe(a.fonte, a.escopo),
    };
  }

  agendas(): JobSchedule[] {
    return this.execucoes.agendas().map((a) => this.agenda(a));
  }

  criarAgenda(fonte: string, escopo: string, horario: string): JobSchedule {
    const f = this.runner.fonte(fonte);
    const e = (escopo ?? '').trim();
    try {
      RunIngestionJobUseCase.alvos(f, e);
    } catch (err) {
      throw new InvalidInputError(
        err instanceof Error ? err.message : String(err),
      );
    }
    if (!horarioValido(horario))
      throw new InvalidInputError('horario: use HH:MM (00:00 a 23:59)');
    if (
      this.execucoes.agendas().some((a) => a.fonte === f.nome && a.escopo === e)
    ) {
      throw new InvalidInputError(
        `já existe agenda para ${f.rotulo} (${e || 'único'}): altere o horário dela`,
      );
    }
    const id = this.execucoes.criarAgenda(
      f.nome,
      e,
      horario,
      isoLocal(this.relogio.now()),
    );
    return this.agenda(this.execucoes.agenda(id)!);
  }

  alterarAgenda(
    agendaId: number,
    dados: { horario?: string; ativo?: 0 | 1 },
  ): JobSchedule | null {
    if (!this.execucoes.agenda(agendaId)) return null;
    if (dados.horario !== undefined && !horarioValido(dados.horario)) {
      throw new InvalidInputError('horario: use HH:MM (00:00 a 23:59)');
    }
    this.execucoes.alterarAgenda(agendaId, dados);
    return this.agenda(this.execucoes.agenda(agendaId)!);
  }
}
