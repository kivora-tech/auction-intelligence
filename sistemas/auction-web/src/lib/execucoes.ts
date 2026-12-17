import type { JobRun } from '@auction/shared'
import { foiParada } from '../api/contrato'
import { avisar } from './avisos'
import { plural } from './formato'

/** Os avisos de uma execução (início e fim) dividem o grupo: o de fim substitui o de início. */
export const grupoExecucao = (id: number) => `execucao:${id}`

/**
 * Execuções iniciadas nesta aba. Uma coleta curta (um arquivo pequeno) termina antes de a lista
 * a ver rodando; sem esta marca, o aviso de fim não saía e o "Coleta iniciada" ficava sozinho.
 */
const iniciadasAqui = new Set<number>()
export const acompanharExecucao = (id: number) => void iniciadasAqui.add(id)
export const foiIniciadaAqui = (id: number) => iniciadasAqui.has(id)

/**
 * O que uma parada a pedido guardou. A API diz entre parênteses ("… (120 imóveis do recorte
 * concluído foram gravados; o recorte em andamento foi descartado)"); execuções antigas não dizem,
 * e a conta sai dos totais (null = nenhum recorte terminou).
 */
export function explicarParada(run: JobRun): string {
  const dito = run.erro?.match(/\(([^()]+)\)\.?\s*$/)?.[1]
  if (dito) return `${dito.charAt(0).toUpperCase()}${dito.slice(1)}.`
  if (run.total === null) return 'Nada foi gravado: o recorte em andamento foi descartado.'
  return `Os recortes concluídos ficaram gravados (${plural(run.total, 'imóvel lido', 'imóveis lidos')}); o recorte em andamento foi descartado.`
}

/** Aviso de fim de uma coleta. `nome` é "Portal Zuk · SP". A parada a pedido é neutra, não erro. */
export function avisarFimDaColeta(run: JobRun, nome: string) {
  iniciadasAqui.delete(run.id)
  const grupo = grupoExecucao(run.id)
  if (foiParada(run.status))
    return avisar({
      tipo: 'info',
      grupo,
      texto: `Coleta parada: ${nome}`,
      detalhe: explicarParada(run),
    })
  if (run.status === 'erro')
    return avisar({ tipo: 'erro', grupo, texto: `A coleta parou com erro: ${nome}`, detalhe: run.erro ?? 'Abra a execução para ver o registro.' })
  return avisar({
    tipo: run.erro ? 'info' : 'ok',
    grupo,
    texto: `Coleta concluída: ${nome}`,
    detalhe: `${plural(run.novos ?? 0, 'novo', 'novos')}, ${plural(run.saidos ?? 0, 'saiu da lista', 'saíram da lista')}.${run.erro ? ` ${run.erro}` : ''}`,
  })
}
