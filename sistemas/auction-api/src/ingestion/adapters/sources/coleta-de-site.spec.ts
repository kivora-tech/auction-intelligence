/**
 * Roteiro comum das fontes que leem sites: listas sempre do site, lotes com a cópia local,
 * limite, avisos, coleta incompleta, andamento e a regra "nenhum lote aproveitado".
 */
import type {
  FetchOptions,
  WebFetcher,
} from '../../application/ports/web-fetcher.port.js';
import type { CapturedProperty } from '../../domain/captured-property.js';
import { SourceError } from '../../domain/errors.js';
import {
  coletarSite,
  type Listas,
  type SiteParaColetar,
} from './coleta-de-site.js';

class WebFalso implements WebFetcher {
  readonly pedidos: string[] = [];
  readonly semCache: string[] = [];
  constructor(private readonly paginas: Record<string, string>) {}

  async baixar(url: string, opcoes?: FetchOptions): Promise<Buffer> {
    this.pedidos.push(url);
    if (opcoes?.usarCache === false) this.semCache.push(url);
    if (Object.hasOwn(this.paginas, url))
      return Buffer.from(this.paginas[url], 'utf8');
    throw new SourceError(`o site respondeu 404 para ${url}`);
  }
}

/** Página de lote falsa: "uf|id" ou "veiculo". */
function lerLote(html: string, url: string): CapturedProperty | null {
  if (html === 'veiculo') return null;
  if (html === 'quebrado') throw new SourceError('formato inesperado');
  const [uf, id] = html.split('|');
  return { uf, id_fonte: id, url } as unknown as CapturedProperty;
}

/** Site com uma lista de 3 lotes (um de SP, um do RJ, um veículo). */
function siteSimples(extra: Partial<SiteParaColetar> = {}): {
  web: WebFalso;
  site: SiteParaColetar;
} {
  const web = new WebFalso({
    'https://x/lista': 'https://x/1 https://x/2 https://x/3',
    'https://x/1': 'SP|1',
    'https://x/2': 'RJ|2',
    'https://x/3': 'veiculo',
  });
  const site: SiteParaColetar = {
    de: 'do X',
    acharLotes: async (listas) =>
      (await listas.baixar('https://x/lista')).split(' '),
    lerLote,
    manter: (im) => im.uf === 'SP',
    ...extra,
  };
  return { web, site };
}

describe('coletarSite: as duas fases', () => {
  it('lista sempre do site; lote com a cópia local', async () => {
    const { web, site } = siteSimples();
    const c = await coletarSite(web, site, {});
    expect(web.semCache).toEqual(['https://x/lista']);
    expect(web.pedidos).toEqual([
      'https://x/lista',
      'https://x/1',
      'https://x/2',
      'https://x/3',
    ]);
    expect(c.imoveis.map((im) => im.id_fonte)).toEqual(['1']);
    expect(c.fora).toBe(1); // RJ
    expect(c.avisos).toEqual([]); // o veículo é descartado sem aviso
    expect(c.completa).toBe(true);
  });

  it('limite corta os lotes e a coleta nunca é completa', async () => {
    const { web, site } = siteSimples();
    const c = await coletarSite(web, site, { limite: 1 });
    expect(web.pedidos).toEqual(['https://x/lista', 'https://x/1']);
    expect(c.completa).toBe(false);
  });

  it('lote não lido vira aviso e deixa a coleta incompleta', async () => {
    const { web, site } = siteSimples({
      acharLotes: async () => ['https://x/1', 'https://x/nao-existe'],
    });
    const c = await coletarSite(web, site, {});
    expect(c.imoveis).toHaveLength(1);
    expect(c.avisos).toEqual([
      'https://x/nao-existe: o site respondeu 404 para https://x/nao-existe',
    ]);
    expect(c.completa).toBe(false);
  });

  it('andamento e progresso: a cada 25 lotes no registro, a cada lote na barra', async () => {
    const paginas: Record<string, string> = {};
    const urls = Array.from({ length: 51 }, (_, i) => `https://x/${i}`);
    for (const u of urls) paginas[u] = `SP|${u}`;
    const relatos: string[] = [];
    const progresso: number[] = [];
    await coletarSite(
      new WebFalso(paginas),
      { de: 'do X', acharLotes: async () => urls, lerLote },
      {
        relatar: (m) => relatos.push(m),
        progresso: (lidos) => progresso.push(lidos),
      },
    );
    expect(relatos).toEqual(['  25/51 lotes lidos', '  50/51 lotes lidos']);
    expect(progresso).toHaveLength(51);
  });
});

describe('coletarSite: nenhum lote aproveitado', () => {
  it('havia lotes e nenhum foi lido: erro com o nome do site', async () => {
    const { web, site } = siteSimples({
      acharLotes: async () => ['https://x/a', 'https://x/b'],
    });
    await expect(coletarSite(web, site, {})).rejects.toThrow(
      'nenhum lote do X pôde ser lido (o formato do site mudou?)',
    );
  });

  it('todos de fora do recorte também é erro (o filtro pode ter quebrado)', async () => {
    const { web, site } = siteSimples({
      acharLotes: async () => ['https://x/2'],
    });
    await expect(coletarSite(web, site, {})).rejects.toThrow(SourceError);
  });

  it('se algum era só "não é imóvel", não é erro: o site foi lido', async () => {
    const { web, site } = siteSimples({
      acharLotes: async () => ['https://x/3'],
    });
    const c = await coletarSite(web, site, {});
    expect(c.imoveis).toEqual([]);
    expect(c.completa).toBe(true);
  });

  it('lista vazia não é erro', async () => {
    const { web, site } = siteSimples({ acharLotes: async () => [] });
    const c = await coletarSite(web, site, {});
    expect(c.imoveis).toEqual([]);
    expect(c.completa).toBe(true);
  });
});

describe('coletarSite: listas', () => {
  /** Lista paginada: cada página traz os números dela; a 3 repete a 2. */
  const paginas = {
    'https://x/p?n=1': '1 2',
    'https://x/p?n=2': '3 4',
    'https://x/p?n=3': '3 4',
  };
  const paginacao = (nome = 'lista X') => ({
    nome,
    endereco: (n: number) => `https://x/p?n=${n}`,
    ler: (html: string) => ({ itens: html.split(' ') }),
    chave: (i: string) => i,
    maximo: 10,
  });
  async function comListas<T>(
    web: WebFalso,
    usar: (listas: Listas) => Promise<T>,
  ): Promise<{ valor: T; avisos: string[]; completa: boolean }> {
    let valor!: T;
    const c = await coletarSite(
      web,
      {
        de: 'do X',
        acharLotes: async (listas) => {
          valor = await usar(listas);
          return [];
        },
        lerLote,
      },
      {},
    );
    return { valor, avisos: c.avisos, completa: c.completa };
  }

  it('paginar para quando a página não traz nada novo', async () => {
    const web = new WebFalso(paginas);
    const r = await comListas(web, (l) => l.paginar(paginacao()));
    expect(r.valor).toEqual(['1', '2', '3', '4']);
    expect(web.pedidos).toHaveLength(3);
    expect(r.completa).toBe(true);
  });

  it('paginar para quando o site diz que não há próxima', async () => {
    const web = new WebFalso(paginas);
    const r = await comListas(web, (l) =>
      l.paginar({
        ...paginacao(),
        ler: (html) => ({ itens: html.split(' '), temProxima: false }),
      }),
    );
    expect(r.valor).toEqual(['1', '2']);
    expect(web.pedidos).toHaveLength(1);
  });

  it('itens já vistos em outra lista não se repetem', async () => {
    const web = new WebFalso(paginas);
    const r = await comListas(web, async (l) => {
      const vistos = new Set(['2', '3']);
      return l.paginar(paginacao(), vistos);
    });
    expect(r.valor).toEqual(['1', '4']);
  });

  it('teto de páginas vira aviso e deixa a coleta incompleta', async () => {
    const web = new WebFalso(paginas);
    const r = await comListas(web, (l) =>
      l.paginar({ ...paginacao(), maximo: 1 }),
    );
    expect(r.valor).toEqual(['1', '2']);
    expect(r.avisos).toEqual(['lista X: parou no limite de 1 páginas']);
    expect(r.completa).toBe(false);
  });

  it('404 na página 1 de uma lista que pode estar vazia é normal', async () => {
    const r = await comListas(new WebFalso({}), (l) =>
      l.paginar({ ...paginacao(), vaziaSe404: true }),
    );
    expect(r.valor).toEqual([]);
    expect(r.avisos).toEqual([]);
    expect(r.completa).toBe(true);
  });

  it('erro numa página vira aviso com o nome da lista e a página', async () => {
    const web = new WebFalso({ 'https://x/p?n=1': '1 2' });
    const r = await comListas(web, (l) =>
      l.paginar({ ...paginacao(), vaziaSe404: true }),
    );
    expect(r.valor).toEqual(['1', '2']);
    expect(r.avisos).toEqual([
      'lista X página 2: o site respondeu 404 para https://x/p?n=2',
    ]);
    expect(r.completa).toBe(false);
  });

  it('abrir: lista que falha vira aviso e volta vazia, sem derrubar a coleta', async () => {
    const r = await comListas(new WebFalso({}), (l) =>
      l.abrir('https://x/leilao', (html) => html.length),
    );
    expect(r.valor).toBeNull();
    expect(r.avisos).toEqual([
      'https://x/leilao: o site respondeu 404 para https://x/leilao',
    ]);
    expect(r.completa).toBe(false);
  });

  it('baixar: falha na página de entrada derruba a coleta', async () => {
    await expect(
      comListas(new WebFalso({}), (l) => l.baixar('https://x/')),
    ).rejects.toThrow('respondeu 404');
  });
});

describe('coletarSite: parada', () => {
  it('pedido de parada sobe e nada mais é pedido', async () => {
    const { web, site } = siteSimples();
    const controle = new AbortController();
    controle.abort(new Error('parou'));
    await expect(
      coletarSite(web, site, { sinal: controle.signal }),
    ).rejects.toThrow('parou');
    expect(web.pedidos).toEqual([]);
  });

  it('erro que não é de fonte (defeito no código) não vira aviso', async () => {
    const { web, site } = siteSimples({
      lerLote: () => {
        throw new TypeError('defeito');
      },
    });
    await expect(coletarSite(web, site, {})).rejects.toThrow(TypeError);
  });
});
