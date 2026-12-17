/**
 * Fonte: Biasi Leilões (biasileiloes.com.br), leilões e vendas diretas de bancos (Santander, Itaú,
 * Sicoob, Rodobens...), em geral imóveis retomados por alienação fiduciária.
 *
 * Coleta de um estado (recorte = UF), só com pedidos GET pelo WebFetcher (robots.txt, ritmo, cópia local).
 * robots.txt e termos de uso sem impedimento (mapa de fontes de 15/11/2026, conferido de novo em
 * 11/12/2026; resumo no README da raiz, "Fontes e autorização de coleta"):
 * 1. a página inicial lista os leilões abertos (/leilao/<n>/<nome>);
 * 2. a página de cada leilão traz, num seletor, TODOS os lotes dele (/lotes/<id>/<nome>), e o nome do lote
 *    termina na cidade e na UF ("...-sorocaba-sp"): só os lotes do estado são pedidos;
 * 3. a página do lote é lida (preço, praças, ocupação, matrícula, cartório, condições de pagamento, PDFs).
 * O sitemap tem ~20 mil lotes, quase todos encerrados: não é usado.
 *
 * "Valor alvo do banco" não é avaliação: vai para a descrição, e valor_avaliacao fica vazio.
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
  ESPACO,
  RE_ESPACOS,
  strip,
  fatia,
  arredondar,
  partirUrl,
  dataBr,
  agoraIso,
  inicioDoDia,
} from './equivalentes-python.js';

const FONTE = 'biasi';
const BASE = 'https://www.biasileiloes.com.br';
const HOSTS = ['www.biasileiloes.com.br', 'biasileiloes.com.br'];
const RE_LOTE = /^\/lotes\/(\d+)\/([a-z0-9-]+)\/?$/;
const RE_LEILAO = /href="(\/leilao\/(\d+)\/[a-z0-9-]+)"/g;
/** Palavra no título -> tipo (vocabulário do classify.ts); a ordem importa. */
const TIPOS: [string, string][] = [
  ['apartamento', 'apartamento'],
  ['apto', 'apartamento'],
  ['cobertura', 'apartamento'],
  ['sobrado', 'sobrado'],
  ['casa', 'casa'],
  ['terreno', 'terreno'],
  ['lote', 'terreno'],
  ['gleba', 'gleba'],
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
  ['area rural', 'imovel rural'],
  ['vaga', 'vaga de garagem'],
  ['box', 'vaga de garagem'],
  ['imovel comercial', 'comercial'],
  ['salao', 'salao'],
  ['imovel', 'outros'],
];
const TIPOS_RE: [RegExp, string][] = TIPOS.map(([palavra, tipo]) => [
  new RegExp(`\\b${palavra}`),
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
];
const DOCUMENTOS: [string, string][] = [
  ['edital', 'edital'],
  ['matricula', 'matricula'],
  ['laudo', 'laudo'],
  ['avaliacao', 'laudo'],
];
const UF_VALIDA = new Set<string>(UFS);

const RE_BARRAS = new RegExp(`(?:[${ESPACO}]*\\|[${ESPACO}]*)+`, 'g');

// ------------------------------------------------------------------ leitura

function texto(frag: string | null | undefined): string {
  let f = (frag ?? '').replace(
    /<script.*?<\/script>|<style.*?<\/style>/gis,
    ' ',
  );
  f = f.replace(/<br\s*\/?>|<\/p>|<\/li>/gi, ' | ');
  const t = unescapeHtml(f.replace(/<[^>]+>/g, ' '))
    .replace(RE_ESPACOS, ' ')
    .replace(/^[ |]+|[ |]+$/g, '');
  return t.replace(RE_BARRAS, ' | ');
}

function dinheiro(t: string | null | undefined): number | null {
  const m = /R\$\s*([\d.]+,\d{2})/.exec(t ?? '');
  return m ? numeroBr(m[1]) : null;
}

function meta(pagina: string, prop: string): string {
  const m = new RegExp(`<meta property="${prop}" content="([^"]*)"`).exec(
    pagina,
  );
  return m ? strip(unescapeHtml(m[1])) : '';
}

/** Campo estruturado "<strong>Rótulo: </strong><span>valor</span>" (nem todo lote tem). */
function campo(pagina: string, rotulo: string): string {
  const m = new RegExp(
    `<strong>\\s*${rotulo}\\s*:?\\s*</strong>\\s*(?:<span>)?(.*?)(?:</span>|</p>|<br)`,
    'siu',
  ).exec(pagina);
  return m ? texto(m[1]) : '';
}

/** [matrícula, cartório]: campo estruturado ou, se não houver, o que a descrição diz. */
export function matriculaDoLote(corpo: string, txt: string): [string, string] {
  const mat = campo(corpo, 'Matr[íi]cula');
  const cart = campo(corpo, 'Cart[óo]rio de Registro');
  if (mat) return [mat, cart];
  const m = new RegExp(
    '(?:Matr[íi]cula(?:\\(s\\))?\\s*:?\\s*(?:n[º°o.]*)?|matriculad[oa]\\s+sob\\s+(?:o\\s+)?n[º°o.]*)' +
      '\\s*(\\d[\\d.]*\\d)(?:\\s+d[oa]\\s+([^\\n]+?)\\s*[.,;](?:\\s|$))?',
    'iu',
  ).exec(txt);
  if (!m) return ['', ''];
  let cartorio = strip(m[2] ?? '');
  if (!cartorio) {
    const c = /Cart[óo]rio\s*:\s*([^\n]+?)\.(?:\s|$)/iu.exec(
      fatia(txt, m.index + m[0].length, 200),
    );
    cartorio = c ? strip(c[1]) : '';
  }
  return [m[1], cartorio];
}

function area(txt: string, nome: string): number | null {
  // "\b" do Python no fim: "²", "2", "s", "a" contam como letra lá, então vale "sem letra depois"
  const m = new RegExp(
    `[áa]rea\\s+(?:de\\s+)?${nome}\\s*:?\\s*(?:de\\s+)?([\\d.,]+)\\s*(m²|m2|hectares?|ha)(?![\\p{L}\\p{N}_])`,
    'iu',
  ).exec(txt);
  if (!m) return null;
  const v = areaBr(m[1]);
  return v !== null && m[2].toLowerCase().startsWith('h')
    ? arredondar(v * 10000, 2)
    : v;
}

/** Datas do quadro de lance. O valor só é mostrado para a praça atual (o "Lance Inicial"). */
function pracasDoLance(
  caixaLance: string,
  preco: number | null,
  agora: string,
): AuctionRoundData[] {
  let datas: [number, string][] = [
    ...caixaLance.matchAll(
      /(\d)\s*[º°]\s*Leil[ãa]o\s+dia\s+(\d{2})\/(\d{2})\/(\d{4})\s*às\s*(\d{2})h(\d{2})/g,
    ),
  ].map(([, n, d, mes, a, h, mi]) => [
    Number(n),
    `${a}-${mes}-${d}T${h}:${mi}`,
  ]);
  if (!datas.length) {
    datas = [
      ...caixaLance.matchAll(
        /Data:\s*(\d{2})\/(\d{2})\/(\d{4})\s*às\s*(\d{2})h(\d{2})/g,
      ),
    ]
      .map(([, d, mes, a, h, mi]): [number, string] => [
        1,
        `${a}-${mes}-${d}T${h}:${mi}`,
      ])
      .slice(0, 1);
  }
  if (!datas.length) return [];
  const atual = (datas.find(([, dt]) => dt >= agora) ??
    datas[datas.length - 1])[0];
  return datas.map(([numero, data]) => ({
    numero,
    data,
    valor: numero === atual ? preco : null,
  }));
}

/** [endereço, bairro, cidade, UF] pela descrição curta: "<título>. Rua X, 12, Bairro, Cidade/UF. Lance...". */
export function enderecoDoLote(
  pagina: string,
  titulo: string,
): [string, string, string, string] {
  const desc = meta(pagina, 'og:description');
  const resto = desc.startsWith(titulo)
    ? desc.slice(titulo.length).replace(/^[. ]+/, '')
    : '';
  const linha = resto
    .split(/\.\s+(?:Lance|Leil)|…/)[0]
    .replace(/^[ .]+|[ .]+$/g, '');
  const partes = linha.split(',').map(strip).filter(Boolean);
  const m = partes.length
    ? /^([^\n]+)\/([A-Z]{2})$/.exec(partes[partes.length - 1])
    : null;
  if (m && partes.length >= 2)
    return [
      partes.slice(0, -2).join(', '),
      partes[partes.length - 2],
      strip(m[1]),
      m[2],
    ];
  const t = /\s([^-]+?)\/([A-Z]{2})\s*$/.exec(titulo); // cidade/UF pelo título ("... - Itanhaém/SP")
  const tCidade = t ? strip(t[1].replace(/^[^\n]*\s(?:em|-)\s+/, '')) : '';
  if (partes.length >= 3 && t && partes[partes.length - 1] === t[2]) {
    // "Rua X, 179, Bairro, SP": sem cidade
    return [
      partes.slice(0, -2).join(', '),
      partes[partes.length - 2],
      tCidade,
      t[2],
    ];
  }
  const pedacos = titulo.split(' - ').map(strip);
  return [
    '',
    pedacos.length >= 3 ? pedacos[pedacos.length - 2] : '',
    tCidade,
    t ? t[2] : '',
  ];
}

function tipoDe(titulo: string): string {
  const t = chave(titulo.split(' - ')[0]);
  return TIPOS_RE.find(([re]) => re.test(t))?.[1] ?? 'outros';
}

/** Lê a página de um lote. Campo obrigatório ausente: SourceError. */
export function interpretarLote(
  pagina: string,
  url = '',
  hoje?: string,
): CapturedProperty {
  const canon =
    /<link rel="canonical" href="([^"]+)"/.exec(pagina)?.[1] ?? (url || '');
  const m = RE_LOTE.exec(partirUrl(canon).caminho);
  const cab = unescapeHtml(/<title>(.*?)<\/title>/s.exec(pagina)?.[1] ?? '');
  const mt = /^\s*([^\n]+?)\s*\|\s*Lote\s+([\p{L}\p{N}_]+)\s*\|/u.exec(cab);
  if (!(m && mt))
    throw new SourceError(
      'página da Biasi sem endereço do lote ou título (formato mudou?)',
    );
  const idLote = m[1];
  const titulo = strip(mt[1]);
  const numLote = mt[2];
  const [endereco, bairro, cidade, uf] = enderecoDoLote(
    pagina,
    meta(pagina, 'og:title') || titulo,
  );
  if (!UF_VALIDA.has(uf) || !cidade) {
    throw new SourceError(
      `lote ${idLote} da Biasi sem cidade/UF reconhecível (formato mudou?)`,
    );
  }

  const limpa = pagina.replace(
    /<script.*?<\/script>|<style.*?<\/style>/gis,
    ' ',
  );
  const i = limpa.indexOf('fa-calendar');
  const caixaLance = i >= 0 ? texto(fatia(limpa, i, 4000)) : '';
  const preco = dinheiro(
    /Lance Inicial\s*-\s*R\$\s*[\d.,]+/.exec(caixaLance)?.[0] ?? '',
  );
  const incremento = dinheiro(
    /Incremento M[íi]nimo\s*-\s*R\$\s*[\d.,]+/.exec(caixaLance)?.[0] ?? '',
  );
  const agora = hoje ? inicioDoDia(hoje) : agoraIso();
  const pracas = pracasDoLance(caixaLance, preco, agora);

  const j = limpa.indexOf('Informações sobre o Lote');
  const bloco =
    j >= 0
      ? /<div class="panel-body col-md-6 col-sm-12 mt-4">(.*?)<\/div>/s.exec(
          limpa.slice(j),
        )
      : null;
  const corpo = bloco ? bloco[1] : '';
  const txt = texto(corpo);
  const pagamento =
    />\s*Forma de pagamento\s*<\/p>\s*<\/div>\s*<div class="panel-body"[^>]*>(.*?)<\/div>/s.exec(
      limpa,
    );
  const alvo = /Valor alvo do Banco[^<]*/.exec(limpa);
  const partes = [`${titulo}.`, txt];
  if (pagamento)
    partes.push(
      `Formas de pagamento oferecidas pelo vendedor: ${texto(pagamento[1])}`,
    );
  if (alvo) partes.push(texto(alvo[0]));
  const descricao = fatia(partes.filter(Boolean).join(' | '), 0, 6000);

  const [matricula, cartorio] = matriculaDoLote(corpo, txt);
  const situacao = chave(
    /class="situacao-label">([^<]*)</.exec(limpa)?.[1] ?? '',
  );
  const ocupacao = situacao.includes('desocupado')
    ? 'desocupado'
    : situacao.includes('ocupado')
      ? 'ocupado'
      : '';
  const comitente = strip(
    unescapeHtml(/alt="Logo de ([^"]*)"/.exec(limpa)?.[1] ?? ''),
  );
  const leilaoNome = chave(
    texto(
      /<a class="azul-Biasi" href="\/leilao\/[^"]*">(.*?)<\/a>/s.exec(
        limpa,
      )?.[1] ?? '',
    ),
  );
  let modalidade: string;
  if (
    caixaLance.includes('Envio de Proposta') ||
    leilaoNome.includes('venda direta')
  )
    modalidade = 'Venda direta';
  else if (
    /\bjudicial\b/.test(leilaoNome) ||
    /vara|tribunal|justi[çc]a/iu.test(comitente)
  )
    modalidade = 'Judicial';
  else modalidade = 'Extrajudicial';
  const docs: SourceDocumentData[] = [];
  const RE_DOC =
    /<a[^>]+href="(https:\/\/[^"]+)"[^>]*>\s*<div class="file-center">.*?<span>([^<]+)<\/span>/gs;
  for (const [, href, rot] of limpa.matchAll(RE_DOC)) {
    const t = DOCUMENTOS.find(([k]) =>
      chave(unescapeHtml(rot)).includes(k),
    )?.[1];
    if (t)
      docs.push({
        tipo: t,
        url: unescapeHtml(href),
        rotulo: strip(unescapeHtml(rot)),
      });
  }
  const lei = auctionData({
    tipo_venda: modalidade,
    leilao: /id="bid" value="(\d+)"/.exec(limpa)?.[1] ?? '',
    lote: numLote,
    comitente,
    leiloeiro: 'Biasi Leilões',
    ocupacao,
    matricula,
    cartorio,
    incremento,
    pracas,
    documentos: docs,
  });
  const privativa =
    areaBr(campo(corpo, 'Área Privativa').replace(/m²|m2/g, '')) ||
    area(txt, 'privativa');
  return capturedProperty({
    fonte: FONTE,
    id_fonte: idLote,
    uf,
    cidade: semAcento(cidade).toUpperCase(),
    bairro,
    endereco,
    preco,
    valor_avaliacao: null,
    desconto_pct: null,
    modalidade,
    tipo: tipoDe(titulo),
    area_privativa: privativa,
    area_terreno: area(txt, '(?:de\\s+)?terreno'),
    area_total: area(txt, 'total'),
    descricao,
    link: canon,
    data_fonte: hoje || dataBr(new Date()),
    leilao: lei,
  });
}

/** Caminhos dos leilões listados na página inicial, na ordem e sem repetir. */
export function leiloesAbertos(pagina: string): string[] {
  const vistos = new Set<string>();
  const saida: string[] = [];
  for (const [, caminho, n] of pagina.matchAll(RE_LEILAO)) {
    if (!vistos.has(n)) {
      vistos.add(n);
      saida.push(caminho);
    }
  }
  if (!saida.length)
    throw new SourceError(
      'a página inicial da Biasi não listou nenhum leilão (formato mudou?)',
    );
  return saida;
}

/** Lote listado no seletor da página de um leilão. */
export interface LoteDoLeilao {
  id: string;
  caminho: string;
  /** UF pelo fim do nome ("...-sorocaba-sp"); '' se não for uma UF. */
  uf: string;
  nome: string;
}

/** Todos os lotes do leilão pelo seletor da página. */
export function lotesDoLeilao(pagina: string): LoteDoLeilao[] {
  const vistos = new Set<string>();
  const saida: LoteDoLeilao[] = [];
  for (const [, id, caminho] of pagina.matchAll(
    /<option value="(\d+)" data-url="(\/lotes\/\d+\/[a-z0-9-]+)"/g,
  )) {
    if (vistos.has(id)) continue;
    vistos.add(id);
    const nome = caminho.slice(caminho.lastIndexOf('/') + 1);
    const uf = nome.slice(nome.lastIndexOf('-') + 1).toUpperCase();
    saida.push({ id, caminho, uf: UF_VALIDA.has(uf) ? uf : '', nome });
  }
  return saida;
}

function pareceImovel(nome: string): boolean {
  const n = nome.replaceAll('-', ' ');
  return !NAO_IMOVEL.some((p) => n.includes(p));
}

// ------------------------------------------------------------------ adaptador

/** Adaptador da porta PropertySource (e importação por link) para a Biasi Leilões. */
export class BiasiSource implements PropertySource, LinkImporter {
  readonly nome = FONTE;
  readonly rotulo = 'Biasi Leilões';
  readonly descricao =
    'Leilões e vendas diretas de bancos (Santander, Itaú, Sicoob...) da Biasi Leilões, lidos do site';

  constructor(private readonly web: WebFetcher) {}

  recortes(): string[] {
    return [...UFS].sort();
  }

  sitesDoLink(): string[] {
    return ['biasileiloes.com.br'];
  }

  aceitaUrl(url: string): boolean {
    const p = partirUrl(url ?? '');
    return (
      p.esquema === 'https' && HOSTS.includes(p.host) && RE_LOTE.test(p.caminho)
    );
  }

  async importarUrl(
    url: string,
    opcoes?: { sinal?: AbortSignal },
  ): Promise<CapturedProperty> {
    if (!this.aceitaUrl(url))
      throw new SourceError('link não é de um lote da Biasi Leilões');
    const endereco = BASE + partirUrl(url).caminho;
    return interpretarLote(
      await baixarLote(this.web, endereco, opcoes?.sinal),
      endereco,
    );
  }

  async coletar(
    recorte: string,
    opcoes: CollectOptions = {},
  ): Promise<Collection> {
    const uf = recorte.toUpperCase();
    if (!UF_VALIDA.has(uf))
      throw new SourceError(
        `recorte inválido para a Biasi: ${recorte} (use a sigla do estado)`,
      );
    if (opcoes.arquivo != null) {
      const nomeArquivo = opcoes.nomeArquivo ?? '';
      const im = interpretarLote(utf8(opcoes.arquivo), nomeArquivo);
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
    const { relatar } = opcoes;
    const origem = `${BASE}/`;
    const c = await coletarSite(
      this.web,
      {
        de: 'da Biasi',
        acharLotes: async (listas) => {
          const leiloes = leiloesAbertos(await listas.baixar(origem));
          const candidatos: string[] = [];
          const vistos = new Set<string>();
          for (const caminho of leiloes) {
            // leilão não lido vira aviso: os lotes dele não podem ser marcados como saídos
            const lotes = await listas.abrir(BASE + caminho, lotesDoLeilao);
            for (const l of lotes ?? []) {
              if (l.uf === uf && !vistos.has(l.id) && pareceImovel(l.nome)) {
                vistos.add(l.id);
                candidatos.push(BASE + l.caminho);
              }
            }
          }
          relatar?.(
            `  Biasi ${uf}: ${leiloes.length} leilões abertos, ${candidatos.length} lotes no estado`,
          );
          return candidatos;
        },
        lerLote: (html, url) => interpretarLote(html, url),
        manter: (im) => im.uf === uf,
      },
      opcoes,
    );
    if (c.fora)
      relatar?.(`  Biasi ${uf}: ${c.fora} lotes de outro estado ignorados`);
    return {
      imoveis: c.imoveis,
      recorte: uf,
      origem,
      avisos: c.avisos,
      completa: c.completa,
    };
  }

  descreverModalidade(modalidade: string): string | null {
    const m = (modalidade ?? '').toLowerCase();
    if (m === 'extrajudicial') {
      return (
        'Leilão extrajudicial pela Biasi: em geral imóvel retomado por banco (alienação fiduciária, ' +
        'lei 9.514/97). Hipótese; confirme no edital.'
      );
    }
    if (m === 'venda direta') {
      return 'Venda direta pela Biasi: o vendedor recebe propostas até a data limite. Confirme as regras no edital.';
    }
    if (m === 'judicial')
      return 'Leilão judicial pela Biasi: confira no edital a vara, as praças e as dívidas do imóvel.';
    return null;
  }
}
