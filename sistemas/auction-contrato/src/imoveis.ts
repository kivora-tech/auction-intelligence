/**
 * Imóveis: item da lista, ficha, triagem, condições de pagamento e a página do imóvel na Caixa.
 */
import type { DateTimeString, Flag } from './comum.js';
import type { CountItem } from './painel.js';
import type { SavedSimulation } from './simulador.js';

// ---------------------------------------------------------------------------
// Imóveis

/** Funil da triagem. Nada é apagado: cada mudança vira uma linha em `triagens`. */
export type Stage = 'identificado' | 'analisar' | 'depois' | 'descartado';
/** `saiu_da_lista`: a fonte deixou de anunciar (numa coleta completa do mesmo recorte). */
export type PropertyStatus = 'ativo' | 'saiu_da_lista';
export type PropertyCategory = 'casa' | 'apartamento' | 'terreno' | 'comercial' | 'rural' | 'outros';
/** Ordenações da triagem. `entrada`: o último triado primeiro. */
export type PropertyOrder = 'desconto' | 'preco' | 'area_terreno' | 'recente' | 'leilao' | 'entrada';
/** Mesmo imóvel em outro portal: certo (matrícula + CRI), provável ou só pelo endereço. */
export type DuplicateReason = 'matricula' | 'matricula_provavel' | 'endereco';

/** Situação de uma condição de pagamento: só vale o que está escrito na fonte. */
export type PaymentValue = 'permitido' | 'nao_permitido' | 'nao_informado' | 'conflito';
export type PaymentCondition = 'financiamento' | 'fgts' | 'parcelamento' | 'a_vista';
export type PaymentOrigin = 'pagina_fonte' | 'anuncio' | 'edital';

/** Outro anúncio do mesmo imóvel (outro portal). */
export interface OtherListing {
  fonte: string;
  id: number | null;
  link: string;
}

/** Linha da triagem (uma por imóvel). */
export interface PropertyListItem {
  id: number;
  fonte: string;
  id_fonte: string;
  recorte: string | null;
  uf: string | null;
  cidade: string | null;
  bairro: string | null;
  endereco: string | null;
  /** Valor mínimo de venda na fonte, em reais. */
  preco: number | null;
  /** Avaliação informada pela fonte (não é valor de mercado). */
  valor_avaliacao: number | null;
  desconto_pct: number | null;
  modalidade: string | null;
  /** Tipo como veio da fonte (melhor esforço). */
  tipo: string | null;
  categoria: PropertyCategory | null;
  area_privativa: number | null;
  area_terreno: number | null;
  area_total: number | null;
  link: string | null;
  data_fonte: string | null;
  /**
   * Códigos (`sem_area`, `preco_ausente`, `area_terreno_suspeita`, `terreno_com_construcao`,
   * `area_suspeita` — área abaixo de 10 m² fora de vaga/garagem, quase sempre erro na fonte).
   */
  alertas: string[];
  situacao: PropertyStatus;
  estagio: Stage;
  primeira_vez: DateTimeString;
  ultima_vez: DateTimeString;
  /** Nota da triagem mais recente. */
  nota: string | null;
  tipo_venda: string | null;
  ocupacao: string | null;
  comitente: string | null;
  proxima_praca: DateTimeString | null;
  proxima_praca_valor: number | null;
  leilao_encerrado: boolean;
  pg_financiamento: PaymentValue | null;
  pg_fgts: PaymentValue | null;
  pg_parcelamento: PaymentValue | null;
  pg_somente_a_vista: Flag | null;
  repetido_motivo: DuplicateReason | null;
  outros_anuncios: OtherListing[];
  /** Ocupação como a fonte diz (lida de `ocupacao`): sem informação = `nao_informado`. */
  situacao_ocupacao: OccupancyState;
  /** Quartos e vagas lidos da descrição da fonte (null = a fonte não escreveu). */
  quartos: number | null;
  vagas: number | null;
  /** Última leitura da página do imóvel na Caixa (null = nunca lida). */
  pagina_caixa: CaixaPageStatus | null;
  /** Riscos citados no texto do anúncio (regras fixas, não IA), cada um com o trecho que prova. */
  riscos: RiskFlag[];
}

/** Ocupação do imóvel segundo a fonte. */
export type OccupancyState = 'ocupado' | 'desocupado' | 'nao_informado';

/**
 * Risco (ou ponto favorável) citado no texto do anúncio. Regra fixa sobre a descrição da fonte,
 * não é IA: cada um traz o trecho que prova. `preco_suspeito` é cálculo do sistema (hipótese).
 */
export type RiskKind =
  | 'debito_imovel'
  | 'debito_acao'
  | 'debitos_vendedor'
  | 'penhora'
  | 'indisponibilidade'
  | 'hipoteca'
  | 'falencia'
  | 'valor_alvo'
  | 'fracao_direitos'
  | 'preco_suspeito';

/** `risco`: pede atenção; `favoravel`: a fonte diz algo a favor; `hipotese`: cálculo, não está escrito. */
export type RiskNature = 'risco' | 'favoravel' | 'hipotese';

export interface RiskFlag {
  tipo: RiskKind;
  /** "Débitos do imóvel citados", "Valor alvo do banco". */
  rotulo: string;
  natureza: RiskNature;
  /** Soma dos valores em reais citados nos trechos (ou o valor alvo); null = sem valor escrito. */
  valor: number | null;
  /** Uma frase para pessoas ("R$ 69.512 + R$ 77.086 citados; quem paga depende do edital"). */
  resumo: string;
  /** Trechos da descrição que provam, com CPF e RG mascarados. Vazio na hipótese. */
  trechos: string[];
  origem: 'anuncio' | 'calculo';
  /** Débito que a fonte diz que fica com o arrematante (soma ao custo de quem compra). */
  do_arrematante: boolean;
}

/** Uma praça (rodada) do leilão. */
export interface AuctionRound {
  numero: number;
  data: DateTimeString | null;
  valor: number | null;
}

export type SourceDocumentType = 'edital' | 'matricula' | 'laudo' | 'outro';

/** Documento publicado pela fonte (link). */
export interface SourceDocument {
  tipo: SourceDocumentType | string;
  url: string;
  rotulo: string | null;
}

/** Dados de leilão do anúncio, como vieram da fonte. */
export interface AuctionInfo {
  tipo_venda: string | null;
  leilao: string | null;
  lote: string | null;
  comitente: string | null;
  leiloeiro: string | null;
  ocupacao: string | null;
  matricula: string | null;
  cartorio: string | null;
  processo: string | null;
  vara: string | null;
  comissao_pct: number | null;
  incremento: number | null;
  pracas: AuctionRound[];
}

export type HistoryEventType = 'novo' | 'alterado' | 'saiu_da_lista' | 'voltou';

/** Mudança registrada entre coletas. */
export interface PropertyHistoryEvent {
  quando: DateTimeString;
  evento: HistoryEventType;
  campo: string | null;
  valor_antigo: string | null;
  valor_novo: string | null;
}

/** Mudança de estágio na triagem. Desfazer grava uma linha nova. */
export interface ScreeningEntry {
  id: number;
  de: Stage;
  para: Stage;
  nota: string | null;
  quando: DateTimeString;
}

/** Trecho que prova uma condição de pagamento. */
export interface PaymentEvidence {
  condicao: PaymentCondition | 'restricao';
  valor: PaymentValue | string;
  trecho: string;
  origem: PaymentOrigin;
  referencia: string | null;
  geral: boolean;
}

export interface PaymentConditionSummary {
  condicao: PaymentCondition;
  rotulo: string;
  valor: PaymentValue;
  origem: PaymentOrigin | null;
  evidencias: PaymentEvidence[];
  divergencias?: PaymentEvidence[];
  /**
   * Ressalva escrita junto da condição ("sujeito à análise", "sob consulta", "a critério"):
   * a fonte permite, mas não garante. null = sem ressalva.
   */
  ressalva?: string | null;
}

export interface PropertyPayment {
  condicoes: PaymentConditionSummary[];
  somente_a_vista: boolean;
  restricoes: PaymentEvidence[];
  origens: Record<PaymentOrigin, string>;
}

/** Ficha do imóvel. */
export interface PropertyDetail extends PropertyListItem {
  descricao: string;
  /** Nome da fonte para pessoas ("Caixa", "Mega Leilões"). */
  fonte_rotulo: string;
  /** Explicação da modalidade, como hipótese (ou null). */
  modalidade_explicada: string | null;
  leilao: AuctionInfo | null;
  documentos: SourceDocument[];
  historico: PropertyHistoryEvent[];
  triagens: ScreeningEntry[];
  pagamento: PropertyPayment;
  simulacao: SavedSimulation | null;
}

// ---------------------------------------------------------------------------
// Página do imóvel na Caixa, lida sob demanda (um imóvel por clique, no máximo 1 vez por dia)

/** O que a última leitura da página da Caixa mudou no resto da tela. */
export interface CaixaPageStatus {
  quando: DateTimeString;
  /** Erro da última leitura (ex.: "veio sem os dados esperados (imóvel retirado do site...)"). */
  erro: string | null;
  /** A próxima praça mostrada veio desta leitura (a lista da Caixa não publica a data). */
  praca_da_pagina: boolean;
}

/** Despesa lida na página da Caixa, com o teto em reais quando a página dá a regra ("até 10% da avaliação"). */
export interface CaixaPageExpense {
  /** "Condomínio", "Tributos". */
  rotulo: string;
  /** O texto como está na página. */
  texto: string;
  /** Teto em reais calculado da regra (10% de R$ 293.000 = R$ 29.300); null sem regra. */
  teto: number | null;
}

export interface CaixaPageReading {
  id: number;
  imovel_id: number;
  /** Endereço lido (a página do imóvel no site da Caixa). */
  url: string;
  quando: DateTimeString;
  /** Falha da leitura (robots.txt, site fora do ar, imóvel retirado); o resto vem vazio. */
  erro: string | null;
  /** "Imóvel em disputa", quando a página diz. */
  situacao_site: string | null;
  ocupacao: OccupancyState | null;
  ocupacao_trecho: string | null;
  datas: { rotulo: string; data: DateTimeString }[];
  valor_avaliacao: number | null;
  valores: { rotulo: string; valor: number }[];
  modalidade: string | null;
  edital: string | null;
  formas: string[];
  despesas: string[];
  usuario: string | null;
}

// ---------------------------------------------------------------------------
// Imóveis (triagem e ficha)

/** GET /properties — listas vão separadas por vírgula (`fontes=caixa,zuk`). */
export interface GetPropertiesQuery {
  estagio?: Stage;
  fontes?: string;
  /** Uma UF (mantido por compatibilidade); para várias, use `ufs`. */
  uf?: string;
  /** UFs separadas por vírgula (`ufs=SP,MG`). */
  ufs?: string;
  modalidades?: string;
  categorias?: string;
  cidades?: string;
  tipo?: string;
  preco_min?: number;
  preco_max?: number;
  desconto_min?: number;
  area_terreno_min?: number;
  /**
   * Área principal (privativa; se não houver, total; se não houver, terreno), em m².
   * Com filtro de área, imóvel sem área informada fica de fora.
   */
  area_min?: number;
  area_max?: number;
  sem_alertas?: Flag;
  mostrar_leiloes_encerrados?: Flag;
  financiamento?: Flag;
  fgts?: Flag;
  parcelamento?: Flag;
  /**
   * Com financiamento/FGTS/parcelado ligado: 1 = também os imóveis em que a fonte não diz
   * ("a confirmar"). Os que a fonte diz que não aceita (ou só à vista) continuam fora.
   */
  pagamento_a_confirmar?: Flag;
  /** Ocupação, separada por vírgula: `ocupado`, `desocupado`, `nao_informado`. */
  ocupacao?: string;
  mostrar_repetidos?: Flag;
  /** Trecho de matrícula, nº do imóvel, processo, endereço ou bairro. */
  busca?: string;
  ordem?: PropertyOrder;
  limite?: number;
  deslocamento?: number;
}

export interface GetPropertiesResponse {
  total: number;
  limite: number;
  deslocamento: number;
  itens: PropertyListItem[];
}

export interface PropertySourceCount extends CountItem {
  rotulo: string;
}

/**
 * GET /properties/options — aceita os mesmos filtros da lista. Cada contagem respeita os outros
 * filtros ativos (sem o da própria dimensão); `estagios` usa os mesmos padrões da lista
 * (repetidos e leilões encerrados ocultos, salvo as flags), então a aba bate com o total da lista.
 * `unicos` é sempre da base toda.
 */
export type GetPropertyOptionsQuery = Omit<GetPropertiesQuery, 'ordem' | 'limite' | 'deslocamento'>;

/** Valores para os filtros, com contagem. Cidades vêm com acento quando alguma fonte publica assim. */
export interface GetPropertyOptionsResponse {
  fontes: PropertySourceCount[];
  ufs: CountItem[];
  modalidades: CountItem[];
  categorias: (CountItem & { valor: PropertyCategory })[];
  cidades: CountItem[];
  estagios: Record<Stage, number>;
  pagamento: Record<Exclude<PaymentCondition, 'a_vista'>, Partial<Record<PaymentValue, number>>>;
  /**
   * Com algum filtro de pagamento ligado: quantos imóveis a mais entram se incluir os "a confirmar"
   * (a fonte não diz). 0 sem filtro de pagamento.
   */
  pagamento_a_confirmar: number;
  ocupacao: Record<OccupancyState, number>;
  unicos: {
    anuncios: number;
    unicos: number;
    grupos_por_motivo: Partial<Record<DuplicateReason, number>>;
  };
}

/** GET /properties/:id */
export type GetPropertyResponse = PropertyDetail;

/** POST /properties/:id/screening */
export interface ScreenPropertyRequest {
  para: Stage;
  nota?: string | null;
}

export interface ScreenPropertyResponse {
  id: number;
  estagio: Stage;
  triagem: ScreeningEntry;
}

/** POST /properties/:id/screening/undo — volta ao estágio anterior (grava uma linha nova). */
export type UndoScreeningResponse = ScreenPropertyResponse;

// ---------------------------------------------------------------------------
// Página do imóvel na Caixa (sob demanda)

/** GET /properties/:id/caixa-page — a leitura mais recente, e se dá para ler agora. */
export interface GetCaixaPageResponse {
  leitura: CaixaPageReading | null;
  /** false = não é da Caixa, já foi lida nas últimas 24 h ou o limite do dia acabou. */
  pode_ler: boolean;
  /** Por que não dá para ler agora (null quando dá). */
  motivo: string | null;
}
/** POST /properties/:id/caixa-page — lê agora (um imóvel; respeita robots.txt e o intervalo). */
export type ReadCaixaPageResponse = GetCaixaPageResponse;
