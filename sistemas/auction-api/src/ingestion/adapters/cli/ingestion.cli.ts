/**
 * Adaptador de entrada pela linha de comando: o mesmo job da tela, para o cron do sistema
 * ou para rodar à mão. Usa o mesmo banco e as mesmas travas da API (uma coleta por fonte).
 *
 *   npm run job -- fontes
 *   npm run job -- executar caixa SP
 *   npm run job -- executar soleon todos
 *   npm run job -- executar caixa SP --arquivo ~/Downloads/Lista_imoveis_SP.csv
 *   npm run job -- agenda               (lista as agendas)
 *   npm run job -- agenda-agora         (roda, uma por vez, as agendas que estão na hora)
 *   npm run job -- execucoes [fonte]
 *   npm run job -- execucao <id>
 *   npm run job -- continuar <id>      (a API chama sozinha: roda num processo à parte a coleta
 *                                       que a tela ou a agenda abriram)
 *
 * Saída 0 = ok; 1 = erro, parada (Ctrl+C) ou pedido inválido.
 */
// Primeiro: anotar um pedido de parada que chegue enquanto o resto carrega (ver parada-antecipada.ts).
import './parada-antecipada.js';

process.env.AUCTION_CLI = '1';
// a agenda da API não roda dentro da linha de comando
process.env.AGENDA_ATIVA = '0';

await import('./cli-principal.js');
