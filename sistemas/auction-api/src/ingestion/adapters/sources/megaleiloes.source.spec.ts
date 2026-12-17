/** Fonte Mega Leilões, sem acessar a rede (páginas reais salvas em test/amostras/). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import type {
  FetchOptions,
  WebFetcher,
} from '../../application/ports/web-fetcher.port.js';
import { SourceError } from '../../domain/errors.js';
import {
  categorias,
  interpretarOferta,
  linksDaListagem,
  MEGA_BASE,
  MEGA_RE_LOTE,
  MegaLeiloesSource,
} from './megaleiloes.source.js';

const AMOSTRAS = resolve(import.meta.dirname, '../../../../test/amostras');
const ler = (nome: string): Buffer => readFileSync(resolve(AMOSTRAS, nome));
const X = ler('megaleiloes_extrajudicial_x131551.html');
const J = ler('megaleiloes_judicial_j129393.html');
const LISTA = ler('megaleiloes_lista_apartamentos_sp.html');
const URL_X =
  'https://www.megaleiloes.com.br/imoveis/apartamentos/sp/indaiatuba/apartamento-55-m2-unid-12-professor-doutor-carlos-aldrovandi-indaiatuba-sp-x131551';
const URL_J =
  'https://www.megaleiloes.com.br/imoveis/apartamentos/sp/votorantim/direitos-sobre-apartamento-49-m2-01-vaga-jardim-tatiana-votorantim-sp-j129393';
const LISTAGEM_SP = `${MEGA_BASE}/imoveis/apartamentos/sp`;

/** Faz o papel do WebFetcher: devolve páginas salvas (ignorando ?pagina=N) e registra os pedidos. */
class WebFalso implements WebFetcher {
  pedidos: string[] = [];
  /** Pedidos feitos sem cópia local (usarCache: false). */
  semCache: string[] = [];
  constructor(public paginas: Record<string, Buffer>) {}
  async baixar(url: string, opcoes?: FetchOptions): Promise<Buffer> {
    this.pedidos.push(url);
    if (opcoes?.usarCache === false) this.semCache.push(url);
    for (const [chave, conteudo] of Object.entries(this.paginas)) {
      if (url.split('?')[0] === chave || url === chave) return conteudo;
    }
    throw new SourceError(`o site respondeu 404 para ${url}`);
  }
}

function site(): { web: WebFalso; links: string[] } {
  const imoveis =
    '<a href="https://www.megaleiloes.com.br/imoveis/apartamentos">A</a><a href="https://www.megaleiloes.com.br/imoveis/casas">C</a>';
  const { links } = linksDaListagem(LISTA.toString('utf8'));
  const web = new WebFalso({
    [`${MEGA_BASE}/imoveis`]: Buffer.from(imoveis),
    [LISTAGEM_SP]: LISTA,
    [links[0]]: X,
    [links[1]]: J,
  });
  return { web, links };
}

describe('leitor da página do lote', () => {
  it('extrajudicial, praça única', () => {
    const im = interpretarOferta(X.toString('utf8'), URL_X, '15/11/2026');
    expect([im.fonte, im.id_fonte, im.uf, im.cidade, im.tipo]).toEqual([
      'megaleiloes',
      'X131551',
      'SP',
      'INDAIATUBA',
      'apartamento',
    ]);
    expect([
      im.preco,
      im.valor_avaliacao,
      im.area_privativa,
      im.modalidade,
    ]).toEqual([157300, null, 55.26, 'Extrajudicial']);
    const lei = im.leilao!;
    expect([
      lei.comitente,
      lei.ocupacao,
      lei.matricula,
      lei.leilao,
      lei.lote,
      lei.incremento,
    ]).toEqual([
      'BANCO SANTANDER S.A.',
      'ocupado',
      '132.841',
      'ML35144',
      'Lote 192',
      5000,
    ]);
    expect(lei.pracas).toEqual([
      { numero: 1, data: '2026-11-17T13:11', valor: 157300 },
    ]);
    expect(lei.documentos.map((d) => d.tipo)).toEqual(['edital', 'matricula']);
    expect(im.link).toBe(URL_X);
    expect(im.data_fonte).toBe('15/11/2026');
    expect(im.descricao.slice(0, 200)).not.toContain('id=');
  });

  it('usa a área do título quando a descrição não traz', () => {
    const pagina = X.toString('utf8')
      .replace('55,26 m² de área privativa', '')
      .replace('55,26 m² de área construída', '');
    const im = interpretarOferta(pagina, URL_X);
    expect([im.area_privativa, im.area_total]).toEqual([null, 55]);
  });

  it('judicial, duas praças', () => {
    const im = interpretarOferta(J.toString('utf8'), URL_J);
    const lei = im.leilao!;
    expect(lei.pracas.map((p) => [p.numero, p.valor])).toEqual([
      [1, 170073.59],
      [2, 85036.79],
    ]);
    expect([im.preco, im.valor_avaliacao, im.desconto_pct]).toEqual([
      85036.79, 170073.59, 50,
    ]);
    expect([lei.tipo_venda, lei.comissao_pct, lei.processo]).toEqual([
      'Judicial',
      5,
      '1003014-52.2025.8.26.0663',
    ]);
    expect(lei.vara).toContain('Votorantim');
    expect(lei.vara.slice(0, 9)).toBe('1ª Vara C');
    expect(lei.documentos.map((d) => d.tipo).sort()).toEqual([
      'edital',
      'laudo',
      'matricula',
    ]); // sem "modelo de proposta"
  });

  it('três praças', () => {
    const terceira =
      '<div class="instance"> <span class="card-second-instance-date"> <b>3ª Praça:</b> 15/12/2026 às 10:00 </span> ' +
      '<span class="card-instance-value"> R$ 8.503,68 </span> </div>';
    const pagina = J.toString('utf8').replace(
      '<div class="timer"',
      terceira + '</div><div class="timer"',
    );
    const pr = interpretarOferta(pagina, URL_J).leilao!.pracas;
    expect(pr.map((p) => [p.numero, p.valor])).toEqual([
      [1, 170073.59],
      [2, 85036.79],
      [3, 8503.68],
    ]);
  });

  it('listagem: links dos lotes e próxima página', () => {
    const { links, temProxima } = linksDaListagem(LISTA.toString('utf8'));
    expect(links).toHaveLength(48);
    expect(temProxima).toBe(true);
    expect(
      links.every((l) => MEGA_RE_LOTE.test(l.replace(MEGA_BASE, ''))),
    ).toBe(true);
  });

  it('categorias da página de imóveis, sem repetir', () => {
    const p =
      '<a href="https://www.megaleiloes.com.br/imoveis/casas">x</a><a href="https://www.megaleiloes.com.br/imoveis/casas">y</a>' +
      '<a href="https://www.megaleiloes.com.br/imoveis/terrenos-e-lotes">z</a>';
    expect(categorias(p)).toEqual(['casas', 'terrenos-e-lotes']);
  });

  it('página sem campos vira erro', () => {
    for (const lixo of ['', "<html><h1 class='x'>oi</h1></html>"]) {
      expect(() => interpretarOferta(lixo, URL_X)).toThrow(SourceError);
    }
  });

  it('aceita só links de oferta da Mega Leilões', () => {
    const f = new MegaLeiloesSource(new WebFalso({}));
    expect(f.aceitaUrl(URL_X + '?utm_source=x')).toBe(true);
    for (const url of [
      'https://www.megaleiloes.com.br/imoveis/apartamentos/sp',
      'http://www.megaleiloes.com.br/imoveis/a/sp/b/c-x1',
      'https://evil.com/imoveis/a/sp/b/c-x1',
      'https://www.sold.com.br/oferta/abc',
    ]) {
      expect(f.aceitaUrl(url), url).toBe(false);
    }
  });
});

describe('coleta de um estado', () => {
  it('coleta diária com limite', async () => {
    const { web, links } = site();
    const c = await new MegaLeiloesSource(web).coletar('SP', { limite: 3 });
    expect(c.imoveis.map((im) => im.id_fonte).sort()).toEqual([
      'J129393',
      'X131551',
    ]);
    expect(c.avisos.some((a) => a.includes(links[2]))).toBe(true); // lote que falhou vira aviso
    expect(web.pedidos).not.toContain(`${MEGA_BASE}/imoveis/casas/sp`); // parou ao atingir o limite
    expect(c.completa).toBe(false);
    expect(c.origem).toBe(`${MEGA_BASE}/imoveis/*/sp`);
  });

  it('listas sempre do site; páginas de lote podem vir da cópia local', async () => {
    const { web, links } = site();
    await new MegaLeiloesSource(web).coletar('SP');
    const lotes = web.pedidos.filter((u) => links.includes(u));
    expect(lotes).toEqual(links);
    expect(web.semCache).toEqual([
      `${MEGA_BASE}/imoveis`,
      LISTAGEM_SP,
      `${LISTAGEM_SP}?pagina=2`,
      `${MEGA_BASE}/imoveis/casas/sp`,
    ]);
    expect(web.semCache).toEqual(web.pedidos.filter((u) => !links.includes(u)));
  });

  it('coleta completa: categoria vazia (404) é normal, lotes não lidos deixam incompleta', async () => {
    const relatos: string[] = [];
    const c = await new MegaLeiloesSource(site().web).coletar('SP', {
      relatar: (m) => relatos.push(m),
    });
    expect(c.avisos.some((a) => a.includes('casas/SP'))).toBe(false);
    expect(c.imoveis).toHaveLength(2);
    expect(c.completa).toBe(false); // 46 lotes não lidos
    expect(c.avisos).toHaveLength(46);
    expect(relatos).toContain('  apartamentos: 48 lotes encontrados até agora');
    expect(relatos).toContain('  25/48 lotes lidos'); // andamento a cada 25 lotes
  });

  it('página repetida encerra a paginação', async () => {
    const { web } = site();
    await new MegaLeiloesSource(web).coletar('SP', { limite: 1 });
    const paginas = web.pedidos.filter((u) => u.split('?')[0] === LISTAGEM_SP);
    expect(paginas).toEqual([LISTAGEM_SP, `${LISTAGEM_SP}?pagina=2`]);
  });

  it('erro na listagem deixa a coleta incompleta', async () => {
    const { web } = site();
    const original = web.baixar.bind(web);
    web.baixar = async (url: string, opcoes?: FetchOptions) => {
      if (url.includes('/imoveis/casas/sp'))
        throw new SourceError(`o site respondeu 500 para ${url}`);
      return original(url, opcoes);
    };
    const c = await new MegaLeiloesSource(web).coletar('SP');
    expect(
      c.avisos.some((a) => a.includes('casas/SP') && a.includes('500')),
    ).toBe(true);
    expect(c.completa).toBe(false);
  });

  it('sem categorias no site vira erro', async () => {
    const web = new WebFalso({
      [`${MEGA_BASE}/imoveis`]: Buffer.from('<html></html>'),
    });
    await expect(new MegaLeiloesSource(web).coletar('SP')).rejects.toThrow(
      'não encontrei as categorias de imóveis no site da Mega Leilões',
    );
  });

  it('nenhum lote legível vira erro', async () => {
    const { web, links } = site();
    delete web.paginas[links[0]];
    delete web.paginas[links[1]];
    await expect(
      new MegaLeiloesSource(web).coletar('SP', { limite: 2 }),
    ).rejects.toThrow(
      'nenhum lote da Mega Leilões pôde ser lido (o formato do site mudou?)',
    );
  });

  it('confere o pedido de parada antes de cada pedido', async () => {
    const { web } = site();
    const controle = new AbortController();
    const relatar = () => controle.abort(new Error('parou'));
    await expect(
      new MegaLeiloesSource(web).coletar('SP', {
        sinal: controle.signal,
        relatar,
      }),
    ).rejects.toThrow('parou');
    expect(web.pedidos.some((u) => u.includes('/casas/'))).toBe(false);
  });
});

describe('importação por link', () => {
  it('lê a oferta pelo endereço limpo, sem parâmetros de rastreio', async () => {
    const web = new WebFalso({ [URL_X]: X });
    const im = await new MegaLeiloesSource(web).importarUrl(
      URL_X + '?utm_source=megaleiloes',
    );
    expect(im.id_fonte).toBe('X131551');
    expect(web.pedidos.at(-1)).toBe(URL_X);
    expect(im.leilao!.documentos.map((d) => d.url)).toEqual([
      'https://cdn1.megaleiloes.com.br/auctions/35144/megaleiloes_edital_ML35144_261107-212335.pdf',
      'https://cdn1.megaleiloes.com.br/batches/131551/megaleiloes_matricula_X131551_261112-115013.pdf',
    ]);
  });

  it('link de fora vira erro', async () => {
    const f = new MegaLeiloesSource(new WebFalso({}));
    for (const url of ['http://x', 'https://www.sold.com.br/oferta/abc']) {
      await expect(f.importarUrl(url)).rejects.toThrow(
        'link não é de uma oferta de imóvel da Mega Leilões',
      );
    }
  });
});

describe('contrato de fonte', () => {
  it('cumpre o contrato com a amostra', async () => {
    const fonte = new MegaLeiloesSource(new WebFalso({}));
    expect(fonte.nome).toMatch(/^[a-z][a-z0-9_]*$/);
    expect(fonte.descricao.trim()).toBeTruthy();
    expect(fonte.rotulo.length).toBeGreaterThan(0);
    expect(fonte.rotulo.length).toBeLessThanOrEqual(30);
    expect(fonte.recortes()).toContain('SP');
    const c = await fonte.coletar('SP', { arquivo: X, nomeArquivo: 'amostra' });
    expect(c.recorte).toBe('SP');
    expect(c.origem).toBe('amostra');
    expect(c.imoveis).toHaveLength(1);
    const im = c.imoveis[0];
    expect(im.fonte).toBe('megaleiloes');
    expect(im.id_fonte && im.cidade && im.uf).toBeTruthy();
    expect(im.preco === null || im.preco >= 0).toBe(true);
    expect(im.link).toBe(''); // nome de arquivo que não é link
    expect(fonte.descreverModalidade(im.modalidade)).toContain('extrajudicial');
    expect(fonte.descreverModalidade('Judicial')).toContain('Leilão judicial');
    expect(fonte.descreverModalidade('modalidade que não existe')).toBeNull();
  });

  it('lote de outro estado vira erro', async () => {
    const fonte = new MegaLeiloesSource(new WebFalso({}));
    await expect(
      fonte.coletar('MG', { arquivo: X, nomeArquivo: URL_X }),
    ).rejects.toThrow('o lote é de SP, não de MG');
  });

  it('conteúdo inválido vira SourceError', async () => {
    const fonte = new MegaLeiloesSource(new WebFalso({}));
    const lixos = [
      Buffer.alloc(0),
      Buffer.from('<html><body>bloqueado</body></html>'),
      Buffer.from('a;b;c\n1;2;3\n'),
      Buffer.from(Array.from({ length: 256 }, (_, i) => i)),
    ];
    for (const lixo of lixos) {
      await expect(
        fonte.coletar('SP', { arquivo: lixo, nomeArquivo: 'lixo' }),
      ).rejects.toThrow(SourceError);
    }
  });
});
