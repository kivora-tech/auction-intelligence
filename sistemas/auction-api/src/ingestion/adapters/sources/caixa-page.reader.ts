/**
 * Adaptador da porta CaixaPageReader: baixa a página do imóvel no site da Caixa pelo acesso
 * educado à web (sem cópia local: a leitura é para saber como está agora; robots.txt e intervalo
 * valem) e a interpreta com a mesma leitura da fonte Caixa.
 */
import type {
  CaixaPageContent,
  CaixaPageReader,
} from '../../application/ports/caixa-page.port.js';
import type { WebFetcher } from '../../application/ports/web-fetcher.port.js';
import { interpretarDetalheCompleto, urlDetalhe } from './caixa.source.js';

export class CaixaPageWebReader implements CaixaPageReader {
  constructor(private readonly web: WebFetcher) {}

  url(idFonte: string): string | null {
    return urlDetalhe({ id_fonte: idFonte });
  }

  async ler(url: string): Promise<CaixaPageContent> {
    const dados = await this.web.baixar(url, { usarCache: false });
    return interpretarDetalheCompleto(new TextDecoder('utf-8').decode(dados));
  }
}
