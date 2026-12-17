/**
 * Filtros da triagem, lidos e conferidos sem banco: a lista de valores de cada filtro já limpa
 * (UF em maiúscula, categoria em minúscula, cidade sem acento e sem maiúscula, sem repetidos) e
 * os erros de quem pede (UF inválida, mínimo maior que o máximo...). A lista
 * (`property-list.service.ts`) só transforma isto em SQL.
 */
import type { OccupancyState } from '@auction/shared';
import { chave } from '../../common/domain/normalize.js';
import { lista } from '../../common/validation.js';
import type { GetPropertiesQueryDto } from '../properties.dto.js';
import { CATEGORIAS_VALIDAS, ESTADOS_OCUPACAO } from './item.js';

/** Pedido de filtro inválido; a mensagem vai como está para quem pediu (HTTP 400). */
export class FiltroInvalido extends Error {}

export interface FiltroLido {
  fontes: string[];
  ufs: string[];
  modalidades: string[];
  categorias: string[];
  /** Já em `chave()` (sem acento e sem maiúscula). */
  cidades: string[];
  ocupacoes: OccupancyState[];
}

/** No máximo isto de cidades ou de modalidades num pedido. */
const MAXIMO_POR_FILTRO = 30;

export function lerFiltro(q: GetPropertiesQueryDto): FiltroLido {
  const fontes = lista(q.fontes);
  const ufs = [
    ...new Set(
      [...lista(q.ufs), ...(q.uf ? [q.uf] : [])].map((u) => u.toUpperCase()),
    ),
  ];
  for (const u of ufs) {
    if (!/^[A-Z]{2}$/.test(u)) throw new FiltroInvalido(`UF inválida: ${u}`);
  }
  const modalidades = lista(q.modalidades);
  if (modalidades.length > MAXIMO_POR_FILTRO)
    throw new FiltroInvalido(
      `modalidades demais (máximo ${MAXIMO_POR_FILTRO})`,
    );
  const categorias = lista(q.categorias).map((c) => c.toLowerCase());
  for (const c of categorias) {
    if (!CATEGORIAS_VALIDAS.includes(c)) {
      throw new FiltroInvalido(
        `categoria inválida: use ${CATEGORIAS_VALIDAS.join(', ')}`,
      );
    }
  }
  const cidades = [
    ...new Set(
      lista(q.cidades)
        .map((c) => chave(c))
        .filter(Boolean),
    ),
  ];
  if (cidades.length > MAXIMO_POR_FILTRO)
    throw new FiltroInvalido(`cidades demais (máximo ${MAXIMO_POR_FILTRO})`);
  if (q.preco_min != null && q.preco_max != null && q.preco_min > q.preco_max) {
    throw new FiltroInvalido('preço: o mínimo é maior que o máximo');
  }
  if (q.area_min != null && q.area_max != null && q.area_min > q.area_max) {
    throw new FiltroInvalido('área: a mínima é maior que a máxima');
  }
  const ocupacoes = [...new Set(lista(q.ocupacao).map((o) => o.toLowerCase()))];
  for (const o of ocupacoes) {
    if (!ESTADOS_OCUPACAO.includes(o as OccupancyState))
      throw new FiltroInvalido(
        `ocupacao inválida: use ${ESTADOS_OCUPACAO.join(', ')}`,
      );
  }
  return {
    fontes,
    ufs,
    modalidades,
    categorias,
    cidades,
    ocupacoes: ocupacoes as OccupancyState[],
  };
}
