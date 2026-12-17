import type { JobSchedule, SourceInfo } from '@auction/shared'
import { useQueryClient } from '@tanstack/react-query'
import { CalendarPlus, TriangleExclamationPoint } from 'lucide-react'
import { useId, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ehErroDaApi } from '../../api/cliente'
import { chaves } from '../../api/hooks'
import { rotas } from '../../api/rotas'
import { Interruptor } from '../../components/Campos'
import { StatusExecucao } from '../../components/Chips'
import { Vazio } from '../../components/Estados'
import { FonteMarca } from '../../components/Fontes'
import { avisar, avisarErro } from '../../lib/avisos'
import { dataHora, diaDaSemana, hora, relativo } from '../../lib/formato'
import { escopo } from '../../lib/rotulos'

const HORARIO = /^([01]\d|2[0-3]):[0-5]\d$/
const ERRO_HORARIO = 'Use HH:MM, como 06:00.'

function escoposDe(f: SourceInfo | undefined): string[] {
  if (!f || !f.recortes.length) return ['']
  return [...(f.aceita_todos ? ['todos'] : []), ...f.recortes]
}

const mensagemDe = (erro: unknown) =>
  ehErroDaApi(erro) && erro.foraDoAr
    ? 'A API não respondeu.'
    : ehErroDaApi(erro)
      ? erro.mensagens.join(' ')
      : erro instanceof Error
        ? erro.message
        : 'Algo falhou.'

const idHorario = (a: JobSchedule) => `agenda-horario-${a.agenda_id}`

function CampoHorario({ agenda, salvar }: { agenda: JobSchedule; salvar: (h: string) => Promise<void> }) {
  const [valor, setValor] = useState(agenda.horario)
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [visto, setVisto] = useState(agenda.horario)
  const idErro = `${idHorario(agenda)}-erro`
  // Horário mudou na API (outra aba, recarga): o campo acompanha.
  if (visto !== agenda.horario) {
    setVisto(agenda.horario)
    setValor(agenda.horario)
  }
  const confirmar = async () => {
    if (valor === agenda.horario) return
    if (!HORARIO.test(valor)) {
      setErro(`${ERRO_HORARIO} Nada foi salvo.`)
      return
    }
    setSalvando(true)
    try {
      await salvar(valor)
      setErro(null)
    } catch (e) {
      setValor(agenda.horario)
      setErro(`Não salvou: ${mensagemDe(e)}`)
    } finally {
      setSalvando(false)
    }
  }
  return (
    <span className="agenda__campo-hora">
      <input
        id={idHorario(agenda)}
        type="time"
        className="entrada agenda__horario"
        value={valor}
        step={60}
        aria-label={`Horário da agenda ${agenda.fonte} ${escopo(agenda.escopo)}`}
        aria-invalid={erro ? true : undefined}
        aria-describedby={erro ? idErro : undefined}
        aria-busy={salvando}
        readOnly={salvando}
        onFocus={() => setErro(null)}
        onChange={(e) => {
          setValor(e.target.value)
          setErro(null)
        }}
        onBlur={() => void confirmar()}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            void confirmar()
          }
          if (e.key === 'Escape') {
            setValor(agenda.horario)
            setErro(null)
          }
        }}
      />
      {erro && (
        <span id={idErro} className="campo__erro agenda__erro" role="alert">
          {erro}
        </span>
      )}
    </span>
  )
}

/** Primeira combinação fonte + recorte que ainda não tem agenda (SP primeiro, quando existe). */
function combinacaoLivre(fontes: SourceInfo[], agendas: JobSchedule[]): { fonte: string; escopo: string } {
  const existe = (f: string, e: string) => agendas.some((a) => a.fonte === f && a.escopo === e)
  for (const f of fontes) {
    const escopos = escoposDe(f)
    // SP primeiro, depois um recorte específico; "todos" (o mais pesado) só por último.
    const preferidos = [
      ...escopos.filter((e) => e === 'SP'),
      ...escopos.filter((e) => e !== 'SP' && e !== 'todos'),
      ...escopos.filter((e) => e === 'todos'),
    ]
    const livre = preferidos.find((e) => !existe(f.nome, e))
    if (livre !== undefined) return { fonte: f.nome, escopo: livre }
  }
  return { fonte: fontes[0]?.nome ?? '', escopo: escoposDe(fontes[0])[0] }
}

function NovaAgenda({
  fontes,
  agendas,
  destacar,
}: {
  fontes: SourceInfo[]
  agendas: JobSchedule[]
  destacar: (id: number | null) => void
}) {
  const qc = useQueryClient()
  const id = useId()
  const [inicial] = useState(() => combinacaoLivre(fontes, agendas))
  const [fonte, setFonte] = useState(inicial.fonte)
  const escopos = escoposDe(fontes.find((f) => f.nome === fonte))
  const [esc, setEsc] = useState(inicial.escopo)
  const [horario, setHorario] = useState('06:00')
  const [erroHorario, setErroHorario] = useState<string | null>(null)
  const [erroApi, setErroApi] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const campoHora = useRef<HTMLInputElement>(null)
  const escopoValido = escopos.includes(esc) ? esc : escopos[0]
  const rotuloFonte = fontes.find((f) => f.nome === fonte)?.rotulo ?? fonte
  const repetida = agendas.find((a) => a.fonte === fonte && a.escopo === escopoValido) ?? null

  const irParaRepetida = () => {
    if (!repetida) return
    destacar(repetida.agenda_id)
    const campo = document.getElementById(idHorario(repetida))
    campo?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    campo?.focus({ preventScroll: true })
  }

  const adicionar = async (e?: FormEvent) => {
    e?.preventDefault()
    if (enviando) return
    setErroApi(null)
    if (repetida) {
      irParaRepetida()
      return
    }
    if (!HORARIO.test(horario)) {
      setErroHorario(ERRO_HORARIO)
      campoHora.current?.focus()
      return
    }
    setEnviando(true)
    try {
      const nova = await rotas.createJobSchedule({ fonte, escopo: escopoValido, horario })
      await qc.invalidateQueries({ queryKey: chaves.agendas })
      void qc.invalidateQueries({ queryKey: chaves.painel })
      destacar(nova.agenda_id)
      avisar({
        tipo: 'ok',
        texto: 'Agenda criada',
        detalhe: `${rotuloFonte} · ${escopo(nova.escopo)}, todo dia a partir das ${nova.horario}.`,
      })
    } catch (erro) {
      if (ehErroDaApi(erro) && erro.status >= 400 && erro.status < 500) setErroApi(mensagemDe(erro))
      else avisarErro(erro, 'A agenda não foi criada', { rotulo: 'Tentar de novo', fazer: () => void adicionar() })
    } finally {
      setEnviando(false)
    }
  }

  if (!fontes.length) return null
  return (
    <form className="nova-agenda" onSubmit={(e) => void adicionar(e)} aria-labelledby={`${id}-titulo`} noValidate>
      <div id={`${id}-titulo`} className="nova-agenda__titulo">
        Nova agenda
      </div>
      <div className="nova-agenda__campos">
        <div className="campo">
          <label className="campo__rotulo" htmlFor={`${id}-fonte`}>
            Fonte
          </label>
          <select
            id={`${id}-fonte`}
            className="selecao"
            value={fonte}
            onChange={(e) => {
              setFonte(e.target.value)
              setEsc(combinacaoLivre(fontes.filter((f) => f.nome === e.target.value), agendas).escopo)
              setErroApi(null)
              destacar(null)
            }}
          >
            {fontes.map((f) => (
              <option key={f.nome} value={f.nome}>
                {f.rotulo}
              </option>
            ))}
          </select>
        </div>
        <div className="campo">
          <label className="campo__rotulo" htmlFor={`${id}-escopo`}>
            Recorte
          </label>
          <select
            id={`${id}-escopo`}
            className="selecao"
            value={escopoValido}
            onChange={(e) => {
              setEsc(e.target.value)
              setErroApi(null)
              destacar(null)
            }}
            disabled={escopos.length === 1 && escopos[0] === ''}
            aria-describedby={repetida ? `${id}-repetida` : undefined}
          >
            {escopos.map((e) => (
              <option key={e} value={e}>
                {escopo(e)}
              </option>
            ))}
          </select>
        </div>
        <div className="campo nova-agenda__hora">
          <label className="campo__rotulo" htmlFor={`${id}-hora`}>
            A partir das
          </label>
          <input
            ref={campoHora}
            id={`${id}-hora`}
            type="time"
            className="entrada"
            value={horario}
            step={60}
            aria-invalid={erroHorario ? true : undefined}
            aria-describedby={erroHorario ? `${id}-erro-hora` : undefined}
            onFocus={() => setErroHorario(null)}
            onChange={(e) => {
              setHorario(e.target.value)
              setErroHorario(null)
            }}
            onBlur={() => setErroHorario(HORARIO.test(horario) ? null : ERRO_HORARIO)}
          />
          {erroHorario && (
            <span id={`${id}-erro-hora`} className="campo__erro" role="alert">
              {erroHorario}
            </span>
          )}
        </div>
        <button type="submit" className="botao botao--secundario nova-agenda__botao" aria-busy={enviando}>
          <CalendarPlus size={15} aria-hidden /> {enviando ? 'Criando…' : 'Adicionar agenda'}
        </button>
      </div>
      {repetida && (
        <p id={`${id}-repetida`} className="nova-agenda__nota" role="status">
          Já existe uma agenda {rotuloFonte} · {escopo(escopoValido)}, às <span className="num">{repetida.horario}</span>.{' '}
          <button type="button" className="botao botao--texto botao--pequeno" onClick={irParaRepetida}>
            Alterar o horário dela
          </button>
        </p>
      )}
      {erroApi && (
        <p className="campo__erro" role="alert">
          A agenda não foi criada: {erroApi}
        </p>
      )}
    </form>
  )
}

export function Agendas({
  agendas,
  fontes,
  agendaLigada,
  agora,
}: {
  agendas: JobSchedule[]
  fontes: SourceInfo[]
  agendaLigada: boolean | undefined
  agora: Date
}) {
  const qc = useQueryClient()
  const [destaque, setDestaque] = useState<number | null>(null)
  const nomeFonte = (f: string) => fontes.find((x) => x.nome === f)?.rotulo ?? f
  // Ordem estável: por fonte, depois por horário (a agenda nova entra no lugar dela, não no topo).
  const ordenadas = [...agendas].sort(
    (a, b) => nomeFonte(a.fonte).localeCompare(nomeFonte(b.fonte), 'pt-BR') || a.horario.localeCompare(b.horario),
  )

  const atualizar = async (a: JobSchedule, dados: { horario?: string; ativo?: 0 | 1 }) => {
    // Otimista: o interruptor muda na hora; volta se a API recusar.
    const anterior = qc.getQueryData<JobSchedule[]>(chaves.agendas)
    qc.setQueryData<JobSchedule[]>(chaves.agendas, (lista) => lista?.map((x) => (x.agenda_id === a.agenda_id ? { ...x, ...dados } : x)))
    try {
      const nova = await rotas.updateJobSchedule(a.agenda_id, dados)
      qc.setQueryData<JobSchedule[]>(chaves.agendas, (lista) => lista?.map((x) => (x.agenda_id === a.agenda_id ? nova : x)))
      const quem = `${nomeFonte(a.fonte)} · ${escopo(a.escopo)}`
      if (dados.ativo !== undefined) avisar({ tipo: 'ok', texto: dados.ativo ? 'Agenda ligada' : 'Agenda desligada', detalhe: quem })
      else avisar({ tipo: 'ok', texto: 'Horário atualizado', detalhe: `${quem}: todo dia a partir das ${nova.horario}.` })
    } catch (erro) {
      qc.setQueryData(chaves.agendas, anterior)
      // O horário mostra o erro no próprio campo; o interruptor avisa no canto.
      if (dados.ativo !== undefined) avisarErro(erro, 'A agenda não foi alterada')
      throw erro
    } finally {
      void qc.invalidateQueries({ queryKey: chaves.painel })
    }
  }

  return (
    <div className="agendas">
      {agendaLigada === false && (
        <div className="ressalva" role="note">
          <TriangleExclamationPoint size={16} aria-hidden />
          <div>
            <strong>A agenda desta API está desligada.</strong> As agendas abaixo ficam gravadas, mas não disparam sozinhas até a API ligar a
            agenda. Dá para executar cada fonte na mão.
          </div>
        </div>
      )}
      {agendas.length === 0 ? (
        <Vazio compacto titulo="Nenhuma agenda ainda">
          Crie uma abaixo: cada agenda roda uma fonte por dia, a partir do horário escolhido.
        </Vazio>
      ) : (
        <div className="tabela-rolagem tabela-rolagem--cartoes">
          <table className="tabela tabela--agendas">
            <thead>
              <tr>
                <th>Fonte</th>
                <th>Recorte</th>
                <th>Horário</th>
                <th>Ligada</th>
                <th>Próxima</th>
                <th>Última</th>
              </tr>
            </thead>
            <tbody>
              {ordenadas.map((a) => (
                <tr
                  key={a.agenda_id}
                  className={[a.ativo ? '' : 'agenda--desligada', destaque === a.agenda_id ? 'agenda--destaque' : ''].join(' ').trim() || undefined}
                >
                  <td className="agenda__fonte">
                    <FonteMarca fonte={a.fonte} rotulo={nomeFonte(a.fonte)} />
                    <span className="agenda__recorte-movel"> · {escopo(a.escopo)}</span>
                  </td>
                  <td className="agenda__recorte">{escopo(a.escopo)}</td>
                  <td className="agenda__hora" data-rotulo="Horário">
                    <CampoHorario agenda={a} salvar={(h) => atualizar(a, { horario: h })} />
                  </td>
                  <td className="agenda__liga" data-rotulo={a.ativo ? 'Ligada' : 'Desligada'}>
                    <Interruptor
                      ligado={a.ativo === 1}
                      rotulo={`Agenda ${nomeFonte(a.fonte)} ${escopo(a.escopo)} ${a.ativo ? 'ligada' : 'desligada'}`}
                      aoMudar={(v) => void atualizar(a, { ativo: v ? 1 : 0 }).catch(() => undefined)}
                    />
                  </td>
                  <td className="num agenda__proxima" data-rotulo="Próxima">
                    {a.ativo && a.proxima_execucao ? (
                      <span title={dataHora(a.proxima_execucao)}>
                        {diaDaSemana(a.proxima_execucao)} {hora(a.proxima_execucao)}
                      </span>
                    ) : (
                      <span className="apagado">—</span>
                    )}
                  </td>
                  <td className="agenda__ult" data-rotulo="Última">
                    {a.ultima_execucao ? (
                      <Link to={`/coletas/${a.ultima_execucao.id}`} className="agenda__ultima">
                        <StatusExecucao status={a.ultima_execucao.status} comFalha={a.ultima_execucao.status === 'ok' && Boolean(a.ultima_execucao.erro)} />
                        <span className="apagado">{relativo(a.ultima_execucao.iniciada_em, agora)}</span>
                      </Link>
                    ) : (
                      <span className="apagado">Nunca rodou</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <NovaAgenda fontes={fontes} agendas={agendas} destacar={setDestaque} />
      <p className="apagado agendas__nota">Cada agenda roda no máximo uma vez por dia, a partir do horário (hora desta máquina).</p>
    </div>
  )
}
