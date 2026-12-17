import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SourceError } from '../../domain/errors.js';
import { PoliteWebClient } from './polite-web-client.js';

/** fetch que nunca responde e ignora o cancelamento (o caso que prendeu uma coleta). */
const fetchSurdo = (() =>
  new Promise<Response>(() => undefined)) as unknown as typeof fetch;

const robotsLivre = (async (url: string) =>
  url.endsWith('/robots.txt')
    ? new Response('User-agent: *\nAllow: /')
    : new Response('ok')) as unknown as typeof fetch;

describe('cliente web educado', () => {
  it('desiste no tempo-limite mesmo se o fetch ignorar o cancelamento', async () => {
    let n = 0;
    const buscar = ((url: string, init?: RequestInit) =>
      n++ === 0
        ? robotsLivre(url, init)
        : fetchSurdo(url, init)) as typeof fetch;
    const web = new PoliteWebClient({ buscar, timeoutMs: 50, intervalo: 0 });
    const inicio = Date.now();
    await expect(web.baixar('https://exemplo.com.br/lote/1')).rejects.toThrow(
      new SourceError(
        'não foi possível acessar https://exemplo.com.br/lote/1 (tempo esgotado)',
      ),
    );
    expect(Date.now() - inicio).toBeLessThan(2000);
  });

  it('pedido de parada também solta a espera', async () => {
    let n = 0;
    const buscar = ((url: string, init?: RequestInit) =>
      n++ === 0
        ? robotsLivre(url, init)
        : fetchSurdo(url, init)) as typeof fetch;
    const web = new PoliteWebClient({
      buscar,
      timeoutMs: 60_000,
      intervalo: 0,
    });
    const controle = new AbortController();
    const pedido = web.baixar('https://exemplo.com.br/lote/2', {
      sinal: controle.signal,
    });
    setTimeout(() => controle.abort(new Error('parada pedida')), 20);
    await expect(pedido).rejects.toThrow('parada pedida');
  });

  it('sem cópia local pedida: não grava a resposta no cache', async () => {
    const pasta = mkdtempSync(join(tmpdir(), 'cache-'));
    const web = new PoliteWebClient({
      buscar: robotsLivre,
      intervalo: 0,
      pastaCache: pasta,
    });
    await web.baixar('https://exemplo.com.br/lista.csv', {
      usarCache: false,
      respeitarRobots: false,
    });
    expect(existsSync(join(pasta, 'exemplo.com.br'))).toBe(false);
    await web.baixar('https://exemplo.com.br/lote/3');
    expect(existsSync(join(pasta, 'exemplo.com.br'))).toBe(true);
    rmSync(pasta, { recursive: true, force: true });
  });
});
