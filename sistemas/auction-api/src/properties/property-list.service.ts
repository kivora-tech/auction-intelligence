/**
 * Triagem: a lista de imóveis com filtros, a contagem de cada opção de filtro e a contagem por
 * estágio.
 * Os filtros são lidos e conferidos em `domain/filtro.ts`; aqui viram SQL.
 */
import { BadRequestException, Injectable } from '@nestjs/common';
import type Database from 'better-sqlite3';
import type {
  CountItem,
  GetPropertiesResponse,
  GetPropertyOptionsResponse,
  OccupancyState,
  Stage,
} from '@auction/shared';
import { chave } from '../common/domain/normalize.js';
import { SOMENTE_A_VISTA_SQL } from '../common/domain/payment.js';
import { DatabaseService } from '../database/database.service.js';
import { FiltroInvalido, lerFiltro, type FiltroLido } from './domain/filtro.js';
import { comoItem, ESTADOS_OCUPACAO, exibir } from './domain/item.js';
import {
  AREA_PRINCIPAL,
  COLUNAS_IMOVEL,
  FILTRO_ENCERRADOS,
  FILTRO_REPETIDOS,
  OCUPACAO_SQL,
  ORDENS,
  registrarChave,
} from './imovel.sql.js';
import { nomeDaCidade } from './municipios.js';
import { ESTAGIOS, type GetPropertiesQueryDto } from './properties.dto.js';
import { PropertiesService } from './properties.service.js';

/** Filtros que têm contagem própria em /properties/options. */
type Dimensao =
  | 'estagio'
  | 'fontes'
  | 'ufs'
  | 'modalidades'
  | 'categorias'
  | 'cidades'
  | 'financiamento'
  | 'fgts'
  | 'parcelamento'
  | 'ocupacao';

/** Os filtros lidos; pedido inválido vira 400 com a mensagem da regra. */
function filtroLido(q: GetPropertiesQueryDto): FiltroLido {
  try {
    return lerFiltro(q);
  } catch (e) {
    if (e instanceof FiltroInvalido) throw new BadRequestException(e.message);
    throw e;
  }
}

@Injectable()
export class PropertyListService {
  private readonly db: Database.Database;

  constructor(
    database: DatabaseService,
    private readonly imoveis: PropertiesService,
  ) {
    this.db = database.db;
    registrarChave(this.db);
  }

  /** O WHERE da triagem, para quem reaproveita os mesmos filtros (o match de cada cliente). */
  condicoes(q: GetPropertiesQueryDto): { cond: string; args: unknown[] } {
    return this.filtro(q);
  }

  /**
   * Monta o WHERE da triagem. `sem`: dimensão deixada de fora (para a contagem de cada filtro
   * respeitar os outros filtros ativos, e não ela mesma).
   */
  private filtro(
    q: GetPropertiesQueryDto,
    sem?: Dimensao,
  ): { cond: string; args: unknown[] } {
    const f = filtroLido(q);
    const where: string[] = q.busca ? [] : ["situacao = 'ativo'"];
    const args: unknown[] = [];
    const em = (coluna: string, valores: string[]) => {
      where.push(`${coluna} IN (${valores.map(() => '?').join(',')})`);
      args.push(...valores);
    };
    if (q.estagio && sem !== 'estagio') {
      where.push('estagio = ?');
      args.push(q.estagio);
    }
    if (f.fontes.length && sem !== 'fontes') em('fonte', f.fontes);
    if (f.ufs.length && sem !== 'ufs') em('uf', f.ufs);
    if (f.modalidades.length && sem !== 'modalidades')
      em('modalidade', f.modalidades);
    if (f.categorias.length && sem !== 'categorias')
      em('categoria', f.categorias);
    // cidade escolhida na lista: igual, sem acento e sem maiúscula
    if (f.cidades.length && sem !== 'cidades') {
      where.push(`chave(cidade) IN (${f.cidades.map(() => '?').join(',')})`);
      args.push(...f.cidades);
    }
    if (q.tipo) {
      where.push("chave(COALESCE(tipo, '')) LIKE ?");
      args.push(`%${chave(q.tipo)}%`);
    }
    for (const [valor, expr] of [
      [q.preco_min, 'preco >= ?'],
      [q.preco_max, 'preco <= ?'],
      [q.desconto_min, 'desconto_pct >= ?'],
      [q.area_terreno_min, 'area_terreno >= ?'],
      [q.area_min, `${AREA_PRINCIPAL} >= ?`],
      [q.area_max, `${AREA_PRINCIPAL} <= ?`],
    ] as const) {
      if (valor !== undefined && valor !== null) {
        where.push(expr);
        args.push(valor);
      }
    }
    if (q.sem_alertas) where.push("COALESCE(alertas, '') = ''");
    for (const [marcado, coluna] of [
      [q.financiamento, 'financiamento'],
      [q.fgts, 'fgts'],
      [q.parcelamento, 'parcelamento'],
    ] as const) {
      // só o que a fonte diz expressamente; com "a confirmar", também o que ela não diz
      // (o que a fonte nega, ou "só à vista", continua fora)
      if (marcado && sem !== coluna) {
        where.push(
          q.pagamento_a_confirmar
            ? `NOT EXISTS(SELECT 1 FROM pagamento_imovel pg WHERE pg.imovel_id = imoveis.id
                 AND (pg.${coluna} = 'nao_permitido' OR ${SOMENTE_A_VISTA_SQL}))`
            : `EXISTS(SELECT 1 FROM pagamento_imovel pg WHERE pg.imovel_id = imoveis.id AND pg.${coluna} = 'permitido')`,
        );
      }
    }
    if (f.ocupacoes.length && f.ocupacoes.length < 3 && sem !== 'ocupacao') {
      where.push(
        `${OCUPACAO_SQL} IN (${f.ocupacoes.map(() => '?').join(',')})`,
      );
      args.push(...f.ocupacoes);
    }
    // mesmo imóvel em outro portal: aparece uma vez (o de menor id)
    if (!q.mostrar_repetidos && !q.busca) where.push(FILTRO_REPETIDOS);
    if (!q.mostrar_leiloes_encerrados) where.push(FILTRO_ENCERRADOS);
    if (q.busca) {
      const partes: string[] = [];
      const termo = chave(q.busca);
      if (termo) {
        partes.push(
          "(chave(endereco) LIKE ? OR chave(COALESCE(bairro, '')) LIKE ? OR chave(COALESCE(cidade, '')) LIKE ?)",
        );
        args.push(`%${termo}%`, `%${termo}%`, `%${termo}%`);
      }
      const digitos = q.busca.replace(/\D/g, '');
      if (digitos) {
        partes.push(`(id_fonte LIKE ? OR EXISTS(
          SELECT 1 FROM leiloes l WHERE l.imovel_id = imoveis.id
             AND (REPLACE(REPLACE(COALESCE(l.matricula, ''), '.', ''), '-', '') LIKE ?
                  OR REPLACE(REPLACE(COALESCE(l.processo, ''), '.', ''), '-', '') LIKE ?)))`);
        args.push(`%${digitos}%`, `%${digitos}%`, `%${digitos}%`);
      }
      if (partes.length) where.push(`(${partes.join(' OR ')})`);
    }
    return { cond: where.join(' AND ') || '1', args };
  }

  listar(q: GetPropertiesQueryDto): GetPropertiesResponse {
    const { cond, args } = this.filtro(q);
    const limite = q.limite ?? 30;
    const deslocamento = q.deslocamento ?? 0;
    const total = (
      this.db
        .prepare(`SELECT COUNT(*) AS n FROM imoveis WHERE ${cond}`)
        .get(...args) as { n: number }
    ).n;
    const linhas = this.db
      .prepare(
        `SELECT ${COLUNAS_IMOVEL} FROM imoveis WHERE ${cond} ORDER BY ${ORDENS[q.ordem ?? 'desconto']} LIMIT ? OFFSET ?`,
      )
      .all(...args, limite, deslocamento) as Record<string, unknown>[];
    return {
      total,
      limite,
      deslocamento,
      itens: linhas.map((l) => exibir(comoItem(l))),
    };
  }

  /** Contagem por valor de uma coluna, com os filtros ativos menos a própria dimensão. */
  private contar(
    q: GetPropertiesQueryDto,
    coluna: string,
    sem: Dimensao,
  ): CountItem[] {
    const { cond, args } = this.filtro(q, sem);
    return (
      this.db
        .prepare(
          `SELECT ${coluna} AS valor, COUNT(*) AS n FROM imoveis WHERE ${cond} AND ${coluna} IS NOT NULL
             AND ${coluna} <> '' GROUP BY ${coluna} ORDER BY n DESC, valor`,
        )
        .all(...args) as { valor: string; n: number }[]
    ).map((r) => ({ valor: String(r.valor), n: r.n }));
  }

  opcoes(
    q: GetPropertiesQueryDto = {} as GetPropertiesQueryDto,
  ): GetPropertyOptionsResponse {
    // cada condição conta com as outras marcadas (Financiamento ligado: "Parcelado 60" bate com a lista)
    const pagamento = Object.fromEntries(
      (['financiamento', 'fgts', 'parcelamento'] as const).map((c) => {
        const pg = this.filtro(q, c);
        return [
          c,
          Object.fromEntries(
            (
              this.db
                .prepare(
                  `SELECT COALESCE(pg.${c}, 'nao_informado') AS v, COUNT(*) AS n FROM imoveis
                     LEFT JOIN pagamento_imovel pg ON pg.imovel_id = imoveis.id WHERE ${pg.cond} GROUP BY 1`,
                )
                .all(...pg.args) as { v: string; n: number }[]
            ).map((r) => [r.v, r.n]),
          ),
        ];
      }),
    ) as GetPropertyOptionsResponse['pagamento'];
    // cidades: uma linha por nome (sem acento/maiúscula), com o nome oficial da UF mais comum
    const cid = this.filtro(q, 'cidades');
    const porCidade = new Map<string, { valor: string; n: number }>();
    for (const r of this.db
      .prepare(
        `SELECT cidade, uf, COUNT(*) AS n FROM imoveis WHERE ${cid.cond} AND cidade IS NOT NULL AND cidade <> ''
          GROUP BY cidade, uf ORDER BY n DESC`,
      )
      .all(...cid.args) as { cidade: string; uf: string | null; n: number }[]) {
      const k = chave(r.cidade);
      const atual = porCidade.get(k);
      if (atual) atual.n += r.n;
      else
        porCidade.set(k, {
          valor: nomeDaCidade(r.cidade, r.uf) ?? r.cidade,
          n: r.n,
        });
    }
    const ocup = this.filtro(q, 'ocupacao');
    const ocupacao = Object.fromEntries(
      ESTADOS_OCUPACAO.map((e) => [e, 0]),
    ) as Record<OccupancyState, number>;
    for (const r of this.db
      .prepare(
        `SELECT ${OCUPACAO_SQL} AS v, COUNT(*) AS n FROM imoveis WHERE ${ocup.cond} GROUP BY 1`,
      )
      .all(...ocup.args) as { v: OccupancyState; n: number }[])
      ocupacao[r.v] = r.n;
    // com filtro de pagamento ligado: quantos "a confirmar" entram (ou entraram) com a opção
    let pagamentoAConfirmar = 0;
    if (q.financiamento || q.fgts || q.parcelamento) {
      const contar = (aConfirmar: 0 | 1) => {
        const f = this.filtro(
          Object.assign(Object.create(null) as GetPropertiesQueryDto, q, {
            pagamento_a_confirmar: aConfirmar,
          }),
        );
        return (
          this.db
            .prepare(`SELECT COUNT(*) AS n FROM imoveis WHERE ${f.cond}`)
            .get(...f.args) as { n: number }
        ).n;
      };
      pagamentoAConfirmar = Math.max(0, contar(1) - contar(0));
    }
    const ativos = (
      this.db
        .prepare("SELECT COUNT(*) AS n FROM imoveis WHERE situacao='ativo'")
        .get() as { n: number }
    ).n;
    const repetidos = (
      this.db
        .prepare(
          `SELECT COUNT(*) AS n FROM grupos_imovel g JOIN imoveis i ON i.id = g.imovel_id
            WHERE i.situacao='ativo' AND g.grupo <> g.imovel_id`,
        )
        .get() as { n: number }
    ).n;
    const porMotivo = Object.fromEntries(
      (
        this.db
          .prepare(
            'SELECT motivo, COUNT(DISTINCT grupo) AS n FROM grupos_imovel GROUP BY motivo',
          )
          .all() as {
          motivo: string;
          n: number;
        }[]
      ).map((r) => [r.motivo, r.n]),
    );
    return {
      fontes: this.contar(q, 'fonte', 'fontes').map((f) => ({
        ...f,
        rotulo: this.imoveis.rotuloDaFonte(f.valor),
      })),
      ufs: this.contar(q, 'uf', 'ufs'),
      modalidades: this.contar(q, 'modalidade', 'modalidades'),
      categorias: this.contar(
        q,
        'categoria',
        'categorias',
      ) as GetPropertyOptionsResponse['categorias'],
      cidades: [...porCidade.values()].sort((a, b) =>
        a.valor.localeCompare(b.valor, 'pt-BR'),
      ),
      estagios: this.contarPorEstagio(q),
      pagamento,
      pagamento_a_confirmar: pagamentoAConfirmar,
      ocupacao,
      unicos: {
        anuncios: ativos,
        unicos: ativos - repetidos,
        grupos_por_motivo: porMotivo,
      },
    };
  }

  /** Imóveis por estágio com os mesmos padrões da lista (a aba bate com o total da lista). */
  contarPorEstagio(
    q: GetPropertiesQueryDto = {} as GetPropertiesQueryDto,
  ): Record<Stage, number> {
    const { cond, args } = this.filtro(q, 'estagio');
    const linhas = this.db
      .prepare(
        `SELECT estagio, COUNT(*) AS n FROM imoveis WHERE ${cond} GROUP BY estagio`,
      )
      .all(...args) as { estagio: Stage; n: number }[];
    const saida = Object.fromEntries(ESTAGIOS.map((e) => [e, 0])) as Record<
      Stage,
      number
    >;
    for (const l of linhas) if (l.estagio in saida) saida[l.estagio] = l.n;
    return saida;
  }
}
