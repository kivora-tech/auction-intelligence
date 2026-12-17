/**
 * Adaptador da porta CaixaPageRepository em SQLite: `leituras_caixa` (uma linha por leitura,
 * nada é apagado) e `paginas_caixa` (a cópia das formas de pagamento que a coleta usa para
 * financiamento e FGTS).
 */
import { Injectable } from '@nestjs/common';
import type Database from 'better-sqlite3';
import type { CaixaPageReading } from '@auction/shared';
import { DatabaseService } from '../../../database/database.service.js';
import type {
  CaixaPageRepository,
  NewCaixaPageReading,
} from '../../application/ports/caixa-page.port.js';

interface Linha {
  id: number;
  imovel_id: number;
  url: string;
  quando: string;
  erro: string | null;
  situacao_site: string | null;
  ocupacao: CaixaPageReading['ocupacao'];
  ocupacao_trecho: string | null;
  datas: string | null;
  valor_avaliacao: number | null;
  valores: string | null;
  modalidade: string | null;
  edital: string | null;
  formas: string | null;
  despesas: string | null;
  usuario: string | null;
}

const lista = <T>(json: string | null): T[] =>
  json ? (JSON.parse(json) as T[]) : [];

const paraLeitura = (r: Linha): CaixaPageReading => ({
  ...r,
  datas: lista(r.datas),
  valores: lista(r.valores),
  formas: lista(r.formas),
  despesas: lista(r.despesas),
});

@Injectable()
export class SqliteCaixaPageRepository implements CaixaPageRepository {
  private readonly db: Database.Database;

  constructor(database: DatabaseService) {
    this.db = database.db;
  }

  imovel(id: number): { fonte: string; id_fonte: string } | null {
    return (
      (this.db
        .prepare('SELECT fonte, id_fonte FROM imoveis WHERE id = ?')
        .get(id) as { fonte: string; id_fonte: string } | undefined) ?? null
    );
  }

  ultima(id: number): CaixaPageReading | null {
    const r = this.db
      .prepare(
        'SELECT * FROM leituras_caixa WHERE imovel_id = ? ORDER BY id DESC LIMIT 1',
      )
      .get(id) as Linha | undefined;
    return r ? paraLeitura(r) : null;
  }

  ultimaBoa(id: number): CaixaPageReading | null {
    const r = this.db
      .prepare(
        'SELECT * FROM leituras_caixa WHERE imovel_id = ? AND erro IS NULL ORDER BY id DESC LIMIT 1',
      )
      .get(id) as Linha | undefined;
    return r ? paraLeitura(r) : null;
  }

  lidasNoDia(dia: string): number {
    return (
      this.db
        .prepare(
          'SELECT COUNT(*) AS n FROM leituras_caixa WHERE substr(quando, 1, 10) = ?',
        )
        .get(dia) as { n: number }
    ).n;
  }

  gravar({
    imovelId,
    url,
    quando,
    lida,
    erro,
    usuario,
  }: NewCaixaPageReading): void {
    this.db
      .prepare(
        `INSERT INTO leituras_caixa (imovel_id, url, quando, situacao_site, ocupacao, ocupacao_trecho,
           datas, valor_avaliacao, valores, modalidade, edital, formas, despesas, erro, usuario)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        imovelId,
        url,
        quando,
        lida?.situacao_site || null,
        lida?.ocupacao ?? null,
        lida?.ocupacao_trecho ?? null,
        lida ? JSON.stringify(lida.datas) : null,
        lida?.valor_avaliacao ?? null,
        lida ? JSON.stringify(lida.valores) : null,
        lida?.modalidade ?? null,
        lida?.edital ?? null,
        lida ? JSON.stringify(lida.formas) : null,
        lida ? JSON.stringify(lida.despesas) : null,
        erro,
        usuario,
      );
    // a cópia que alimenta financiamento e FGTS (mesmo formato do Python); leitura com erro
    // não apaga a cópia boa anterior
    if (lida) {
      this.db
        .prepare(
          `INSERT INTO paginas_caixa (imovel_id, url, quando, situacao_site, formas, despesas, erro)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(imovel_id) DO UPDATE SET url = excluded.url, quando = excluded.quando,
             situacao_site = excluded.situacao_site, formas = excluded.formas,
             despesas = excluded.despesas, erro = excluded.erro`,
        )
        .run(
          imovelId,
          url,
          quando,
          lida.situacao_site || null,
          JSON.stringify(lida.formas),
          JSON.stringify(lida.despesas),
          erro,
        );
    }
  }
}
