/**
 * Fonte: Mega Leilões (megaleiloes.com.br), leilões judiciais e extrajudiciais.
 *
 * Duas formas de entrada, com o mesmo leitor de página:
 * - importar por link: uma oferta colada por uma pessoa;
 * - coleta diária de um estado (recorte = UF): percorre as listagens por categoria
 *   (/imoveis/<categoria>/<uf>?pagina=N) e lê a página de cada lote.
 *
 * Acesso sempre pelo WebFetcher (robots.txt, intervalo entre pedidos, cópia local).
 * A página não tem dados estruturados: o leitor usa os blocos "header"/"value" do HTML.
 * Se o site mudar e um campo obrigatório sumir, o lote vira aviso, não dado errado.
 */
import type {
  CollectOptions,
  LinkImporter,
  PropertySource,
} from '../../application/ports/property-source.port.js';
import type { WebFetcher } from '../../application/ports/web-fetcher.port.js';
import {
  auctionData,
  capturedProperty,
  type AuctionRoundData,
  type CapturedProperty,
  type Collection,
  type SourceDocumentData,
} from '../../domain/captured-property.js';
import { categoria } from '../../domain/classify.js';
import { SourceError } from '../../domain/errors.js';
import {
  areaBr,
  chave,
  ehUf,
  numeroBr,
  semAcento,
  UFS,
} from '../../../common/domain/normalize.js';
import { baixarLote, coletarSite } from './coleta-de-site.js';
import { unescapeHtml } from './html-text.js';
import {
  utf8,
  aparar,
  cortar,
  trecho,
  palavra,
  escaparRe,
  arredondar,
  partirUrl,
  hojeBr,
} from './equivalentes-python.js';

const FONTE = 'megaleiloes';
export const MEGA_BASE = 'https://www.megaleiloes.com.br';
export const MEGA_RE_LOTE =
  /^\/imoveis\/[a-z0-9-]+\/[a-z]{2}\/[a-z0-9-]+\/[a-z0-9-]+-([xj]\d+)\/?$/;
const PAGINAS_MAX = 40; // por categoria e estado; proteção contra laço

// categoria da URL -> tipo (no vocabulário do classify.ts)
const TIPOS = new Map<string, string>([
  ['apartamentos', 'apartamento'],
  ['casas', 'casa'],
  ['terrenos-e-lotes', 'terreno'],
  ['glebas', 'gleba'],
  ['galpoes--industriais', 'galpao'],
  ['predios', 'predio'],
  ['lojas', 'loja'],
  ['salas', 'sala'],
  ['salas-comerciais', 'sala'],
  ['imoveis-comerciais', 'comercial'],
  ['imoveis-rurais', 'imovel rural'],
  ['terrenos-para-incorporacao', 'terreno'],
  ['casa-em-terreno-para-incorporacoes', 'terreno'],
  ['vagas-de-garagem', 'vaga de garagem'],
  ['deposito-de-garagem', 'vaga de garagem'],
]);
const DOCUMENTOS = new Map<string, string>([
  ['edital', 'edital'],
  ['matricula', 'matricula'],
  ['laudo de avaliacao', 'laudo'],
  ['laudo', 'laudo'],
]);

const RE_DESOCUPADO = palavra('DESOCUPADO');
const RE_OCUPADO = palavra('OCUPADO');

// ------------------------------------------------------------------ leitura de página
function texto(frag: string): string {
  const f = (frag || '').replace(/<br\s*\/?>/gi, ' | ');
  return aparar(
    unescapeHtml(f.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' '),
    ' |',
  );
}

/** Valor de um bloco <div class="header">Rótulo</div><div class="value">...</div>. */
function campo(pagina: string, rotulo: string): string {
  const re = new RegExp(
    String.raw`<div\s+class="header">\s*` +
      escaparRe(rotulo) +
      String.raw`\s*</div>\s*<div\s+class="value">(.*?)</div>`,
    'isu',
  );
  return re.exec(pagina)?.[1] ?? '';
}

function dinheiro(t: string): number | null {
  const m = /R\$\s*([\d.]+,\d{2})/.exec(t || '');
  return m ? numeroBr(m[1]) : null;
}

function dataIso(dia: string, hora: string): string {
  const [d, mes, a] = dia.split('/');
  return `${a}-${mes}-${d}T${hora}`;
}

function area(
  descricao: string,
  nome: string,
  extras: string[] = [],
): number | null {
  const num = String.raw`([\d.]*\d(?:,\d+)?)`;
  const uni = '(?:m²|m2|metros quadrados)';
  for (const padrao of [
    num + String.raw`\s*` + uni + String.raw`\s*de\s*área\s*` + nome,
    String.raw`área\s*` +
      nome +
      String.raw`\s*(?:de\s*)?` +
      num +
      String.raw`\s*` +
      uni,
    ...extras.map((e) => e.replace('NUM', num).replace('UNI', uni)),
  ]) {
    const m = new RegExp(padrao, 'iu').exec(descricao);
    if (m) {
      const v = areaBr(m[1]);
      if (v) return v;
    }
  }
  return null;
}

function pracas(pagina: string): AuctionRoundData[] {
  const m = /<div\s+class="instance-text">/.exec(pagina);
  const i = m ? m.index : -1;
  if (i < 0) return [];
  const bloco = trecho(pagina, i, pagina.indexOf('countdown-holder', i));
  const saida: AuctionRoundData[] = [];
  for (const [, inst] of bloco.matchAll(
    /<div\s+class="instance[^"]*">(.*?)<\/div>/gs,
  )) {
    const valor = dinheiro(texto(inst));
    for (const [, rotulo, dia, hora] of inst.matchAll(
      /<b>([^<]*)<\/b>\s*(\d{2}\/\d{2}\/\d{4})\s*às\s*(\d{2}:\d{2})/g,
    )) {
      const r = texto(rotulo).toLowerCase();
      if (r.startsWith('início')) continue;
      const mNum = /^(\d+)/.exec(r); // "1ª Praça", "2ª Praça", "3ª Praça"...; "Data:" = única
      let numero = mNum ? Number(mNum[1]) : 1;
      while (saida.some((p) => p.numero === numero)) numero++; // nunca repetir o número no mesmo lote
      saida.push({ numero, data: dataIso(dia, hora), valor });
    }
  }
  return saida;
}

/** Lê a página de um lote. Campo obrigatório ausente: SourceError. */
export function interpretarOferta(
  pagina: string,
  url = '',
  hoje?: string,
): CapturedProperty {
  const titulo = texto(
    /<h1\s+class="section-header">(.*?)<\/h1>/s.exec(pagina)?.[1] ?? '',
  );
  let codigo = texto(campo(pagina, 'Código Lote')).toUpperCase();
  if (!codigo) {
    const m = /-([xj]\d+)(?:[/?#]|(?=\n?$))/.exec(url || ''); // $ do Python aceita um \n final
    codigo = m ? m[1].toUpperCase() : '';
  }
  const local = texto(campo(pagina, 'Localização'));
  const preco = dinheiro(texto(campo(pagina, 'Valor inicial')));
  if (!(titulo && codigo && local)) {
    throw new SourceError(
      'página da Mega Leilões sem título, código do lote ou localização (formato mudou?)',
    );
  }
  const partes = local
    .split(',')
    .map((p) => p.trim())
    .filter((p) => p);
  const ultima = partes.at(-1);
  const uf =
    ultima !== undefined && /^[A-Za-z]{2}$/.test(ultima)
      ? ultima.toUpperCase()
      : '';
  if (!ehUf(uf))
    throw new SourceError(`UF não reconhecida na localização: ${local}`);
  const cidade =
    partes.length >= 2
      ? semAcento(partes[partes.length - 2]).toUpperCase()
      : '';
  const bairro = partes.length >= 4 ? partes[partes.length - 3] : '';
  const endereco = (
    partes.length >= 4 ? partes.slice(0, -3) : partes.slice(0, -2)
  ).join(', ');

  let k = pagina.indexOf('id="tab-description"');
  k = k >= 0 ? pagina.indexOf('>', k) + 1 : -1; // começa depois da tag de abertura
  const descricao = cortar(
    texto(k > 0 ? trecho(pagina, k, pagina.indexOf('</div></div>', k)) : ''),
    4000,
  );
  const descAlta = descricao.toUpperCase();
  const avaliacao =
    dinheiro(texto(campo(pagina, 'Valor de Avaliação'))) || null; // "R$ 0,00 (não informado)" vira vazio
  const caminho = url ? partirUrl(url).caminho : '';
  const categoriaUrl =
    caminho.split('/').length - 1 >= 3 ? caminho.split('/')[2] : '';
  let tipo = TIPOS.get(categoriaUrl) || chave(titulo.split(' ')[0]) || 'outros';
  if (titulo.toLowerCase().startsWith('direitos sobre'))
    tipo = TIPOS.get(categoriaUrl) ?? tipo;

  const textoPagina = texto(pagina);
  const comissao =
    /comiss[ãa]o devida ao leiloeiro de\s*(\d+(?:,\d+)?)\s*%/iu.exec(
      textoPagina,
    );
  const matricula =
    /MATR[IÍ]CULA(?:\(S\))?\s*(?:N[º°O.]*)?\s*:?\s*(\d[\d.]*\d)/.exec(descAlta);
  const cartorio =
    /Cart[óo]rio:\s*([^.|]+)/.exec(descricao) ??
    /CART[ÓO]RIO DE REGISTRO DE IM[ÓO]VEIS DA COMARCA DE ([A-ZÀ-Ú/ ]+)/.exec(
      descAlta,
    );
  const ocupacao = RE_DESOCUPADO.test(descAlta)
    ? 'desocupado'
    : RE_OCUPADO.test(descAlta)
      ? 'ocupado'
      : '';
  const docs: SourceDocumentData[] = [];
  for (const [, href, rotulo] of pagina.matchAll(
    /class="btn-download" href="([^"]+)"[^>]*><span>([^<]+)<\/span>/g,
  )) {
    const t = DOCUMENTOS.get(chave(rotulo));
    if (t && href.startsWith('https://'))
      docs.push({ tipo: t, url: unescapeHtml(href), rotulo: texto(rotulo) });
  }
  const lei = auctionData({
    tipo_venda: texto(
      /<div\s+class="batch-type">(.*?)<\/div>/s.exec(pagina)?.[1] ?? '',
    ),
    leilao: texto(campo(pagina, 'Leilão')),
    lote: texto(campo(pagina, 'Número Lote')),
    comitente: texto(campo(pagina, 'Comitente')).replace(/^[\s.\-–]+$/, ''), // "." no site = não informado
    leiloeiro: texto(campo(pagina, 'Leiloeiro')).split(' | ')[0],
    ocupacao,
    matricula: matricula ? matricula[1] : '',
    cartorio: cartorio ? cartorio[1].trim() : '',
    processo: texto(campo(pagina, 'Processo')).replaceAll('()', '').trim(),
    vara: texto(campo(pagina, 'Vara')),
    comissao_pct: comissao ? numeroBr(comissao[1]) : null,
    incremento: dinheiro(texto(campo(pagina, 'Incremento'))),
    pracas: pracas(pagina),
    documentos: docs,
  });
  const desconto =
    preco && avaliacao ? arredondar((1 - preco / avaliacao) * 100, 2) : null;
  const privativa = area(descricao, 'privativa');
  // "casa de 228 m² em terreno de 332 m²"
  let terreno = area(descricao, String.raw`do\s*terreno`, [
    String.raw`terreno\s*(?:de|com|medindo)\s*NUM\s*UNI`,
  ]);
  let total = area(descricao, 'total');
  if (!(privativa || terreno || total)) {
    // a descrição não traz área: usa a do título ("Apartamento 55 m²")
    const mTit = /(\d[\d.]*(?:,\d+)?)\s*m(?:²|2)(?![\p{L}\p{N}_])/u.exec(
      titulo,
    );
    const v = mTit ? areaBr(mTit[1]) : null;
    // terreno: a área do título é a do terreno, não construção
    if (categoria(tipo) === 'terreno') terreno = v;
    else total = v;
  }
  return capturedProperty({
    fonte: FONTE,
    id_fonte: codigo,
    uf,
    cidade,
    bairro,
    endereco,
    preco,
    valor_avaliacao: avaliacao,
    desconto_pct: desconto,
    modalidade: lei.tipo_venda || 'Leilão',
    tipo,
    area_privativa: privativa,
    area_terreno: terreno,
    area_total: total,
    descricao: cortar(`${titulo}. ${descricao}`, 4000),
    link: caminho ? `${MEGA_BASE}${caminho}` : '',
    data_fonte: hoje || hojeBr(),
    leilao: lei,
  });
}

/** Links dos lotes na página da listagem e se existe próxima página. */
export function linksDaListagem(pagina: string): {
  links: string[];
  temProxima: boolean;
} {
  const links: string[] = [];
  for (const [, href] of pagina.matchAll(
    /href="(https:\/\/www\.megaleiloes\.com\.br\/imoveis\/[^"?#]+)/g,
  )) {
    if (MEGA_RE_LOTE.test(partirUrl(href).caminho) && !links.includes(href))
      links.push(href);
  }
  const atual = /<li class="active"><a[^>]*>(\d+)<\/a>/.exec(pagina);
  const n = atual ? Number(atual[1]) : 1;
  return { links, temProxima: pagina.includes(`pagina=${n + 1}`) };
}

export function categorias(paginaImoveis: string): string[] {
  const vistas: string[] = [];
  for (const [, slug] of paginaImoveis.matchAll(
    /href="https:\/\/www\.megaleiloes\.com\.br\/imoveis\/([a-z0-9-]+)"/g,
  )) {
    if (!vistas.includes(slug)) vistas.push(slug);
  }
  return vistas;
}

// ------------------------------------------------------------------ adaptador
/** Adaptador da porta PropertySource (e importação por link) para a Mega Leilões. */
export class MegaLeiloesSource implements PropertySource, LinkImporter {
  readonly nome = FONTE;
  readonly rotulo = 'Mega Leilões';
  readonly descricao =
    'Leilões judiciais e extrajudiciais (bancos) da Mega Leilões, lidos do site';

  /** web: robots, ritmo e cópia local. */
  constructor(private readonly web: WebFetcher) {}

  recortes(): string[] {
    return [...UFS];
  }

  sitesDoLink(): string[] {
    return ['megaleiloes.com.br'];
  }

  aceitaUrl(url: string): boolean {
    const p = partirUrl(url || '');
    return (
      p.esquema === 'https' &&
      ['www.megaleiloes.com.br', 'megaleiloes.com.br'].includes(p.host) &&
      MEGA_RE_LOTE.test(p.caminho)
    );
  }

  async importarUrl(
    url: string,
    opcoes: { sinal?: AbortSignal } = {},
  ): Promise<CapturedProperty> {
    if (!this.aceitaUrl(url))
      throw new SourceError(
        'link não é de uma oferta de imóvel da Mega Leilões',
      );
    const limpo = MEGA_BASE + partirUrl(url).caminho;
    return interpretarOferta(
      await baixarLote(this.web, limpo, opcoes.sinal),
      limpo,
    );
  }

  async coletar(
    recorte: string,
    opcoes: CollectOptions = {},
  ): Promise<Collection> {
    const uf = recorte.toUpperCase();
    if (opcoes.arquivo !== undefined) {
      // uma página de lote salva (testes ou importação manual)
      const nomeArquivo = opcoes.nomeArquivo ?? '';
      const im = interpretarOferta(
        utf8(opcoes.arquivo),
        nomeArquivo.startsWith('http') ? nomeArquivo : '',
      );
      if (im.uf !== uf)
        throw new SourceError(`o lote é de ${im.uf}, não de ${uf}`);
      return {
        imoveis: [im],
        recorte: uf,
        origem: nomeArquivo || 'arquivo enviado',
        avisos: [],
        completa: true,
      };
    }
    const { limite, relatar } = opcoes;
    const c = await coletarSite(
      this.web,
      {
        de: 'da Mega Leilões',
        acharLotes: async (listas) => {
          const cats = categorias(await listas.baixar(`${MEGA_BASE}/imoveis`));
          if (!cats.length)
            throw new SourceError(
              'não encontrei as categorias de imóveis no site da Mega Leilões',
            );
          const links: string[] = [];
          const vistos = new Set<string>();
          for (const cat of cats) {
            const daCategoria = await listas.paginar(
              {
                nome: `listagem ${cat}/${uf}`,
                endereco: (n) =>
                  `${MEGA_BASE}/imoveis/${cat}/${uf.toLowerCase()}` +
                  (n > 1 ? `?pagina=${n}` : ''),
                ler: (html) => {
                  const p = linksDaListagem(html);
                  return { itens: p.links, temProxima: p.temProxima };
                },
                chave: (link) => link,
                maximo: PAGINAS_MAX,
                vaziaSe404: true, // categoria sem imóveis no estado dá 404: normal
              },
              vistos,
            );
            links.push(...daCategoria);
            relatar?.(`  ${cat}: ${links.length} lotes encontrados até agora`);
            if (limite && links.length >= limite) break;
          }
          return links;
        },
        lerLote: (html, url) => interpretarOferta(html, url),
        manter: (im) => im.uf === uf,
      },
      opcoes,
    );
    return {
      imoveis: c.imoveis,
      recorte: uf,
      origem: `${MEGA_BASE}/imoveis/*/${uf.toLowerCase()}`,
      avisos: c.avisos,
      completa: c.completa,
    };
  }

  descreverModalidade(modalidade: string): string | null {
    const m = (modalidade || '').toLowerCase();
    if (m === 'judicial') {
      return (
        'Leilão judicial: venda determinada pela Justiça num processo. Confira no edital a vara, ' +
        'as praças e o que acontece com as dívidas do imóvel.'
      );
    }
    if (m === 'extrajudicial') {
      return (
        'Leilão extrajudicial: em geral é o banco (comitente) vendendo imóvel retomado por ' +
        'alienação fiduciária (Lei 9.514). Hipótese; confirme no edital.'
      );
    }
    return null;
  }
}
