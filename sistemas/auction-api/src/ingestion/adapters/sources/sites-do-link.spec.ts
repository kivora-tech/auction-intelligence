import type { WebFetcher } from '../../application/ports/web-fetcher.port.js';
import { isLinkImporter } from '../../application/ports/property-source.port.js';
import { criarFontes } from './index.js';

const web = {} as WebFetcher; // não é chamado: só conferimos endereços

describe('sites do link', () => {
  const importadoras = criarFontes(web).filter(isLinkImporter);

  it('toda fonte que importa link diz de quais sites', () => {
    expect(importadoras.map((f) => f.nome).sort()).toEqual([
      'biasi',
      'megaleiloes',
      'soleon',
      'zuk',
    ]);
    for (const f of importadoras) {
      const sites = f.sitesDoLink();
      expect(sites.length).toBeGreaterThan(0);
      for (const s of sites)
        expect(s).toMatch(/^(?!www\.)[a-z0-9.-]+\.[a-z]{2,}$/);
    }
  });

  it('link de site fora da lista nunca é aceito', () => {
    for (const f of importadoras) {
      expect(f.aceitaUrl('https://www.exemplo.com.br/imovel/1-2')).toBe(false);
      expect(f.aceitaUrl('https://www.exemplo.com.br/item/1/detalhes')).toBe(
        false,
      );
    }
  });
});
