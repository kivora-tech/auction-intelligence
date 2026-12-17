/**
 * Registro das fontes de imóveis (adaptadores da porta PropertySource).
 * Fonte nova: crie o arquivo nesta pasta e acrescente aqui. Se ela lê um site, use o roteiro de
 * coleta-de-site.ts (a fonte só diz onde estão os lotes e como ler um lote) e as funções de
 * equivalentes-python.ts. No teste da fonte, o bloco "contrato de fonte" com uma página salva.
 */
import type { PropertySource } from '../../application/ports/property-source.port.js';
import type { WebFetcher } from '../../application/ports/web-fetcher.port.js';
import { BiasiSource } from './biasi.source.js';
import { CaixaSource } from './caixa.source.js';
import { MegaLeiloesSource } from './megaleiloes.source.js';
import { SoleonSource } from './soleon.source.js';
import { ZukSource } from './zuk.source.js';

export function criarFontes(web: WebFetcher): PropertySource[] {
  return [
    new CaixaSource(web),
    new MegaLeiloesSource(web),
    new ZukSource(web),
    new SoleonSource(web),
    new BiasiSource(web),
  ];
}
