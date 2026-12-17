/** Fonte Soleon (plataforma usada por dezenas de leiloeiros), sem acessar a rede. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type {
  FetchOptions,
  WebFetcher,
} from '../../application/ports/web-fetcher.port.js';
import { isLinkImporter } from '../../application/ports/property-source.port.js';
import { SourceError } from '../../domain/errors.js';
import {
  SOLEON_SITES,
  SoleonSource,
  interpretarLote,
  itensDaPagina,
  leiloesDaPagina,
  podeTerImovel,
} from './soleon.source.js';

const AMOSTRAS = join(import.meta.dirname, '../../../../test/amostras');
const URL_GL = 'https://www.glleiloes.com.br/item/5126/detalhes';
const URL_BEST = 'https://www.bestleiloes.com.br/item/15412/detalhes';

function ler(nome: string): Buffer {
  return readFileSync(join(AMOSTRAS, nome));
}

function lerTexto(nome: string): string {
  return ler(nome).toString('utf8');
}

class WebFalso implements WebFetcher {
  readonly pedidos: string[] = [];
  /** Pedidos feitos sem cópia local (usarCache: false). */
  readonly semCache: string[] = [];
  constructor(private readonly paginas: Record<string, Buffer>) {}

  async baixar(url: string, opcoes?: FetchOptions): Promise<Buffer> {
    this.pedidos.push(url);
    if (opcoes?.usarCache === false) this.semCache.push(url);
    if (Object.hasOwn(this.paginas, url)) return this.paginas[url];
    throw new SourceError(`o site respondeu 404 para ${url}`);
  }
}

describe('Soleon: leitura do lote', () => {
  it('lote judicial com duas praças', () => {
    const im = interpretarLote(
      lerTexto('soleon_item_judicial_encerrado_gl.html'),
      URL_GL,
      'glleiloes.com.br',
    )!;
    expect([im.fonte, im.id_fonte, im.uf, im.cidade, im.tipo]).toEqual([
      'soleon',
      'glleiloes.com.br:5126',
      'SP',
      'TATUI',
      'casa',
    ]);
    expect([
      im.preco,
      im.valor_avaliacao,
      im.area_total,
      im.area_terreno,
    ]).toEqual([214303.16, 250000.0, 148.0, 180.0]);
    const lei = im.leilao!;
    expect([
      lei.tipo_venda,
      lei.comitente,
      lei.leiloeiro,
      lei.matricula,
      lei.comissao_pct,
      lei.incremento,
    ]).toEqual([
      'Judicial',
      'Tribunal de Justiça de São Paulo - TJSP',
      'Maurício Gomes Leiteiro',
      '37.672',
      5.0,
      2844.0,
    ]);
    expect(lei.pracas.map((p) => [p.numero, p.data, p.valor])).toEqual([
      [1, '2026-09-04T10:00', 285737.55],
      [2, '2026-09-25T10:00', 214303.16],
    ]);
    expect(lei.documentos.map((d) => d.tipo).sort()).toEqual([
      'edital',
      'laudo',
      'matricula',
    ]);
    expect(im.desconto_pct).toBe(14.28);
    expect(im.modalidade).toBe('Judicial');
  });

  it('lote de outro estado, com a área só no título', () => {
    const im = interpretarLote(
      lerTexto('soleon_item_aberto_best.html'),
      URL_BEST,
      'bestleiloes.com.br',
    )!;
    expect([im.uf, im.cidade, im.tipo, im.area_terreno]).toEqual([
      'SC',
      'BLUMENAU',
      'terreno',
      40750.0,
    ]);
    expect(im.desconto_pct).toBeNull(); // lance da 1ª praça acima da avaliação: sem "desconto negativo"
    expect(im.leilao!.comitente).toBe('Tribunal De Justiça de Santa Catarina');
    expect(im.bairro).toBe('Velha');
    expect(im.leilao!.lote).toBe('Lote 001');
  });

  it('data_fonte vem de hoje quando informado', () => {
    const im = interpretarLote(
      lerTexto('soleon_item_aberto_best.html'),
      URL_BEST,
      'bestleiloes.com.br',
      '11/12/2026',
    )!;
    expect(im.data_fonte).toBe('11/12/2026');
  });

  it('lote que não é imóvel', () => {
    const pagina = lerTexto('soleon_item_aberto_best.html')
      .replaceAll(
        'content="Lote 001 - Terreno',
        'content="Lote 001 - Veículo VW Gol 2015',
      )
      .replaceAll('<b>Matrícula:</b>', '<b>Placa:</b>');
    expect(interpretarLote(pagina, URL_BEST, 'bestleiloes.com.br')).toBeNull();
  });

  it('lote diverso sem cidade é ignorado', () => {
    const pagina = lerTexto('soleon_item_aberto_best.html')
      .replaceAll(
        'content="Lote 001 - Terreno - Bairro Velha - Blumenau/SC - 40.750,0m²',
        'content="Lote 001 - Lote Diverso',
      )
      .replaceAll('<b>Cidade:</b>', '<b>X:</b>')
      .replaceAll('<b>Matrícula:</b>', '<b>Y:</b>'); // como o lote 4050 real
    expect(interpretarLote(pagina, URL_BEST, 'bestleiloes.com.br')).toBeNull();
  });

  it('título genérico usa a descrição e o bairro', () => {
    const pagina = lerTexto('soleon_item_aberto_best.html').replaceAll(
      'content="Lote 001 - Terreno - Bairro Velha - Blumenau/SC - 40.750,0m²',
      'content="Lote 001 - Imóvel em Blumenau - Bairro Velha',
    );
    const im = interpretarLote(pagina, URL_BEST, 'bestleiloes.com.br')!;
    expect([im.tipo, im.bairro]).toEqual(['terreno', 'Velha']);
  });

  it('página de outra plataforma vira SourceError', () => {
    expect(() =>
      interpretarLote(
        lerTexto('megaleiloes_judicial_j129393.html'),
        URL_BEST,
        'bestleiloes.com.br',
      ),
    ).toThrow(SourceError);
  });

  it('cartões de leilão', () => {
    const c = leiloesDaPagina(lerTexto('soleon_leiloes_best.html'));
    expect(c).toHaveLength(40);
    const abertos = c.filter((x) => !x.encerrado && podeTerImovel(x));
    expect(abertos).toHaveLength(6);
    expect(abertos.some((x) => x.titulo.includes('Veículo'))).toBe(false);
  });

  it('itens da página de lotes, sem repetir', () => {
    const itens = itensDaPagina(lerTexto('soleon_lotes_best.html'));
    expect(itens).toContain(URL_BEST);
    expect(new Set(itens).size).toBe(itens.length);
  });

  it('aceita só links de lote de sites conhecidos', () => {
    const f = new SoleonSource(new WebFalso({}));
    expect(
      f.aceitaUrl(URL_GL) &&
        f.aceitaUrl('https://glleiloes.com.br/item/1/detalhes'),
    ).toBe(true);
    for (const url of [
      'https://www.glleiloes.com.br/leilao/1/lotes',
      'https://www.desconhecido.com.br/item/1/detalhes',
      'http://www.glleiloes.com.br/item/1/detalhes',
    ]) {
      expect(f.aceitaUrl(url), url).toBe(false);
    }
  });
});

describe('Soleon: coleta', () => {
  function site(semLote = false): { web: WebFalso; abertos: string[] } {
    const lista = ler('soleon_leiloes_best.html');
    const abertos = leiloesDaPagina(lista.toString('utf8'))
      .filter((x) => !x.encerrado && podeTerImovel(x))
      .map((x) => x.url);
    const web = new WebFalso({
      'https://www.bestleiloes.com.br/leiloes?page=1': lista,
      'https://www.bestleiloes.com.br/leiloes?page=2': lista, // site repete a lista: deve parar
      [`${abertos[0]}?page=1`]: ler('soleon_lotes_best.html'),
      [`${abertos[0]}?page=2`]: ler('soleon_lotes_best.html'),
      ...(semLote ? {} : { [URL_BEST]: ler('soleon_item_aberto_best.html') }),
    });
    return { web, abertos };
  }

  it('coleta de um site', async () => {
    const { web } = site();
    const mensagens: string[] = [];
    const c = await new SoleonSource(web, ['bestleiloes.com.br']).coletar(
      'bestleiloes.com.br',
      {
        relatar: (m) => mensagens.push(m),
      },
    );
    expect(c.imoveis.map((im) => im.id_fonte)).toEqual([
      'bestleiloes.com.br:15412',
    ]);
    expect(c.recorte).toBe('bestleiloes.com.br');
    expect(c.origem).toBe('https://www.bestleiloes.com.br/leiloes');
    expect(c.completa).toBe(false); // 5 leilões abertos não responderam (404 no falso)
    expect(c.avisos.filter((a) => a.includes('404'))).toHaveLength(5);
    expect(web.pedidos).not.toContain(
      'https://www.bestleiloes.com.br/leiloes?page=3',
    );
    expect(mensagens).toEqual([
      '  bestleiloes.com.br: 40 leilões, 6 abertos com possível imóvel',
    ]);
  });

  it('listas de leilões e de lotes sempre do site; páginas de lote podem vir da cópia local', async () => {
    const { web, abertos } = site();
    await new SoleonSource(web, ['bestleiloes.com.br']).coletar(
      'bestleiloes.com.br',
      {},
    );
    const lote = (u: string) => /\/item\/\d+\/detalhes/.test(u);
    expect(web.pedidos.filter(lote)).toContain(URL_BEST);
    expect(web.semCache).toContain(
      'https://www.bestleiloes.com.br/leiloes?page=1',
    );
    expect(web.semCache).toContain(`${abertos[0]}?page=1`);
    expect(web.semCache).toEqual(web.pedidos.filter((u) => !lote(u)));
  });

  it('havia lotes e nenhum pôde ser lido: erro, como nas outras fontes', async () => {
    const { web } = site(true); // o único lote do leilão responde 404
    await expect(
      new SoleonSource(web, ['bestleiloes.com.br']).coletar(
        'bestleiloes.com.br',
        {},
      ),
    ).rejects.toThrow(
      'nenhum lote de bestleiloes.com.br pôde ser lido (o formato do site mudou?)',
    );
  });

  it('pedido de parada interrompe antes do próximo pedido', async () => {
    const { web } = site();
    const controle = new AbortController();
    controle.abort(new Error('parou'));
    await expect(
      new SoleonSource(web, ['bestleiloes.com.br']).coletar(
        'bestleiloes.com.br',
        { sinal: controle.signal },
      ),
    ).rejects.toThrow('parou');
    expect(web.pedidos).toEqual([]);
  });

  it('importar por link', async () => {
    const web = new WebFalso({
      [URL_BEST]: ler('soleon_item_aberto_best.html'),
    });
    const f = new SoleonSource(web);
    expect(isLinkImporter(f)).toBe(true);
    expect(f.aceitaUrl(`${URL_BEST}?page=1`)).toBe(true);
    const im = await f.importarUrl(`${URL_BEST}?page=1`);
    expect([im.fonte, im.id_fonte]).toEqual([
      'soleon',
      'bestleiloes.com.br:15412',
    ]);
    expect(im.leilao!.pracas[1].valor).toBe(210000.0);
    expect(web.pedidos).toEqual([URL_BEST]);
    await expect(
      f.importarUrl('https://www.desconhecido.com.br/item/1/detalhes'),
    ).rejects.toThrow(SourceError);
  });

  it('lote hospedado em outro site do grupo', () => {
    const url = 'https://www.3torresleiloes.com.br/item/73187/detalhes';
    const im = interpretarLote(
      lerTexto('soleon_item_aberto_best.html'),
      url,
      'gabrieltorresleiloes.com.br',
    )!;
    expect(im.link).toBe(url); // não monta com o domínio da coleta (404)
    expect(im.id_fonte).toBe('gabrieltorresleiloes.com.br:73187'); // identidade estável
  });
});

describe('Soleon: contrato de fonte', () => {
  const fonte = new SoleonSource(new WebFalso({}));
  const recorte = 'bestleiloes.com.br';

  it('cumpre o contrato com a amostra', async () => {
    expect(fonte.nome).toBe('soleon');
    expect(fonte.nome).toMatch(/^[a-z][a-z0-9_]*$/);
    expect(fonte.descricao.trim()).toBeTruthy();
    expect(fonte.descricao).toBe(
      `${SOLEON_SITES.length} leiloeiros que usam a plataforma Soleon (judiciais e extrajudiciais), lidos dos sites`,
    );
    expect(fonte.rotulo.length > 0 && fonte.rotulo.length <= 30).toBe(true);
    const recortes = fonte.recortes();
    expect(recortes.every((r) => typeof r === 'string' && r)).toBe(true);
    expect(recortes).toContain(recorte);
    const c = await fonte.coletar(recorte, {
      arquivo: ler('soleon_item_aberto_best.html'),
      nomeArquivo: 'amostra',
    });
    expect(c.recorte).toBe(recorte);
    expect(c.origem).toBeTruthy();
    expect(c.imoveis.length).toBeGreaterThan(0);
    expect(c.avisos.every((a) => typeof a === 'string')).toBe(true);
    const ids = c.imoveis.map((im) => im.id_fonte);
    expect(new Set(ids).size).toBe(ids.length);
    for (const im of c.imoveis) {
      expect(im.fonte).toBe('soleon');
      expect(im.id_fonte && im.cidade && im.uf).toBeTruthy();
      expect(im.preco === null || im.preco >= 0).toBe(true);
    }
    const desc = fonte.descreverModalidade(c.imoveis[0].modalidade);
    expect(desc === null || typeof desc === 'string').toBe(true);
    expect(fonte.descreverModalidade('modalidade que não existe')).toBeNull();
    expect(fonte.descreverModalidade('Judicial')).toContain('Leilão judicial');
  });

  it('conteúdo inválido vira SourceError', async () => {
    const lixos = [
      Buffer.from(''),
      Buffer.from('<html><body>bloqueado</body></html>'),
      Buffer.from('a;b;c\n1;2;3\n'),
      Buffer.from(Array.from({ length: 256 }, (_, i) => i)),
    ];
    for (const lixo of lixos) {
      await expect(
        fonte.coletar(recorte, { arquivo: lixo, nomeArquivo: 'lixo' }),
      ).rejects.toThrow(SourceError);
    }
  });
});
