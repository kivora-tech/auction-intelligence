/**
 * Fonte: Portal Zuk (portalzuk.com.br), leilões de bancos (Santander, Itaú, Bradesco, Daycoval...),
 * empresas e judiciais.
 *
 * Coleta de um estado (recorte = UF), só com pedidos GET pelo WebFetcher (robots.txt, ritmo, cópia local):
 * 1. a página de listagem do estado traz, para o mapa, a lista de todos os lotes do portal
 *    (`var properties = [...]`, com leilão, lote e coordenadas);
 * 2. os lotes dentro da caixa de coordenadas do estado são lidos pelo link curto /imovel/<leilão>-<lote>,
 *    que o site redireciona para a página do lote; o endereço canônico confirma a UF (fora dela: ignorado).
 * O "Carregar mais" da listagem é um POST com token de sessão e não é usado.
 *
 * A página do lote traz as condições de pagamento do vendedor ("À vista ou Crédito Imobiliário", "Sinal de
 * 20% e saldo em 420 parcelas"); elas entram na descrição para o domínio ler.
 * O bloco promocional de financiamento do banco ("Vai financiar? Leia antes...") fica de fora: não é
 * condição do imóvel.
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
  ehUf,
  numeroBr,
  semAcento,
} from '../../../common/domain/normalize.js';
import { baixarLote, coletarSite } from './coleta-de-site.js';
import { unescapeHtml } from './html-text.js';
import {
  utf8,
  aparar,
  cortar,
  indicePy,
  inteiroPy,
  realPy,
  primeiroJson,
  partirUrl,
  doisDigitos,
  hojeBr,
  agoraIso,
  inicioDoDia,
} from './equivalentes-python.js';

const FONTE = 'zuk';
export const ZUK_BASE = 'https://www.portalzuk.com.br';
const ZUK_RE_LOTE =
  /^\/imovel\/(?:([a-z]{2})\/[^/]+\/[^/]+\/[^/]+\/)?(\d+-\d+)\/?$/;
/**
 * Caixa de coordenadas (lat_min, lat_max, lon_min, lon_max): pega um pouco dos vizinhos, que a UF da
 * página do lote descarta.
 */
const ZUK_CAIXAS: ReadonlyMap<
  string,
  readonly [number, number, number, number]
> = new Map([['SP', [-25.4, -19.7, -53.2, -44.1] as const]]);
const DOCUMENTOS = new Map<string, string>([
  ['edital de venda', 'edital'],
  ['edital', 'edital'],
  ['edital do leilao', 'edital'],
  ['matricula do imovel', 'matricula'],
  ['matricula', 'matricula'],
  ['laudo de avaliacao', 'laudo'],
]);
const TIPOS = new Map<string, string>([
  ['apartamento', 'apartamento'],
  ['casa', 'casa'],
  ['terreno', 'terreno'],
  ['sobrado', 'casa'],
  ['vaga de garagem', 'vaga de garagem'],
  ['galpao', 'galpao'],
  ['predio', 'predio'],
  ['loja', 'loja'],
  ['sala', 'sala'],
  ['sala comercial', 'sala'],
  ['imovel rural', 'imovel rural'],
  ['area rural', 'imovel rural'],
  ['fazenda', 'imovel rural'],
  ['sitio', 'imovel rural'],
  ['chacara', 'imovel rural'],
  ['gleba', 'gleba'],
]);

// ------------------------------------------------------------------ leitura
function texto(frag: string): string {
  let f = (frag || '').replace(
    /<script.*?<\/script>|<style.*?<\/style>|<svg.*?<\/svg>/gis,
    ' ',
  );
  f = f.replace(/<br\s*\/?>|<\/p>|<\/li>/gi, ' | ');
  const t = aparar(
    unescapeHtml(f.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' '),
    ' |',
  );
  return t.replace(/(\s*\|\s*)+/g, ' | ');
}

function dinheiro(t: string): number | null {
  const m = /R\$\s*([\d.]+,\d{2})/.exec(t || '');
  return m ? numeroBr(m[1]) : null;
}

/** HTML do bloco <div class="property-info"> cujo título começa com `titulo`. */
function secao(pagina: string, titulo: string): string {
  const m = new RegExp(
    String.raw`<h3 class="property-info-title">\s*` + titulo,
    'iu',
  ).exec(pagina);
  if (!m) return '';
  const depois = m.index + m[0].length;
  const fim = pagina.indexOf('<h3 class="property-info-title">', depois);
  return fim > 0
    ? pagina.slice(depois, fim)
    : cortar(pagina.slice(depois), 20000);
}

function porId(pagina: string, ident: string): string {
  const m = new RegExp(`id="${ident}"[^>]*>(.*?)</p>`, 's').exec(pagina);
  return m ? texto(m[1]) : '';
}

function pracas(pagina: string): AuctionRoundData[] {
  const i = pagina.indexOf('<ul class="card-action-items">');
  if (i < 0) return [];
  const bloco = pagina.slice(i, indicePy(pagina, pagina.indexOf('</ul>', i)));
  const saida: AuctionRoundData[] = [];
  for (const [, li] of bloco.matchAll(
    /<li class="card-action-item">(.*?)<\/li>/gs,
  )) {
    const t = texto(li);
    const data = /(\d{2})\/(\d{2})\/(\d{2,4})\s*às\s*(\d{1,2})h(\d{2})/.exec(t);
    const valor = dinheiro(t);
    if (!(data && valor)) continue;
    const [, d, mes, a0, h, mi] = data;
    const a = a0.length === 4 ? a0 : '20' + a0;
    const rot = /(\d)º\s*Leil/.exec(t);
    saida.push({
      numero: rot ? Number(rot[1]) : saida.length + 1,
      data: `${a}-${mes}-${d}T${doisDigitos(Number(h))}:${mi}`,
      valor,
    });
  }
  return saida;
}

function areas(pagina: string): Map<string, number> {
  const saida = new Map<string, number>();
  const re =
    /property-featured-item-label">(.*?)<\/span>\s*<span\s+class="property-featured-item-value">(.*?)<\/span>/gs;
  for (const [, rot, val] of pagina.matchAll(re)) {
    const r = chave(texto(rot));
    const v = areaBr(texto(val).replace(/m²|m2/g, ''));
    if (v) saida.set(r.replaceAll('metragem ', ''), v);
  }
  return saida;
}

/** Lê a página de um lote. Campo obrigatório ausente: SourceError. */
export function interpretarLote(
  pagina: string,
  url = '',
  hoje?: string,
): CapturedProperty {
  const canonica = /<link rel="canonical" href="([^"]+)"/.exec(pagina);
  const canon = canonica ? canonica[1] : url || '';
  const m = ZUK_RE_LOTE.exec(partirUrl(canon).caminho);
  const titulo = texto(
    /<h1 class="title">(.*?)<\/h1>/s.exec(pagina)?.[1] ?? '',
  );
  if (!(m && m[1] && titulo)) {
    throw new SourceError(
      'página do Zuk sem endereço canônico do lote ou título (formato mudou?)',
    );
  }
  const uf = m[1].toUpperCase();
  const codigo = m[2];
  if (!ehUf(uf))
    throw new SourceError(`UF não reconhecida no endereço do lote: ${canon}`);
  const migalhas = [
    ...pagina.matchAll(
      /<a class="breadcrumb-item"[^>]*href="[^"]*"[^>]*>(.*?)<\/a>/gs,
    ),
  ].map((x) => texto(x[1]));
  const cidade =
    migalhas.length > 1 ? semAcento(migalhas[1]).toUpperCase() : '';
  const bairro = migalhas.length > 2 ? migalhas[2] : '';
  let endereco = texto(
    /<p class="property-address">(.*?)<\/p>/s.exec(pagina)?.[1] ?? '',
  ).split(' | ')[0];
  endereco = aparar(
    endereco.replace(/\s*-\s*[^-]*-\s*[^/]*\/\s*[A-Z]{2}\s*$/, ''),
    ' -',
  );
  if (!cidade)
    throw new SourceError('página do Zuk sem cidade (formato mudou?)');

  const ps = pracas(pagina);
  const agora = hoje ? inicioDoDia(hoje) : agoraIso();
  const futuras = ps.filter((p) => p.data && p.data >= agora);
  const atual = futuras.length
    ? futuras[0]
    : ps.length
      ? ps[ps.length - 1]
      : null;
  const preco = atual ? atual.valor : null;
  let desconto: number | null = null;
  const cartoes = cortar(
    pagina.slice(
      indicePy(pagina, pagina.indexOf('<ul class="card-action-items">')),
    ),
    6000,
  );
  const pct = [
    ...cartoes.matchAll(/card-property-price-percent">.*?(\d+(?:,\d+)?)\s*</gs),
  ].map((x) => x[1]);
  if (pct.length) desconto = numeroBr(pct[pct.length - 1]);

  const descricaoTxt = texto(
    secao(pagina, 'Descrição do imóvel').split(
      '<ul class="property-description-items">',
    )[0],
  );
  const observacoes = texto(
    secao(pagina, 'Observações').split('<div class="glossary">')[0],
  );
  const formas = [
    ...pagina.matchAll(/<p class="property-payments-item-text">(.*?)<\/p>/gs),
  ].map((x) => texto(x[1]));
  const matriculaTxt = porId(pagina, 'itens_matricula');
  const processo = porId(pagina, 'itens_processo');
  const partes = [titulo + '.', descricaoTxt];
  if (matriculaTxt) partes.push(`Matrícula do imóvel: ${matriculaTxt}`);
  if (observacoes) partes.push(`Observações: ${observacoes}`);
  if (formas.length)
    partes.push(
      'Formas de pagamento oferecidas pelo vendedor: | ' + formas.join(' | '),
    );
  const descricao = cortar(partes.filter((p) => p).join(' | '), 6000);

  const mat = /^\s*([\d.]+)\s*do\s*(.+?)(?:\s*-\s*N[º°] Contribuinte.*)?$/.exec(
    matriculaTxt,
  );
  const comitente = unescapeHtml(
    /<figure class="box-action-bank">.*?alt="([^"]*)"/s.exec(pagina)?.[1] ?? '',
  );
  const status = texto(
    /<span class="property-status-title">(.*?)<\/span>/s.exec(pagina)?.[1] ??
      '',
  ).toLowerCase();
  const ocupacao = status.includes('desocupado')
    ? 'desocupado'
    : status.includes('ocupado')
      ? 'ocupado'
      : '';
  const judicial =
    Boolean(processo) || /tribunal|judicial|vara/iu.test(comitente);
  const textoPagina = texto(pagina);
  const comissao = /Valor da comiss[ãa]o\s*R\$\s*(\d+(?:,\d+)?)\s*%/iu.exec(
    textoPagina,
  );
  const incremento = /\+\s*R\$\s*([\d.]+,\d{2})\s*\|?\s*Incremento/.exec(
    textoPagina,
  );
  const docs: SourceDocumentData[] = [];
  const reDoc =
    /class="property-documents-item[^"]*"[^>]*href="(https:\/\/[^"]+)"[^>]*>.*?property-documents-item-label">(.*?)<\/span>/gs;
  for (const [, href, rot] of secao(pagina, 'Documentos').matchAll(reDoc)) {
    const t = DOCUMENTOS.get(chave(texto(rot)));
    if (t) docs.push({ tipo: t, url: unescapeHtml(href), rotulo: texto(rot) });
  }
  const [leilao, lote] = codigo.split('-');
  const lei = auctionData({
    tipo_venda: judicial ? 'Judicial' : 'Extrajudicial',
    leilao,
    lote,
    comitente,
    leiloeiro: 'Portal Zuk',
    ocupacao,
    matricula: mat ? mat[1] : '',
    cartorio: mat ? mat[2].trim() : '',
    processo,
    comissao_pct: comissao ? numeroBr(comissao[1]) : null,
    incremento: incremento ? numeroBr(incremento[1]) : null,
    pracas: ps,
    documentos: docs,
  });
  let tipoTit = chave(titulo.split(/\s+(?:à|a)\s+venda|\s+em\s+leil/iu)[0]);
  if (
    !TIPOS.has(tipoTit) &&
    tipoTit.endsWith('s') &&
    TIPOS.has(tipoTit.slice(0, -1))
  ) {
    tipoTit = tipoTit.slice(0, -1); // "Terrenos à venda"
  }
  const a = areas(pagina);
  return capturedProperty({
    fonte: FONTE,
    id_fonte: codigo,
    uf,
    cidade,
    bairro,
    endereco,
    preco,
    valor_avaliacao: null,
    desconto_pct: desconto,
    modalidade: lei.tipo_venda,
    tipo: TIPOS.get(tipoTit) ?? (tipoTit || 'outros'),
    area_privativa:
      (a.get('privativa') || a.get('util') || a.get('construida')) ?? null,
    area_terreno: a.get('terreno') ?? null,
    area_total: a.get('total') ?? null,
    descricao,
    link: canon,
    data_fonte: hoje || hojeBr(),
    leilao: lei,
  });
}

/** Um lote do mapa da listagem: os campos do site mais código e coordenadas como número. */
export interface LoteDoMapa {
  [campo: string]: unknown;
  codigo: string;
  la: number;
  lo: number;
}

/** Os lotes do mapa da listagem: [{codigo, la, lo, ...}]. */
export function lotesDaListagem(pagina: string): LoteDoMapa[] {
  const marca = 'var properties =';
  const i = pagina.indexOf(marca);
  if (i < 0)
    throw new SourceError(
      'a listagem do Zuk não trouxe a lista de lotes do mapa (formato mudou?)',
    );
  let lotes: unknown;
  try {
    lotes = primeiroJson(pagina.slice(i + marca.length).trimStart());
  } catch (e) {
    if (e instanceof SyntaxError)
      throw new SourceError(`lista de lotes do Zuk ilegível (${e.message})`);
    throw e;
  }
  if (!Array.isArray(lotes)) {
    // o Python percorreria as chaves (objeto) ou as letras (texto) e descartaria cada uma
    if (
      typeof lotes === 'string' ||
      (typeof lotes === 'object' && lotes !== null)
    )
      return [];
    throw new TypeError(
      `a lista de lotes do Zuk não é uma lista (${String(lotes)})`,
    );
  }
  const saida: LoteDoMapa[] = [];
  for (const l of lotes) {
    if (typeof l !== 'object' || l === null || Array.isArray(l)) continue;
    const o = l as Record<string, unknown>;
    const il = inteiroPy(o.il);
    const ilo = inteiroPy(o.ilo);
    const la = realPy(o.la);
    const lo = realPy(o.lo);
    if (il === null || ilo === null || la === null || lo === null) continue; // KeyError/TypeError/ValueError
    saida.push({ ...o, codigo: `${il}-${ilo}`, la, lo });
  }
  return saida;
}

export function dentro(lote: { la: number; lo: number }, uf: string): boolean {
  const c = ZUK_CAIXAS.get(uf);
  if (!c) return false;
  return (
    c[0] <= lote.la && lote.la <= c[1] && c[2] <= lote.lo && lote.lo <= c[3]
  );
}

// ------------------------------------------------------------------ adaptador
/** Adaptador da porta PropertySource (e importação por link) para o Portal Zuk. */
export class ZukSource implements PropertySource, LinkImporter {
  readonly nome = FONTE;
  readonly rotulo = 'Portal Zuk';
  readonly descricao =
    'Leilões de bancos (Santander, Itaú, Bradesco...), empresas e judiciais do Portal Zuk';

  constructor(private readonly web: WebFetcher) {}

  recortes(): string[] {
    return [...ZUK_CAIXAS.keys()].sort();
  }

  sitesDoLink(): string[] {
    return ['portalzuk.com.br'];
  }

  aceitaUrl(url: string): boolean {
    const p = partirUrl(url || '');
    return (
      p.esquema === 'https' &&
      ['www.portalzuk.com.br', 'portalzuk.com.br'].includes(p.host) &&
      ZUK_RE_LOTE.test(p.caminho)
    );
  }

  async importarUrl(
    url: string,
    opcoes: { sinal?: AbortSignal } = {},
  ): Promise<CapturedProperty> {
    if (!this.aceitaUrl(url))
      throw new SourceError('link não é de um lote de imóvel do Portal Zuk');
    const codigo = ZUK_RE_LOTE.exec(partirUrl(url).caminho)![2];
    const curto = `${ZUK_BASE}/imovel/${codigo}`;
    return interpretarLote(
      await baixarLote(this.web, curto, opcoes.sinal),
      curto,
    );
  }

  async coletar(
    recorte: string,
    opcoes: CollectOptions = {},
  ): Promise<Collection> {
    const uf = recorte.toUpperCase();
    if (opcoes.arquivo !== undefined) {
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
    const origem = `${ZUK_BASE}/leilao-de-imoveis/u/todos-imoveis/${uf.toLowerCase()}`;
    const c = await coletarSite(
      this.web,
      {
        de: 'do Zuk',
        acharLotes: async (listas) => {
          const candidatos = lotesDaListagem(
            await listas.baixar(origem),
          ).filter((l) => dentro(l, uf));
          relatar?.(
            `  Zuk ${uf}: ${candidatos.length} lotes na região do mapa`,
          );
          return candidatos.map((l) => `${ZUK_BASE}/imovel/${l.codigo}`);
        },
        lerLote: (html, url) => interpretarLote(html, url),
        manter: (im) => im.uf === uf,
      },
      opcoes,
    );
    relatar?.(
      `  Zuk ${uf}: ${c.imoveis.length} imóveis no estado, ${c.fora} de estados vizinhos ignorados`,
    );
    return {
      imoveis: c.imoveis,
      recorte: uf,
      origem,
      avisos: c.avisos,
      completa: c.completa,
    };
  }

  descreverModalidade(modalidade: string): string | null {
    const m = (modalidade || '').toLowerCase();
    if (m === 'judicial') {
      return 'Leilão judicial pelo Portal Zuk: confira no edital a vara, as praças e as dívidas do imóvel.';
    }
    if (m === 'extrajudicial') {
      return (
        'Leilão extrajudicial pelo Portal Zuk: em geral imóvel retomado por banco ou vendido por empresa. ' +
        'Hipótese; confirme no edital.'
      );
    }
    return null;
  }
}
