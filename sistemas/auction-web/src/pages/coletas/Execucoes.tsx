import type { CollectionEntry, JobRun, SourceInfo } from '@auction/shared'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { foiParada, type StatusRun } from '../../api/contrato'
import { StatusExecucao } from '../../components/Chips'
import { Vazio } from '../../components/Estados'
import { FonteMarca } from '../../components/Fontes'
import { BarraProgresso } from '../../components/Numeros'
import { explicarParada } from '../../lib/execucoes'
import { dataHora, duracao, numero, relativo } from '../../lib/formato'
import { escopo, origemExecucao } from '../../lib/rotulos'
import { cx } from '../../lib/uteis'

/** Contagem na tabela: zero fica apagado, para o que mudou saltar aos olhos. */
export function Conta({ v, sinal = '' }: { v: number | null; sinal?: string }) {
  if (v === null) return <span className="zero">—</span>
  if (v === 0) return <span className="zero">0</span>
  return (
    <>
      {sinal}
      {numero(v)}
    </>
  )
}

export function FiltrosExecucoes({
  fontes,
  fonte,
  status,
  mudar,
}: {
  fontes: SourceInfo[]
  fonte: string
  status: StatusRun | ''
  mudar: (f: { fonte?: string; status?: StatusRun | '' }) => void
}) {
  return (
    <div className="execucoes__filtros">
      <label className="campo campo--linha">
        <span className="campo__rotulo">Fonte</span>
        <select className="selecao" value={fonte} onChange={(e) => mudar({ fonte: e.target.value })}>
          <option value="">Todas</option>
          {fontes.map((f) => (
            <option key={f.nome} value={f.nome}>
              {f.rotulo}
            </option>
          ))}
        </select>
      </label>
      <div className="execucoes__status" role="group" aria-label="Situação">
        {(
          [
            ['', 'Todas'],
            ['rodando', 'Rodando'],
            ['ok', 'Concluídas'],
            ['erro', 'Com erro'],
            ['parada', 'Paradas'],
          ] as const
        ).map(([v, r]) => (
          <button key={v || 'todas'} type="button" className="pilula" aria-pressed={status === v} onClick={() => mudar({ status: v })}>
            {r}
          </button>
        ))}
      </div>
    </div>
  )
}

export function TabelaExecucoes({ execucoes, agora, filtrado }: { execucoes: JobRun[]; agora: Date; filtrado: boolean }) {
  const navegar = useNavigate()
  const [quantas, setQuantas] = useState(25)
  if (!execucoes.length)
    return (
      <Vazio compacto titulo={filtrado ? 'Nenhuma execução com esse filtro' : 'Nenhuma execução ainda'}>
        {filtrado ? 'Troque a fonte ou a situação.' : 'Use “Executar agora” numa fonte, ou ligue uma agenda.'}
      </Vazio>
    )
  return (
    <>
      <div className="tabela-rolagem tabela-rolagem--cartoes">
        <table className="tabela tabela--execucoes tabela--cartoes">
          <thead>
            <tr>
              <th>Situação</th>
              <th>Fonte · recorte</th>
              <th>Início · duração</th>
              <th className="direita">Lidos</th>
              <th className="direita">Novos</th>
              <th className="direita">Alterados</th>
              <th className="direita">Saíram</th>
              <th className="direita">Avisos</th>
              <th>Observação</th>
            </tr>
          </thead>
          <tbody>
            {execucoes.slice(0, quantas).map((r) => (
              <tr
                key={r.id}
                className={cx('tabela__linha-clicavel', r.status === 'rodando' && 'linha--rodando')}
                onClick={(e) => {
                  if ((e.target as HTMLElement).closest('a')) return
                  navegar(`/coletas/${r.id}`)
                }}
              >
                <td className="cel-sit">
                  <Link to={`/coletas/${r.id}`} className="tabela__link" aria-label={`Abrir a execução ${r.id}`}>
                    <StatusExecucao status={r.status} comFalha={r.status === 'ok' && Boolean(r.erro)} />
                  </Link>
                </td>
                <td className="cel-fonte">
                  <span className="cel-fonte__linha">
                    <FonteMarca fonte={r.fonte} />
                    <span className="cel-fonte__rec">· {escopo(r.escopo)}</span>
                  </span>
                  <span className="tabela__sub cel-origem">{origemExecucao(r.origem)}</span>
                </td>
                <td className="num cel-inicio" title={dataHora(r.iniciada_em)}>
                  <span className="cel-data">{dataHora(r.iniciada_em)}</span>
                  <span className="tabela__sub">
                    {relativo(r.iniciada_em, agora)} · {r.status === 'rodando' ? 'rodando há' : 'durou'} {duracao(r.duracao_s)}
                  </span>
                  {r.status === 'rodando' && r.recortes_total > 0 && (
                    <span className="tabela__progresso">
                      <BarraProgresso fina feitos={r.recortes_feitos} total={r.recortes_total} rotulo={`Execução ${r.id}`} />
                    </span>
                  )}
                </td>
                <td className="num direita cel-conta" data-rotulo="lidos">
                  <Conta v={r.total} />
                </td>
                <td className="num direita contador--novos cel-conta" data-rotulo="novos">
                  <Conta v={r.novos} sinal="+" />
                </td>
                <td className="num direita cel-conta" data-rotulo="alterados">
                  <Conta v={r.alterados} />
                </td>
                <td className="num direita contador--saidos cel-conta" data-rotulo="saíram">
                  <Conta v={r.saidos} sinal="−" />
                </td>
                <td className="num direita contador--avisos cel-conta" data-rotulo="avisos">
                  <Conta v={r.avisos} />
                </td>
                <td className={cx('cel-erro', !r.erro && !foiParada(r.status) && 'cel-erro--vazio')}>
                  {foiParada(r.status) ? (
                    <span className="tabela__erro tabela__erro--neutro" title={r.erro ?? undefined}>
                      Parada a pedido. {explicarParada(r)}
                    </span>
                  ) : r.erro ? (
                    <span className={cx('tabela__erro', r.status !== 'erro' && 'tabela__erro--aviso')} title={r.erro}>
                      {r.erro}
                    </span>
                  ) : (
                    <span className="zero">—</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {execucoes.length > quantas && (
        <button type="button" className="botao botao--texto botao--pequeno" onClick={() => setQuantas((q) => q + 25)}>
          Mostrar mais {Math.min(25, execucoes.length - quantas)}
        </button>
      )}
    </>
  )
}

export function TabelaColetas({ coletas, agora }: { coletas: CollectionEntry[]; agora: Date }) {
  const navegar = useNavigate()
  if (!coletas.length)
    return (
      <Vazio compacto titulo="Nenhuma coleta gravada">
        Cada recorte lido por uma execução vira uma coleta, com o que mudou.
      </Vazio>
    )
  return (
    <div className="tabela-rolagem tabela-rolagem--cartoes">
      <table className="tabela tabela--coletas tabela--cartoes">
        <thead>
          <tr>
            <th>Quando</th>
            <th>Fonte · recorte</th>
            <th className="direita">Lidos</th>
            <th className="direita">Novos</th>
            <th className="direita">Alterados</th>
            <th className="direita">Saíram</th>
            <th className="direita">Avisos</th>
          </tr>
        </thead>
        <tbody>
          {coletas.map((c) => (
            <tr
              key={c.id}
              className={c.execucao_id !== null ? 'tabela__linha-clicavel' : undefined}
              onClick={(e) => {
                if (c.execucao_id === null || (e.target as HTMLElement).closest('a')) return
                navegar(`/coletas/${c.execucao_id}`)
              }}
            >
              <td className="num cel-inicio" title={dataHora(c.quando)}>
                {c.execucao_id !== null ? (
                  <Link to={`/coletas/${c.execucao_id}`} className="tabela__link cel-data" aria-label={`Abrir a execução ${c.execucao_id}, de ${dataHora(c.quando)}`}>
                    {dataHora(c.quando)}
                  </Link>
                ) : (
                  <span className="cel-data">{dataHora(c.quando)}</span>
                )}
                <span className="tabela__sub">{relativo(c.quando, agora)}</span>
              </td>
              <td className="cel-fonte">
                <span className="cel-fonte__linha">
                  <FonteMarca fonte={c.fonte} />
                  <span className="cel-fonte__rec">· {escopo(c.recorte)}</span>
                </span>
                <span className="tabela__sub cel-origem">{origemExecucao(c.origem)}</span>
              </td>
              <td className="num direita cel-conta" data-rotulo="lidos">
                <Conta v={c.total} />
              </td>
              <td className="num direita contador--novos cel-conta" data-rotulo="novos">
                <Conta v={c.novos} sinal="+" />
              </td>
              <td className="num direita cel-conta" data-rotulo="alterados">
                <Conta v={c.alterados} />
              </td>
              <td className="num direita contador--saidos cel-conta" data-rotulo="saíram">
                <Conta v={c.saidos} sinal="−" />
              </td>
              <td className="num direita contador--avisos cel-conta" data-rotulo="avisos">
                <Conta v={c.avisos} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
