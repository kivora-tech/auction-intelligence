/**
 * Adaptador SQLite da auditoria e da agenda dos jobs (porta JobRunRepository).
 * Tabelas: execucoes_coleta (já existia no Python), execucoes_recortes, execucoes_registro, agendas_coleta.
 */
import { Injectable } from '@nestjs/common';
import type Database from 'better-sqlite3';
import type {
  CollectionEntry,
  JobLogLevel,
  JobRun,
  JobRunDetail,
  JobRunLogLine,
  JobRunScope,
} from '@auction/shared';
import { DatabaseService } from '../../../database/database.service.js';
import type { CollectionWriteResult } from '../../application/ports/ingestion-repository.port.js';
import {
  RECORTE_PARADO,
  type JobRunRepository,
  type JobTotals,
  type ScheduleRow,
} from '../../application/ports/job-run-repository.port.js';

/** Registro de uma execução guarda no máximo isto de linhas (Soleon "todos" conta muitas páginas). */
const REGISTRO_MAX = 2000;

const SELECT_RUN = `
  SELECT e.*,
         (SELECT COUNT(*) FROM execucoes_recortes r WHERE r.execucao_id = e.id) AS recortes_total,
         (SELECT COUNT(*) FROM execucoes_recortes r WHERE r.execucao_id = e.id AND r.status IN ('ok', 'erro')) AS recortes_feitos
    FROM execucoes_coleta e`;

type RunRow = Omit<JobRun, 'duracao_s'>;

/** Segundos entre duas datas locais 'AAAA-MM-DDTHH:MM:SS' (fim vazio = agora). */
function duracao(inicio: string, fim: string | null): number | null {
  const a = new Date(inicio).getTime();
  const b = fim ? new Date(fim).getTime() : Date.now();
  return Number.isFinite(a) && Number.isFinite(b)
    ? Math.max(0, Math.round((b - a) / 1000))
    : null;
}

function comoRun(r: RunRow): JobRun {
  return { ...r, duracao_s: duracao(r.iniciada_em, r.concluida_em) };
}

@Injectable()
export class SqliteJobRunRepository implements JobRunRepository {
  private readonly db: Database.Database;

  constructor(database: DatabaseService) {
    this.db = database.db;
  }

  iniciar(
    fonte: string,
    escopo: string,
    origem: string,
    recortes: string[],
    agora: string,
  ): number {
    return this.db.transaction(() => {
      const id = Number(
        this.db
          .prepare(
            "INSERT INTO execucoes_coleta (fonte, escopo, origem, status, iniciada_em) VALUES (?,?,?,'rodando',?)",
          )
          .run(fonte, escopo, origem, agora).lastInsertRowid,
      );
      const ins = this.db.prepare(
        "INSERT OR IGNORE INTO execucoes_recortes (execucao_id, recorte, ordem, status) VALUES (?,?,?,'pendente')",
      );
      recortes.forEach((r, i) => ins.run(id, r, i + 1));
      return id;
    })();
  }

  iniciarRecorte(execucaoId: number, recorte: string, agora: string): void {
    this.db
      .prepare(
        "UPDATE execucoes_recortes SET status='rodando', iniciado_em=? WHERE execucao_id=? AND recorte=?",
      )
      .run(agora, execucaoId, recorte);
  }

  concluirRecorte(
    execucaoId: number,
    recorte: string,
    r: CollectionWriteResult,
    agora: string,
  ): void {
    this.db
      .prepare(
        `UPDATE execucoes_recortes SET status='ok', coleta_id=?, total=?, novos=?, alterados=?, saidos=?, avisos=?,
                erro=NULL, concluido_em=? WHERE execucao_id=? AND recorte=?`,
      )
      .run(
        r.coleta,
        r.total,
        r.novos,
        r.alterados,
        r.saidos,
        r.avisos,
        agora,
        execucaoId,
        recorte,
      );
  }

  falharRecorte(
    execucaoId: number,
    recorte: string,
    erro: string,
    agora: string,
  ): void {
    this.db
      .prepare(
        "UPDATE execucoes_recortes SET status='erro', erro=?, concluido_em=? WHERE execucao_id=? AND recorte=?",
      )
      .run(erro, agora, execucaoId, recorte);
  }

  concluir(
    execucaoId: number,
    t: JobTotals,
    erro: string | null,
    agora: string,
  ): void {
    this.db
      .prepare(
        `UPDATE execucoes_coleta SET status='ok', concluida_em=?, total=?, novos=?, alterados=?, saidos=?, avisos=?, erro=?
          WHERE id=?`,
      )
      .run(
        agora,
        t.total,
        t.novos,
        t.alterados,
        t.saidos,
        t.avisos,
        erro,
        execucaoId,
      );
  }

  falhar(
    execucaoId: number,
    erro: string,
    agora: string,
    status: 'erro' | 'parada' = 'erro',
  ): void {
    this.db.transaction(() => {
      this.db
        .prepare(
          'UPDATE execucoes_coleta SET status=?, concluida_em=?, erro=? WHERE id=?',
        )
        .run(status, agora, erro, execucaoId);
      this.db
        .prepare(
          "UPDATE execucoes_recortes SET status='erro', erro=?, concluido_em=? WHERE execucao_id=? AND status='rodando'",
        )
        .run(status === 'parada' ? RECORTE_PARADO : erro, agora, execucaoId);
      // o que os recortes concluídos gravaram continua valendo: os totais mostram isso
      this.db
        .prepare(
          `UPDATE execucoes_coleta SET
             total = (SELECT SUM(total) FROM execucoes_recortes WHERE execucao_id = :id AND status = 'ok'),
             novos = (SELECT SUM(novos) FROM execucoes_recortes WHERE execucao_id = :id AND status = 'ok'),
             alterados = (SELECT SUM(alterados) FROM execucoes_recortes WHERE execucao_id = :id AND status = 'ok'),
             saidos = (SELECT SUM(saidos) FROM execucoes_recortes WHERE execucao_id = :id AND status = 'ok'),
             avisos = (SELECT SUM(avisos) FROM execucoes_recortes WHERE execucao_id = :id AND status = 'ok')
           WHERE id = :id`,
        )
        .run({ id: execucaoId });
    })();
  }

  andamentoRecorte(
    execucaoId: number,
    recorte: string,
    lidos: number,
    total: number,
  ): void {
    this.db
      .prepare(
        'UPDATE execucoes_recortes SET lotes_lidos=?, lotes_total=? WHERE execucao_id=? AND recorte=?',
      )
      .run(lidos, total, execucaoId, recorte);
  }

  registrar(
    execucaoId: number,
    nivel: JobLogLevel,
    mensagem: string,
    agora: string,
  ): void {
    const n = (
      this.db
        .prepare(
          'SELECT COUNT(*) AS n FROM execucoes_registro WHERE execucao_id=?',
        )
        .get(execucaoId) as {
        n: number;
      }
    ).n;
    if (n > REGISTRO_MAX && nivel === 'info') return; // erros e avisos sempre entram
    this.db
      .prepare(
        'INSERT INTO execucoes_registro (execucao_id, quando, nivel, mensagem) VALUES (?,?,?,?)',
      )
      .run(execucaoId, agora, nivel, mensagem.slice(0, 2000));
  }

  abertas(): { id: number; iniciada_em: string }[] {
    return this.db
      .prepare(
        "SELECT id, iniciada_em FROM execucoes_coleta WHERE status='rodando' ORDER BY id",
      )
      .all() as { id: number; iniciada_em: string }[];
  }

  abertaDaFonte(fonte: string, desde: string): JobRun | null {
    const r = this.db
      .prepare(
        `${SELECT_RUN} WHERE e.fonte = ? AND e.status = 'rodando' AND e.iniciada_em >= ? ORDER BY e.id DESC LIMIT 1`,
      )
      .get(fonte, desde) as RunRow | undefined;
    return r ? comoRun(r) : null;
  }

  buscar(execucaoId: number): JobRunDetail | null {
    const r = this.db
      .prepare(`${SELECT_RUN} WHERE e.id = ?`)
      .get(execucaoId) as RunRow | undefined;
    if (!r) return null;
    const recortes = this.db
      .prepare(
        `SELECT recorte, status, total, novos, alterados, saidos, avisos, erro, iniciado_em, concluido_em,
                lotes_lidos, lotes_total
           FROM execucoes_recortes WHERE execucao_id=? ORDER BY ordem`,
      )
      .all(execucaoId) as JobRunScope[];
    for (const r of recortes) {
      // a tabela só conhece ok/erro; a parada pedida fica marcada pelo texto
      if (r.status === 'erro' && r.erro === RECORTE_PARADO) r.status = 'parado';
    }
    const registro = this.db
      .prepare(
        `SELECT id, quando, nivel, mensagem FROM (
             SELECT * FROM execucoes_registro WHERE execucao_id=? ORDER BY id DESC LIMIT 800) ORDER BY id`,
      )
      .all(execucaoId) as JobRunLogLine[];
    return { ...comoRun(r), recortes, registro };
  }

  listar(filtro: {
    fonte?: string;
    status?: string;
    limite: number;
  }): JobRun[] {
    const rows = this.db
      .prepare(
        `${SELECT_RUN}
          WHERE (@fonte IS NULL OR e.fonte = @fonte) AND (@status IS NULL OR e.status = @status)
          ORDER BY e.id DESC LIMIT @limite`,
      )
      .all({
        fonte: filtro.fonte ?? null,
        status: filtro.status ?? null,
        limite: filtro.limite,
      }) as RunRow[];
    return rows.map(comoRun);
  }

  ultimaConcluida(): string | null {
    return (
      this.db
        .prepare(
          `SELECT MAX(concluida_em) AS q FROM execucoes_coleta WHERE status = 'ok'`,
        )
        .get() as { q: string | null }
    ).q;
  }

  ultimaPorFonte(): Map<string, JobRun> {
    const rows = this.db
      .prepare(
        `${SELECT_RUN} WHERE e.id IN (SELECT MAX(id) FROM execucoes_coleta GROUP BY fonte)`,
      )
      .all() as RunRow[];
    return new Map(rows.map((r) => [r.fonte, comoRun(r)]));
  }

  rodouDesde(fonte: string, escopo: string, desde: string): boolean {
    return Boolean(
      this.db
        .prepare(
          'SELECT 1 FROM execucoes_coleta WHERE fonte=? AND escopo=? AND iniciada_em >= ? LIMIT 1',
        )
        .get(fonte, escopo, desde),
    );
  }

  ultimaExecucaoDe(fonte: string, escopo: string): JobRun | null {
    const r = this.db
      .prepare(
        `${SELECT_RUN} WHERE e.fonte = ? AND e.escopo = ? ORDER BY e.id DESC LIMIT 1`,
      )
      .get(fonte, escopo) as RunRow | undefined;
    return r ? comoRun(r) : null;
  }

  agendas(): ScheduleRow[] {
    return this.db
      .prepare(
        'SELECT agenda_id, fonte, escopo, horario, ativo FROM agendas_coleta ORDER BY horario, fonte',
      )
      .all() as ScheduleRow[];
  }

  agenda(agendaId: number): ScheduleRow | null {
    return (
      (this.db
        .prepare(
          'SELECT agenda_id, fonte, escopo, horario, ativo FROM agendas_coleta WHERE agenda_id=?',
        )
        .get(agendaId) as ScheduleRow | undefined) ?? null
    );
  }

  criarAgenda(
    fonte: string,
    escopo: string,
    horario: string,
    agora: string,
  ): number {
    return Number(
      this.db
        .prepare(
          'INSERT INTO agendas_coleta (fonte, escopo, horario, ativo, criada_em) VALUES (?,?,?,1,?)',
        )
        .run(fonte, escopo, horario, agora).lastInsertRowid,
    );
  }

  alterarAgenda(
    agendaId: number,
    dados: { horario?: string; ativo?: 0 | 1 },
  ): void {
    this.db
      .prepare(
        'UPDATE agendas_coleta SET horario = COALESCE(?, horario), ativo = COALESCE(?, ativo) WHERE agenda_id = ?',
      )
      .run(dados.horario ?? null, dados.ativo ?? null, agendaId);
  }

  listarColetas(filtro: { fonte?: string; limite: number }): CollectionEntry[] {
    return this.db
      .prepare(
        `SELECT c.id, (SELECT r.execucao_id FROM execucoes_recortes r WHERE r.coleta_id = c.id LIMIT 1) AS execucao_id,
                c.fonte, COALESCE(c.recorte, '') AS recorte, COALESCE(c.origem, '') AS origem, c.quando,
                c.total, c.novos, c.alterados, c.saidos, c.avisos
           FROM coletas c WHERE (@fonte IS NULL OR c.fonte = @fonte) ORDER BY c.id DESC LIMIT @limite`,
      )
      .all({
        fonte: filtro.fonte ?? null,
        limite: filtro.limite,
      }) as CollectionEntry[];
  }
}
