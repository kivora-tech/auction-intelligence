/**
 * Fonte: leiloeiros que usam a plataforma SOLEON (um adaptador para dezenas de sites).
 *
 * Identificados no piloto de plataformas de 15/11/2026 pela lista oficial de leiloeiros da JUCESP
 * (autorização no README da raiz, "Fontes e autorização de coleta"). Todos os sites têm a mesma estrutura:
 *   /leiloes?page=N           leilões atuais (cartões com título, praças, tipo e situação)
 *   /leilao/<n>/lotes?page=N  lotes de um leilão
 *   /item/<n>/detalhes        página do lote (o que é lido)
 * A página se identifica com <meta name="author" content="SOLEON ...">.
 *
 * Recorte = site do leiloeiro (ex.: "glleiloes.com.br"): os leiloeiros vendem imóveis de vários
 * estados, então "saiu da lista" vale por site, não por UF. Só imóveis entram; veículos e outros
 * bens são ignorados. Os PDFs ficam num servidor cujo robots.txt proíbe robôs: viram links.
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
import { SourceError } from '../../domain/errors.js';
import {
  areaBr,
  chave,
  numeroBr,
  semAcento,
  UFS,
} from '../../../common/domain/normalize.js';
import { baixarLote, coletarSite } from './coleta-de-site.js';
import { unescapeHtml } from './html-text.js';
import {
  utf8,
  RE_ESPACOS,
  strip,
  title,
  fatia,
  arredondar,
  partirUrl,
  dataBr,
} from './equivalentes-python.js';

const FONTE = 'soleon';
const PAGINAS_MAX = 30;

/** Sites Soleon achados no piloto (SP, 15/11/2026). Novos sites: acrescentar aqui. */
export const SOLEON_SITES: readonly string[] = [
  'glleiloes.com.br',
  'bestleiloes.com.br',
  'cencin.com.br',
  '3torresleiloes.com.br',
  'lottileiloes.com.br',
  'tmleiloes.com.br',
  'gspleiloes.com.br',
  'leiloesgold.com.br',
  'machadoleiloeiro.com.br',
  'vegasleiloes.com.br',
  'winleiloes.com.br',
  'cardosoleiloes.com.br',
  'ricoleiloes.com.br',
  'tribunaleiloes.com.br',
  'cravoleiloes.com.br',
  'guariglialeiloes.com.br',
  'leilaoinvestment.com.br',
  'gabrieltorresleiloes.com.br',
  'maximoleiloes.com.br',
  'nossoleilao.com.br',
  'atomazellileiloeira.com.br',
  'desantileiloes.com.br',
  'marcellolemosleiloeiro.com.br',
  'pavanileiloes.com.br',
  'wspleiloes.com.br',
  'amaralleiloes.com.br',
  'andradeleiloes.com.br',
  'benozzati.com.br',
  'bidmax.com.br',
  'clicleiloes.com.br',
  'conceitoleiloes.com.br',
  'danielgarcialeiloes.com.br',
  'editalleiloes.com.br',
  'joaoemilio.com.br',
  'raicherleiloes.com.br',
];

/** Palavra no título -> tipo (vocabulário do classify.ts); a ordem importa ("lote de terreno" antes de "lote"). */
const TIPOS: [string, string][] = [
  ['apartamento', 'apartamento'],
  ['apto', 'apartamento'],
  ['cobertura', 'apartamento'],
  ['sobrado', 'sobrado'],
  ['casa', 'casa'],
  ['residencia', 'casa'],
  ['terreno', 'terreno'],
  ['gleba', 'gleba'],
  ['area', 'terreno'],
  ['sala', 'sala'],
  ['loja', 'loja'],
  ['galpao', 'galpao'],
  ['barracao', 'galpao'],
  ['predio', 'predio'],
  ['edificio', 'predio'],
  ['chacara', 'imovel rural'],
  ['sitio', 'imovel rural'],
  ['fazenda', 'imovel rural'],
  ['imovel rural', 'imovel rural'],
  ['vaga', 'vaga de garagem'],
  ['box', 'vaga de garagem'],
  ['imovel comercial', 'comercial'],
  ['salao', 'salao'],
  ['imovel', 'outros'],
];
const TIPOS_RE: [RegExp, string][] = TIPOS.map(([palavra, tipo]) => [
  new RegExp(`\\b${palavra}\\b`),
  tipo,
]);
const NAO_IMOVEL = [
  'veicul',
  'automove',
  'moto',
  'caminh',
  'carro',
  'maquin',
  'equipament',
  'materia',
  'sucata',
  'semovent',
  'eletro',
  'informatica',
  'mobiliario',
  'joia',
  'embarca',
  'trator',
  'onibus',
  'bens moveis',
];
const DOCUMENTOS: [string, string][] = [
  ['edital', 'edital'],
  ['matricula', 'matricula'],
  ['laudo', 'laudo'],
  ['avaliacao', 'laudo'],
];
const UF_VALIDA = new Set<string>(UFS);

function semWww(s: string): string {
  return s.startsWith('www.') ? s.slice(4) : s;
}

// ------------------------------------------------------------------ leitura

function texto(frag: string | null | undefined): string {
  const semBr = (frag ?? '').replace(/<br\s*\/?>/gi, ' ');
  return strip(
    unescapeHtml(semBr.replace(/<[^>]+>/g, ' ')).replace(RE_ESPACOS, ' '),
  );
}

function dinheiro(t: string | null | undefined): number | null {
  const m = /R\$\s*([\d.]+,\d{2})/.exec(t ?? '');
  return m ? numeroBr(m[1]) : null;
}

/** Valor de '<b>Nome:</b> valor' até a próxima quebra. */
function rotulo(pagina: string, nome: string): string {
  const m = new RegExp(
    `<b>\\s*${nome}\\s*:?\\s*</b>(.*?)(?:<br|</p>|</div>|<b>)`,
    'siu',
  ).exec(pagina);
  return m ? texto(m[1]) : '';
}

function tipoDe(titulo: string): string | null {
  let t = chave(titulo);
  if (NAO_IMOVEL.some((p) => t.includes(p))) return null;
  t = t.replace(/^(lote \d+ )?(direitos (sobre|de|do|da) (o |a )?)/, '');
  return TIPOS_RE.find(([re]) => re.test(t))?.[1] ?? null;
}

// "\b" do Python depois de "m²"/"m2": "²" e "2" contam como letra lá, então vale "sem letra depois"
const NUM = '(\\d[\\d.]*(?:,\\d+)?)';
const UNI = '\\s*m(?:²|2)(?![\\p{L}\\p{N}_])';

function area(txt: string, nomes: string): number | null {
  const padroes = [
    `${NUM}${UNI}\\s*(?:de\\s*)?(?:área\\s*)?(?:${nomes})`,
    `(?:${nomes})\\s*(?:de|com)?\\s*${NUM}${UNI}`,
  ];
  for (const padrao of padroes) {
    const m = new RegExp(padrao, 'iu').exec(txt);
    if (m && areaBr(m[1])) return areaBr(m[1]);
  }
  return null;
}

function bairro(titulo: string): string {
  const m =
    /(?<![\p{L}\p{N}_])Bairro\s+([A-ZÀ-Ú][\p{L}\p{N}_À-ú'. ]+?)(?=\s+-|\s+em\s|\s*\(|\s*,|$)/u.exec(
      titulo,
    );
  return m ? strip(m[1]) : '';
}

/**
 * O endereço real do lote. Alguns leiloeiros listam lotes hospedados no site de outro do mesmo
 * grupo (ex.: gabrieltorresleiloes lista lotes de 3torresleiloes); montar com o domínio da coleta dá 404.
 */
function linkDoLote(url: string, dominio: string, itemId: string): string {
  const m = /^(https:\/\/[^/?#]+\/item\/\d+\/detalhes)/.exec(url ?? '');
  return m ? m[1] : `https://www.${dominio}/item/${itemId}/detalhes`;
}

/** Lê a página de um lote. Devolve null se o lote não for imóvel. Formato estranho: SourceError. */
export function interpretarLote(
  pagina: string,
  url: string,
  dominio: string,
  hoje?: string,
): CapturedProperty | null {
  const autor = /<meta name="author" content="([^"]*)"/.exec(pagina)?.[1] ?? '';
  if (!autor.toLowerCase().includes('soleon')) {
    throw new SourceError(
      'a página não é de um site da plataforma Soleon (formato mudou?)',
    );
  }
  const mId =
    /\/item\/(\d+)\/detalhes/.exec(url ?? '') ??
    /<option value="(\d+)" selected/.exec(pagina);
  const descMeta = unescapeHtml(
    /<meta name="description" content="([^"]*)"/.exec(pagina)?.[1] ?? '',
  );
  const titulo = strip(descMeta.replace(/^\s*lote\s*\d+\s*-\s*/i, ''));
  const cidadeUf = rotulo(pagina, 'Cidade');
  if (!(mId && titulo))
    throw new SourceError('lote Soleon sem número ou título (formato mudou?)');
  const matricula = rotulo(pagina, 'Matrícula');
  const md = /<b>\s*Descrição:\s*<\/b>(.*?)<\/div>/s.exec(pagina);
  const descricao = md ? fatia(texto(md[1]), 0, 4000) : '';
  let tipo =
    tipoDe(titulo) || (matricula ? tipoDe(fatia(descricao, 0, 200)) : null);
  if (tipo === 'outros' && descricao) {
    // título genérico ("Imóvel em ..."): a descrição diz o tipo
    tipo = tipoDe(fatia(descricao, 0, 300)) || tipo;
  }
  if (tipo === null) return null; // veículo, máquina, "lote diverso"...: não é imóvel
  if (!cidadeUf)
    throw new SourceError('lote de imóvel sem cidade (formato mudou?)');
  const partes = cidadeUf.split('/').map(strip).filter(Boolean);
  const ultima = partes.length ? partes[partes.length - 1].toUpperCase() : '';
  const uf = UF_VALIDA.has(ultima) ? ultima : '';
  if (!uf) throw new SourceError(`UF não reconhecida em '${cidadeUf}'`);
  const cidade = semAcento(partes[0]).toUpperCase();
  const preco = dinheiro(
    texto(/id="lance_inicial"[^>]*>(.*?)<\/h3>/s.exec(pagina)?.[1] ?? ''),
  );
  const avaliacao = dinheiro(
    texto(
      /Valor de Avalia[çc][ãa]o:\s*<\/strong>(.*?)<\/h6>/s.exec(pagina)?.[1] ??
        '',
    ),
  );

  const pracas: AuctionRoundData[] = [];
  const RE_PRACA =
    /Data\s*(?:(\d)º\s*)?Leil[ãa]o:\s*<\/strong>\s*(\d{2}\/\d{2}\/\d{4})\s*(\d{2}:\d{2})/g;
  for (const m of pagina.matchAll(RE_PRACA)) {
    const janela = fatia(pagina, m.index + m[0].length, 400);
    // como no Python: "Lance Inicial:" sem o resto do padrão quebra (lá, AttributeError)
    const valor = /Lance Inicial:/.test(janela)
      ? dinheiro(
          texto(/Lance Inicial:\s*<\/strong>(.*?)<\/h6>/s.exec(janela)![1]),
        )
      : null;
    const [d, mes, a] = m[2].split('/');
    let numero = m[1] ? Number(m[1]) : 1;
    while (pracas.some((p) => p.numero === numero)) numero += 1;
    pracas.push({ numero, data: `${a}-${mes}-${d}T${m[3]}`, valor });
  }
  let tipoVenda = '';
  const mt =
    /<h6 class="text-center">\s*(LEIL[ÃA]O [A-ZÁ-Ú]+|VENDA DIRETA)\s*<\/h6>/.exec(
      pagina,
    );
  if (mt)
    tipoVenda = title(mt[1])
      .replaceAll('Leilão ', '')
      .replaceAll('Leilao ', '');
  const leiloeiro = texto(
    /LEILOEIRO OFICIAL<\/h5>(.*?)<br/s.exec(pagina)?.[1] ?? '',
  );
  const comissao = /Comiss[ãa]o\s*(?:\(\s*|:\s*)(\d+(?:,\d+)?)\s*%/.exec(
    texto(pagina),
  );
  const incremento = dinheiro(
    /Incremento M[íi]nimo:\s*([^<]+)/.exec(pagina)?.[1] ?? '',
  );
  const docs: SourceDocumentData[] = [];
  const blocoDocs = pagina.slice(pagina.indexOf('class="arquivos-lote'));
  const RE_DOC =
    /<a class="btn btn-block[^"]*" href="(https:\/\/[^"]+)"[^>]*>(.*?)<\/a>/gs;
  for (const [, href, rot] of fatia(blocoDocs, 0, 6000).matchAll(RE_DOC)) {
    const r = chave(texto(rot));
    const t = DOCUMENTOS.find(([p]) => r.includes(p))?.[1];
    if (t && !docs.some((doc) => doc.tipo === t))
      docs.push({ tipo: t, url: unescapeHtml(href), rotulo: texto(rot) });
  }
  const descUp = descricao.toUpperCase();
  const ocupacao = /(?<![\p{L}\p{N}_])DESOCUPAD[OA](?![\p{L}\p{N}_])/u.test(
    descUp,
  )
    ? 'desocupado'
    : /(?<![\p{L}\p{N}_])OCUPAD[OA](?![\p{L}\p{N}_])/u.test(descUp)
      ? 'ocupado'
      : '';
  const textoAreas = `${titulo}. ${descricao}`;
  const privativa = area(textoAreas, 'privativa');
  let terreno = area(textoAreas, 'terreno');
  let total = area(textoAreas, 'total|constru[íi]da|a\\.c\\.');
  if (!(privativa || terreno || total)) {
    // só o título tem a área ("Terreno ... 40.750,0m²")
    const mTit = /(\d[\d.]*(?:,\d+)?)\s*m(?:²|2)(?![\p{L}\p{N}_])/u.exec(
      titulo,
    );
    if (mTit) {
      if (['terreno', 'gleba', 'imovel rural'].includes(tipo))
        terreno = areaBr(mTit[1]);
      else total = areaBr(mTit[1]);
    }
  }
  const endereco = rotulo(pagina, 'Endereço');
  const itemId = mId[1];
  const lei = auctionData({
    tipo_venda: tipoVenda,
    leilao: '',
    lote: title(
      texto(/<option value="\d+" selected>([^<]+)/.exec(pagina)?.[1] ?? ''),
    ),
    comitente: rotulo(pagina, 'Comitente'),
    leiloeiro,
    ocupacao,
    matricula,
    comissao_pct: comissao ? numeroBr(comissao[1]) : null,
    incremento,
    pracas,
    documentos: docs,
  });
  return capturedProperty({
    fonte: FONTE,
    id_fonte: `${dominio}:${itemId}`,
    uf,
    cidade,
    bairro: bairro(titulo),
    endereco,
    preco,
    valor_avaliacao: avaliacao,
    desconto_pct:
      preco && avaliacao && preco <= avaliacao
        ? arredondar((1 - preco / avaliacao) * 100, 2)
        : null,
    modalidade: tipoVenda || 'Leilão',
    tipo,
    area_privativa: privativa,
    area_terreno: terreno,
    area_total: total,
    descricao: fatia(`${titulo}. ${descricao}`, 0, 4000),
    link: linkDoLote(url, dominio, itemId),
    data_fonte: hoje || dataBr(new Date()),
    leilao: lei,
  });
}

/** Cartão de leilão da página /leiloes. */
export interface CartaoLeilao {
  url: string;
  titulo: string;
  texto: string;
  encerrado: boolean;
}

/** Cartões de leilão: link, título e se está encerrado. */
export function leiloesDaPagina(pagina: string): CartaoLeilao[] {
  const saida: CartaoLeilao[] = [];
  const partes = pagina
    .split(/class="[^"]*(?<![\p{L}\p{N}_])box-leilao(?![\p{L}\p{N}_])[^"]*"/u)
    .slice(1);
  for (const p of partes) {
    const link = /href="(https?:\/\/[^"]*\/leilao\/\d+\/lotes)"/.exec(p);
    if (!link || saida.some((s) => s.url === link[1])) continue;
    const txt = texto(fatia(p, 0, 4000));
    const titulo = texto(/card-title[^>]*>(.*?)<\/h6>/s.exec(p)?.[1] ?? '');
    const encerrado =
      /(?<![\p{L}\p{N}_])(?:Encerrad[oa]|Finalizad[oa]|Cancelad[oa])(?![\p{L}\p{N}_])/u.test(
        fatia(txt, 0, 800),
      );
    saida.push({ url: link[1], titulo, texto: txt, encerrado });
  }
  return saida;
}

export function itensDaPagina(pagina: string): string[] {
  const vistos: string[] = [];
  for (const [, href] of pagina.matchAll(
    /href="(https?:\/\/[^"]*\/item\/\d+\/detalhes)/g,
  )) {
    if (!vistos.includes(href)) vistos.push(href);
  }
  return vistos;
}

export function podeTerImovel(
  cartao: Pick<CartaoLeilao, 'titulo' | 'texto'>,
): boolean {
  const t = chave(`${cartao.titulo} ${fatia(cartao.texto, 0, 300)}`);
  if (t.includes('imove') || tipoDe(cartao.titulo)) return true;
  return !NAO_IMOVEL.some((p) => t.includes(p)); // título neutro: abre para conferir
}

// ------------------------------------------------------------------ adaptador

/** Adaptador da porta PropertySource para os leiloeiros da plataforma Soleon. */
export class SoleonSource implements PropertySource, LinkImporter {
  readonly nome = FONTE;
  readonly rotulo = 'Leiloeiros Soleon';
  readonly descricao = `${SOLEON_SITES.length} leiloeiros que usam a plataforma Soleon (judiciais e extrajudiciais), lidos dos sites`;
  private readonly sites: string[];

  constructor(
    private readonly web: WebFetcher,
    sites?: readonly string[],
  ) {
    this.sites = sites?.length ? [...sites] : [...SOLEON_SITES];
  }

  recortes(): string[] {
    return [...this.sites];
  }

  private dominio(url: string): string {
    return semWww(partirUrl(url ?? '').host.toLowerCase());
  }

  sitesDoLink(): string[] {
    return [...this.sites];
  }

  aceitaUrl(url: string): boolean {
    const p = partirUrl(url ?? '');
    return (
      p.esquema === 'https' &&
      this.sites.includes(this.dominio(url)) &&
      /^\/item\/\d+\/detalhes\/?$/.test(p.caminho)
    );
  }

  async importarUrl(
    url: string,
    opcoes?: { sinal?: AbortSignal },
  ): Promise<CapturedProperty> {
    if (!this.aceitaUrl(url))
      throw new SourceError(
        'link não é de um lote de um site Soleon conhecido',
      );
    const dominio = this.dominio(url);
    const limpo = `https://www.${dominio}${partirUrl(url).caminho}`;
    const im = interpretarLote(
      await baixarLote(this.web, limpo, opcoes?.sinal),
      limpo,
      dominio,
    );
    if (im === null) throw new SourceError('este lote não é um imóvel');
    return im;
  }

  async coletar(
    recorte: string,
    opcoes: CollectOptions = {},
  ): Promise<Collection> {
    const dominio = semWww(recorte.toLowerCase());
    if (opcoes.arquivo != null) {
      // uma página de lote salva (testes)
      const nomeArquivo = opcoes.nomeArquivo ?? '';
      const im = interpretarLote(
        utf8(opcoes.arquivo),
        nomeArquivo.startsWith('http') ? nomeArquivo : '',
        dominio,
      );
      return {
        imoveis: im ? [im] : [],
        recorte: dominio,
        origem: nomeArquivo || 'arquivo enviado',
        avisos: [],
        completa: true,
      };
    }
    const { limite, relatar } = opcoes;
    const base = `https://www.${dominio}`;
    const c = await coletarSite(
      this.web,
      {
        de: `de ${dominio}`,
        acharLotes: async (listas) => {
          const leiloes = await listas.paginar({
            nome: `${dominio} leilões`,
            endereco: (n) => `${base}/leiloes?page=${n}`,
            ler: (html) => ({ itens: leiloesDaPagina(html) }),
            chave: (l) => l.url,
            maximo: PAGINAS_MAX,
          });
          const abertos = leiloes.filter(
            (l) => !l.encerrado && podeTerImovel(l),
          );
          relatar?.(
            `  ${dominio}: ${leiloes.length} leilões, ${abertos.length} abertos com possível imóvel`,
          );
          const itens: string[] = [];
          const vistos = new Set<string>();
          for (const l of abertos) {
            const doLeilao = await listas.paginar(
              {
                nome: l.url,
                endereco: (n) => `${l.url}?page=${n}`,
                ler: (html) => ({ itens: itensDaPagina(html) }),
                chave: (item) => item,
                maximo: PAGINAS_MAX,
              },
              vistos,
            );
            itens.push(...doLeilao);
            if (limite && itens.length >= limite) break;
          }
          return itens;
        },
        lerLote: (html, url) => interpretarLote(html, url, dominio),
      },
      opcoes,
    );
    return {
      imoveis: c.imoveis,
      recorte: dominio,
      origem: `${base}/leiloes`,
      avisos: c.avisos,
      completa: c.completa,
    };
  }

  descreverModalidade(modalidade: string): string | null {
    const m = (modalidade ?? '').toLowerCase();
    if (m === 'judicial') {
      return 'Leilão judicial: venda determinada pela Justiça num processo. Confira no edital a vara, as praças e as dívidas.';
    }
    if (m === 'extrajudicial') {
      return 'Leilão extrajudicial: em geral banco ou empresa vendendo imóvel retomado. Hipótese; confirme no edital.';
    }
    if (m === 'venda direta')
      return 'Venda direta: compra sem disputa de lances, nas condições do edital.';
    return null;
  }
}
