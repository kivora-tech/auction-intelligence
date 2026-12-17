import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Database from 'better-sqlite3';
import { existsSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';

/** Pasta do projeto (vale para src/ e para dist/). */
export const PASTA_API = resolve(import.meta.dirname, '..', '..');
const CAMINHO_PADRAO = 'banco/auction.db';

/** Caminho do banco a partir do DB_PATH (relativo à pasta do projeto ou absoluto). */
function caminhoDoBanco(informado?: string): string {
  const valor = informado || CAMINHO_PADRAO;
  return isAbsolute(valor) ? valor : resolve(PASTA_API, valor);
}

/**
 * Conexão única com o banco SQLite.
 *
 * A estrutura vem inteira de banco/estrutura.sql, criada por `npm run banco:preparar`.
 * A API só abre.
 */
@Injectable()
export class DatabaseService implements OnModuleDestroy {
  private readonly logger = new Logger(DatabaseService.name);
  readonly db: Database.Database;
  readonly caminho: string;

  constructor(config: ConfigService) {
    this.caminho = caminhoDoBanco(config.get<string>('DB_PATH'));

    if (!existsSync(this.caminho)) {
      throw new Error(
        `Banco não encontrado em ${this.caminho}. Rode "npm run banco:preparar" (base vazia) ` +
          `ou confira a variável DB_PATH (padrão ${CAMINHO_PADRAO}).`,
      );
    }

    // fileMustExist: nunca cria um banco vazio por engano.
    this.db = new Database(this.caminho, {
      fileMustExist: true,
      timeout: 10_000,
    });
    // O SQLite só confere as chaves estrangeiras com isto ligado.
    this.db.pragma('foreign_keys = ON');
    // Leituras da tela não esperam a gravação de uma coleta longa.
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('synchronous = NORMAL');
    this.logger.log(`Banco aberto: ${this.caminho}`);
  }

  /** Roda `fn` dentro de uma transação: se der erro, nada é gravado. */
  transaction<T>(fn: () => T): T {
    return this.db.transaction(fn)();
  }

  onModuleDestroy() {
    if (this.db.open) this.db.close();
  }
}
