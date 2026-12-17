/**
 * Estrutura comum de um imóvel captado, igual para qualquer fonte.
 *
 * Centro do hexágono: não conhece banco, rede, arquivo nem tela. Os campos ficam em
 * português (iguais às colunas do banco e ao JSON da API).
 */

/** Uma praça (rodada) do leilão: 1ª, 2ª ou única. */
export interface AuctionRoundData {
  /** 1, 2... (praça única = 1) */
  numero: number;
  /** "AAAA-MM-DDTHH:MM", horário informado pela fonte. */
  data: string | null;
  /** Lance mínimo desta praça. */
  valor: number | null;
}

/** Documento publicado pela fonte (edital, matrícula, laudo), ainda não baixado. */
export interface SourceDocumentData {
  /** edital | matricula | laudo | outro */
  tipo: string;
  url: string;
  rotulo: string;
}

/** O que um leilão tem e uma lista de banco não tem. Tudo como informado pela fonte. */
export interface AuctionData {
  /** Judicial | Extrajudicial | Venda direta... */
  tipo_venda: string;
  /** Código do leilão na fonte (ex.: ML35144). */
  leilao: string;
  lote: string;
  /** Quem vende (ex.: o banco). */
  comitente: string;
  leiloeiro: string;
  /** ocupado | desocupado | "" (não informado) */
  ocupacao: string;
  matricula: string;
  cartorio: string;
  processo: string;
  vara: string;
  comissao_pct: number | null;
  incremento: number | null;
  pracas: AuctionRoundData[];
  documentos: SourceDocumentData[];
}

/** Dados de leilão vazios, com o que for informado por cima (igual ao dataclass do Python). */
export function auctionData(dados: Partial<AuctionData> = {}): AuctionData {
  return {
    tipo_venda: '',
    leilao: '',
    lote: '',
    comitente: '',
    leiloeiro: '',
    ocupacao: '',
    matricula: '',
    cartorio: '',
    processo: '',
    vara: '',
    comissao_pct: null,
    incremento: null,
    pracas: [],
    documentos: [],
    ...dados,
  };
}

export interface CapturedProperty {
  /** Ex.: "caixa". Uma fonte nunca grava imóveis em nome de outra. */
  fonte: string;
  /** Identificador do imóvel na fonte. */
  id_fonte: string;
  uf: string;
  cidade: string;
  bairro: string;
  endereco: string;
  /** Valor mínimo de venda na fonte. */
  preco: number | null;
  /** Avaliação informada pela fonte (não é valor de mercado). */
  valor_avaliacao: number | null;
  desconto_pct: number | null;
  modalidade: string;
  /** casa, apartamento, terreno... (extraído da descrição, melhor esforço) */
  tipo: string;
  area_privativa: number | null;
  area_terreno: number | null;
  /** Área total da fonte; não substitui a privativa. */
  area_total: number | null;
  descricao: string;
  link: string;
  /** Data de geração informada pela fonte, se houver. */
  data_fonte: string;
  /** Derivada do tipo (classify.ts); o tipo da fonte não muda. */
  categoria: string;
  /** Códigos separados por vírgula (classify.ts); só marca, não corrige. */
  alertas: string;
  /** Só fontes de leilão preenchem. */
  leilao: AuctionData | null;
}

/** Imóvel captado com os campos opcionais preenchidos com o padrão. */
export function capturedProperty(
  dados: Pick<CapturedProperty, 'fonte' | 'id_fonte'> &
    Partial<CapturedProperty>,
): CapturedProperty {
  return {
    uf: '',
    cidade: '',
    bairro: '',
    endereco: '',
    preco: null,
    valor_avaliacao: null,
    desconto_pct: null,
    modalidade: '',
    tipo: '',
    area_privativa: null,
    area_terreno: null,
    area_total: null,
    descricao: '',
    link: '',
    data_fonte: '',
    categoria: '',
    alertas: '',
    leilao: null,
    ...dados,
  };
}

/** Campos cuja mudança entre coletas é registrada no histórico. */
export const MONITORED_FIELDS = [
  'preco',
  'valor_avaliacao',
  'desconto_pct',
  'modalidade',
] as const;

/** Campos do imóvel gravados na tabela `imoveis` (além de fonte, id_fonte e recorte). */
export const PROPERTY_COLUMNS = [
  'uf',
  'cidade',
  'bairro',
  'endereco',
  'preco',
  'valor_avaliacao',
  'desconto_pct',
  'modalidade',
  'tipo',
  'area_privativa',
  'area_terreno',
  'area_total',
  'descricao',
  'link',
  'data_fonte',
  'categoria',
  'alertas',
] as const;

/** O que uma fonte devolve a cada coleta. */
export interface Collection {
  imoveis: CapturedProperty[];
  /**
   * Parte da fonte que foi coletada (ex.: "SP"). Só imóveis deste recorte podem ser
   * marcados como "saiu da lista".
   */
  recorte: string;
  /** De onde veio: URL, nome do arquivo... */
  origem: string;
  /** Linhas com problema; nunca viram dado. */
  avisos: string[];
  /**
   * false = parte do recorte não foi lida (limite, página com erro).
   * Coleta incompleta não marca ninguém como "saiu da lista".
   */
  completa: boolean;
}
