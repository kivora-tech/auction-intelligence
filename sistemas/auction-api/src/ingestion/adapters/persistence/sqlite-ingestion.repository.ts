/**
 * Adaptador de persistência em SQLite para a coleta (porta IngestionRepository).
 * Grava a coleta com as mesmas tabelas, eventos no histórico e regras de "saiu da lista" do sistema
 * antigo, de onde vieram os dados que já estão no banco.
 */
import { Injectable } from '@nestjs/common';
import type Database from 'better-sqlite3';
import { DatabaseService } from '../../../database/database.service.js';
import {
  MONITORED_FIELDS,
  PROPERTY_COLUMNS,
  type AuctionData,
  type CapturedProperty,
} from '../../domain/captured-property.js';
import { chaveEndereco } from '../../../common/domain/normalize.js';
import type {
  CollectionWriteResult,
  IdentityRow,
  IngestionRepository,
  PaymentEvidenceRow,
  PaymentSummaryRow,
  PaymentTexts,
  UniqueCount,
} from '../../application/ports/ingestion-repository.port.js';

const CAMPOS_LEILAO = [
  'tipo_venda',
  'leilao',
  'lote',
  'comitente',
  'leiloeiro',
  'ocupacao',
  'matricula',
  'cartorio',
  'processo',
  'vara',
  'comissao_pct',
  'incremento',
] as const;

type Linha = Record<string, unknown>;

/** Igual ao `str()` do Python para o que vai ao histórico (float inteiro vira "150000.0"). */
function textoDoHistorico(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number')
    return Number.isInteger(v) ? v.toFixed(1) : String(v);
  return typeof v === 'string' ? v : JSON.stringify(v);
}

@Injectable()
export class SqliteIngestionRepository implements IngestionRepository {
  private readonly db: Database.Database;

  constructor(database: DatabaseService) {
    this.db = database.db;
  }

  emTransacao<T>(fn: () => T): T {
    return this.db.transaction(fn)();
  }

  gravarColeta(
    fonte: string,
    recorte: string,
    origem: string,
    imoveis: CapturedProperty[],
    nAvisos: number,
    opcoes: { agora: string; marcarSaidos: boolean },
  ): CollectionWriteResult {
    return this.emTransacao(() =>
      this.gravar(fonte, recorte, origem, imoveis, nAvisos, opcoes),
    );
  }

  private gravar(
    fonte: string,
    recorte: string,
    origem: string,
    imoveis: CapturedProperty[],
    nAvisos: number,
    { agora, marcarSaidos }: { agora: string; marcarSaidos: boolean },
  ): CollectionWriteResult {
    const db = this.db;
    const coleta = Number(
      db
        .prepare(
          'INSERT INTO coletas (fonte, recorte, origem, quando, total, avisos) VALUES (?,?,?,?,?,?)',
        )
        .run(fonte, recorte, origem, agora, imoveis.length, nAvisos)
        .lastInsertRowid,
    );
    const insHist = db.prepare(
      'INSERT INTO historico (imovel_id, coleta_id, quando, evento, campo, valor_antigo, valor_novo) VALUES (?,?,?,?,?,?,?)',
    );
    const hist = (
      imovelId: number,
      evento: string,
      campo?: string,
      antigo?: unknown,
      novo?: unknown,
    ) =>
      insHist.run(
        imovelId,
        coleta,
        agora,
        evento,
        campo ?? null,
        textoDoHistorico(antigo),
        textoDoHistorico(novo),
      );

    const buscar = db.prepare(
      'SELECT * FROM imoveis WHERE fonte=? AND id_fonte=?',
    );
    const colsInsert = [
      'fonte',
      'id_fonte',
      'recorte',
      ...PROPERTY_COLUMNS,
      'chave_endereco',
      'primeira_vez',
      'ultima_vez',
    ];
    const inserir = db.prepare(
      `INSERT INTO imoveis (${colsInsert.join(',')}) VALUES (${colsInsert.map(() => '?').join(',')})`,
    );
    const atualizar = db.prepare(
      `UPDATE imoveis SET ${PROPERTY_COLUMNS.map((c) => `${c}=?`).join(',')}, recorte=?, chave_endereco=?, situacao='ativo', ultima_vez=? WHERE id=?`,
    );

    let novos = 0;
    let alterados = 0;
    const vistos = new Set<string>();
    for (const im of imoveis) {
      if (vistos.has(im.id_fonte)) continue; // repetido dentro do mesmo arquivo
      vistos.add(im.id_fonte);
      const valores = PROPERTY_COLUMNS.map((c) => im[c] ?? null);
      const ch = chaveEndereco(im.uf, im.cidade, im.endereco);
      const atual = buscar.get(im.fonte, im.id_fonte) as Linha | undefined;
      if (!atual) {
        const id = Number(
          inserir.run(
            im.fonte,
            im.id_fonte,
            recorte,
            ...valores,
            ch,
            agora,
            agora,
          ).lastInsertRowid,
        );
        hist(id, 'novo');
        this.gravarLeilao(id, im.leilao);
        novos++;
        continue;
      }
      const id = Number(atual.id);
      let mudou = false;
      for (const campo of MONITORED_FIELDS) {
        const antes = atual[campo] ?? null;
        const depois = im[campo] ?? null;
        if (antes !== depois) {
          hist(id, 'alterado', campo, antes, depois);
          mudou = true;
        }
      }
      if (atual.situacao === 'saiu_da_lista') {
        hist(id, 'voltou');
        mudou = true;
      }
      if (mudou) alterados++;
      atualizar.run(...valores, recorte, ch, agora, id);
      this.gravarLeilao(id, im.leilao);
    }

    let saidos = 0;
    // coleta vazia não derruba a base inteira: provável falha da fonte
    if (imoveis.length && marcarSaidos) {
      const ativos = db
        .prepare(
          "SELECT id, id_fonte FROM imoveis WHERE fonte=? AND recorte=? AND situacao='ativo'",
        )
        .all(fonte, recorte) as { id: number; id_fonte: string }[];
      const marcar = db.prepare(
        "UPDATE imoveis SET situacao='saiu_da_lista' WHERE id=?",
      );
      for (const r of ativos) {
        if (!vistos.has(r.id_fonte)) {
          marcar.run(r.id);
          hist(r.id, 'saiu_da_lista');
          saidos++;
        }
      }
    }
    db.prepare(
      'UPDATE coletas SET novos=?, alterados=?, saidos=? WHERE id=?',
    ).run(novos, alterados, saidos, coleta);
    return {
      coleta,
      total: vistos.size,
      novos,
      alterados,
      saidos,
      avisos: nAvisos,
    };
  }

  /** Substitui os dados de leilão do anúncio pelos da coleta (são da fonte, não de pessoas). */
  private gravarLeilao(imovelId: number, lei: AuctionData | null): void {
    if (!lei) return;
    this.db
      .prepare(
        `INSERT OR REPLACE INTO leiloes (imovel_id, ${CAMPOS_LEILAO.join(', ')}) VALUES (${['?', ...CAMPOS_LEILAO.map(() => '?')].join(', ')})`,
      )
      .run(imovelId, ...CAMPOS_LEILAO.map((c) => lei[c] ?? null));
    this.db.prepare('DELETE FROM pracas WHERE imovel_id=?').run(imovelId);
    const praca = this.db.prepare(
      'INSERT OR REPLACE INTO pracas (imovel_id, numero, data, valor) VALUES (?,?,?,?)',
    );
    for (const p of lei.pracas) praca.run(imovelId, p.numero, p.data, p.valor);
    this.db
      .prepare('DELETE FROM documentos_fonte WHERE imovel_id=?')
      .run(imovelId);
    const doc = this.db.prepare(
      'INSERT OR IGNORE INTO documentos_fonte (imovel_id, tipo, url, rotulo) VALUES (?,?,?,?)',
    );
    for (const d of lei.documentos) doc.run(imovelId, d.tipo, d.url, d.rotulo);
  }

  gravarAvulso(
    imovel: CapturedProperty,
    origem: string,
    agora: string,
  ): number {
    return this.emTransacao(() => {
      this.gravar(imovel.fonte, imovel.uf, origem, [imovel], 0, {
        agora,
        marcarSaidos: false,
      });
      const r = this.db
        .prepare('SELECT id FROM imoveis WHERE fonte=? AND id_fonte=?')
        .get(imovel.fonte, imovel.id_fonte) as { id: number };
      return r.id;
    });
  }

  ligarEditaisDeLeiloeiros(): number {
    const pares = this.db
      .prepare(
        `SELECT DISTINCT c.id AS caixa_id, e.url, e.rotulo
           FROM documentos_fonte m
           JOIN imoveis l ON l.id = m.imovel_id AND l.fonte <> 'caixa'
           JOIN documentos_fonte e ON e.imovel_id = l.id AND e.tipo = 'edital'
           JOIN imoveis c ON c.fonte = 'caixa'
            AND c.id_fonte = substr(m.url, length(rtrim(m.url, '0123456789.pdf')) + 1, 13)
          WHERE m.url LIKE 'https://venda-imoveis.caixa.gov.br/editais/matricula/%'
            AND NOT EXISTS (SELECT 1 FROM documentos_fonte x WHERE x.imovel_id = c.id AND x.url = e.url)`,
      )
      .all() as { caixa_id: number; url: string; rotulo: string | null }[];
    const ins = this.db.prepare(
      "INSERT OR IGNORE INTO documentos_fonte (imovel_id, tipo, url, rotulo) VALUES (?, 'edital', ?, ?)",
    );
    this.emTransacao(() => {
      for (const p of pares)
        ins.run(
          p.caixa_id,
          p.url,
          `Edital do leiloeiro (${p.rotulo || 'edital'})`,
        );
    });
    return pares.length;
  }

  idsDaFonte(fonte: string): number[] {
    return (
      this.db.prepare('SELECT id FROM imoveis WHERE fonte=?').all(fonte) as {
        id: number;
      }[]
    ).map((r) => r.id);
  }

  textosParaPagamento(imovelId: number): PaymentTexts {
    const im = this.db
      .prepare('SELECT fonte, descricao, link FROM imoveis WHERE id=?')
      .get(imovelId) as
      | { fonte: string; descricao: string | null; link: string | null }
      | undefined;
    const pag = this.db
      .prepare(
        'SELECT url, formas FROM paginas_caixa WHERE imovel_id=? AND formas IS NOT NULL',
      )
      .get(imovelId) as { url: string; formas: string | null } | undefined;
    const editais =
      !im || im.fonte === 'caixa'
        ? []
        : (this.db
            .prepare(
              `SELECT p.anexo_id, p.pagina, p.texto FROM anexo_paginas p JOIN anexos a ON a.id = p.anexo_id
                WHERE a.imovel_id=? AND a.tipo='edital' AND a.nome_original NOT LIKE '%(Caixa)%'
                ORDER BY p.anexo_id, p.pagina`,
            )
            .all(imovelId) as {
            anexo_id: number;
            pagina: number;
            texto: string;
          }[]);
    return {
      fonte: im?.fonte ?? null,
      anuncio: im?.descricao ?? '',
      link: im?.link ?? null,
      pagina: pag
        ? { url: pag.url, formas: JSON.parse(pag.formas || '[]') as string[] }
        : null,
      editais,
    };
  }

  gravarCondicoes(
    imovelId: number,
    evidencias: PaymentEvidenceRow[],
    resumo: PaymentSummaryRow,
    quando: string,
  ): void {
    this.db
      .prepare('DELETE FROM condicoes_pagamento WHERE imovel_id=?')
      .run(imovelId);
    const ins = this.db.prepare(
      'INSERT INTO condicoes_pagamento (imovel_id, condicao, valor, trecho, origem, referencia, geral, quando) VALUES (?,?,?,?,?,?,?,?)',
    );
    for (const e of evidencias) {
      ins.run(
        imovelId,
        e.condicao,
        e.valor,
        e.trecho,
        e.origem,
        e.referencia ?? null,
        e.geral ? 1 : 0,
        quando,
      );
    }
    this.db
      .prepare(
        `INSERT OR REPLACE INTO pagamento_imovel (imovel_id, financiamento, fgts, parcelamento, a_vista, somente_a_vista, quando)
         VALUES (?,?,?,?,?,?,?)`,
      )
      .run(
        imovelId,
        resumo.financiamento,
        resumo.fgts,
        resumo.parcelamento,
        resumo.a_vista,
        resumo.somente_a_vista ? 1 : 0,
        quando,
      );
  }

  registrosIdentidade(): IdentityRow[] {
    return this.db
      .prepare(
        `SELECT i.id, i.fonte, i.cidade, i.area_privativa, i.area_total, i.area_terreno, i.chave_endereco,
                COALESCE(l.matricula, '') AS matricula, COALESCE(l.cartorio, '') AS cartorio
           FROM imoveis i LEFT JOIN leiloes l ON l.imovel_id = i.id WHERE i.situacao = 'ativo'`,
      )
      .all() as IdentityRow[];
  }

  gravarGrupos(
    grupos: Map<number, { grupo: number; motivo: string }>,
    quando: string,
  ): void {
    this.emTransacao(() => {
      this.db.prepare('DELETE FROM grupos_imovel').run();
      const ins = this.db.prepare(
        'INSERT INTO grupos_imovel (imovel_id, grupo, motivo, quando) VALUES (?,?,?,?)',
      );
      for (const [id, g] of grupos) ins.run(id, g.grupo, g.motivo, quando);
    });
  }

  contarAtivosPorFonte(): Map<string, number> {
    const linhas = this.db
      .prepare(
        "SELECT fonte, COUNT(*) AS n FROM imoveis WHERE situacao='ativo' GROUP BY fonte",
      )
      .all() as { fonte: string; n: number }[];
    return new Map(linhas.map((r) => [r.fonte, r.n]));
  }

  contarUnicos(): UniqueCount {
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
      anuncios: ativos,
      unicos: ativos - repetidos,
      grupos_por_motivo: porMotivo,
    };
  }
}
