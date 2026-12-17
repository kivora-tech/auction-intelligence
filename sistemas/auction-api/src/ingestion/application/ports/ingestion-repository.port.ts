/**
 * Porta de saída: onde os imóveis captados são guardados, com o histórico entre coletas
 * e as informações derivadas (condições de pagamento, mesmo imóvel em outro portal).
 */
import type { CapturedProperty } from '../../domain/captured-property.js';

/** Resultado da gravação de uma coleta (1 recorte). */
export interface CollectionWriteResult {
  coleta: number;
  total: number;
  novos: number;
  alterados: number;
  saidos: number;
  avisos: number;
}

/** Textos de onde sai a condição de pagamento de um imóvel. */
export interface PaymentTexts {
  fonte: string | null;
  anuncio: string;
  link: string | null;
  pagina: { url: string; formas: string[] } | null;
  editais: { anexo_id: number; pagina: number; texto: string }[];
}

export interface PaymentEvidenceRow {
  condicao: string;
  valor: string;
  trecho: string;
  origem: string;
  referencia: string | null;
  geral: boolean;
}

export interface PaymentSummaryRow {
  financiamento: string;
  fgts: string;
  parcelamento: string;
  a_vista: string;
  somente_a_vista: boolean;
}

export interface IdentityRow {
  id: number;
  fonte: string;
  cidade: string | null;
  area_privativa: number | null;
  area_total: number | null;
  area_terreno: number | null;
  chave_endereco: string | null;
  matricula: string;
  cartorio: string;
}

export interface UniqueCount {
  anuncios: number;
  unicos: number;
  grupos_por_motivo: Record<string, number>;
}

export interface IngestionRepository {
  /**
   * Compara a coleta com a base e registra novos, alterados, saídos e voltas.
   * Só imóveis da mesma fonte e do mesmo recorte podem ser marcados como "saiu da lista",
   * e só se `marcarSaidos` (coleta completa).
   */
  gravarColeta(
    fonte: string,
    recorte: string,
    origem: string,
    imoveis: CapturedProperty[],
    nAvisos: number,
    opcoes: { agora: string; marcarSaidos: boolean },
  ): CollectionWriteResult;

  /** Grava um imóvel importado por link (sem marcar outros como saídos). Devolve o id. */
  gravarAvulso(imovel: CapturedProperty, origem: string, agora: string): number;

  /** Imóvel da Caixa vendido por leiloeiro coletado: liga o edital do lote. Devolve quantos ligou. */
  ligarEditaisDeLeiloeiros(): number;

  idsDaFonte(fonte: string): number[];

  textosParaPagamento(imovelId: number): PaymentTexts;
  gravarCondicoes(
    imovelId: number,
    evidencias: PaymentEvidenceRow[],
    resumo: PaymentSummaryRow,
    quando: string,
  ): void;

  registrosIdentidade(): IdentityRow[];
  gravarGrupos(
    grupos: Map<number, { grupo: number; motivo: string }>,
    quando: string,
  ): void;
  contarUnicos(): UniqueCount;

  /** Imóveis ativos por fonte (para os cartões das fontes). */
  contarAtivosPorFonte(): Map<string, number>;

  /** Tudo ou nada (ex.: condições de pagamento de milhares de imóveis numa transação só). */
  emTransacao<T>(fn: () => T): T;
}

export const INGESTION_REPOSITORY = Symbol('INGESTION_REPOSITORY');
