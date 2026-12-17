/**
 * Triagem de um imóvel: mudar de estágio e desfazer. Nada é apagado: cada mudança é uma linha
 * nova em `triagens`, e a etapa atual fica na coluna `imoveis.estagio` (a única que este módulo
 * grava na tabela da coleta). Quem precisa saber que um imóvel foi para "Para analisar" pede
 * ao imóvel, não lê esta tabela.
 */
import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import type Database from 'better-sqlite3';
import type { ScreenPropertyResponse, Stage } from '@auction/shared';
import { CLOCK, isoLocal, type Clock } from '../common/clock.js';
import { DatabaseService } from '../database/database.service.js';
import { PropertiesService } from './properties.service.js';

@Injectable()
export class ScreeningService {
  private readonly db: Database.Database;

  constructor(
    database: DatabaseService,
    private readonly imoveis: PropertiesService,
    @Inject(CLOCK) private readonly relogio: Clock,
  ) {
    this.db = database.db;
  }

  /** Muda o estágio e registra a mudança (nada é apagado). */
  triar(id: number, para: Stage, nota?: string | null): ScreenPropertyResponse {
    const atual = this.imoveis.item(id);
    if (para === atual.estagio)
      throw new BadRequestException(`o imóvel já está em '${para}'`);
    const texto = nota?.trim() || null;
    return this.registrar(id, atual.estagio, para, texto);
  }

  /** Volta ao estágio anterior à última triagem, com uma linha nova. */
  desfazer(id: number): ScreenPropertyResponse {
    const atual = this.imoveis.item(id);
    const ultima = this.db
      .prepare(
        'SELECT id, de, para FROM triagens WHERE imovel_id=? ORDER BY id DESC LIMIT 1',
      )
      .get(id) as { id: number; de: Stage; para: Stage } | undefined;
    if (!ultima) throw new BadRequestException('não há triagem para desfazer');
    if (ultima.para !== atual.estagio) {
      throw new BadRequestException(
        'o estágio mudou desde a última triagem; recarregue a lista',
      );
    }
    return this.registrar(id, atual.estagio, ultima.de, null);
  }

  private registrar(
    id: number,
    de: Stage,
    para: Stage,
    nota: string | null,
  ): ScreenPropertyResponse {
    const quando = isoLocal(this.relogio.now());
    const triagemId = this.db.transaction(() => {
      const r = this.db
        .prepare(
          'INSERT INTO triagens (imovel_id, de, para, nota, quando) VALUES (?,?,?,?,?)',
        )
        .run(id, de, para, nota, quando);
      this.db.prepare('UPDATE imoveis SET estagio=? WHERE id=?').run(para, id);
      return Number(r.lastInsertRowid);
    })();
    return {
      id,
      estagio: para,
      triagem: { id: triagemId, de, para, nota, quando },
    };
  }
}
