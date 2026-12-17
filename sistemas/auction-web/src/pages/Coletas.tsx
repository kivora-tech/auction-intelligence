import type { JobRun } from '@auction/shared'
import { useQueryClient } from '@tanstack/react-query'
import { CalendarClock, Database, History, Link2, Plug } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import { STATUS_RUN, type StatusRun } from '../api/contrato'
import { chaves, useConsulta } from '../api/hooks'
import { rotas } from '../api/rotas'
import { EsqueletoBloco, ErroCarga } from '../components/Estados'
import { CabecalhoPagina, Secao } from '../components/Pagina'
import { plural } from '../lib/formato'
import { avisarFimDaColeta, foiIniciadaAqui } from '../lib/execucoes'
import { useNomeFonte } from '../lib/fontes'
import { escopo } from '../lib/rotulos'
import { useAgora } from '../lib/uteis'
import { Agendas } from './coletas/Agendas'
import { FiltrosExecucoes, TabelaColetas, TabelaExecucoes } from './coletas/Execucoes'
import { Fontes } from './coletas/Fontes'
import { ImportarLink } from './coletas/ImportarLink'

const LIMITE = 100

/** Rápido enquanto um job roda; devagar quando está tudo parado. */
const ritmo = (rodando: boolean) => (rodando ? 3_000 : 30_000)

/** Avisa quando uma coleta que estava rodando termina, e recarrega o que ela mudou. */
function useAvisarFim(execucoes: JobRun[] | undefined) {
  const qc = useQueryClient()
  const nomeFonte = useNomeFonte()
  const rodavam = useRef<Map<number, JobRun> | null>(null)
  useEffect(() => {
    if (!execucoes) return
    const agora = new Map(execucoes.filter((r) => r.status === 'rodando').map((r) => [r.id, r]))
    const antes = rodavam.current
    rodavam.current = agora
    const terminaram = new Set(antes ? [...antes.keys()].filter((id) => !agora.has(id)) : [])
    // Iniciada nesta aba e já terminada, mesmo que a lista nunca a tenha visto rodando.
    for (const r of execucoes) if (foiIniciadaAqui(r.id) && r.status !== 'rodando') terminaram.add(r.id)
    if (!terminaram.size) return
    void qc.invalidateQueries()
    for (const id of terminaram) {
      const fim = execucoes.find((r) => r.id === id)
      if (fim) avisarFimDaColeta(fim, `${nomeFonte(fim.fonte)} · ${escopo(fim.escopo)}`)
    }
  }, [execucoes, qc, nomeFonte])
}

export function Coletas() {
  const agora = useAgora(30_000)
  const [params, setParams] = useSearchParams()
  const fonte = params.get('fonte') ?? ''
  const statusTexto = params.get('status') ?? ''
  const status: StatusRun | '' = STATUS_RUN.find((s) => s === statusTexto) ?? ''

  // Execuções recentes (sem filtro): alimentam os cartões, a tendência e o aviso de fim.
  const recentes = useConsulta([...chaves.execucoes, { limite: LIMITE }], () => rotas.getJobRuns({ limite: LIMITE }), {
    intervalo: (d) => ritmo(Boolean(d?.some((r) => r.status === 'rodando'))),
  })
  const algumRodando = Boolean(recentes.data?.some((r) => r.status === 'rodando'))
  const filtrado = Boolean(fonte || status)
  const filtradas = useConsulta(
    [...chaves.execucoes, { fonte, status, limite: LIMITE }],
    () => rotas.getJobRuns({ fonte: fonte || undefined, status: (status || undefined) as JobRun['status'] | undefined, limite: LIMITE }),
    { habilitado: filtrado, manterAnterior: true, intervalo: ritmo(algumRodando) },
  )
  const fontes = useConsulta(chaves.fontes, () => rotas.getSources(), {
    intervalo: (d) => ritmo(algumRodando || Boolean(d?.some((f) => f.em_execucao))),
  })
  const agendas = useConsulta(chaves.agendas, () => rotas.getJobSchedules(), { intervalo: ritmo(algumRodando) })
  const coletas = useConsulta([...chaves.coletas, { limite: 50 }], () => rotas.getCollections({ limite: 50 }), {
    intervalo: algumRodando ? 6_000 : 60_000,
  })
  const saude = useConsulta(chaves.saude, () => rotas.getHealth(), { intervalo: 15_000 })

  useAvisarFim(recentes.data)

  const mudarFiltro = (f: { fonte?: string; status?: StatusRun | '' }) => {
    const p = new URLSearchParams(params)
    for (const [k, v] of Object.entries(f)) {
      if (v) p.set(k, v)
      else p.delete(k)
    }
    setParams(p, { replace: true })
  }

  const rodando = recentes.data?.filter((r) => r.status === 'rodando') ?? []
  const apoio = rodando.length
    ? `${plural(rodando.length, 'coleta rodando', 'coletas rodando')} agora. A tela atualiza sozinha a cada 3 segundos.`
    : 'De onde vêm os imóveis, quando cada fonte roda e o que cada coleta mudou.'

  const foraDoAr = fontes.isError && !fontes.data && recentes.isError && !recentes.data
  const tabela = filtrado ? filtradas : recentes

  return (
    <div className="pagina coletas">
      <CabecalhoPagina titulo="Fontes e coletas" apoio={apoio} />

      {foraDoAr ? (
        <ErroCarga
          erro={fontes.error}
          oque="as fontes e as coletas"
          tentar={() => void Promise.all([fontes.refetch(), recentes.refetch(), agendas.refetch(), coletas.refetch()])}
        />
      ) : (
        <>
          <Secao titulo="Fontes" icone={Plug} apoio="Cada fonte é um site lido pela API. Rode na mão quando precisar." atraso={0}>
            {fontes.data ? (
              <Fontes fontes={fontes.data} execucoes={recentes.data ?? []} agendas={agendas.data ?? []} agora={agora} />
            ) : fontes.isError ? (
              <ErroCarga compacto erro={fontes.error} oque="as fontes" tentar={() => void fontes.refetch()} />
            ) : (
              <EsqueletoBloco altura={260} quantos={3} className="cartoes-fonte" />
            )}
          </Secao>

          <div className="coletas__grade">
            <Secao titulo="Agendas" icone={CalendarClock} apoio="Rodam sozinhas, uma vez por dia." atraso={1}>
              {agendas.data && fontes.data ? (
                <Agendas agendas={agendas.data} fontes={fontes.data} agendaLigada={saude.data?.agenda} agora={agora} />
              ) : agendas.isError ? (
                <ErroCarga compacto erro={agendas.error} oque="as agendas" tentar={() => void agendas.refetch()} />
              ) : (
                <EsqueletoBloco altura={160} />
              )}
            </Secao>
            <Secao titulo="Importar imóvel por link" icone={Link2} apoio="Para um imóvel avulso que você achou fora das coletas." atraso={2}>
              <ImportarLink fontes={fontes.data ?? []} />
            </Secao>
          </div>

          <Secao
            titulo="Execuções"
            icone={History}
            apoio="Cada vez que uma fonte rodou. Clique numa linha para ver os recortes e o registro."
            atraso={3}
            acoes={<FiltrosExecucoes fontes={fontes.data ?? []} fonte={fonte} status={status} mudar={mudarFiltro} />}
          >
            {tabela.data ? (
              <div aria-busy={tabela.isFetching}>
                <TabelaExecucoes key={`${fonte}|${status}`} execucoes={tabela.data} agora={agora} filtrado={filtrado} />
              </div>
            ) : tabela.isError ? (
              <ErroCarga compacto erro={tabela.error} oque="as execuções" tentar={() => void tabela.refetch()} />
            ) : (
              <EsqueletoBloco altura={36} quantos={6} />
            )}
          </Secao>

          <Secao titulo="Coletas gravadas" icone={Database} apoio="Uma linha por recorte lido, com o que mudou. As 50 mais recentes." atraso={4}>
            {coletas.data ? (
              <TabelaColetas coletas={coletas.data} agora={agora} />
            ) : coletas.isError ? (
              <ErroCarga compacto erro={coletas.error} oque="as coletas" tentar={() => void coletas.refetch()} />
            ) : (
              <EsqueletoBloco altura={36} quantos={5} />
            )}
          </Secao>
        </>
      )}
    </div>
  )
}
