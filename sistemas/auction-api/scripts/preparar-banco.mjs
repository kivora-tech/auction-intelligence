/**
 * Cria uma base vazia a partir de banco/estrutura.sql.
 *   npm run banco:preparar                 → banco/auction.db (ou o DB_PATH do .env)
 *   npm run banco:preparar -- outro.db
 * Nunca substitui uma base existente.
 */
import Database from 'better-sqlite3';
import { existsSync, readFileSync } from 'node:fs';
import { caminhoDestino, PASTA_API } from './comum.mjs';
import { join } from 'node:path';

const destino = caminhoDestino(process.argv[2]);
if (existsSync(destino)) {
  console.error(`Já existe uma base em ${destino}. Nada foi feito.`);
  process.exit(1);
}
const db = new Database(destino);
db.exec(readFileSync(join(PASTA_API, 'banco', 'estrutura.sql'), 'utf8'));
db.close();
console.log(
  `Base vazia criada em ${destino}.\nAgora crie o dono (o primeiro login): npm run build && npm run equipe -- criar-dono`,
);
