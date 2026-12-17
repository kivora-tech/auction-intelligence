/** Como as ações em clientes, funil, ajustes e resumo aparecem no registro de atividade. */
import { Injectable, type OnModuleInit } from '@nestjs/common';
import type Database from 'better-sqlite3';
import {
  DescricoesDeAtividade,
  reais,
  type PedidoQueAltera,
  type Registro,
} from '../auth/atividade.js';
import { DatabaseService } from '../database/database.service.js';
import { PropertyQueries } from '../properties/property-queries.js';
import {
  estadoDoFunil,
  ROTULO_ETAPA,
  type EventoFunil,
} from './domain/funil.js';

@Injectable()
export class AtividadeDosClientes implements OnModuleInit {
  private readonly db: Database.Database;

  constructor(
    private readonly descricoes: DescricoesDeAtividade,
    database: DatabaseService,
    private readonly imoveis: PropertyQueries,
  ) {
    this.db = database.db;
  }

  onModuleInit(): void {
    this.descricoes.adicionar((p) => this.descrever(p));
  }

  private cliente(id: string): string {
    const c = this.db
      .prepare('SELECT nome FROM clientes WHERE id = ?')
      .get(Number(id)) as { nome: string } | undefined;
    return c ? c.nome : `cliente ${id}`;
  }

  descrever({ metodo, rota, corpo: c }: PedidoQueAltera): Registro | null {
    let m: RegExpExecArray | null;
    if (metodo === 'POST' && rota === '/clients')
      return {
        acao: 'Cadastrou cliente',
        detalhe: typeof c.nome === 'string' ? c.nome : null,
      };
    if ((m = /^\/clients\/(\d+)$/.exec(rota)) && metodo === 'PUT')
      return {
        acao: 'Alterou o que o cliente procura',
        detalhe: this.cliente(m[1]),
      };
    if ((m = /^\/clients\/(\d+)\/archive$/.exec(rota)))
      return { acao: 'Arquivou cliente', detalhe: this.cliente(m[1]) };
    if ((m = /^\/clients\/(\d+)\/unarchive$/.exec(rota)))
      return { acao: 'Reativou cliente', detalhe: this.cliente(m[1]) };
    if ((m = /^\/clients\/(\d+)\/funnel$/.exec(rota))) {
      const hist = this.db
        .prepare(
          'SELECT id, etapa, valor, motivo, nota, quando FROM funil_eventos WHERE cliente_id = ? AND imovel_id = ? ORDER BY id',
        )
        .all(Number(m[1]), Number(c.imovel_id)) as EventoFunil[];
      // mesma etapa e sem valor novo: é só uma nota
      const soNota =
        hist.length > 0 &&
        estadoDoFunil(hist).etapa === c.etapa &&
        c.valor == null;
      const etapa = soNota
        ? 'nota'
        : typeof c.etapa === 'string'
          ? ((ROTULO_ETAPA as Record<string, string>)[c.etapa] ?? c.etapa)
          : '?';
      const partes = [
        `${this.cliente(m[1])} · ${this.imoveis.descricaoCurta(c.imovel_id)}`,
        reais(c.valor),
        typeof c.motivo === 'string' && c.motivo ? `motivo: ${c.motivo}` : null,
        typeof c.nota === 'string' && c.nota
          ? `nota: ${c.nota.slice(0, 120)}`
          : null,
      ].filter(Boolean);
      return { acao: `Funil: ${etapa}`, detalhe: partes.join(' · ') };
    }
    if ((m = /^\/clients\/(\d+)\/funnel\/undo$/.exec(rota)))
      return {
        acao: 'Funil: desfez a última mudança',
        detalhe: `${this.cliente(m[1])} · ${this.imoveis.descricaoCurta(c.imovel_id)}`,
      };
    if (rota === '/settings')
      return {
        acao: 'Mudou os ajustes',
        detalhe: Object.keys(c).join(', ') || null,
      };
    if (rota === '/summary')
      return { acao: 'Gerou o resumo do dia', detalhe: null };
    return null;
  }
}
