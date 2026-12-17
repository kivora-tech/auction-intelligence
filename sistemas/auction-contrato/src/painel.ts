/**
 * Painel: os números do dia e os gráficos da tela inicial.
 */
import type { JobRun, JobSchedule } from './coletas.js';
import type { DateString, DateTimeString } from './comum.js';
import type { PropertyListItem, Stage } from './imoveis.js';

// ---------------------------------------------------------------------------
// Painel

export interface CountItem {
  valor: string;
  n: number;
}

export interface DailyActivity {
  dia: DateString;
  novos: number;
  saidos: number;
  quedas_preco: number;
}

// ---------------------------------------------------------------------------
// Painel

export interface DiscountBand {
  faixa: string;
  de: number;
  ate: number | null;
  n: number;
}

export interface PriceDrop {
  imovel: PropertyListItem;
  de: number;
  para: number;
  quando: DateTimeString;
}

/** GET /dashboard */
export interface GetDashboardResponse {
  gerado_em: DateTimeString;
  imoveis: {
    ativos: number;
    /** Ativos contando cada imóvel uma vez (mesmo imóvel em portais diferentes). */
    unicos: number;
    novos_hoje: number;
    novos_7d: number;
    saidos_7d: number;
    quedas_preco_7d: number;
    desconto_medio: number | null;
    com_financiamento: number;
    leiloes_7d: number;
  };
  por_fonte: { fonte: string; rotulo: string; ativos: number; novos_7d: number }[];
  por_estagio: Record<Stage, number>;
  por_categoria: CountItem[];
  faixas_desconto: DiscountBand[];
  /** Últimos 14 dias, do mais antigo ao mais recente. */
  atividade: DailyActivity[];
  oportunidades: PropertyListItem[];
  proximos_leiloes: PropertyListItem[];
  quedas_recentes: PriceDrop[];
  jobs: {
    em_execucao: JobRun[];
    recentes: JobRun[];
    agendas: JobSchedule[];
  };
}
