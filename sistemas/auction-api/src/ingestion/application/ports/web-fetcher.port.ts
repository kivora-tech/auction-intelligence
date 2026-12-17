/**
 * Porta de saída: acesso educado à web (robots.txt, intervalo entre pedidos, cópia local).
 * Falha de acesso: SourceError com mensagem clara. Pedido cancelado: JobCancelledError.
 */
export interface FetchOptions {
  /**
   * Usa a cópia local se ainda for válida (padrão: true). Com false, nem lê nem grava cópia:
   * é o caso das listas de lotes, que vêm sempre do site para nenhum lote novo ficar de fora.
   */
  usarCache?: boolean;
  /**
   * Documento pedido por causa de uma decisão humana (imóvel em "Para analisar"), não uma
   * varredura: por decisão do Mateus (15/11/2026), nesse caso o robots.txt não impede o pedido;
   * ritmo e identificação continuam valendo.
   */
  sobDemanda?: boolean;
  /** Confere o robots.txt antes (padrão: true). A lista CSV da Caixa nunca conferiu. */
  respeitarRobots?: boolean;
  /** User-Agent próprio (padrão: o do projeto, sem dados pessoais). */
  agente?: string;
  /** Interrompe a espera e o pedido. */
  sinal?: AbortSignal;
  timeoutMs?: number;
}

export interface WebFetcher {
  baixar(url: string, opcoes?: FetchOptions): Promise<Buffer>;
}

export const WEB_FETCHER = Symbol('WEB_FETCHER');
