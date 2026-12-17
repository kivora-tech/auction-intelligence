/**
 * Roteiro comum das fontes que leem sites (Mega, Zuk, Soleon, Biasi), em duas fases:
 *
 * 1. Listas: a fonte diz quais páginas de lista abrir e tira delas os endereços dos lotes. As
 *    listas vêm sempre do site, sem cópia local, para nenhum lote novo ficar de fora.
 * 2. Lotes: o roteiro abre cada lote (com a cópia local enquanto valer, então um lote conhecido
 *    é relido no máximo uma vez por dia) e a fonte diz como ler a página.
 *
 * O roteiro cuida do resto, igual para todas: limite, avisos, coleta incompleta, andamento,
 * pedido de parada e a regra "havia lotes e nenhum foi aproveitado = o site mudou de formato".
 * A fonte só escreve o que é dela: onde estão os lotes e como ler um lote.
 */
import type { CollectOptions } from '../../application/ports/property-source.port.js';
import type { WebFetcher } from '../../application/ports/web-fetcher.port.js';
import type { CapturedProperty } from '../../domain/captured-property.js';
import { SourceError } from '../../domain/errors.js';
import { utf8 } from './equivalentes-python.js';
import { conferirParada } from './html-text.js';

/** Andamento no registro da execução a cada tantos lotes lidos. */
const RELATAR_A_CADA = 25;

/** Página de um lote: usa a cópia local enquanto valer (também na importação por link). */
export async function baixarLote(
  web: WebFetcher,
  url: string,
  sinal?: AbortSignal,
): Promise<string> {
  conferirParada(sinal);
  return utf8(await web.baixar(url, { sinal }));
}

/** Uma lista paginada (página 1, 2, 3...) que termina quando uma página não traz nada novo. */
export interface Paginacao<T> {
  /** Nome da lista nos avisos ("listagem apartamentos/SP"). */
  nome: string;
  /** Endereço da página n (começa em 1). */
  endereco(n: number): string;
  /** Itens da página e, se o site diz, se há uma próxima. */
  ler(html: string): { itens: T[]; temProxima?: boolean };
  /** Identidade do item, para não repetir. */
  chave(item: T): string;
  /** Teto de páginas, proteção contra laço: chegar nele deixa a coleta incompleta. */
  maximo: number;
  /** A página 1 responder 404 é normal (ex.: categoria sem imóveis no estado). */
  vaziaSe404?: boolean;
}

/** O que a fonte usa na fase 1. Tudo aqui vem do site, nunca da cópia local. */
export interface Listas {
  /** Página de lista. Falha aqui derruba a coleta (use para a página de entrada do site). */
  baixar(url: string): Promise<string>;
  /** Página de lista que pode falhar sem derrubar a coleta: a falha vira aviso e devolve null. */
  abrir<T>(url: string, ler: (html: string) => T): Promise<T | null>;
  /** Todas as páginas de uma lista paginada. `vistos` permite não repetir entre listas. */
  paginar<T>(p: Paginacao<T>, vistos?: Set<string>): Promise<T[]>;
  /** Problema que não impede a coleta mas a deixa incompleta. */
  aviso(texto: string): void;
}

export interface SiteParaColetar {
  /** Como o site aparece na mensagem de erro: "nenhum lote <de> pôde ser lido". */
  de: string;
  /** Fase 1: os endereços dos lotes, sem repetição, na ordem do site. */
  acharLotes(listas: Listas): Promise<string[]>;
  /** Fase 2: lê a página de um lote. null = não é imóvel (ex.: veículo), descartado sem aviso. */
  lerLote(html: string, url: string): CapturedProperty | null;
  /** Fica só o que é do recorte (ex.: o estado pedido). Padrão: tudo. */
  manter?(im: CapturedProperty): boolean;
}

export interface ColetaDeSite {
  imoveis: CapturedProperty[];
  avisos: string[];
  /** false se algo não foi lido: ninguém pode ser marcado como "saiu da lista". */
  completa: boolean;
  /** Lotes lidos mas fora do recorte (ex.: estado vizinho). */
  fora: number;
}

/** Erro de acesso ou formato vira aviso; qualquer outro erro (parada, bug) sobe. */
function comoAviso(e: unknown): string {
  if (!(e instanceof SourceError)) throw e;
  return e.message;
}

export async function coletarSite(
  web: WebFetcher,
  site: SiteParaColetar,
  opcoes: CollectOptions,
): Promise<ColetaDeSite> {
  const { sinal, limite, relatar, progresso } = opcoes;
  const avisos: string[] = [];
  let completa = true;
  const aviso = (texto: string) => {
    avisos.push(texto);
    completa = false;
  };

  // ---------------------------------------------------------------- fase 1: listas
  async function baixar(url: string): Promise<string> {
    conferirParada(sinal);
    return utf8(await web.baixar(url, { sinal, usarCache: false }));
  }
  async function abrir<T>(
    url: string,
    ler: (html: string) => T,
  ): Promise<T | null> {
    try {
      return ler(await baixar(url));
    } catch (e) {
      aviso(`${url}: ${comoAviso(e)}`);
      return null;
    }
  }
  async function paginar<T>(
    p: Paginacao<T>,
    vistos = new Set<string>(),
  ): Promise<T[]> {
    const itens: T[] = [];
    for (let n = 1; n <= p.maximo; n++) {
      let pagina: { itens: T[]; temProxima?: boolean };
      try {
        pagina = p.ler(await baixar(p.endereco(n)));
      } catch (e) {
        const mensagem = comoAviso(e);
        if (!(n === 1 && p.vaziaSe404 && mensagem.includes('respondeu 404')))
          aviso(`${p.nome} página ${n}: ${mensagem}`);
        return itens;
      }
      const novos = pagina.itens.filter((i) => !vistos.has(p.chave(i)));
      for (const i of novos) vistos.add(p.chave(i));
      itens.push(...novos);
      // depois da última página muitos sites repetem a mesma lista: parar quando nada é novo
      if (pagina.temProxima === false || !novos.length) return itens;
    }
    aviso(`${p.nome}: parou no limite de ${p.maximo} páginas`);
    return itens;
  }
  let urls = await site.acharLotes({ baixar, abrir, paginar, aviso });
  if (limite) {
    urls = urls.slice(0, limite);
    completa = false; // coleta com limite nunca é completa
  }

  // ---------------------------------------------------------------- fase 2: lotes
  const manter = (im: CapturedProperty) => site.manter?.(im) ?? true;
  const imoveis: CapturedProperty[] = [];
  let fora = 0;
  let naoImoveis = 0;
  for (const [k, url] of urls.entries()) {
    try {
      const im = site.lerLote(await baixarLote(web, url, sinal), url);
      if (im === null) naoImoveis++;
      else if (manter(im)) imoveis.push(im);
      else fora++;
    } catch (e) {
      aviso(`${url}: ${comoAviso(e)}`); // lote não lido não pode ser marcado como saído
    }
    progresso?.(k + 1, urls.length);
    if ((k + 1) % RELATAR_A_CADA === 0)
      relatar?.(`  ${k + 1}/${urls.length} lotes lidos`);
  }
  if (urls.length && !imoveis.length && !naoImoveis)
    throw new SourceError(
      `nenhum lote ${site.de} pôde ser lido (o formato do site mudou?)`,
    );
  return { imoveis, avisos, completa, fora };
}
