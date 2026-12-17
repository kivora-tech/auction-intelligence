/**
 * Ajustes do consultor: a marca que vai na ficha do cliente e o honorário padrão.
 * Guardados em `ajustes` (chave/valor).
 */
import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import type Database from 'better-sqlite3';
import type { AppSettings, UpdateSettingsRequest } from '@auction/shared';
import { DatabaseService } from '../database/database.service.js';
import { CLOCK, isoLocal, type Clock } from '../common/clock.js';

const HONORARIO_PADRAO = 10;

@Injectable()
export class SettingsService {
  private readonly db: Database.Database;

  constructor(
    database: DatabaseService,
    @Inject(CLOCK) private readonly relogio: Clock,
  ) {
    this.db = database.db;
  }

  ler(): AppSettings {
    const valores = new Map(
      (
        this.db.prepare('SELECT chave, valor FROM ajustes').all() as {
          chave: string;
          valor: string | null;
        }[]
      ).map((r) => [r.chave, r.valor]),
    );
    const pct = Number(valores.get('honorario_pct_padrao'));
    return {
      marca_nome: valores.get('marca_nome')?.trim() || null,
      marca_contato: valores.get('marca_contato')?.trim() || null,
      honorario_pct_padrao: Number.isFinite(pct) ? pct : HONORARIO_PADRAO,
    };
  }

  atualizar(dados: UpdateSettingsRequest): AppSettings {
    const quando = isoLocal(this.relogio.now());
    const gravar = this.db.prepare(
      `INSERT INTO ajustes (chave, valor, atualizado_em) VALUES (?, ?, ?)
       ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, atualizado_em = excluded.atualizado_em`,
    );
    this.db.transaction(() => {
      if (dados.marca_nome !== undefined)
        gravar.run('marca_nome', dados.marca_nome?.trim() || null, quando);
      if (dados.marca_contato !== undefined)
        gravar.run(
          'marca_contato',
          dados.marca_contato?.trim() || null,
          quando,
        );
      if (dados.honorario_pct_padrao !== undefined) {
        const v = dados.honorario_pct_padrao;
        if (v === null || !(v >= 0 && v <= 100))
          throw new BadRequestException('honorario_pct_padrao: use de 0 a 100');
        gravar.run('honorario_pct_padrao', String(v), quando);
      }
    })();
    return this.ler();
  }
}
