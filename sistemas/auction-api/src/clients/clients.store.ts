/**
 * Cadastro de clientes no SQLite. Nada é apagado: arquivar marca o cliente, e cada edição,
 * arquivamento ou reativação guarda o cadastro anterior em `clientes_alteracoes`.
 * Sem CPF: o cadastro guarda só o que o match usa; número com cara de CPF na observação
 * é gravado mascarado.
 */
import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type Database from 'better-sqlite3';
import type {
  Client,
  ClientWish,
  PropertyCategory,
  SaveClientRequest,
} from '@auction/shared';
import { mascararDadosPessoais } from '../common/domain/dados-pessoais.js';
import { DatabaseService } from '../database/database.service.js';
import { CLOCK, isoLocal, type Clock } from '../common/clock.js';

type Linha = Record<string, unknown>;

const LISTAS = [
  'cidades',
  'bairros',
  'bairros_excluidos',
  'categorias',
] as const;
const SIM_NAO = [
  'precisa_financiamento',
  'usa_fgts',
  'aceita_parcelado',
  'aceita_ocupado',
  'aceita_judicial',
] as const;

function lerLista(v: unknown): string[] {
  if (typeof v !== 'string') return [];
  try {
    const x: unknown = JSON.parse(v);
    return Array.isArray(x)
      ? x.filter((i): i is string => typeof i === 'string')
      : [];
  } catch {
    return [];
  }
}

function comoCliente(r: Linha): Client {
  return {
    id: Number(r.id),
    nome: String(r.nome),
    telefone: (r.telefone as string | null) || null,
    perfil: r.perfil as Client['perfil'],
    orcamento_max: (r.orcamento_max as number | null) ?? null,
    desembolso_max: (r.desembolso_max as number | null) ?? null,
    cidades: lerLista(r.cidades),
    bairros: lerLista(r.bairros),
    bairros_excluidos: lerLista(r.bairros_excluidos),
    categorias: lerLista(r.categorias) as PropertyCategory[],
    area_min: (r.area_min as number | null) ?? null,
    area_max: (r.area_max as number | null) ?? null,
    quartos_min: (r.quartos_min as number | null) ?? null,
    vagas_min: (r.vagas_min as number | null) ?? null,
    precisa_financiamento: Boolean(r.precisa_financiamento),
    usa_fgts: Boolean(r.usa_fgts),
    aceita_parcelado: Boolean(r.aceita_parcelado),
    aceita_ocupado: Boolean(r.aceita_ocupado),
    aceita_judicial: Boolean(r.aceita_judicial),
    desconto_min: (r.desconto_min as number | null) ?? null,
    prazo: (r.prazo as string | null) || null,
    observacao: (r.observacao as string | null) || null,
    honorario_pct: (r.honorario_pct as number | null) ?? null,
    arquivado: Boolean(r.arquivado),
    arquivado_em: (r.arquivado_em as string | null) ?? null,
    criado_em: String(r.criado_em),
    atualizado_em: String(r.atualizado_em),
  };
}

/** Listas sem repetidos nem vazios, na ordem em que vieram. */
const limpar = (xs: readonly string[] | undefined) => [
  ...new Set(
    (xs ?? []).map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean),
  ),
];

/** O pedido inteiro → o desejo completo (o que não veio fica vazio). */
function desejoDe(d: SaveClientRequest): ClientWish {
  const nome = (d.nome ?? '').replace(/\s+/g, ' ').trim();
  if (!nome) throw new BadRequestException('nome: obrigatório');
  if (d.area_min != null && d.area_max != null && d.area_min > d.area_max)
    throw new BadRequestException('área: a mínima é maior que a máxima');
  return {
    nome,
    telefone: d.telefone?.trim() || null,
    perfil: d.perfil,
    orcamento_max: d.orcamento_max ?? null,
    desembolso_max: d.desembolso_max ?? null,
    cidades: limpar(d.cidades),
    bairros: limpar(d.bairros),
    bairros_excluidos: limpar(d.bairros_excluidos),
    categorias: limpar(d.categorias) as PropertyCategory[],
    area_min: d.area_min ?? null,
    area_max: d.area_max ?? null,
    quartos_min: d.quartos_min ?? null,
    vagas_min: d.vagas_min ?? null,
    precisa_financiamento: d.precisa_financiamento ?? false,
    usa_fgts: d.usa_fgts ?? false,
    aceita_parcelado: d.aceita_parcelado ?? false,
    aceita_ocupado: d.aceita_ocupado ?? false,
    aceita_judicial: d.aceita_judicial ?? true,
    desconto_min: d.desconto_min ?? null,
    prazo: d.prazo || null,
    observacao: mascararDadosPessoais(d.observacao?.trim() || null),
    honorario_pct: d.honorario_pct ?? null,
  };
}

@Injectable()
export class ClientsStore {
  private readonly db: Database.Database;

  constructor(
    database: DatabaseService,
    @Inject(CLOCK) private readonly relogio: Clock,
  ) {
    this.db = database.db;
  }

  private agora(): string {
    return isoLocal(this.relogio.now());
  }

  listar(arquivados = false): Client[] {
    return (
      this.db
        .prepare(
          `SELECT * FROM clientes ${arquivados ? '' : 'WHERE arquivado = 0'} ORDER BY arquivado, nome COLLATE NOCASE, id`,
        )
        .all() as Linha[]
    ).map(comoCliente);
  }

  obter(id: number): Client {
    const r = this.db.prepare('SELECT * FROM clientes WHERE id = ?').get(id) as
      Linha | undefined;
    if (!r) throw new NotFoundException(`Cliente ${id} não encontrado`);
    return comoCliente(r);
  }

  private valores(d: ClientWish): unknown[] {
    return [
      d.nome,
      d.telefone,
      d.perfil,
      d.orcamento_max,
      d.desembolso_max,
      ...LISTAS.map((k) => JSON.stringify(d[k])),
      d.area_min,
      d.area_max,
      d.quartos_min,
      d.vagas_min,
      ...SIM_NAO.map((k) => (d[k] ? 1 : 0)),
      d.desconto_min,
      d.prazo,
      d.observacao,
      d.honorario_pct,
    ];
  }

  private static readonly COLUNAS = [
    'nome',
    'telefone',
    'perfil',
    'orcamento_max',
    'desembolso_max',
    ...LISTAS,
    'area_min',
    'area_max',
    'quartos_min',
    'vagas_min',
    ...SIM_NAO,
    'desconto_min',
    'prazo',
    'observacao',
    'honorario_pct',
  ];

  criar(pedido: SaveClientRequest): Client {
    const d = desejoDe(pedido);
    const agora = this.agora();
    const cols = ClientsStore.COLUNAS;
    const r = this.db
      .prepare(
        `INSERT INTO clientes (${cols.join(', ')}, criado_em, atualizado_em)
         VALUES (${cols.map(() => '?').join(', ')}, ?, ?)`,
      )
      .run(...this.valores(d), agora, agora);
    return this.obter(Number(r.lastInsertRowid));
  }

  /** Grava o cadastro anterior em `clientes_alteracoes` antes de mudar. */
  private guardarAntes(
    antes: Client,
    acao: 'editado' | 'arquivado' | 'reativado',
    quando: string,
  ) {
    this.db
      .prepare(
        'INSERT INTO clientes_alteracoes (cliente_id, acao, antes, quando) VALUES (?, ?, ?, ?)',
      )
      .run(antes.id, acao, JSON.stringify(antes), quando);
  }

  atualizar(id: number, pedido: SaveClientRequest): Client {
    const antes = this.obter(id);
    const d = desejoDe(pedido);
    const agora = this.agora();
    this.db.transaction(() => {
      this.guardarAntes(antes, 'editado', agora);
      this.db
        .prepare(
          `UPDATE clientes SET ${ClientsStore.COLUNAS.map((c) => `${c} = ?`).join(', ')}, atualizado_em = ? WHERE id = ?`,
        )
        .run(...this.valores(d), agora, id);
    })();
    return this.obter(id);
  }

  arquivar(id: number, arquivar: boolean): Client {
    const antes = this.obter(id);
    if (antes.arquivado === arquivar)
      throw new BadRequestException(
        arquivar ? 'o cliente já está arquivado' : 'o cliente já está ativo',
      );
    const agora = this.agora();
    this.db.transaction(() => {
      this.guardarAntes(antes, arquivar ? 'arquivado' : 'reativado', agora);
      this.db
        .prepare(
          'UPDATE clientes SET arquivado = ?, arquivado_em = ?, atualizado_em = ? WHERE id = ?',
        )
        .run(arquivar ? 1 : 0, arquivar ? agora : null, agora, id);
    })();
    return this.obter(id);
  }

  /** Quantas versões anteriores o cadastro guarda (para a tela dizer que nada se perdeu). */
  alteracoes(id: number): number {
    return (
      this.db
        .prepare(
          'SELECT COUNT(*) AS n FROM clientes_alteracoes WHERE cliente_id = ?',
        )
        .get(id) as { n: number }
    ).n;
  }
}
