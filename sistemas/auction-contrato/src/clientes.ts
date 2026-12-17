/**
 * Clientes, match diário, funil por cliente, ajustes, ficha para o cliente e resumo do dia.
 */
import type { DateString, DateTimeString, Flag } from './comum.js';
import type { AuctionRound, CaixaPageExpense, OccupancyState, PaymentCondition, PaymentValue, PropertyCategory, PropertyListItem, RiskFlag } from './imoveis.js';

// ---------------------------------------------------------------------------
// Clientes, match diário e funil por cliente
//
// Cliente = client, desejo = profile, match = imóvel que casa com o desejo, funil = funnel,
// etapa = funnel stage, honorário = fee. Nada é apagado: cliente se arquiva, e cada mudança de
// etapa do funil é uma linha nova.

export type ClientProfile = 'familia' | 'renda' | 'revenda' | 'comercial' | 'outro';

/** Desejo do cliente: só o necessário para casar imóveis. Sem CPF nem documento. */
export interface ClientWish {
  /** Primeiro nome ou apelido. */
  nome: string;
  /** WhatsApp, como o consultor escreve. */
  telefone: string | null;
  perfil: ClientProfile;
  /** Lance máximo (R$). */
  orcamento_max: number | null;
  /** Desembolso total máximo (R$): referência para a conversa, não entra no match. */
  desembolso_max: number | null;
  /** Nome inteiro da cidade, como na triagem. Vazio = qualquer cidade. */
  cidades: string[];
  /** Bairros desejados (parte do nome basta). Vazio = qualquer bairro. */
  bairros: string[];
  bairros_excluidos: string[];
  categorias: PropertyCategory[];
  area_min: number | null;
  area_max: number | null;
  quartos_min: number | null;
  vagas_min: number | null;
  precisa_financiamento: boolean;
  usa_fgts: boolean;
  /** Aceita pagar parcelado (vale como alternativa ao financiamento). */
  aceita_parcelado: boolean;
  aceita_ocupado: boolean;
  /** Aceita leilão judicial. */
  aceita_judicial: boolean;
  desconto_min: number | null;
  /** Até quando o cliente quer comprar. */
  prazo: DateString | null;
  observacao: string | null;
  /** % do honorário deste cliente; null = o padrão dos ajustes. */
  honorario_pct: number | null;
}

export interface Client extends ClientWish {
  id: number;
  arquivado: boolean;
  arquivado_em: DateTimeString | null;
  criado_em: DateTimeString;
  atualizado_em: DateTimeString;
}

/** Critério do desejo conferido num imóvel. */
export type MatchCriterionKey =
  | 'cidade'
  | 'bairro'
  | 'categoria'
  | 'preco'
  | 'valor_alvo'
  | 'desconto'
  | 'area'
  | 'quartos'
  | 'vagas'
  | 'ocupacao'
  | 'financiamento'
  | 'fgts'
  | 'modalidade'
  | 'prazo'
  | 'debitos'
  | 'fracao'
  | 'riscos';

/** `ok`: a fonte confirma; `confirmar`: a fonte não diz (nunca esconde, nunca finge que casa). */
export type MatchCriterionState = 'ok' | 'confirmar';

export interface MatchCriterion {
  criterio: MatchCriterionKey;
  rotulo: string;
  estado: MatchCriterionState;
  /** O que a fonte diz, comparado com o desejo ("R$ 249.120 ≤ R$ 350.000", "não informado na fonte"). */
  texto: string;
  /** Trecho da fonte que prova, quando há (CPF e RG mascarados). */
  trecho: string | null;
}

/** O imóvel apareceu ou mudou desde a data pedida. */
export type MatchChange = 'novo' | 'alterado';

/** O que o sistema já leu e muda a conta do cliente (preço, desconto, orçamento). */
export interface MatchCostFacts {
  /** Débitos que a fonte diz que ficam com o arrematante: somam ao preço. */
  debitos_arrematante: number | null;
  /** Débitos citados sem dizer quem paga (depende do edital). */
  debitos_a_confirmar: number | null;
  /** Desconto sobre a avaliação somando ao preço os débitos do arrematante. */
  desconto_real: number | null;
  /** Desconto sem avaliação publicada: "a confirmar", nunca misturado com o que confere. */
  desconto_a_confirmar: boolean;
  /** Valor alvo do banco, quando citado. */
  valor_alvo: number | null;
}

export interface ClientMatch {
  imovel: PropertyListItem;
  criterios: MatchCriterion[];
  confirmados: number;
  a_confirmar: number;
  fatos: MatchCostFacts;
  mudanca: MatchChange | null;
  /** "Preço: R$ 300.000 → R$ 270.000". */
  mudanca_texto: string | null;
}

/** Quantos imóveis da cidade/categoria do cliente ficaram de fora, e por quê. */
export interface MatchExclusion {
  motivo: string;
  n: number;
}

/** Resumo do match de um cliente (lista de clientes). */
export interface ClientMatchSummary {
  total: number;
  /** Novos ou alterados desde ontem (00:00). */
  novos: number;
  a_confirmar: number;
  /** Sem nada a confirmar (tudo confere). */
  confere: number;
  /** Praça mais próxima entre os imóveis que casam. */
  proxima_praca: DateTimeString | null;
}

export type FunnelStage =
  | 'ofertado'
  | 'interessado'
  | 'visita'
  | 'lance'
  | 'arrematado'
  | 'perdido'
  | 'descartado'
  | 'reaberto';

/** Uma mudança de etapa (linha nova; nada é apagado). */
export interface FunnelEvent {
  id: number;
  etapa: FunnelStage;
  /** Valor do lance ou da arrematação informado nesta mudança. */
  valor: number | null;
  motivo: string | null;
  nota: string | null;
  quando: DateTimeString;
  /** O que aconteceu, em português ("Voltou de Lance para Ofertado; lance de R$ 265.000 cancelado"). */
  texto: string;
  /** Quem fez (com login ligado); null = antes do login ou sem usuários. */
  usuario: string | null;
  /** "Veio do match" da oferta a que esta linha pertence (null = sem registro). */
  veio_do_match: boolean | null;
}

/** Um imóvel no funil de um cliente, com o honorário em jogo. */
export interface FunnelEntry {
  cliente_id: number;
  cliente_nome: string;
  cliente_perfil: ClientProfile;
  imovel: PropertyListItem;
  etapa: FunnelStage;
  /** Lance ou arrematação informado na oferta atual (desfeito e oferta antiga não contam). */
  valor: number | null;
  /** Base do honorário: o valor informado ou, sem ele, o preço atual da fonte (estimativa). */
  base_honorario: number | null;
  base_estimada: boolean;
  honorario_pct: number;
  honorario: number | null;
  /** "10% de R$ 249.120 (preço da fonte, estimativa)". */
  honorario_texto: string | null;
  /** O imóvel casava com o cliente quando foi ofertado (null = oferta antiga, sem registro). */
  veio_do_match: boolean | null;
  /** Quando entrou na etapa atual. */
  desde: DateTimeString;
  historico: FunnelEvent[];
}

export interface FunnelStageTotal {
  etapa: FunnelStage;
  n: number;
  honorario: number;
  /** Quantos desta etapa têm o honorário estimado pelo preço da fonte (sem valor informado). */
  estimados: number;
}

/** Ajustes do consultor: a marca na ficha do cliente e o honorário padrão. */
export interface AppSettings {
  marca_nome: string | null;
  /** Telefone, site ou e-mail que vai no rodapé da ficha. */
  marca_contato: string | null;
  honorario_pct_padrao: number;
}

/** Ficha para mandar ao cliente: sem botões, sem nome nem CPF de terceiros. */
export interface ClientSheet {
  gerado_em: DateTimeString;
  marca: { nome: string | null; contato: string | null };
  cliente: { id: number; nome: string } | null;
  imovel: {
    id: number;
    fonte_rotulo: string;
    numero: string;
    link: string | null;
    categoria: PropertyCategory | null;
    tipo: string | null;
    cidade: string | null;
    uf: string | null;
    bairro: string | null;
    endereco: string | null;
    area_privativa: number | null;
    area_total: number | null;
    area_terreno: number | null;
    quartos: number | null;
    vagas: number | null;
    preco: number | null;
    rotulo_preco: string;
    valor_avaliacao: number | null;
    desconto_pct: number | null;
    /** A fonte publica o desconto sem a avaliação (Zuk). */
    desconto_da_fonte: boolean;
    modalidade: string | null;
    pracas: AuctionRound[];
    proxima_praca: DateTimeString | null;
    ocupacao: OccupancyState;
    ocupacao_trecho: string | null;
    visto_em: DateTimeString;
  };
  pagamento: {
    condicao: PaymentCondition;
    rotulo: string;
    valor: PaymentValue;
    ressalva: string | null;
    trecho: string | null;
  }[];
  somente_a_vista: boolean;
  /** Riscos em linguagem simples, com o trecho (nomes de terceiros, CPF e RG ocultos). */
  riscos: RiskFlag[];
  /** Quanto custa arrematar: a simulação salva do imóvel ou, sem ela, as premissas padrão. */
  custos: {
    simulacao_salva: boolean;
    quando: DateTimeString | null;
    lance: number;
    itens: { rotulo: string; valor: number }[];
    total: number;
    /** Compra financiada na simulação: a primeira parcela e o prazo. */
    financiamento: { parcela_1: number | null; parcelas: number; sistema: string } | null;
    /** Débitos que o anúncio diz que ficam com o arrematante, somados ao total (sem simulação que já os tenha). */
    debitos_incluidos: number | null;
    /** O banco cita um valor alvo acima do lance: o total partindo dele. */
    no_valor_alvo: { valor_alvo: number; total: number } | null;
  } | null;
  /** Por que serve para o cliente (quando a ficha é de um cliente). */
  criterios: MatchCriterion[] | null;
  /** O que a página da Caixa trouxe (só imóvel da Caixa lido pelo botão; null nos outros). */
  pagina_caixa: {
    lida_em: DateTimeString;
    datas: { rotulo: string; data: DateTimeString }[];
    despesas: CaixaPageExpense[];
    formas: string[];
    /** Erro da última leitura (a anterior boa, se houver, continua valendo). */
    erro: string | null;
    erro_em: DateTimeString | null;
  } | null;
  /** Texto curto pronto para colar no WhatsApp. */
  whatsapp: string;
  avisos: string[];
}

// ---------------------------------------------------------------------------
// Resumo do dia (gerado às 07:00 pela agenda da API, ou na hora pelo botão)

/** Lembrete de praça: imóvel do funil com praça daqui a 3 dias (D-3), 2 dias (D-2), amanhã (D-1) ou hoje. */
export interface DailyReminder {
  /** 3, 2, 1 ou 0. */
  dias: number;
  cliente_id: number;
  cliente_nome: string;
  imovel_id: number;
  /** "Apartamento em Santo André · Vila Exemplo". */
  titulo: string;
  etapa: FunnelStage;
  praca: DateTimeString;
  /** Lance ou arrematação informado na oferta atual. */
  valor: number | null;
  preco: number | null;
}

/** Um imóvel novo ou que mudou para o cliente desde ontem. */
export interface DailyNewItem {
  imovel_id: number;
  titulo: string;
  preco: number | null;
  /** Desconto real quando há débitos do arrematante; senão o do anúncio. */
  desconto: number | null;
  proxima_praca: DateTimeString | null;
  mudanca: MatchChange;
  mudanca_texto: string | null;
  a_confirmar: number;
}

export interface DailyClientSummary {
  cliente_id: number;
  cliente_nome: string;
  /** Novos ou alterados desde ontem 00:00 (lista principal). */
  novos: number;
  /** Destes, quantos conferem tudo. */
  novos_conferem: number;
  /** Os primeiros (praça mais próxima primeiro). */
  itens: DailyNewItem[];
  lembretes: DailyReminder[];
  abertos: number;
  honorario_em_jogo: number;
}

export interface DailySummary {
  id: number;
  /** Dia a que se refere (AAAA-MM-DD). */
  dia: string;
  gerado_em: DateTimeString;
  origem: 'agenda' | 'manual';
  /** Desde quando conta "novo" (ontem 00:00). */
  desde: DateTimeString | null;
  /** Antes de haver coletas de dias diferentes, tudo conta como novo. */
  primeira_coleta: DateTimeString | null;
  /** Última coleta concluída (de qualquer fonte), para saber se a base está em dia. */
  ultima_coleta: DateTimeString | null;
  lembretes: DailyReminder[];
  clientes: DailyClientSummary[];
  /** Texto pronto para copiar ou imprimir. */
  texto: string;
}

// ---------------------------------------------------------------------------
// Clientes e match diário

/** GET /clients — `arquivados=1` traz também os arquivados. */
export interface GetClientsQuery {
  arquivados?: Flag;
}

export interface ClientListItem extends Client {
  /** Imóveis que casam hoje (null para arquivados: o match não roda). */
  match: ClientMatchSummary | null;
  funil: { abertos: number; honorario_em_jogo: number };
}

export type GetClientsResponse = ClientListItem[];

/** POST /clients e PUT /clients/:id: o desejo inteiro (o que não vier fica vazio). */
export type SaveClientRequest = Partial<ClientWish> & Pick<ClientWish, 'nome' | 'perfil'>;
export type SaveClientResponse = Client;

/** GET /clients/:id */
export type GetClientResponse = Client;

/** POST /clients/:id/archive e /clients/:id/unarchive: nada é apagado. */
export type ArchiveClientResponse = Client;

/** Janela de "novos ou alterados": desde ontem (00:00), últimos 7 dias, ou sem janela. */
export type MatchWindow = 'ontem' | '7d' | 'tudo';
export type MatchOrder = 'praca' | 'aderencia' | 'desconto' | 'novos';

/** GET /clients/:id/matches */
/**
 * `principal`: tudo o que casa, menos o desconto a confirmar (para quem pediu desconto mínimo);
 * `confere`: só o que confere tudo; `desconto_a_confirmar`: sem avaliação para provar o desconto.
 */
export type MatchGroup = 'principal' | 'confere' | 'desconto_a_confirmar';

export interface GetClientMatchesQuery {
  desde?: MatchWindow;
  grupo?: MatchGroup;
  /** 1 = só os novos ou alterados desde a janela. */
  so_mudancas?: Flag;
  ordem?: MatchOrder;
  limite?: number;
  deslocamento?: number;
}

export interface GetClientMatchesResponse {
  cliente: Client;
  /** Início da janela (null em `tudo`). */
  desde: DateTimeString | null;
  /** Quando o imóvel mais antigo foi visto: antes de haver coletas de dias diferentes, tudo é novo. */
  primeira_coleta: DateTimeString | null;
  /** Imóveis que casam (todos, sem o filtro `so_mudancas`). */
  total: number;
  /** Novos ou alterados desde a janela. */
  novos: number;
  /** Com pelo menos um critério a confirmar. */
  a_confirmar: number;
  /** Total da lista pedida (com `so_mudancas`, só os novos). */
  total_lista: number;
  /** Quantos em cada grupo, na janela pedida. */
  grupos: Record<MatchGroup, number>;
  limite: number;
  deslocamento: number;
  itens: ClientMatch[];
  /** Imóveis da cidade e categoria do cliente que ficaram de fora, por motivo. */
  fora: MatchExclusion[];
}

// ---------------------------------------------------------------------------
// Funil por cliente

/** GET /funnel — `cliente` = só um cliente. */
export interface GetFunnelQuery {
  cliente?: number;
}

export interface GetFunnelResponse {
  honorario_pct_padrao: number;
  /** Por etapa (sem descartados e reabertos). */
  etapas: FunnelStageTotal[];
  /**
   * Ofertado, interessado, visita/análise e lance. Cada imóvel conta uma vez, pelo maior
   * honorário: o mesmo imóvel ofertado a dois clientes só pode ser comprado por um.
   * `n` = imóveis; `ofertas` = ofertas abertas (pode ser maior que `n`).
   */
  em_jogo: { n: number; ofertas: number; honorario: number; estimados: number };
  arrematado: { n: number; honorario: number };
  /** Em etapa aberta e com praça nos próximos 7 dias (lembrete). */
  pracas_7d: FunnelEntry[];
  /** Ofertados em diante (sem descartados). */
  itens: FunnelEntry[];
  /** Descartados para o cliente (só com `cliente`): saem das sugestões dele, não das dos outros. */
  descartados: FunnelEntry[];
}

/** POST /clients/:id/funnel — muda a etapa de um imóvel para este cliente (linha nova). */
export interface MoveFunnelRequest {
  imovel_id: number;
  etapa: FunnelStage;
  /** Valor do lance ou da arrematação (R$). */
  valor?: number | null;
  /** Por que perdeu ou descartou. */
  motivo?: string | null;
  nota?: string | null;
}
export type MoveFunnelResponse = FunnelEntry;

/** POST /clients/:id/funnel/undo — volta a etapa anterior deste imóvel (linha nova). */
export interface UndoFunnelRequest {
  imovel_id: number;
}
export type UndoFunnelResponse = FunnelEntry;

// ---------------------------------------------------------------------------
// Ajustes e ficha para o cliente

/** GET /settings */
export type GetSettingsResponse = AppSettings;
/** PATCH /settings */
export type UpdateSettingsRequest = Partial<AppSettings>;
export type UpdateSettingsResponse = AppSettings;

/** GET /properties/:id/sheet?cliente=ID */
export interface GetClientSheetQuery {
  cliente?: number;
  /** 1 = sem o link do anúncio (na ficha impressa e no texto do WhatsApp). */
  sem_link?: Flag;
}
export type GetClientSheetResponse = ClientSheet;

/** GET /clients/export.csv e GET /funnel/export.csv devolvem planilha CSV (UTF-8, `;`). */
export type ExportCsvResponse = string;

// ---------------------------------------------------------------------------
// Resumo do dia

/** GET /summary/today — o resumo mais recente de hoje (null = ainda não gerado). */
export interface GetDailySummaryResponse {
  resumo: DailySummary | null;
  /** Horário da agenda ("07:00"); null = agenda do resumo desligada. */
  horario: string | null;
  /** Última vez que a agenda gerou o resumo sozinha (qualquer dia); null = ainda não gerou. */
  ultima_automatica: DateTimeString | null;
  /** A agenda das coletas (outra agenda) está ligada nesta API. */
  coletas_automaticas: boolean;
}
/** POST /summary — gera agora (nada é apagado: o anterior continua guardado). */
export type GenerateDailySummaryResponse = DailySummary;
