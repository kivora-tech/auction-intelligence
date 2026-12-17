/**
 * Painel: as coletas (última execução de cada fonte e a tendência dos últimos dias).
 */
import type { GetDashboardResponse, JobRun } from '@auction/shared'
import { Link } from 'react-router-dom'
import { chaves, useConsulta } from '../../api/hooks'
import { rotas } from '../../api/rotas'
import { StatusExecucao } from '../../components/Chips'
import { FonteMarca } from '../../components/Fontes'
import { BarraProgresso } from '../../components/Numeros'
import { useNomeFonte } from '../../lib/fontes'
import { diaDaSemana, duracao, hora, numero, plural, relativo } from '../../lib/formato'
import { escopo } from '../../lib/rotulos'

// ---------------------------------------------------------------------------
// Jobs

function LinhaExecucao({ run, agora }: { run: JobRun; agora: Date }) {
  return (
    <li>
      <Link to={`/coletas/${run.id}`} className="linha-job">
        <StatusExecucao status={run.status} comFalha={run.status === 'ok' && Boolean(run.erro)} />
        <span className="linha-job__fonte">
          <FonteMarca fonte={run.fonte} tamanho={12} />
          <span className="apagado">· {escopo(run.escopo)}</span>
        </span>
        <span className="linha-job__quando apagado">
          {run.concluida_em ? `terminou ${relativo(run.concluida_em, agora)}` : `começou ${relativo(run.iniciada_em, agora)}`}
        </span>
        <span className="linha-job__novos num">
          {run.novos !== null && run.novos > 0 && (
            <>
              +{numero(run.novos)}
              <span className="sr"> novos</span>
            </>
          )}
        </span>
      </Link>
    </li>
  )
}

const quandoRun = (r: JobRun) => r.concluida_em ?? r.iniciada_em

export function Jobs({ jobs, agora }: { jobs: GetDashboardResponse['jobs']; agora: Date }) {
  const nomeFonte = useNomeFonte()
  // A agenda só promete o que vai rodar: com ela desligada nesta API, nada roda sozinho.
  const saude = useConsulta(chaves.saude, () => rotas.getHealth(), { intervalo: 15_000 })
  const agendaLigada = saude.data?.agenda ?? null
  const todas = [...jobs.agendas]
    .filter((a) => a.ativo && a.proxima_execucao)
    .sort((a, b) => (a.proxima_execucao ?? '').localeCompare(b.proxima_execucao ?? ''))
  const agendas = todas.slice(0, 4)
  const recentes = [...jobs.recentes].sort((a, b) => quandoRun(b).localeCompare(quandoRun(a))).slice(0, 5)
  return (
    <div className="jobs">
      {jobs.em_execucao.length > 0 && (
        <div className="jobs__bloco">
          <div className="rotulo">Em execução</div>
          <ul className="jobs__rodando">
            {jobs.em_execucao.map((r) => (
              <li key={r.id}>
                <Link to={`/coletas/${r.id}`} className="job-rodando">
                  <span className="job-rodando__topo">
                    <FonteMarca fonte={r.fonte} />
                    <span className="apagado">{escopo(r.escopo)}</span>
                    <span className="job-rodando__tempo num apagado">{duracao(r.duracao_s)}</span>
                  </span>
                  <BarraProgresso feitos={r.recortes_feitos} total={r.recortes_total} rotulo={`Progresso da coleta ${nomeFonte(r.fonte)}`} />
                  <span className="job-rodando__conta num">
                    {r.recortes_total > 0 ? `${numero(r.recortes_feitos)} de ${numero(r.recortes_total)} recortes` : 'Contando recortes…'}
                    {r.novos !== null && ` · ${numero(r.novos)} novos até agora`}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="jobs__bloco">
        <div className="rotulo">Últimas execuções</div>
        {recentes.length ? (
          <ul className="linhas-job">
            {recentes.map((r) => (
              <LinhaExecucao key={r.id} run={r} agora={agora} />
            ))}
          </ul>
        ) : (
          <p className="apagado jobs__nada">Nenhuma coleta rodou ainda.</p>
        )}
      </div>
      <div className="jobs__bloco">
        <div className="rotulo">Próximas na agenda</div>
        {agendaLigada === false ? (
          <p className="apagado jobs__nada">
            Coletas automáticas desligadas nesta API: nenhuma coleta roda sozinha, nem as {numero(todas.length)} agendas ligadas em Coletas
            (o resumo das 07:00 tem agenda própria).{' '}
            <Link to="/coletas">Executar uma coleta</Link>
          </p>
        ) : agendas.length ? (
          <>
            <ul className="linhas-agenda">
              {agendas.map((a) => (
                <li key={a.agenda_id} className="linha-agenda">
                  <span className="linha-agenda__fonte">
                    <FonteMarca fonte={a.fonte} tamanho={12} />
                    <span className="apagado">· {escopo(a.escopo)}</span>
                  </span>
                  <span className="linha-agenda__quando num">
                    {diaDaSemana(a.proxima_execucao)} · {hora(a.proxima_execucao)}
                  </span>
                </li>
              ))}
            </ul>
            {todas.length > agendas.length && (
              <Link to="/coletas" className="jobs__mais">
                + {plural(todas.length - agendas.length, 'agenda', 'agendas')} em Coletas
              </Link>
            )}
          </>
        ) : (
          <p className="apagado jobs__nada">Nenhuma agenda ligada. As coletas só rodam quando alguém pede.</p>
        )}
      </div>
    </div>
  )
}
