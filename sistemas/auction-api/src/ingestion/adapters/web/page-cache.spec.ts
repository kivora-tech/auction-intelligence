import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach } from 'vitest';
import { extensao, INDICE, PageCache } from './page-cache.js';

const HORA = 3600_000;
const pastas: string[] = [];
afterEach(() => {
  for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true });
});

function montar() {
  const pasta = mkdtempSync(join(tmpdir(), 'cache-'));
  pastas.push(pasta);
  let agora = new Date(2026, 11, 13, 6, 0, 0).getTime();
  const cache = new PageCache(pasta, {
    validadeMs: 20 * HORA,
    limpezaMs: 48 * HORA,
    agora: () => agora,
  });
  /** Envelhece um arquivo (a validade e a limpeza olham a data de gravação). */
  const envelhecer = (arquivo: string, horas: number) => {
    const t = (agora - horas * HORA) / 1000;
    utimesSync(arquivo, t, t);
  };
  return {
    pasta,
    cache,
    envelhecer,
    avancar: (horas: number) => (agora += horas * HORA),
    arquivos: (site: string) =>
      readdirSync(join(pasta, site), { recursive: true, withFileTypes: true })
        .filter((d) => d.isFile())
        .map((d) => join(d.parentPath, d.name)),
  };
}

describe('cópia local das páginas', () => {
  it('extensão pelo tipo da resposta ou pelo começo do conteúdo', () => {
    const b = (t: string) => Buffer.from(t, 'latin1');
    expect(extensao('text/html; charset=utf-8', b('x'))).toBe('html');
    expect(extensao('application/pdf', b('x'))).toBe('pdf');
    expect(extensao('text/csv', b('x'))).toBe('csv');
    expect(extensao(null, b('%PDF-1.7 ...'))).toBe('pdf');
    expect(extensao(null, b('  <!doctype html>'))).toBe('html');
    expect(extensao('application/octet-stream', b('{"a":1}'))).toBe('json');
    expect(extensao(null, b('\x00\x01'))).toBe('bin');
  });

  it('grava com extensão, anota no índice do site e lê de volta enquanto vale', () => {
    const t = montar();
    const url = 'https://www.exemplo.invalid/lote/1?x=2';
    t.cache.gravar(url, Buffer.from('<html>lote 1</html>'), 'text/html');
    const [arquivo] = t
      .arquivos('www.exemplo.invalid')
      .filter((f) => !f.endsWith(INDICE));
    expect(arquivo).toMatch(/\/[0-9a-f]{2}\/[0-9a-f]{64}\.html$/);
    const indice = readFileSync(
      join(t.pasta, 'www.exemplo.invalid', INDICE),
      'utf8',
    ).split('\n');
    expect(indice[0]).toBe('baixado_em\tarquivo\tendereco');
    expect(indice[1]).toMatch(
      /^2026-12-13T06:00:00\t[0-9a-f]{2}\/[0-9a-f]{64}\.html\thttps:\/\/www\.exemplo\.invalid\/lote\/1\?x=2$/,
    );
    expect(t.cache.ler(url)?.toString()).toBe('<html>lote 1</html>');
    // vencida (mais de 20 h): baixa de novo
    t.envelhecer(arquivo, 21);
    expect(t.cache.ler(url)).toBeNull();
    // a nova cópia troca a anterior, mesmo com outra extensão
    t.cache.gravar(url, Buffer.from('%PDF-1.4'), null);
    expect(
      t.arquivos('www.exemplo.invalid').filter((f) => !f.endsWith(INDICE)),
    ).toEqual([arquivo.replace(/\.html$/, '.pdf')]);
  });

  it('apaga cópias com mais de 48 h (também as do formato antigo) e o que sobrou no índice', () => {
    const t = montar();
    const velha = 'https://site.invalid/velha';
    const nova = 'https://site.invalid/nova';
    t.cache.gravar(velha, Buffer.from('<p>velha</p>'), 'text/html');
    t.cache.gravar(nova, Buffer.from('<p>nova</p>'), 'text/html');
    // cópia do formato antigo (sem extensão), num site que só tem ela
    const antiga = join(t.pasta, 'antigo.invalid', 'ab', 'ab'.repeat(32));
    mkdirSync(join(t.pasta, 'antigo.invalid', 'ab'), { recursive: true });
    writeFileSync(antiga, 'x');
    t.envelhecer(antiga, 49);
    for (const f of t.arquivos('site.invalid'))
      if (!f.endsWith(INDICE) && readFileSync(f, 'utf8').includes('velha'))
        t.envelhecer(f, 50);
    const r = t.cache.limpar();
    expect(r.arquivos).toBe(2);
    expect(t.cache.ler(velha)).toBeNull();
    expect(t.cache.ler(nova)?.toString()).toBe('<p>nova</p>');
    expect(existsSync(join(t.pasta, 'antigo.invalid'))).toBe(false);
    const indice = readFileSync(join(t.pasta, 'site.invalid', INDICE), 'utf8');
    expect(indice).toContain(nova);
    expect(indice).not.toContain(velha);
  });

  it('limpa sozinha na primeira gravação do processo e depois no máximo a cada 6 h', () => {
    const t = montar();
    const antiga = join(t.pasta, 'antigo.invalid', 'cd', 'cd'.repeat(32));
    mkdirSync(join(t.pasta, 'antigo.invalid', 'cd'), { recursive: true });
    writeFileSync(antiga, 'x');
    t.envelhecer(antiga, 72);
    t.cache.gravar('https://a.invalid/1', Buffer.from('<p>1</p>'), 'text/html');
    expect(existsSync(antiga)).toBe(false);
    // outra cópia velha logo depois: só a próxima limpeza (6 h depois) apaga
    mkdirSync(join(t.pasta, 'antigo.invalid', 'cd'), { recursive: true });
    writeFileSync(antiga, 'x');
    t.envelhecer(antiga, 72);
    t.cache.gravar('https://a.invalid/2', Buffer.from('<p>2</p>'), 'text/html');
    expect(existsSync(antiga)).toBe(true);
    t.avancar(7);
    t.cache.gravar('https://a.invalid/3', Buffer.from('<p>3</p>'), 'text/html');
    expect(existsSync(antiga)).toBe(false);
  });
});
