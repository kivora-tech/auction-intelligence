/**
 * Filtros da triagem: o texto curto da pílula com valores marcados.
 */

/** Resumo da pílula: um marcado mostra o nome; vários, a quantidade. */
export function resumo(marcados: string[], rotulo: (v: string) => string): string | undefined {
  if (!marcados.length) return undefined
  if (marcados.length === 1) return rotulo(marcados[0])
  return String(marcados.length)
}
