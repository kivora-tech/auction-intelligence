/**
 * Pedido de parada (Ctrl+C = SIGINT; a API/tela = SIGTERM) que chega enquanto a linha de
 * comando ainda carrega, antes de a coleta começar. A entrada (ingestion.cli.ts) importa isto
 * antes de tudo; o pedido fica anotado e é atendido assim que a coleta começa. Sem isso, o sinal
 * mataria o processo e a execução fecharia como erro, não como parada.
 */
let anotado: NodeJS.Signals | null = null;
const anotar = (sinal: NodeJS.Signals) => {
  anotado ??= sinal;
};
process.on('SIGINT', anotar);
process.on('SIGTERM', anotar);

/** O sinal que chegou antes da coleta começar (ou null). */
export function sinalAntecipado(): NodeJS.Signals | null {
  return anotado;
}

/** A coleta começou: daqui em diante quem trata os sinais é ela. */
export function pararDeAnotar(): void {
  process.off('SIGINT', anotar);
  process.off('SIGTERM', anotar);
}
