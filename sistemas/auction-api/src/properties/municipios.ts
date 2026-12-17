import { chave } from '../common/domain/normalize.js';
import { MUNICIPIOS_POR_UF } from './municipios.data.js';

/** "UF|chave" → nome oficial; e "chave" → nome, quando todo homônimo se escreve igual. */
let porUf: Map<string, string> | null = null;
let porNome: Map<string, string | null> | null = null;

function montar(): void {
  porUf = new Map();
  porNome = new Map();
  for (const [uf, nomes] of Object.entries(MUNICIPIOS_POR_UF)) {
    for (const nome of nomes.split('|')) {
      const k = chave(nome);
      porUf.set(`${uf}|${k}`, nome);
      const visto = porNome.get(k);
      porNome.set(k, visto === undefined || visto === nome ? nome : null);
    }
  }
}

const MINUSCULAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'd']);

/** "SAO JOSE DO RIO PRETO" → "Sao Jose do Rio Preto" (quando a cidade não está na lista do IBGE). */
function capitalizar(texto: string): string {
  return texto
    .toLowerCase()
    .split(/(\s+|-|')/)
    .map((p, i) =>
      i > 0 && MINUSCULAS.has(p) ? p : p.charAt(0).toUpperCase() + p.slice(1),
    )
    .join('');
}

/**
 * Nome da cidade para a tela. As fontes gravam a cidade em maiúsculas e sem acento ("SAO PAULO",
 * a chave da identidade); aqui volta o nome oficial do IBGE ("São Paulo"). Sem UF, usa o nome se
 * todos os homônimos se escrevem igual. Fora da lista: só ajusta as maiúsculas.
 */
export function nomeDaCidade(
  cidade: string | null,
  uf?: string | null,
): string | null {
  if (!cidade?.trim()) return cidade;
  if (!porUf || !porNome) montar();
  const k = chave(cidade);
  const oficial =
    (uf && porUf!.get(`${uf.toUpperCase()}|${k}`)) || porNome!.get(k);
  if (oficial) return oficial;
  return cidade === cidade.toUpperCase() ? capitalizar(cidade.trim()) : cidade;
}
