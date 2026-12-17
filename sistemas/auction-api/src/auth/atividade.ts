/**
 * Registro de atividade: o que entra no log a partir do pedido (método + rota + corpo).
 * Só alterações feitas pela tela em clientes, funil, triagem, fichas, coletas, ajustes e equipe;
 * leituras e prévias (simulador ao digitar) não entram. Nunca guarda senha nem documento.
 *
 * Cada módulo descreve as próprias rotas (clients/atividade.ts, properties/atividade.ts,
 * simulations/atividade.ts) e se inscreve aqui ao subir: o login não precisa conhecer clientes
 * nem imóveis. Aqui ficam só a equipe e as coletas, que não pedem nome de nada.
 */
import { Injectable } from '@nestjs/common';
import type Database from 'better-sqlite3';
import { DatabaseService } from '../database/database.service.js';

export interface Registro {
  acao: string;
  detalhe: string | null;
}

/** Pedido que altera algo: rota sem "?..." nem "/" no fim; corpo sempre um objeto. */
export interface PedidoQueAltera {
  metodo: string;
  rota: string;
  corpo: Record<string, unknown>;
}

/** Descreve os pedidos de um módulo; null = a rota não é dele (ou não entra no registro). */
export type DescreverPedido = (pedido: PedidoQueAltera) => Registro | null;

/** "R$ 275.000" (null se não for número). */
export const reais = (v: unknown) =>
  typeof v === 'number'
    ? `R$ ${v.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`
    : null;

@Injectable()
export class DescricoesDeAtividade {
  private readonly db: Database.Database;
  private readonly modulos: DescreverPedido[] = [];

  constructor(database: DatabaseService) {
    this.db = database.db;
  }

  /** Cada módulo chama ao subir (onModuleInit) com a descrição das suas rotas. */
  adicionar(descrever: DescreverPedido): void {
    this.modulos.push(descrever);
  }

  /** null = não registra. */
  descrever(
    metodo: string,
    caminho: string,
    corpo: Record<string, unknown> | undefined,
  ): Registro | null {
    if (metodo === 'GET' || metodo === 'HEAD' || metodo === 'OPTIONS')
      return null;
    const pedido: PedidoQueAltera = {
      metodo,
      rota: caminho.split('?')[0].replace(/\/+$/, ''),
      corpo: corpo ?? {},
    };
    for (const descrever of [...this.modulos, this.daEquipeEColetas]) {
      const registro = descrever(pedido);
      if (registro) return registro;
    }
    return null;
  }

  private readonly daEquipeEColetas: DescreverPedido = ({ rota, corpo: c }) => {
    let m: RegExpExecArray | null;
    if (rota === '/ingestion/runs')
      return {
        acao: 'Iniciou coleta',
        detalhe:
          typeof c.fonte === 'string'
            ? `${c.fonte}${typeof c.escopo === 'string' ? ` · ${c.escopo}` : ''}`
            : null,
      };
    if (/^\/ingestion\/runs\/\d+\/cancel$/.test(rota))
      return { acao: 'Cancelou coleta', detalhe: null };
    if (rota.startsWith('/ingestion/schedules'))
      return { acao: 'Mudou a agenda de coletas', detalhe: null };
    if (rota === '/ingestion/import-link')
      return { acao: 'Importou anúncio por link', detalhe: null };
    if (rota === '/users')
      return {
        acao: 'Cadastrou pessoa na equipe',
        detalhe:
          typeof c.nome === 'string'
            ? `${c.nome}${typeof c.papel === 'string' ? ` (${c.papel})` : ''}`
            : null,
      };
    if ((m = /^\/users\/(\d+)\/deactivate$/.exec(rota))) {
      const u = this.db
        .prepare('SELECT nome FROM usuarios WHERE id = ?')
        .get(Number(m[1])) as { nome: string } | undefined;
      return { acao: 'Desativou pessoa da equipe', detalhe: u?.nome ?? null };
    }
    return null;
  };
}
