import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';

export const PASTA_API = resolve(import.meta.dirname, '..');

/** DB_PATH do .env (ou o argumento), relativo à pasta do projeto. Padrão: banco/auction.db. */
export function caminhoDestino(informado) {
  let valor = informado;
  const env = join(PASTA_API, '.env');
  if (!valor && existsSync(env)) {
    const linha = readFileSync(env, 'utf8')
      .split('\n')
      .find((l) => /^DB_PATH=/.test(l.trim()));
    valor = linha?.split('=')[1]?.trim();
  }
  valor ||= 'banco/auction.db';
  return isAbsolute(valor) ? valor : resolve(PASTA_API, valor);
}
