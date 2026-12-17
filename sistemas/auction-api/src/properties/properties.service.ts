/**
 * O imóvel visto pela equipe: um ou alguns itens (como na lista) e a ficha completa, com leilão,
 * documentos da fonte, histórico, triagens e condições de pagamento.
 * A lista com filtros fica em `property-list.service.ts`
 * e a mudança de estágio em `screening.service.ts`; as regras puras em `domain/`.
 */
import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type Database from 'better-sqlite3';
import type {
  AuctionInfo,
  PaymentCondition,
  PaymentEvidence,
  PropertyDetail,
  PropertyHistoryEvent,
  PropertyListItem,
  PropertyPayment,
  ScreeningEntry,
  SourceDocument,
} from '@auction/shared';
import { mascararDadosPessoais } from '../common/domain/dados-pessoais.js';
import {
  CONDICOES,
  consolidar,
  ROTULO_ORIGEM,
  somenteAVista,
} from '../common/domain/payment.js';
import { DatabaseService } from '../database/database.service.js';
import {
  hasKnownDocuments,
  PROPERTY_SOURCES,
  type PropertySource,
} from '../ingestion/application/ports/property-source.port.js';
import { comoItem, exibir, ressalvaDe, vazioComoNulo } from './domain/item.js';
import { COLUNAS_IMOVEL, registrarChave } from './imovel.sql.js';

type Linha = Record<string, unknown>;

@Injectable()
export class PropertiesService {
  private readonly db: Database.Database;
  private readonly fontes: Map<string, PropertySource>;

  constructor(
    database: DatabaseService,
    @Inject(PROPERTY_SOURCES) fontes: PropertySource[],
  ) {
    this.db = database.db;
    this.fontes = new Map(fontes.map((f) => [f.nome, f]));
    registrarChave(this.db);
  }

  rotuloDaFonte(nome: string): string {
    return this.fontes.get(nome)?.rotulo ?? nome;
  }

  itens(ids: number[]): PropertyListItem[] {
    if (!ids.length) return [];
    const linhas = this.db
      .prepare(
        `SELECT ${COLUNAS_IMOVEL} FROM imoveis WHERE id IN (${ids.map(() => '?').join(',')})`,
      )
      .all(...ids) as Linha[];
    const porId = new Map(
      linhas.map((l) => [Number(l.id), exibir(comoItem(l))]),
    );
    return ids
      .map((id) => porId.get(id))
      .filter((x): x is PropertyListItem => Boolean(x));
  }

  item(id: number): PropertyListItem {
    const r = this.db
      .prepare(`SELECT ${COLUNAS_IMOVEL} FROM imoveis WHERE id = ?`)
      .get(id) as Linha | undefined;
    if (!r) throw new NotFoundException(`Imóvel ${id} não encontrado`);
    return exibir(comoItem(r));
  }

  ficha(id: number): PropertyDetail {
    const im = this.item(id);
    const descricao = mascararDadosPessoais(
      (
        this.db.prepare('SELECT descricao FROM imoveis WHERE id=?').get(id) as {
          descricao: string | null;
        }
      ).descricao ?? '',
    );
    const lei = this.db
      .prepare('SELECT * FROM leiloes WHERE imovel_id=?')
      .get(id) as Linha | undefined;
    const leilao: AuctionInfo | null = lei
      ? {
          ...(vazioComoNulo(
            Object.fromEntries(
              Object.entries(lei)
                .filter(([k]) => k !== 'imovel_id')
                .map(([k, v]) => [
                  k,
                  typeof v === 'string' ? mascararDadosPessoais(v) : v,
                ]),
            ),
          ) as unknown as Omit<AuctionInfo, 'pracas'>),
          pracas: this.db
            .prepare(
              'SELECT numero, data, valor FROM pracas WHERE imovel_id=? ORDER BY numero',
            )
            .all(id) as AuctionInfo['pracas'],
        }
      : null;
    const fonte = this.fontes.get(im.fonte);
    // os gravados na coleta mais os que a fonte sabe localizar pelo número do imóvel
    const documentos = this.db
      .prepare(
        'SELECT tipo, url, rotulo FROM documentos_fonte WHERE imovel_id=? ORDER BY tipo',
      )
      .all(id) as SourceDocument[];
    if (fonte && hasKnownDocuments(fonte)) {
      const urls = new Set(documentos.map((d) => d.url));
      for (const d of fonte.documentosConhecidos(im)) {
        if (!urls.has(d.url))
          documentos.push({
            tipo: d.tipo,
            url: d.url,
            rotulo: d.rotulo ?? null,
          });
      }
    }
    const simulacao = this.db
      .prepare(
        'SELECT premissas, quando FROM simulacoes WHERE imovel_id=? ORDER BY id DESC LIMIT 1',
      )
      .get(id) as { premissas: string; quando: string } | undefined;
    return {
      ...im,
      descricao,
      fonte_rotulo: this.rotuloDaFonte(im.fonte),
      modalidade_explicada:
        fonte && im.modalidade
          ? fonte.descreverModalidade(im.modalidade)
          : null,
      leilao,
      documentos,
      historico: this.historico(id),
      triagens: this.triagens(id),
      pagamento: this.pagamento(id),
      simulacao: simulacao
        ? {
            premissas: JSON.parse(simulacao.premissas),
            quando: simulacao.quando,
          }
        : null,
    };
  }

  historico(id: number): PropertyHistoryEvent[] {
    return (
      this.db
        .prepare(
          'SELECT quando, evento, campo, valor_antigo, valor_novo FROM historico WHERE imovel_id=? ORDER BY id',
        )
        .all(id) as PropertyHistoryEvent[]
    ).map((h) => ({
      ...h,
      valor_antigo: mascararDadosPessoais(h.valor_antigo),
      valor_novo: mascararDadosPessoais(h.valor_novo),
    }));
  }

  triagens(id: number): ScreeningEntry[] {
    return (
      this.db
        .prepare(
          'SELECT id, de, para, nota, quando FROM triagens WHERE imovel_id=? ORDER BY id',
        )
        .all(id) as ScreeningEntry[]
    ).map((t) => ({ ...t, nota: mascararDadosPessoais(t.nota) }));
  }

  /** Condições de pagamento para a ficha, a partir das evidências gravadas (aplicacao/pagamento.da_ficha). */
  pagamento(id: number): PropertyPayment {
    const evid = (
      this.db
        .prepare(
          'SELECT condicao, valor, trecho, origem, referencia, geral FROM condicoes_pagamento WHERE imovel_id=? ORDER BY id',
        )
        .all(id) as (Omit<PaymentEvidence, 'geral'> & { geral: number })[]
    ).map((e) => ({
      ...e,
      trecho: mascararDadosPessoais(e.trecho),
      geral: Boolean(e.geral),
    }));
    const c = consolidar(evid);
    return {
      condicoes: (Object.keys(c) as PaymentCondition[]).map((k) => ({
        condicao: k,
        rotulo: CONDICOES[k],
        ...c[k],
        ressalva:
          c[k].valor === 'permitido' ? ressalvaDe(c[k].evidencias) : null,
      })),
      somente_a_vista: somenteAVista(c),
      restricoes: evid.filter((e) => e.condicao === 'restricao'),
      origens: ROTULO_ORIGEM,
    };
  }
}
