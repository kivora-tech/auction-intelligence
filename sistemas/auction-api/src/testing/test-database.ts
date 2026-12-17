/**
 * Banco em memória com a estrutura real (banco/estrutura.sql), para os testes.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import {
  PASTA_API,
  type DatabaseService,
} from '../database/database.service.js';

export function bancoDeTeste(): DatabaseService {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  db.exec(readFileSync(join(PASTA_API, 'banco', 'estrutura.sql'), 'utf8'));
  return { db, caminho: ':memory:' } as unknown as DatabaseService;
}
