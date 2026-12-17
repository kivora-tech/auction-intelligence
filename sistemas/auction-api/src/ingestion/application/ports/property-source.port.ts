/**
 * Porta de entrada de dados: uma origem de imóveis (banco, site de leiloeiro, tribunal...).
 *
 * Para criar uma fonte nova: um arquivo em adapters/sources/, uma linha em
 * adapters/sources/index.ts (criarFontes) e, no teste da fonte, o bloco "contrato de fonte"
 * com uma página salva. Fonte que lê um site usa o roteiro de adapters/sources/coleta-de-site.ts.
 */
import type {
  CapturedProperty,
  Collection,
  SourceDocumentData,
} from '../../domain/captured-property.js';

export interface CollectOptions {
  /** Conteúdo dado (ex.: lista baixada pelo navegador) em vez de buscar na rede. */
  arquivo?: Buffer;
  nomeArquivo?: string;
  /** Corta o número de imóveis (testes). Coleta com limite nunca é "completa". */
  limite?: number;
  /** Progresso para pessoas (registro da execução, terminal do cron). */
  relatar?: (mensagem: string) => void;
  /** Pedido de parada: a fonte confere entre uma página e outra. */
  sinal?: AbortSignal;
  /** Andamento lote a lote (lidos de total), para a tela mostrar "325 de 483 lotes". */
  progresso?: (lidos: number, total: number) => void;
}

export interface PropertySource {
  /** Identificador curto e estável, gravado em cada imóvel ("caixa"). */
  readonly nome: string;
  /** Nome curto para a tela ("Caixa", "Mega Leilões"). */
  readonly rotulo: string;
  /** Texto para pessoas. */
  readonly descricao: string;
  /** Aceita `arquivo` em coletar (ex.: CSV baixado pelo navegador). */
  readonly aceitaArquivo?: boolean;

  /** Partes em que a fonte se divide (ex.: UFs). Lista vazia = um recorte só, ''. */
  recortes(): string[];

  /**
   * Busca os imóveis do recorte. Problemas de acesso ou formato: SourceError.
   * Imóvel com problema vira aviso na Collection, nunca dado errado.
   */
  coletar(recorte: string, opcoes?: CollectOptions): Promise<Collection>;

  /** Explicação curta da modalidade de venda desta fonte, como hipótese, ou null. */
  descreverModalidade(modalidade: string): string | null;
}

/** Capacidade opcional de uma fonte: ler um imóvel a partir do link de uma oferta. */
export interface LinkImporter {
  /** Sites (sem "www.") cujos links de oferta a fonte importa; a tela mostra e confere. */
  sitesDoLink(): string[];
  aceitaUrl(url: string): boolean;
  importarUrl(
    url: string,
    opcoes?: { sinal?: AbortSignal },
  ): Promise<CapturedProperty>;
}

export function isLinkImporter(
  fonte: PropertySource,
): fonte is PropertySource & LinkImporter {
  const f = fonte as Partial<LinkImporter>;
  return (
    typeof f.aceitaUrl === 'function' && typeof f.importarUrl === 'function'
  );
}

/** Capacidade opcional: documentos publicados em endereço previsível pelo identificador do imóvel. */
export interface KnownDocuments {
  documentosConhecidos(imovel: {
    id_fonte?: string | null;
    uf?: string | null;
  }): SourceDocumentData[];
}

export function hasKnownDocuments(
  fonte: PropertySource,
): fonte is PropertySource & KnownDocuments {
  return (
    typeof (fonte as Partial<KnownDocuments>).documentosConhecidos ===
    'function'
  );
}

/** Token de injeção: a lista de fontes registradas (montada em ingestion.module.ts). */
export const PROPERTY_SOURCES = Symbol('PROPERTY_SOURCES');
