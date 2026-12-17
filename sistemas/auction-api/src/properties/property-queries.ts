/**
 * Consultas sobre imóveis para os outros módulos: painel, match dos clientes, simulador e
 * registro de atividade. O módulo de imóveis é a porta de leitura das tabelas da coleta (ver os
 * donos em banco/estrutura.sql): quem está fora pede aqui, com nome, em vez de escrever o próprio
 * SQL. Assim as regras de "ativo", "repetido" e "leilão encerrado" ficam num lugar só.
 */
import { Injectable } from '@nestjs/common';
import type Database from 'better-sqlite3';
import type {
  CountItem,
  OccupancyState,
  PaymentValue,
  PriceDrop,
  PropertyListItem,
} from '@auction/shared';
import { SOMENTE_A_VISTA_SQL } from '../common/domain/payment.js';
import { DatabaseService } from '../database/database.service.js';
import type { GetPropertiesQueryDto } from './properties.dto.js';
import {
  AREA_PRINCIPAL,
  FILTRO_ENCERRADOS,
  FILTRO_REPETIDOS,
  OCUPACAO_SQL,
  PROXIMA_PRACA_SQL,
} from './imovel.sql.js';
import { PropertiesService } from './properties.service.js';
import { PropertyListService } from './property-list.service.js';

/** Baixa de preço registrada no histórico (valores gravados como texto). */
const QUEDA = `h.evento = 'alterado' AND h.campo = 'preco' AND h.valor_antigo IS NOT NULL AND h.valor_novo IS NOT NULL
  AND CAST(h.valor_novo AS REAL) < CAST(h.valor_antigo AS REAL)`;

/** O que o match de um cliente precisa saber de cada imóvel. */
export interface ImovelParaMatch {
  id: number;
  fonte: string;
  recorte: string | null;
  cidade: string | null;
  uf: string | null;
  bairro: string | null;
  categoria: string | null;
  preco: number | null;
  valor_avaliacao: number | null;
  desconto_pct: number | null;
  area: number | null;
  modalidade: string | null;
  estagio: string;
  primeira_vez: string;
  descricao: string | null;
  ocupacao: OccupancyState;
  financiamento: PaymentValue | null;
  fgts: PaymentValue | null;
  parcelamento: PaymentValue | null;
  somente_a_vista: number | null;
  proxima_praca: string | null;
}

const PARA_MATCH_SQL = `id, fonte, recorte, cidade, uf, bairro, categoria, preco, valor_avaliacao, desconto_pct, ${AREA_PRINCIPAL} AS area,
  modalidade, estagio, primeira_vez, descricao, ${OCUPACAO_SQL} AS ocupacao,
  (SELECT financiamento FROM pagamento_imovel pg WHERE pg.imovel_id = imoveis.id) AS financiamento,
  (SELECT fgts FROM pagamento_imovel pg WHERE pg.imovel_id = imoveis.id) AS fgts,
  (SELECT parcelamento FROM pagamento_imovel pg WHERE pg.imovel_id = imoveis.id) AS parcelamento,
  (SELECT ${SOMENTE_A_VISTA_SQL} FROM pagamento_imovel pg WHERE pg.imovel_id = imoveis.id) AS somente_a_vista,
  ${PROXIMA_PRACA_SQL} AS proxima_praca`;

/** Cidades e tipos que um cliente procura: o mesmo filtro da triagem. */
export interface FiltroDeCliente {
  cidades: string[];
  categorias: string[];
}

/** Mudança registrada no histórico (preço, desconto, modalidade...) ou volta à lista. */
export interface MudancaDoImovel {
  imovel_id: number;
  evento: string;
  campo: string | null;
  valor_antigo: string | null;
  valor_novo: string | null;
}

@Injectable()
export class PropertyQueries {
  private readonly db: Database.Database;

  constructor(
    database: DatabaseService,
    private readonly imoveis: PropertiesService,
    private readonly lista: PropertyListService,
  ) {
    this.db = database.db;
  }

  private n(sql: string, ...args: unknown[]): number {
    const r = this.db.prepare(sql).get(...args) as
      Record<string, number | null> | undefined;
    return Number(Object.values(r ?? {})[0] ?? 0);
  }

  private ids(sql: string, ...args: unknown[]): number[] {
    return (this.db.prepare(sql).all(...args) as { id: number }[]).map(
      (r) => r.id,
    );
  }

  private porDia(sql: string, desde: string): Map<string, number> {
    return new Map(
      (this.db.prepare(sql).all(desde) as { dia: string; n: number }[]).map(
        (r) => [r.dia, r.n],
      ),
    );
  }

  // ------------------------------------------------------------------ contagens (painel)

  /** Imóveis ativos (ainda na lista da fonte). */
  contarAtivos(): number {
    return this.n("SELECT COUNT(*) FROM imoveis WHERE situacao='ativo'");
  }

  /** Ativos que são anúncio repetido de outro portal (o primeiro do grupo não conta). */
  contarRepetidosAtivos(): number {
    return this
      .n(`SELECT COUNT(*) FROM grupos_imovel g JOIN imoveis i ON i.id = g.imovel_id
      WHERE i.situacao='ativo' AND g.grupo <> g.imovel_id`);
  }

  /** Por fonte: quantos ativos e quantos entraram a partir de `desde`. */
  porFonte(desde: string): Map<string, { ativos: number; novos: number }> {
    const linhas = this.db
      .prepare(
        `SELECT fonte, SUM(situacao='ativo') AS ativos, SUM(primeira_vez >= ?) AS novos_7d
           FROM imoveis GROUP BY fonte`,
      )
      .all(desde) as { fonte: string; ativos: number; novos_7d: number }[];
    return new Map(
      linhas.map((r) => [r.fonte, { ativos: r.ativos, novos: r.novos_7d }]),
    );
  }

  /** Ativos, sem repetidos, com desconto a partir de `de` e abaixo de `ate` (sem teto: null). */
  contarNaFaixaDeDesconto(de: number, ate: number | null): number {
    return this.n(
      `SELECT COUNT(*) FROM imoveis WHERE situacao='ativo' AND desconto_pct >= ? ${ate === null ? '' : 'AND desconto_pct < ?'}
           AND ${FILTRO_REPETIDOS}`,
      ...(ate === null ? [de] : [de, ate]),
    );
  }

  /** Média do desconto dos ativos sem repetidos (null se nenhum tem desconto). */
  descontoMedio(): number | null {
    const r = this.db
      .prepare(
        `SELECT AVG(desconto_pct) AS m FROM imoveis WHERE situacao='ativo' AND desconto_pct IS NOT NULL AND ${FILTRO_REPETIDOS}`,
      )
      .get() as { m: number | null };
    return r.m;
  }

  /** Imóveis que entraram a partir de `desde` (ativos ou não). */
  contarEntradasDesde(desde: string): number {
    return this.n(
      'SELECT COUNT(*) FROM imoveis WHERE primeira_vez >= ?',
      desde,
    );
  }

  /** Saídas da lista da fonte a partir de `desde`. */
  contarSaidasDesde(desde: string): number {
    return this.n(
      "SELECT COUNT(*) FROM historico WHERE evento='saiu_da_lista' AND quando >= ?",
      desde,
    );
  }

  /** Baixas de preço a partir de `desde`. */
  contarBaixasDePrecoDesde(desde: string): number {
    return this.n(
      `SELECT COUNT(*) FROM historico h WHERE ${QUEDA} AND h.quando >= ?`,
      desde,
    );
  }

  /** Ativos em que a fonte diz que o financiamento é permitido. */
  contarAtivosComFinanciamento(): number {
    return this
      .n(`SELECT COUNT(*) FROM imoveis i JOIN pagamento_imovel pg ON pg.imovel_id = i.id
          WHERE i.situacao='ativo' AND pg.financiamento = 'permitido'`);
  }

  /** Ativos com alguma praça entre `de` e `ate` ('AAAA-MM-DDTHH:MM'). */
  contarAtivosComLeilaoEntre(de: string, ate: string): number {
    return this.n(
      `SELECT COUNT(DISTINCT p.imovel_id) FROM pracas p JOIN imoveis i ON i.id = p.imovel_id
            WHERE i.situacao='ativo' AND p.data >= ? AND p.data <= ?`,
      de,
      ate,
    );
  }

  /** Ativos sem repetidos por categoria, da maior para a menor. */
  ativosPorCategoria(): CountItem[] {
    return this.db
      .prepare(
        `SELECT COALESCE(categoria, 'outros') AS valor, COUNT(*) AS n FROM imoveis
            WHERE situacao='ativo' AND ${FILTRO_REPETIDOS} GROUP BY 1 ORDER BY n DESC`,
      )
      .all() as CountItem[];
  }

  /** Entradas por dia ('AAAA-MM-DD' → n) a partir de `desde`. */
  entradasPorDia(desde: string): Map<string, number> {
    return this.porDia(
      'SELECT substr(primeira_vez, 1, 10) AS dia, COUNT(*) AS n FROM imoveis WHERE primeira_vez >= ? GROUP BY 1',
      desde,
    );
  }

  /** Saídas da lista por dia a partir de `desde`. */
  saidasPorDia(desde: string): Map<string, number> {
    return this.porDia(
      "SELECT substr(quando, 1, 10) AS dia, COUNT(*) AS n FROM historico WHERE evento='saiu_da_lista' AND quando >= ? GROUP BY 1",
      desde,
    );
  }

  /** Baixas de preço por dia a partir de `desde`. */
  baixasDePrecoPorDia(desde: string): Map<string, number> {
    return this.porDia(
      `SELECT substr(h.quando, 1, 10) AS dia, COUNT(*) AS n FROM historico h WHERE ${QUEDA} AND h.quando >= ? GROUP BY 1`,
      desde,
    );
  }

  // ------------------------------------------------------------------ listas (painel)

  /** Maior desconto sobre a avaliação, com preço, sem alerta, ainda na mesa (não triado fora). */
  oportunidades(limite: number): PropertyListItem[] {
    return this.imoveis.itens(
      this.ids(
        `SELECT id FROM imoveis WHERE situacao='ativo' AND estagio IN ('identificado','analisar')
           AND preco > 0 AND desconto_pct IS NOT NULL AND COALESCE(alertas,'') = ''
           AND ${FILTRO_REPETIDOS} AND ${FILTRO_ENCERRADOS}
         ORDER BY desconto_pct DESC, id LIMIT ?`,
        limite,
      ),
    );
  }

  /** Com praça entre `de` e `ate`, não descartados e sem repetidos; a praça mais próxima primeiro. */
  comLeilaoEntre(de: string, ate: string, limite: number): PropertyListItem[] {
    return this.imoveis.itens(
      this.ids(
        `SELECT imoveis.id FROM imoveis JOIN pracas p ON p.imovel_id = imoveis.id
          WHERE imoveis.situacao='ativo' AND imoveis.estagio <> 'descartado' AND p.data >= ? AND p.data <= ?
            AND ${FILTRO_REPETIDOS}
          GROUP BY imoveis.id ORDER BY MIN(p.data), imoveis.id LIMIT ?`,
        de,
        ate,
        limite,
      ),
    );
  }

  /** Baixas de preço mais recentes de imóveis ativos. */
  baixasDePrecoRecentes(limite: number): PriceDrop[] {
    const linhas = this.db
      .prepare(
        `SELECT h.imovel_id AS id, CAST(h.valor_antigo AS REAL) AS de, CAST(h.valor_novo AS REAL) AS para, h.quando
           FROM historico h JOIN imoveis i ON i.id = h.imovel_id
          WHERE ${QUEDA} AND i.situacao='ativo' ORDER BY h.id DESC LIMIT ?`,
      )
      .all(limite) as {
      id: number;
      de: number;
      para: number;
      quando: string;
    }[];
    const itens = new Map(
      this.imoveis.itens(linhas.map((q) => q.id)).map((i) => [i.id, i]),
    );
    return linhas
      .filter((q) => itens.has(q.id))
      .map((q) => ({
        imovel: itens.get(q.id)!,
        de: q.de,
        para: q.para,
        quando: q.quando,
      }));
  }

  // ------------------------------------------------------------------ match dos clientes

  private filtro(f: FiltroDeCliente) {
    return this.lista.condicoes({
      cidades: f.cidades.join(',') || undefined,
      categorias: f.categorias.join(',') || undefined,
    } as GetPropertiesQueryDto);
  }

  /** Imóveis no filtro da triagem com as cidades e os tipos do cliente. */
  paraMatch(f: FiltroDeCliente): ImovelParaMatch[] {
    const { cond, args } = this.filtro(f);
    return this.db
      .prepare(`SELECT ${PARA_MATCH_SQL} FROM imoveis WHERE ${cond}`)
      .all(...args) as ImovelParaMatch[];
  }

  /** Um imóvel, com o que o match precisa (esteja ou não no filtro). */
  umParaMatch(id: number): ImovelParaMatch | undefined {
    return this.db
      .prepare(`SELECT ${PARA_MATCH_SQL} FROM imoveis WHERE id = ?`)
      .get(id) as ImovelParaMatch | undefined;
  }

  /** O imóvel está nas cidades e nos tipos do cliente (o mesmo filtro da triagem)? */
  estaNoFiltro(id: number, f: FiltroDeCliente): boolean {
    const { cond, args } = this.filtro(f);
    return Boolean(
      this.db
        .prepare(`SELECT 1 FROM imoveis WHERE id = ? AND ${cond}`)
        .get(id, ...args),
    );
  }

  /** Mudanças de preço, desconto, modalidade e voltas à lista a partir de `desde`, em ordem. */
  mudancasDesde(desde: string): MudancaDoImovel[] {
    return this.db
      .prepare(
        `SELECT imovel_id, evento, campo, valor_antigo, valor_novo FROM historico
          WHERE quando >= ? AND evento IN ('alterado', 'voltou') ORDER BY id`,
      )
      .all(desde) as MudancaDoImovel[];
  }

  /** Hora da primeira carga de cada fonte e região ("caixa|SP" → "2026-12-11T23:36:27"). */
  primeiraEntradaPorRecorte(): Map<string, string> {
    const linhas = this.db
      .prepare(
        `SELECT fonte, COALESCE(recorte, '') AS recorte, MIN(primeira_vez) AS q FROM imoveis GROUP BY 1, 2`,
      )
      .all() as { fonte: string; recorte: string; q: string }[];
    return new Map(linhas.map((l) => [`${l.fonte}|${l.recorte}`, l.q]));
  }

  /** Quando entrou o primeiro imóvel do banco (null: banco vazio). */
  primeiraColeta(): string | null {
    return (
      this.db.prepare('SELECT MIN(primeira_vez) AS q FROM imoveis').get() as {
        q: string | null;
      }
    ).q;
  }

  // ------------------------------------------------------------------ simulador e atividade

  /** Comissão do leiloeiro publicada pela fonte (null: o imóvel não tem dados de leilão). */
  comissaoDoLeilao(id: number): { comissao_pct: number | null } | null {
    return (
      (this.db
        .prepare('SELECT comissao_pct FROM leiloes WHERE imovel_id=?')
        .get(id) as { comissao_pct: number | null } | undefined) ?? null
    );
  }

  /** "imóvel 12 (Centro, SOROCABA)", para o registro de atividade. */
  descricaoCurta(id: unknown): string {
    const im = this.db
      .prepare('SELECT cidade, bairro FROM imoveis WHERE id = ?')
      .get(Number(id)) as
      { cidade: string | null; bairro: string | null } | undefined;
    if (!im) return `imóvel ${String(id)}`;
    const onde = [im.bairro, im.cidade].filter(Boolean).join(', ');
    return `imóvel ${String(id)}${onde ? ` (${onde})` : ''}`;
  }
}
