/** Fonte Caixa: leitura da lista CSV, página do imóvel e contrato de fonte. Sem rede (arquivos salvos). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import type {
  FetchOptions,
  WebFetcher,
} from '../../application/ports/web-fetcher.port.js';
import { SourceError, UnexpectedFormatError } from '../../domain/errors.js';
import {
  CaixaSource,
  decodificarCsv,
  interpretarDetalhe,
  lerCsv,
  tipoEAreas,
  urlDetalhe,
} from './caixa.source.js';

const AMOSTRAS = resolve(import.meta.dirname, '../../../../test/amostras');
const ler = (nome: string): Buffer => readFileSync(resolve(AMOSTRAS, nome));
const CSV = ler('exemplo_caixa.csv');
const DETALHE = ler('exemplo_caixa_detalhe.html');

/** Faz o papel do WebFetcher: devolve conteúdos salvos e registra os pedidos. */
class WebFalso implements WebFetcher {
  pedidos: { url: string; opcoes?: FetchOptions }[] = [];
  constructor(private readonly paginas: Record<string, Buffer>) {}
  async baixar(url: string, opcoes?: FetchOptions): Promise<Buffer> {
    this.pedidos.push({ url, opcoes });
    if (Object.hasOwn(this.paginas, url)) return this.paginas[url];
    throw new SourceError(`o site respondeu 404 para ${url}`);
  }
}

const URL_SP =
  'https://venda-imoveis.caixa.gov.br/listaweb/Lista_imoveis_SP.csv';

describe('lista CSV da Caixa', () => {
  it('interpreta o arquivo de exemplo', () => {
    const { imoveis, avisos } = lerCsv(decodificarCsv(CSV));
    expect(imoveis).toHaveLength(3);
    expect(avisos).toEqual(['linha 7: sem número do imóvel, ignorada']);
    const a = imoveis[0];
    expect([
      a.id_fonte,
      a.cidade,
      a.preco,
      a.valor_avaliacao,
      a.desconto_pct,
    ]).toEqual(['1111111111111', 'CAMPINAS', 150000, 200000, 25]);
    expect([a.tipo, a.area_privativa, a.area_terreno, a.data_fonte]).toEqual([
      'casa',
      80.5,
      250,
      '14/11/2026',
    ]);
    expect(a.area_total).toBeNull(); // "0.00 de área total" vira vazio
    expect(imoveis[1].area_terreno).toBeNull();
    expect(imoveis[2].tipo).toBe('terreno');
    expect(imoveis.map((i) => [i.fonte, i.uf, i.modalidade])).toEqual([
      ['caixa', 'SP', 'Venda Direta Online'],
      ['caixa', 'SP', 'Leilão SFI - Edital Único'],
      ['caixa', 'SP', 'Venda Online'],
    ]);
  });

  it('cabeçalho inválido vira erro de formato', () => {
    expect(() => lerCsv('a;b;c\n1;2;3\n')).toThrow(UnexpectedFormatError);
    expect(() => lerCsv('a;b;c\n1;2;3\n')).toThrow(
      'Cabeçalho não encontrado. Colunas obrigatórias: id_fonte, uf, cidade, endereco, preco',
    );
  });

  it('extrai a área total', () => {
    const d =
      'Terreno, 45.00 de área total, 0.00 de área privativa, 160.00 de área do terreno,  1 qto(s)';
    expect(tipoEAreas(d)).toEqual({
      tipo: 'terreno',
      areaPrivativa: null,
      areaTerreno: 160,
      areaTotal: 45,
    });
  });

  it('lê aspas, ";" dentro de aspas, \\r\\n e linhas com problema como o csv do Python', () => {
    const texto =
      'Gerado em 01/02/2026\r\n' +
      'N° do imóvel;UF;Cidade;Endereço;Preço;Descrição\r\n' +
      '"0001";sp;"São Paulo";"RUA A; 10";"1.000,00";"Casa, 50,00 de área privativa"\r\n' +
      '0002;SP;Santos;RUA "B";sem preço;\r\n' +
      '\r\n' +
      '"0003";SP;"Multi\nlinha";RUA C;2,00;Apartamento';
    const { imoveis, avisos } = lerCsv(texto);
    expect(
      imoveis.map((i) => [
        i.id_fonte,
        i.uf,
        i.cidade,
        i.endereco,
        i.preco,
        i.tipo,
        i.area_privativa,
      ]),
    ).toEqual([
      ['0001', 'SP', 'São Paulo', 'RUA A; 10', 1000, 'casa', 50],
      ['0002', 'SP', 'Santos', 'RUA "B"', null, '', null],
      ['0003', 'SP', 'Multi\nlinha', 'RUA C', 2, 'apartamento', null],
    ]);
    expect(imoveis[0].data_fonte).toBe('01/02/2026');
    expect(avisos).toEqual(['linha 4: imóvel 0002 sem preço legível']);
  });

  it('decodifica utf-8 com BOM, cp1252 e latin-1 (byte fora do cp1252)', () => {
    expect(decodificarCsv(Buffer.from('\ufeffImóvel', 'utf8'))).toBe('Imóvel');
    expect(
      decodificarCsv(Buffer.from([0x49, 0x6d, 0xf3, 0x76, 0x65, 0x6c, 0x80])),
    ).toBe('Imóvel€');
    expect(decodificarCsv(Buffer.from([0xf3, 0x80, 0x81]))).toBe('ó\x80\x81');
  });
});

describe('página do imóvel na Caixa', () => {
  const SEM_FINANCIAMENTO =
    '<p>Valor de avaliação: R$ 1,00</p><p>FORMAS DE PAGAMENTO ACEITAS:<br />Recursos próprios.<br />' +
    '<br />REGRAS PARA PAGAMENTO DAS DESPESAS (caso existam):<br />Condomínio: comprador.</p>';

  it('página real em disputa, com financiamento e FGTS', () => {
    const d = new CaixaSource(new WebFalso({})).interpretarPagina(DETALHE);
    expect(d.situacao_site).toBe('Imóvel em disputa');
    expect(d.formas).toEqual([
      'Recursos próprios.',
      'Permite utilização de FGTS. Consulte condições e enquadramento.',
      'Permite financiamento - SBPE. Consulte condições antes de efetuar a proposta.',
    ]);
    expect(d.despesas[0].startsWith('Condomínio')).toBe(true);
  });

  it('só recursos próprios', () => {
    const d = interpretarDetalhe(SEM_FINANCIAMENTO);
    expect(d.formas).toEqual(['Recursos próprios.']);
    expect(d.despesas).toEqual(['Condomínio: comprador.']);
    expect(d.situacao_site).toBe('');
  });

  it('página sem dados vira erro de formato', () => {
    expect(() =>
      interpretarDetalhe('<html><body>Imóvel não encontrado</body></html>'),
    ).toThrow(UnexpectedFormatError);
  });

  it('endereços previsíveis: página e matrícula', () => {
    const f = new CaixaSource(new WebFalso({}));
    expect(urlDetalhe({ id_fonte: '8787715548453' })).toBe(
      'https://venda-imoveis.caixa.gov.br/sistema/detalhe-imovel.asp?hdnimovel=8787715548453',
    );
    expect(f.urlPagina({ id_fonte: '' })).toBeNull();
    expect(
      f.documentosConhecidos({ id_fonte: '87877-15548453', uf: 'sp' }),
    ).toEqual([
      {
        tipo: 'matricula',
        rotulo: 'Matrícula (Caixa)',
        url: 'https://venda-imoveis.caixa.gov.br/editais/matricula/SP/8787715548453.pdf',
      },
    ]);
    expect(f.documentosConhecidos({ id_fonte: '1', uf: 'XX' })).toEqual([]);
  });
});

describe('CaixaSource', () => {
  it('cumpre o contrato de fonte com a amostra', async () => {
    const fonte = new CaixaSource(new WebFalso({}));
    expect(fonte.nome).toMatch(/^[a-z][a-z0-9_]*$/);
    expect(fonte.descricao.trim()).toBeTruthy();
    expect(fonte.rotulo.length).toBeGreaterThan(0);
    expect(fonte.rotulo.length).toBeLessThanOrEqual(30);
    expect(fonte.aceitaArquivo).toBe(true);
    expect(fonte.recortes()).toContain('SP');
    expect(fonte.recortes()).toHaveLength(27);
    const c = await fonte.coletar('SP', {
      arquivo: CSV,
      nomeArquivo: 'amostra',
    });
    expect(c.recorte).toBe('SP');
    expect(c.origem).toBe('amostra');
    expect(c.completa).toBe(true);
    expect(c.imoveis.length).toBeGreaterThan(0);
    expect(new Set(c.imoveis.map((i) => i.id_fonte)).size).toBe(
      c.imoveis.length,
    );
    for (const im of c.imoveis) {
      expect(im.fonte).toBe('caixa');
      expect(im.id_fonte && im.cidade && im.uf).toBeTruthy();
      expect(im.preco === null || im.preco >= 0).toBe(true);
    }
    const desc = fonte.descreverModalidade(c.imoveis[0].modalidade);
    expect(desc === null || typeof desc === 'string').toBe(true);
    expect(fonte.descreverModalidade('modalidade que não existe')).toBeNull();
  });

  it('conteúdo inválido vira SourceError', async () => {
    const fonte = new CaixaSource(new WebFalso({}));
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

  it('descreve as modalidades da lista', () => {
    const f = new CaixaSource(new WebFalso({}));
    expect(f.descreverModalidade('Leilão SFI - Edital Único')).toContain(
      '9.514',
    );
    expect(f.descreverModalidade('Venda Direta Online')).toContain(
      'Venda direta',
    );
    expect(f.descreverModalidade('Licitação Aberta')).toContain(
      'Licitação aberta',
    );
  });

  it('baixa a lista do estado sem robots.txt e sem cópia local, com o agente do sistema antigo', async () => {
    const web = new WebFalso({ [URL_SP]: CSV });
    const c = await new CaixaSource(web).coletar('sp', { limite: 2 });
    expect(web.pedidos.map((p) => p.url)).toEqual([URL_SP]);
    expect(web.pedidos[0].opcoes).toMatchObject({
      usarCache: false,
      respeitarRobots: false,
      agente: 'Mozilla/5.0 (captacao-imoveis)',
    });
    expect(c.origem).toContain('Lista_imoveis_SP.csv');
    expect(c.recorte).toBe('SP');
    expect(c.imoveis).toHaveLength(2);
  });

  it('página em vez do CSV e falha de acesso viram erro com orientação', async () => {
    const pagina = new CaixaSource(
      new WebFalso({ [URL_SP]: Buffer.from('  \n<html>bloqueado</html>') }),
    );
    await expect(pagina.coletar('SP')).rejects.toThrow(UnexpectedFormatError);
    await expect(pagina.coletar('SP')).rejects.toThrow(
      /página em vez do CSV.*Envie o arquivo baixado pelo navegador/,
    );
    const fora = new CaixaSource(new WebFalso({}));
    await expect(fora.coletar('SP')).rejects.toThrow(
      `não foi possível baixar a lista da Caixa (o site respondeu 404 para ${URL_SP}). ` +
        'Envie o arquivo baixado pelo navegador.',
    );
  });

  it('confere o pedido de parada antes de baixar', async () => {
    const web = new WebFalso({ [URL_SP]: CSV });
    const controle = new AbortController();
    controle.abort(new Error('parou'));
    await expect(
      new CaixaSource(web).coletar('SP', { sinal: controle.signal }),
    ).rejects.toThrow('parou');
    expect(web.pedidos).toEqual([]);
  });
});
