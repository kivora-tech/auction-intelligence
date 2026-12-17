import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'

/**
 * Chaves das consultas, num lugar só: a tela que grava sabe o que recarregar.
 */
export const chaves = {
  saude: ['health'] as const,
  painel: ['dashboard'] as const,
  imoveis: ['properties'] as const,
  opcoes: ['properties-options'] as const,
  imovel: (id: number) => ['property', id] as const,
  definicoes: ['simulation-definitions'] as const,
  simulacao: (id: number) => ['property-simulation', id] as const,
  fontes: ['ingestion-sources'] as const,
  execucoes: ['ingestion-runs'] as const,
  execucao: (id: number) => ['ingestion-run', id] as const,
  agendas: ['ingestion-schedules'] as const,
  coletas: ['ingestion-collections'] as const,
  clientes: ['clients'] as const,
  cliente: (id: number) => ['client', id] as const,
  matches: (id: number) => ['client-matches', id] as const,
  funil: ['funnel'] as const,
  ajustes: ['settings'] as const,
  fichaCliente: (id: number) => ['client-sheet', id] as const,
  resumo: ['daily-summary'] as const,
  paginaCaixa: (id: number) => ['caixa-page', id] as const,
  sessao: ['auth-state'] as const,
  equipe: ['users'] as const,
  atividade: ['activity'] as const,
}

export interface OpcoesConsulta<R> {
  habilitado?: boolean
  /** Recarrega a cada N ms; uma função decide pelo que já chegou (ex.: mais rápido com job rodando). */
  intervalo?: number | false | ((dados: R | undefined) => number | false)
  /** Mostra o resultado anterior enquanto o novo chega (filtros, páginas). */
  manterAnterior?: boolean
  /** Por quanto tempo o resultado vale sem buscar de novo. */
  validade?: number
}

/**
 * Consulta (GET). A função vem de `rotas` e já traz o tipo de resposta:
 *   useConsulta(chaves.painel, () => rotas.getDashboard())
 */
export function useConsulta<R>(chave: readonly unknown[], buscar: () => Promise<R>, opcoes: OpcoesConsulta<R> = {}) {
  const { habilitado = true, intervalo, manterAnterior, validade } = opcoes
  return useQuery({
    queryKey: chave,
    queryFn: buscar,
    enabled: habilitado,
    refetchInterval: typeof intervalo === 'function' ? (q) => intervalo(q.state.data as R | undefined) : intervalo,
    placeholderData: manterAnterior ? keepPreviousData : undefined,
    staleTime: validade,
  })
}

/**
 * Gravação (POST/PATCH). Recebe a chamada de `rotas` e devolve a resposta tipada;
 * depois recarrega tudo (os totais de uma tela dependem de outras).
 *   const salvo = await enviar.mutateAsync(() => rotas.screenProperty(id, { para: 'analisar' }))
 *
 * `gravarESair` grava e vai para outra página (ex.: importar um link e abrir a ficha nova).
 */
export function useEnviar() {
  const qc = useQueryClient()
  const navegar = useNavigate()
  const gravar = useMutation({
    mutationFn: (chamada: () => Promise<unknown>) => chamada(),
    onSettled: () => qc.invalidateQueries(),
  })
  const gravarESair = useMutation({
    mutationFn: ({ chamada }: { chamada: () => Promise<unknown>; destino: (resposta: unknown) => string }) => chamada(),
    onSuccess: (resposta, { destino }) => {
      navegar(destino(resposta))
      return qc.invalidateQueries({ refetchType: 'none' })
    },
  })
  return {
    isPending: gravar.isPending || gravarESair.isPending,
    mutateAsync: <R,>(chamada: () => Promise<R>) => gravar.mutateAsync(chamada) as Promise<R>,
    gravarESair: <R,>(chamada: () => Promise<R>, destino: (resposta: R) => string) =>
      gravarESair.mutateAsync({ chamada, destino: destino as (r: unknown) => string }) as Promise<R>,
  }
}
