/**
 * Fonte Biasi Leilões: leitura do lote, lotes de um leilão, leilões abertos e coleta de um estado.
 * Sem rede (páginas salvas em 11/12/2026).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type {
  FetchOptions,
  WebFetcher,
} from '../../application/ports/web-fetcher.port.js';
import { isLinkImporter } from '../../application/ports/property-source.port.js';
import { SourceError } from '../../domain/errors.js';
import { UFS } from '../../../common/domain/normalize.js';
import { consolidar, extrair } from '../../../common/domain/payment.js';
import {
  BiasiSource,
  enderecoDoLote,
  interpretarLote,
  leiloesAbertos,
  lotesDoLeilao,
  matriculaDoLote,
} from './biasi.source.js';

const AMOSTRAS = join(import.meta.dirname, '../../../../test/amostras');

function ler(nome: string): string {
  return readFileSync(join(AMOSTRAS, nome), 'utf8');
}

const SANTANDER = ler('biasi_lote_santander_sorocaba.html'); // lote 66024, praça única, dados estruturados
const ITAU = ler('biasi_lote_2leilao_itau.html'); // lote 65705, 2º leilão, descrição em texto corrido
const DIRETA = ler('biasi_lote_venda_direta.html'); // lote 61113, venda direta (envio de proposta)
const LEILAO = ler('biasi_leilao_4380.html');
const INICIO = ler('biasi_inicio.html');
const BASE = 'https://www.biasileiloes.com.br';
const HOJE = '11/12/2026'; // dia em que as páginas foram salvas: a praça "atual" não muda com o relógio

describe('Biasi: leitura do lote', () => {
  it('lote Santander com campos estruturados', () => {
    const im = interpretarLote(SANTANDER, '', HOJE);
    expect([im.fonte, im.id_fonte, im.uf, im.cidade, im.bairro]).toEqual([
      'biasi',
      '66024',
      'SP',
      'SOROCABA',
      'Jardim do Paço',
    ]);
    expect(im.endereco).toBe('Rua Luiz Fornaziero, 123');
    expect([im.preco, im.tipo, im.modalidade]).toEqual([
      96640.0,
      'apartamento',
      'Extrajudicial',
    ]);
    expect(im.area_privativa).toBe(44.85);
    expect(im.valor_avaliacao).toBeNull(); // "valor alvo do banco" não é avaliação
    expect(im.link).toBe(
      `${BASE}/lotes/66024/apartamento-jardim-do-paco-sorocaba-sp`,
    );
    const L = im.leilao!;
    expect([L.leilao, L.lote, L.comitente, L.leiloeiro]).toEqual([
      '4450',
      '026',
      'Banco Santander',
      'Biasi Leilões',
    ]);
    expect([L.ocupacao, L.matricula, L.cartorio]).toEqual([
      'ocupado',
      '222.993',
      '1³ CRI DE SOROCABA',
    ]);
    expect(L.incremento).toBe(1000.0);
    expect(L.pracas.map((p) => [p.numero, p.data, p.valor])).toEqual([
      [1, '2026-12-15T11:00', 96640.0],
    ]);
    expect(L.documentos.map((d) => d.tipo).slice(0, 1)).toEqual(['edital']);
    expect(
      L.documentos[0].url.startsWith('https://cdn-biasi.blueintra.com/file/'),
    ).toBe(true);
    expect(im.data_fonte).toBe(HOJE);
  });

  it('descrição tem condições, observações e valor alvo', () => {
    const im = interpretarLote(SANTANDER, '', HOJE);
    expect(im.descricao).toContain('Crédito Imobiliário');
    expect(im.descricao).toContain('AÇÃO JUDICIAL - INDENIZATÓRIA');
    expect(im.descricao).toContain(
      'Valor alvo do Banco para Venda: R$ 120.800,00',
    );
    expect(im.descricao).not.toContain('Dê seu lance');
    expect(
      consolidar(extrair(im.descricao, 'anuncio')).financiamento.valor,
    ).toBe('permitido');
  });

  it('segundo leilão com descrição em texto corrido', () => {
    const im = interpretarLote(ITAU, '', HOJE);
    expect([im.id_fonte, im.cidade, im.bairro, im.endereco]).toEqual([
      '65705',
      'RIBEIRAO PRETO',
      'Parque dos Bandeirantes',
      'Rua João Nutti, 1846',
    ]);
    expect([im.preco, im.tipo, im.area_privativa]).toEqual([
      487190.64,
      'apartamento',
      88.79,
    ]);
    const L = im.leilao!;
    expect([L.comitente, L.ocupacao, L.matricula]).toEqual([
      'Itaú Unibanco',
      'ocupado',
      '176.707',
    ]);
    expect(L.cartorio).toBe(
      '2º Oficial de Registro de Imóveis de Ribeirão Preto/SP',
    );
    expect(L.pracas.map((p) => [p.numero, p.data, p.valor])).toEqual([
      [1, '2026-12-08T14:00', null],
      [2, '2026-12-15T14:00', 487190.64],
    ]);
    expect(L.documentos.map((d) => d.tipo).sort()).toEqual([
      'edital',
      'matricula',
    ]);
    expect(im.descricao).toContain('À vista no prazo de 24 horas');
  });

  it('praças já passadas: o lance fica na última', () => {
    const L = interpretarLote(ITAU, '', '16/12/2026').leilao!;
    expect(L.pracas.map((p) => p.valor)).toEqual([null, 487190.64]);
    const antes = interpretarLote(ITAU, '', '01/12/2026').leilao!;
    expect(antes.pracas.map((p) => p.valor)).toEqual([487190.64, null]);
  });

  it('venda direta, terreno em hectares', () => {
    const im = interpretarLote(DIRETA, '', HOJE);
    expect([im.id_fonte, im.cidade, im.bairro, im.tipo, im.modalidade]).toEqual(
      ['61113', 'SOROCABA', 'Brigadeiro Tobias', 'terreno', 'Venda direta'],
    );
    expect(im.endereco).toBe('Avenida Francisco Roldão Sanches');
    expect([im.preco, im.area_terreno]).toEqual([781880.0, 35540.0]);
    expect([im.leilao!.ocupacao, im.leilao!.matricula]).toEqual([
      'desocupado',
      '235.734',
    ]);
  });

  it('página sem lote vira SourceError', () => {
    expect(() =>
      interpretarLote('<html><title>Página não encontrada</title></html>'),
    ).toThrow(SourceError);
  });
});

describe('Biasi: formatos vistos na coleta real', () => {
  // variações achadas na 1ª coleta de SP (12/12/2026), em trechos reduzidos das páginas
  it('matrícula estruturada sem span', () => {
    const corpo =
      '<p><strong>Matrícula: </strong>24.606</p><p><strong>Cartório de Registro: </strong>CRI DE TAUBATE</p>';
    expect(matriculaDoLote(corpo, '')).toEqual(['24.606', 'CRI DE TAUBATE']);
  });

  it('matrícula no texto', () => {
    const casos: [string, [string, string]][] = [
      [
        'o imóvel matriculado sob nº 1.998 do Oficial de Registro de Imóveis e Anexos da Comarca de Bertioga/SP, com área',
        [
          '1.998',
          'Oficial de Registro de Imóveis e Anexos da Comarca de Bertioga/SP',
        ],
      ],
      [
        'O imóvel matriculado sob nº 128.898 do Oficial de Registro de Imóveis de Araçatuba/SP , com propriedade',
        ['128.898', 'Oficial de Registro de Imóveis de Araçatuba/SP'],
      ],
      [
        '191,43 m² de área construída. Matrícula(s): 2.210. Cartório: CRI DE OURINHOS. Inscrição da Prefeitura: 7',
        ['2.210', 'CRI DE OURINHOS'],
      ],
      [
        'Imóvel objeto da Matrícula nº 176.707 do 2º Oficial de Registro de Imóveis de Ribeirão Preto/SP. Inscrição',
        ['176.707', '2º Oficial de Registro de Imóveis de Ribeirão Preto/SP'],
      ],
    ];
    for (const [texto, esperado] of casos)
      expect(matriculaDoLote('', texto), texto.slice(0, 30)).toEqual(esperado);
  });

  it('endereço que termina só na UF', () => {
    const titulo = 'Casa - Jardim Bopiranga - Itanhaém/SP';
    const pagina =
      `<meta property="og:description" content="${titulo}. Rua Angelina Picheli, 179, Jardim Bopiranga, SP. ` +
      'Lance mínimo R$ 272.850,00." />';
    expect(enderecoDoLote(pagina, titulo)).toEqual([
      'Rua Angelina Picheli, 179',
      'Jardim Bopiranga',
      'Itanhaém',
      'SP',
    ]);
  });

  it('cidade pelo título, sem traços', () => {
    const titulo = 'Casa no Jardim Paulista em Santa Fé do Sul/SP';
    expect(enderecoDoLote('', titulo).slice(2)).toEqual([
      'Santa Fé do Sul',
      'SP',
    ]);
  });
});

describe('Biasi: listagens', () => {
  it('lotes do leilão, com o estado pelo endereço', () => {
    const lotes = lotesDoLeilao(LEILAO);
    expect(lotes.map((l) => [l.id, l.uf])).toEqual([
      ['63762', 'GO'],
      ['65705', 'SP'],
      ['65706', 'MG'],
      ['65707', 'SC'],
      ['65712', 'SP'],
    ]);
    expect(lotes[1].caminho).toBe(
      '/lotes/65705/apartamento-no-condominio-queluc-iii-parque-dos-bandeirantes-ribeirao-preto-sp',
    );
  });

  it('leilões abertos da página inicial', () => {
    const leiloes = leiloesAbertos(INICIO);
    expect(leiloes).toHaveLength(24);
    expect(leiloes).toContain(
      '/leilao/4450/grande-leilao-de-imoveis-194-oportunidades-em-diversos-estados-do-brasil-confira-e-aproveite',
    );
  });

  it('página inicial sem leilões vira SourceError', () => {
    expect(() => leiloesAbertos('<html></html>')).toThrow(SourceError);
  });
});

class WebFalso implements WebFetcher {
  readonly pedidos: string[] = [];
  /** Pedidos feitos sem cópia local (usarCache: false). */
  readonly semCache: string[] = [];
  constructor(private readonly paginas: Record<string, string>) {}

  async baixar(url: string, opcoes?: FetchOptions): Promise<Buffer> {
    this.pedidos.push(url);
    if (opcoes?.usarCache === false) this.semCache.push(url);
    if (Object.hasOwn(this.paginas, url))
      return Buffer.from(this.paginas[url], 'utf8');
    if (url.includes('/leilao/'))
      return Buffer.from('<html>leilao sem lotes</html>');
    throw new SourceError(`o site respondeu 404 para ${url}`);
  }
}

describe('Biasi: coleta', () => {
  function web(extra: Record<string, string> = {}): WebFalso {
    return new WebFalso({
      [`${BASE}/`]: INICIO,
      [`${BASE}/leilao/4380/2-leilao-05-imoveis-residenciais-em-sp-sc-e-go-confira-e-aproveite`]:
        LEILAO,
      [`${BASE}/lotes/65705/apartamento-no-condominio-queluc-iii-parque-dos-bandeirantes-ribeirao-preto-sp`]:
        ITAU,
      ...extra,
    });
  }

  it('coleta de SP só pede os lotes do estado', async () => {
    const cli = web();
    const mensagens: string[] = [];
    const c = await new BiasiSource(cli).coletar('SP', {
      relatar: (m) => mensagens.push(m),
    });
    expect(c.imoveis.map((im) => im.id_fonte)).toEqual(['65705']);
    expect(cli.pedidos.some((u) => u.includes('65712'))).toBe(true); // SP: pedido (e falhou)
    expect(cli.pedidos.some((u) => u.includes('/lotes/63762/'))).toBe(false); // GO: nem é pedido
    expect(c.completa).toBe(false); // lote não lido não pode ser marcado como saído
    expect(c.avisos).toHaveLength(1);
    expect([c.recorte, c.origem]).toEqual(['SP', `${BASE}/`]);
    expect(mensagens).toEqual([
      '  Biasi SP: 24 leilões abertos, 2 lotes no estado',
    ]);
  });

  it('página inicial e leilões sempre do site; páginas de lote podem vir da cópia local', async () => {
    const cli = web();
    await new BiasiSource(cli).coletar('SP', {});
    const lotes = cli.pedidos.filter((u) => u.includes('/lotes/'));
    expect(lotes.length).toBeGreaterThan(0);
    expect(cli.semCache[0]).toBe(`${BASE}/`);
    expect(cli.semCache.some((u) => u.includes('/leilao/4380/'))).toBe(true);
    expect(cli.semCache).toEqual(
      cli.pedidos.filter((u) => !u.includes('/lotes/')),
    );
  });

  it('coleta com limite nunca é completa', async () => {
    const c = await new BiasiSource(web()).coletar('sp', { limite: 1 });
    expect(c.imoveis.map((im) => im.id_fonte)).toEqual(['65705']);
    expect(c.completa).toBe(false);
    expect(c.avisos).toEqual([]);
  });

  it('nenhum lote lido vira SourceError', async () => {
    const cli = web({
      [`${BASE}/lotes/65705/apartamento-no-condominio-queluc-iii-parque-dos-bandeirantes-ribeirao-preto-sp`]:
        '<html></html>',
    });
    await expect(new BiasiSource(cli).coletar('SP')).rejects.toThrow(
      'nenhum lote da Biasi pôde ser lido',
    );
  });

  it('pedido de parada interrompe antes do próximo pedido', async () => {
    const cli = web();
    const controle = new AbortController();
    controle.abort(new Error('parou'));
    await expect(
      new BiasiSource(cli).coletar('SP', { sinal: controle.signal }),
    ).rejects.toThrow('parou');
    expect(cli.pedidos).toEqual([]);
  });

  it('recorte que não é UF vira SourceError', async () => {
    await expect(new BiasiSource(web()).coletar('XX')).rejects.toThrow(
      'recorte inválido para a Biasi: XX (use a sigla do estado)',
    );
  });

  it('arquivo de um lote', async () => {
    const arquivo = Buffer.from(SANTANDER, 'utf8');
    const c = await new BiasiSource(new WebFalso({})).coletar('SP', {
      arquivo,
      nomeArquivo: 'lote.html',
    });
    expect(c.imoveis.map((im) => im.id_fonte)).toEqual(['66024']);
    expect(c.origem).toBe('lote.html');
    await expect(
      new BiasiSource(new WebFalso({})).coletar('RJ', {
        arquivo,
        nomeArquivo: 'lote.html',
      }),
    ).rejects.toThrow('o lote é de SP, não de RJ');
  });

  it('importar por link', async () => {
    const url = `${BASE}/lotes/66024/apartamento-jardim-do-paco-sorocaba-sp`;
    const f = new BiasiSource(new WebFalso({ [url]: SANTANDER }));
    expect(isLinkImporter(f)).toBe(true);
    expect(f.aceitaUrl(url)).toBe(true);
    expect(
      f.aceitaUrl(
        'https://biasileiloes.com.br/lotes/66024/apartamento-jardim-do-paco-sorocaba-sp',
      ),
    ).toBe(true);
    expect(f.aceitaUrl(`${BASE}/leilao/4450/grande-leilao`)).toBe(false);
    expect(f.aceitaUrl(url.replace('https:', 'http:'))).toBe(false);
    expect((await f.importarUrl(`${url}?origem=x`)).id_fonte).toBe('66024');
    await expect(
      f.importarUrl(`${BASE}/leilao/4450/grande-leilao`),
    ).rejects.toThrow('link não é de um lote da Biasi Leilões');
  });
});

describe('Biasi: contrato de fonte', () => {
  const fonte = new BiasiSource(new WebFalso({}));
  const recorte = 'SP';

  it('cumpre o contrato com a amostra', async () => {
    expect(fonte.nome).toBe('biasi');
    expect(fonte.nome).toMatch(/^[a-z][a-z0-9_]*$/);
    expect(fonte.descricao.trim()).toBeTruthy();
    expect(fonte.rotulo.length > 0 && fonte.rotulo.length <= 30).toBe(true);
    const recortes = fonte.recortes();
    expect(recortes).toEqual([...UFS].sort());
    expect(recortes).toContain(recorte);
    const c = await fonte.coletar(recorte, {
      arquivo: Buffer.from(SANTANDER, 'utf8'),
      nomeArquivo: 'amostra',
    });
    expect(c.recorte).toBe(recorte);
    expect(c.origem).toBeTruthy();
    expect(c.imoveis.length).toBeGreaterThan(0);
    expect(c.avisos.every((a) => typeof a === 'string')).toBe(true);
    const ids = c.imoveis.map((im) => im.id_fonte);
    expect(new Set(ids).size).toBe(ids.length);
    for (const im of c.imoveis) {
      expect(im.fonte).toBe('biasi');
      expect(im.id_fonte && im.cidade && im.uf).toBeTruthy();
      expect(im.preco === null || im.preco >= 0).toBe(true);
    }
    const desc = fonte.descreverModalidade(c.imoveis[0].modalidade);
    expect(desc).toContain('9.514/97');
    expect(fonte.descreverModalidade('Venda direta')).toContain('propostas');
    expect(fonte.descreverModalidade('JUDICIAL')).toContain(
      'Leilão judicial pela Biasi',
    );
    expect(fonte.descreverModalidade('modalidade que não existe')).toBeNull();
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
