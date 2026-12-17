/** Fonte Portal Zuk: leitura do lote, lista do mapa e coleta de um estado. Sem rede (páginas salvas). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import type {
  FetchOptions,
  WebFetcher,
} from '../../application/ports/web-fetcher.port.js';
import { SourceError } from '../../domain/errors.js';
import {
  dentro,
  interpretarLote,
  lotesDaListagem,
  ZUK_BASE,
  ZukSource,
} from './zuk.source.js';

const AMOSTRAS = resolve(import.meta.dirname, '../../../../test/amostras');
const LOTE = readFileSync(
  resolve(AMOSTRAS, 'zuk_extrajudicial_santander.html'),
  'utf8',
);
const JUDICIAL = readFileSync(
  resolve(AMOSTRAS, 'zuk_judicial_mg.html'),
  'utf8',
);
const LISTAGEM_SP = `${ZUK_BASE}/leilao-de-imoveis/u/todos-imoveis/sp`;

function listagem(...lotes: unknown[]): Buffer {
  return Buffer.from(
    '<html><script>var properties =  ' +
      JSON.stringify(lotes) +
      ';\nvar x = 1;</script></html>',
  );
}

/** Faz o papel do WebFetcher: só endereços conhecidos; o resto responde 404. */
class WebFalso implements WebFetcher {
  pedidos: string[] = [];
  /** Pedidos feitos sem cópia local (usarCache: false). */
  semCache: string[] = [];
  constructor(private readonly paginas: Record<string, Buffer>) {}
  async baixar(url: string, opcoes?: FetchOptions): Promise<Buffer> {
    this.pedidos.push(url);
    if (opcoes?.usarCache === false) this.semCache.push(url);
    if (!Object.hasOwn(this.paginas, url))
      throw new SourceError(`o site respondeu 404 para ${url}`);
    return this.paginas[url];
  }
}

describe('leitura do lote', () => {
  it('lote extrajudicial do Santander', () => {
    const im = interpretarLote(LOTE, '', '30/11/2026');
    expect([im.fonte, im.id_fonte, im.uf, im.cidade, im.bairro]).toEqual([
      'zuk',
      '38315-239690',
      'SP',
      'SAO PAULO',
      'Sacomã',
    ]);
    expect(im.endereco).toBe('Rua Alencar Araripe, 415');
    expect([im.preco, im.desconto_pct, im.tipo]).toEqual([198120, 45, 'casa']);
    expect([im.area_privativa, im.area_terreno]).toEqual([75, 66]);
    expect(im.valor_avaliacao).toBeNull(); // o Zuk não mostra a avaliação: não se calcula pelo desconto
    const L = im.leilao!;
    expect([L.comitente, L.tipo_venda, L.ocupacao, L.matricula]).toEqual([
      'Banco Santander Brasil S/A',
      'Extrajudicial',
      'ocupado',
      '784',
    ]);
    expect([L.comissao_pct, L.incremento]).toEqual([5, 3000]);
    expect([L.leilao, L.lote, L.leiloeiro]).toEqual([
      '38315',
      '239690',
      'Portal Zuk',
    ]);
    expect(L.documentos[0].tipo).toBe('edital');
    expect(
      L.documentos[0].url.startsWith(
        'https://documentacaoleilao.portalzuk.com.br/',
      ),
    ).toBe(true);
    expect(im.data_fonte).toBe('30/11/2026');
  });

  it('condições de pagamento do lote entram na descrição; a propaganda do banco não', () => {
    const im = interpretarLote(LOTE, '', '30/11/2026');
    expect(im.descricao).toContain('Crédito Imobiliário');
    expect(im.descricao).toContain(
      'Formas de pagamento oferecidas pelo vendedor: | ',
    );
    expect(im.descricao).not.toContain('Vai financiar');
    expect(im.descricao).not.toContain('Score no Serasa');
  });

  it('lote judicial com duas praças', () => {
    const im = interpretarLote(JUDICIAL, '', '30/11/2026');
    expect([im.uf, im.tipo, im.modalidade]).toEqual([
      'MG',
      'terreno',
      'Judicial',
    ]);
    expect(im.leilao!.pracas.map((p) => p.numero)).toEqual([1, 2]);
    expect(im.preco).toBe(66850.53); // a 1ª praça já passou: vale a 2ª
    expect(im.leilao!.processo).toBe('1071343-30.2023.8.26.0100');
  });

  it('antes da 1ª praça vale o valor da 1ª', () => {
    const im = interpretarLote(JUDICIAL, '', '01/01/2020');
    expect(im.preco).toBe(im.leilao!.pracas[0].valor);
  });

  it('página sem lote vira erro', () => {
    expect(() =>
      interpretarLote('<html><h1>Página não encontrada</h1></html>'),
    ).toThrow(SourceError);
  });

  it('data de referência inválida é erro de programação, não de fonte', () => {
    expect(() => interpretarLote(LOTE, '', '31/02/2026')).toThrow(RangeError);
  });
});

describe('listagem do mapa', () => {
  it('lotes do mapa e caixa de SP', () => {
    const lotes = lotesDaListagem(
      listagem(
        { il: 1, ilo: 2, la: '-23.5', lo: '-46.6' },
        { il: 3, ilo: 4, la: '-16.6', lo: '-49.2' },
        { il: 'x' },
      ).toString(),
    );
    expect(lotes.map((l) => l.codigo)).toEqual(['1-2', '3-4']);
    expect(lotes.map((l) => dentro(l, 'SP'))).toEqual([true, false]);
    expect(lotes[0]).toMatchObject({ il: 1, ilo: 2, la: -23.5, lo: -46.6 });
  });

  it('converte como int()/float() do Python e descarta o que o Python descartaria', () => {
    const lotes = lotesDaListagem(
      listagem(
        { il: '07', ilo: 2.9, la: -23, lo: ' -46.6 ' },
        { il: 1, ilo: 1, la: null, lo: 0 },
        { il: 1.5, ilo: true, la: '1e1', lo: '-.5' },
        [1, 2],
        'texto',
      ).toString(),
    );
    expect(lotes.map((l) => [l.codigo, l.la, l.lo])).toEqual([
      ['7-2', -23, -46.6],
      ['1-1', 10, -0.5],
    ]);
  });

  it('lê só o primeiro valor JSON, mesmo com colchetes dentro de textos', () => {
    const pagina =
      'var properties = [{"il":1,"ilo":2,"la":-23,"lo":-46,"t":"a ] \\" ["}] ; var y = [1];';
    expect(lotesDaListagem(pagina).map((l) => l.codigo)).toEqual(['1-2']);
  });

  it('sem lista ou lista ilegível vira erro', () => {
    expect(() => lotesDaListagem('<html></html>')).toThrow(SourceError);
    expect(() => lotesDaListagem('var properties = [{"il": 1,')).toThrow(
      /lista de lotes do Zuk ilegível/,
    );
    expect(() => lotesDaListagem('var properties = oi')).toThrow(
      /lista de lotes do Zuk ilegível/,
    );
  });
});

describe('coleta de um estado', () => {
  it('lê os lotes da região e descarta o vizinho', async () => {
    const web = new WebFalso({
      [LISTAGEM_SP]: listagem(
        { il: 38315, ilo: 239690, la: '-23.56', lo: '-46.65' }, // SP
        { il: 38169, ilo: 238453, la: '-20.1', lo: '-44.9' }, // MG, dentro da caixa
        { il: 9, ilo: 9, la: '-3.7', lo: '-38.5' }, // CE: nem é pedido
      ),
      [`${ZUK_BASE}/imovel/38315-239690`]: Buffer.from(LOTE),
      [`${ZUK_BASE}/imovel/38169-238453`]: Buffer.from(JUDICIAL),
    });
    const relatos: string[] = [];
    const c = await new ZukSource(web).coletar('SP', {
      relatar: (m) => relatos.push(m),
    });
    expect(c.imoveis.map((im) => im.id_fonte)).toEqual(['38315-239690']);
    expect(c.completa).toBe(true);
    expect(c.origem).toBe(LISTAGEM_SP);
    expect(web.pedidos).not.toContain(`${ZUK_BASE}/imovel/9-9`);
    // a listagem vem sempre do site; as páginas de lote podem vir da cópia local
    expect(web.semCache).toEqual([LISTAGEM_SP]);
    expect(web.pedidos).toContain(`${ZUK_BASE}/imovel/38315-239690`);
    expect(relatos).toEqual([
      '  Zuk SP: 2 lotes na região do mapa',
      '  Zuk SP: 1 imóveis no estado, 1 de estados vizinhos ignorados',
    ]);
  });

  it('lote com erro deixa a coleta incompleta', async () => {
    const web = new WebFalso({
      [LISTAGEM_SP]: listagem(
        { il: 38315, ilo: 239690, la: '-23.56', lo: '-46.65' },
        { il: 1, ilo: 1, la: '-23.5', lo: '-46.6' },
      ),
      [`${ZUK_BASE}/imovel/38315-239690`]: Buffer.from(LOTE),
    });
    const c = await new ZukSource(web).coletar('SP');
    expect(c.imoveis).toHaveLength(1);
    expect(c.completa).toBe(false); // quem não foi lido não pode ser marcado como saído
    expect(c.avisos).toEqual([
      `${ZUK_BASE}/imovel/1-1: o site respondeu 404 para ${ZUK_BASE}/imovel/1-1`,
    ]);
  });

  it('com limite a coleta nunca é completa', async () => {
    const web = new WebFalso({
      [LISTAGEM_SP]: listagem(
        { il: 38315, ilo: 239690, la: '-23.56', lo: '-46.65' },
        { il: 1, ilo: 1, la: '-23.5', lo: '-46.6' },
      ),
      [`${ZUK_BASE}/imovel/38315-239690`]: Buffer.from(LOTE),
    });
    const c = await new ZukSource(web).coletar('SP', { limite: 1 });
    expect(c.imoveis).toHaveLength(1);
    expect(c.completa).toBe(false);
    expect(web.pedidos).not.toContain(`${ZUK_BASE}/imovel/1-1`);
  });

  it('nenhum lote legível vira erro', async () => {
    const web = new WebFalso({
      [LISTAGEM_SP]: listagem({ il: 1, ilo: 1, la: '-23.5', lo: '-46.6' }),
    });
    await expect(new ZukSource(web).coletar('SP')).rejects.toThrow(
      'nenhum lote do Zuk pôde ser lido (o formato do site mudou?)',
    );
  });
});

describe('importação por link', () => {
  it('lê o lote pelo link curto', async () => {
    const f = new ZukSource(
      new WebFalso({ [`${ZUK_BASE}/imovel/38315-239690`]: Buffer.from(LOTE) }),
    );
    const url =
      'https://www.portalzuk.com.br/imovel/sp/sao-paulo/sacoma/rua-alencar-araripe-415/38315-239690';
    expect(f.aceitaUrl(url)).toBe(true);
    expect(f.aceitaUrl('https://www.portalzuk.com.br/edital/123')).toBe(false);
    expect(f.aceitaUrl('http://www.portalzuk.com.br/imovel/1-2')).toBe(false);
    expect((await f.importarUrl(url)).id_fonte).toBe('38315-239690');
    await expect(f.importarUrl('https://evil.com/imovel/1-2')).rejects.toThrow(
      'link não é de um lote de imóvel do Portal Zuk',
    );
  });
});

describe('contrato de fonte', () => {
  it('cumpre o contrato com a amostra', async () => {
    const fonte = new ZukSource(new WebFalso({}));
    expect(fonte.nome).toMatch(/^[a-z][a-z0-9_]*$/);
    expect(fonte.descricao.trim()).toBeTruthy();
    expect(fonte.rotulo.length).toBeGreaterThan(0);
    expect(fonte.rotulo.length).toBeLessThanOrEqual(30);
    expect(fonte.recortes()).toEqual(['SP']);
    const c = await fonte.coletar('SP', {
      arquivo: Buffer.from(LOTE),
      nomeArquivo: 'amostra',
    });
    expect(c.recorte).toBe('SP');
    expect(c.origem).toBe('amostra');
    expect(c.imoveis).toHaveLength(1);
    const im = c.imoveis[0];
    expect(im.fonte).toBe('zuk');
    expect(im.id_fonte && im.cidade && im.uf).toBeTruthy();
    expect(im.preco === null || im.preco >= 0).toBe(true);
    expect(fonte.descreverModalidade(im.modalidade)).toContain('extrajudicial');
    expect(fonte.descreverModalidade('Judicial')).toContain('Leilão judicial');
    expect(fonte.descreverModalidade('modalidade que não existe')).toBeNull();
  });

  it('conteúdo inválido vira SourceError', async () => {
    const fonte = new ZukSource(new WebFalso({}));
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
