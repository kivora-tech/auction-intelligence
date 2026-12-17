/**
 * Simulador de custos e retorno: premissas, resultado e a simulação salva do imóvel.
 */
import type { DateTimeString } from './comum.js';

// ---------------------------------------------------------------------------
// Simulador

export type PurchaseMode = 'vista' | 'parcelado' | 'financiado';
export type AmortizationSystem = 'SAC' | 'PRICE';
export type CorrectionPeriod = 'mensal' | 'anual';

/** Premissas do simulador: números em reais, % ou meses; null = vazio. */
export interface SimulationAssumptions {
  lance?: number | null;
  comissao_leiloeiro_pct?: number | null;
  itbi_pct?: number | null;
  registro_pct?: number | null;
  debitos?: number | null;
  desocupacao?: number | null;
  reforma_total?: number | null;
  reforma_m2?: number | null;
  area_reforma?: number | null;
  custo_mensal?: number | null;
  prazo_meses?: number | null;
  valor_venda?: number | null;
  corretagem_pct?: number | null;
  ir_pct?: number | null;
  meta_roi_pct?: number | null;
  entrada_pct?: number | null;
  parcelas?: number | null;
  juros_mes_pct?: number | null;
  correcao_pct?: number | null;
  modalidade_compra?: PurchaseMode;
  sistema_amortizacao?: AmortizationSystem;
  periodo_correcao?: CorrectionPeriod;
}

export type AssumptionGroup = 'compra' | 'custos' | 'venda' | 'financiamento';

/** Descrição de uma premissa numérica (para montar o formulário). */
export interface AssumptionDefinition {
  chave: keyof SimulationAssumptions;
  rotulo: string;
  unidade: string;
  padrao: number | null;
  explicacao: string;
  grupo: AssumptionGroup;
}

/** Descrição de uma premissa de escolha. */
export interface AssumptionOptionDefinition {
  chave: 'modalidade_compra' | 'sistema_amortizacao' | 'periodo_correcao';
  rotulo: string;
  valores: string[];
  padrao: string;
  explicacao: string;
}

export interface FinancingRow {
  mes: number;
  parcela: number;
  juros: number;
  amortizacao: number;
  correcao: number;
  saldo: number;
}

export interface SimulationSale {
  valor_venda: number;
  corretagem: number;
  lucro_antes_ir: number;
  ir: number;
  saldo_devedor_na_venda: number;
  recebe: number;
  lucro: number;
  roi_pct: number | null;
  tir_mes_pct: number | null;
  tir_aa_pct: number | null;
  fluxo_caixa: number[];
}

export interface SimulationTimelinePoint {
  mes: number;
  lucro: number;
  recebe: number;
  investimento: number;
  roi_pct: number | null;
  tir_aa_pct: number | null;
}

export interface SimulationResult {
  premissas: Required<SimulationAssumptions>;
  custos: { rotulo: string; valor: number }[];
  investimento: number;
  venda: SimulationSale | null;
  lance_maximo: number | null;
  investimento_no_lance_maximo?: number;
  financiamento: {
    valor_entrada: number;
    valor_financiado: number;
    parcela_1: number | null;
    parcela_ultima: number | null;
    tabela: FinancingRow[];
  } | null;
  etapas: { compra: number; taxas_compra: number; ate_vender: number };
  curva_prazo?: SimulationTimelinePoint[];
  avisos: string[];
}

export interface SavedSimulation {
  premissas: SimulationAssumptions;
  quando: DateTimeString;
}

// ---------------------------------------------------------------------------
// Simulador

/** GET /simulations/definitions */
export interface GetSimulationDefinitionsResponse {
  premissas: AssumptionDefinition[];
  opcoes: AssumptionOptionDefinition[];
}

/** POST /simulations/preview — calcula sem gravar. */
export interface PreviewSimulationRequest {
  premissas: SimulationAssumptions;
}
export type PreviewSimulationResponse = SimulationResult;

/** GET /properties/:id/simulation — premissas padrão do imóvel, a última salva e o resultado. */
export interface GetPropertySimulationResponse {
  padrao: SimulationAssumptions;
  salva: SavedSimulation | null;
  resultado: SimulationResult | null;
}

/** POST /properties/:id/simulation — calcula e grava (a mais recente vale). */
export interface SavePropertySimulationRequest {
  premissas: SimulationAssumptions;
}
export interface SavePropertySimulationResponse {
  resultado: SimulationResult;
  quando: DateTimeString;
}
