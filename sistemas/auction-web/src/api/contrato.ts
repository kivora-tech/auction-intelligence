/**
 * Campos que o contrato ganhou em 12/12: status `parada` (execução) e `parado` (recorte),
 * progresso por lotes (`lotes_lidos`/`lotes_total`) e `sites_link` das fontes.
 *
 * Os tipos e leitores daqui compilam com o `@auction/shared` de antes e de depois dessa
 * mudança, e a tela trata uma API velha (campo ausente) como "sem informação".
 */
import type { JobRun, JobRunScope, SourceInfo } from '@auction/shared'

/** Situação de uma execução. `parada` = interrompida a pedido (Parar, Ctrl+C, API desligada): não é erro. */
export type StatusRun = JobRun['status'] | 'parada'
/** Situação de um recorte. `parado` = rodava quando a parada chegou; nada dele foi gravado. */
export type StatusRecorte = JobRunScope['status'] | 'parado'
export type StatusQualquer = StatusRun | StatusRecorte

export const STATUS_RUN: StatusRun[] = ['rodando', 'ok', 'erro', 'parada']

/** Parada a pedido (execução ou recorte). */
export const foiParada = (s: StatusQualquer) => s === 'parada' || s === 'parado'

/** Lotes lidos do recorte em andamento, para fontes que leem lote a lote (Mega, Zuk, Biasi, Soleon). */
export function lotesDo(r: JobRunScope | undefined): { lidos: number; total: number } | null {
  if (!r) return null
  const { lotes_lidos, lotes_total } = r as JobRunScope & { lotes_lidos?: number | null; lotes_total?: number | null }
  if (lotes_total === null || lotes_total === undefined || lotes_total <= 0) return null
  return { lidos: Math.min(lotes_lidos ?? 0, lotes_total), total: lotes_total }
}

/** Sites (sem "www.") cujos links de oferta a fonte importa; null se a API não informou. */
export function sitesLinkDe(f: SourceInfo): string[] | null {
  const sites = (f as SourceInfo & { sites_link?: string[] }).sites_link
  return Array.isArray(sites) ? sites : null
}
