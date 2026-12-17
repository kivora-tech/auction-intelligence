import type { JobRunDetail, JobRunLogLine, JobRunScope } from '@auction/shared'
import { useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowDown, ArrowLeft, CircleStop, History, ListChecks, ScrollText } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ehErroDaApi } from '../api/cliente'
import { foiParada, lotesDo } from '../api/contrato'
import { chaves, useConsulta, useEnviar } from '../api/hooks'
import { rotas } from '../api/rotas'
import { Chip, StatusExecucao } from '../components/Chips'
import { EsqueletoBloco, ErroCarga, Vazio } from '../components/Estados'
import { FonteMarca } from '../components/Fontes'
import { BarraProgresso, NumeroAnimado } from '../components/Numeros'
import { CabecalhoPagina, Secao } from '../components/Pagina'
import { Suspenso } from '../components/Suspenso'
import { useNomeFonte } from '../lib/fontes'
import { avisar, avisarErro } from '../lib/avisos'
import { avisarFimDaColeta, explicarParada, foiIniciadaAqui, grupoExecucao } from '../lib/execucoes'
import { dataHora, duracao, hora, numero, paraData, plural } from '../lib/formato'
import { escopo, NIVEL_REGISTRO, origemExecucao } from '../lib/rotulos'
import { cx, useAgora } from '../lib/uteis'
import { Conta } from './coletas/Execucoes'

type Campo = 'total' | 'novos' | 'alterados' | 'saidos' | 'avisos'

/**
 * Totais da execução. Se a API não trouxe o total (execução interrompida antiga),
 * soma os recortes que terminaram e marca "parcial": o que foi lido não some.
 */
function totais(run: JobRunDetail): { valores: Record<Campo, number | null>; parcial: boolean } {
  const campos: Campo[] = ['total', 'novos', 'alterados', 'saidos', 'avisos']
  const terminados = run.recortes.filter((x) => x.status === 'ok' || x.status === 'erro')
  let parcial = false
  const valores = {} as Record<Campo, number | null>
  for (const c of campos) {
    const daApi = run[c]
    const somados = terminados.map((x) => x[c]).filter((v): v is number => v !== null)
    if (daApi === null && somados.length && run.status !== 'rodando' && !foiParada(run.status)) {
      valores[c] = somados.reduce((t, v) => t + v, 0)
      parcial = true
    } else valores[c] = daApi
  }
  return { valores, parcial }
}

function Contadores({ run }: { run: JobRunDetail }) {
  const { valores, parcial } = totais(run)
  const itens: { rotulo: string; v: number | null; classe?: string; sinal?: string }[] = [
    { rotulo: 'Lidos', v: valores.total },
    { rotulo: 'Novos', v: valores.novos, classe: 'contador--novos', sinal: '+' },
    { rotulo: 'Alterados', v: valores.alterados },
    { rotulo: 'Saíram da lista', v: valores.saidos, classe: 'contador--saidos', sinal: '−' },
    { rotulo: 'Avisos', v: valores.avisos, classe: 'contador--avisos' },
  ]
  return (
    <>
    {parcial && (
      <p className="execucao__parcial">
        <Chip tom="alerta">Parcial</Chip> Soma dos recortes que terminaram antes da interrupção.
      </p>
    )}
    <div className="execucao__contadores">
      {itens.map((i) => (
        <div key={i.rotulo} className={cx('execucao__contador', i.v ? i.classe : undefined)}>
          <span className="rotulo">{i.rotulo}</span>
          <NumeroAnimado
            className="execucao__contador-valor"
            valor={i.v}
            formatar={(x) => (x > 0 && i.sinal ? `${i.sinal}${numero(x)}` : numero(x))}
          />
        </div>
      ))}
    </div>
    </>
  )
}

const QUANTOS_OK = 5

function Recortes({ recortes, agora, rodando }: { recortes: JobRunScope[]; agora: Date; rodando: boolean }) {
  const [verOk, setVerOk] = useState(false)
  const [verPendentes, setVerPendentes] = useState(false)
  if (!recortes.length)
    return (
      <Vazio compacto titulo="Sem recortes registrados">
        Esta execução lê a fonte inteira de uma vez.
      </Vazio>
    )
  // Primeiro o que pede atenção (rodando, erro, parado); depois os concluídos; por último os que não rodaram.
  const rodandoAgora = recortes.filter((r) => r.status === 'rodando')
  const comErro = recortes.filter((r) => r.status === 'erro')
  const parados = recortes.filter((r) => foiParada(r.status))
  const ok = recortes.filter((r) => r.status === 'ok')
  const pendentes = recortes.filter((r) => r.status === 'pendente')
  const okVisiveis = verOk || ok.length <= QUANTOS_OK + 1 ? ok : ok.slice(0, QUANTOS_OK)
  const lista = [...rodandoAgora, ...comErro, ...parados, ...okVisiveis, ...(verPendentes ? pendentes : [])]
  const nomePendente = rodando ? 'na espera' : 'não rodaram'

  return (
    <div className="recortes">
      <div className="tabela-rolagem tabela-rolagem--cartoes">
        <table className="tabela tabela--recortes tabela--cartoes">
          <thead>
            <tr>
              <th>Recorte</th>
              <th>Situação</th>
              <th>Tempo</th>
              <th className="direita">Lidos</th>
              <th className="direita">Novos</th>
              <th className="direita">Alterados</th>
              <th className="direita">Saíram</th>
              <th className="direita">Avisos</th>
              <th>Observação</th>
            </tr>
          </thead>
          <tbody>
            {lista.map((r) => {
              const lotes = r.status === 'rodando' || foiParada(r.status) ? lotesDo(r) : null
              const parado = foiParada(r.status)
              const s =
                r.iniciado_em && r.concluido_em
                  ? duracaoEntre(r.iniciado_em, r.concluido_em)
                  : r.iniciado_em && r.status === 'rodando'
                    ? duracaoEntre(r.iniciado_em, agora)
                    : null
              return (
                <tr key={r.recorte || 'unico'} className={cx(r.status === 'rodando' && 'linha--rodando', r.status === 'pendente' && 'linha--pendente')}>
                  <td className="execucao__recorte cel-fonte">{escopo(r.recorte)}</td>
                  <td className="cel-sit">
                    {r.status === 'pendente' && !rodando ? <Chip tom="tracejado">Não rodou</Chip> : <StatusExecucao status={r.status} />}
                  </td>
                  <td className="num cel-inicio" data-rotulo="Tempo">
                    {s ?? <span className="zero">—</span>}
                    {lotes && r.status === 'rodando' && (
                      <span className="tabela__progresso recortes__lotes">
                        <BarraProgresso fina feitos={lotes.lidos} total={lotes.total} rotulo={`Lotes lidos do recorte ${escopo(r.recorte)}`} />
                        <span className="tabela__sub">
                          {numero(lotes.lidos)} de {plural(lotes.total, 'lote', 'lotes')}
                        </span>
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
                  <td className={cx('cel-erro', !r.erro && !parado && 'cel-erro--vazio')}>
                    {parado ? (
                      <span className="tabela__erro tabela__erro--neutro recortes__erro">
                        {lotes ? `Parado depois de ${numero(lotes.lidos)} de ${plural(lotes.total, 'lote', 'lotes')}: ` : 'Parado: '}
                        nada deste recorte foi gravado.
                      </span>
                    ) : r.erro ? (
                      <span className="tabela__erro recortes__erro">{r.erro}</span>
                    ) : (
                      <span className="zero">—</span>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <div className="recortes__mais">
        {ok.length > okVisiveis.length && (
          <button type="button" className="botao botao--texto botao--pequeno" onClick={() => setVerOk(true)}>
            Mostrar os outros {plural(ok.length - okVisiveis.length, 'recorte concluído', 'recortes concluídos')}
          </button>
        )}
        {pendentes.length > 0 && (
          <button type="button" className="botao botao--texto botao--pequeno" aria-expanded={verPendentes} onClick={() => setVerPendentes((v) => !v)}>
            {verPendentes ? 'Esconder' : 'Mostrar'} os {numero(pendentes.length)} que {nomePendente === 'na espera' ? 'estão na espera' : 'não rodaram'}
          </button>
        )}
      </div>
    </div>
  )
}

function duracaoEntre(de: string, ate: string | Date): string {
  const a = paraData(de)
  const b = typeof ate === 'string' ? paraData(ate) : ate
  if (!a || !b) return '—'
  return duracao(Math.max(0, Math.round((b.getTime() - a.getTime()) / 1000)))
}

/** Registro ao vivo: rola sozinho só se você já estava no fim (não puxa a tela enquanto você lê). */
function Registro({ linhas, aoVivo }: { linhas: JobRunLogLine[]; aoVivo: boolean }) {
  const caixa = useRef<HTMLDivElement>(null)
  const noFim = useRef(true)
  const [novas, setNovas] = useState(0)
  const [escolhido, setNivel] = useState<'todos' | 'aviso'>('todos')
  const vistas = useRef(linhas.length)
  const avisos = linhas.filter((l) => l.nivel !== 'info').length
  // Sem avisos, o filtro volta para "Tudo" (não fica preso num botão desabilitado).
  const nivel = avisos ? escolhido : 'todos'
  const mostradas = nivel === 'todos' ? linhas : linhas.filter((l) => l.nivel !== 'info')
  // Fim da execução ou troca de filtro: o contador de "linhas novas" perde o sentido.
  const [chaveNovas, setChaveNovas] = useState(`${aoVivo}|${nivel}`)
  if (chaveNovas !== `${aoVivo}|${nivel}`) {
    setChaveNovas(`${aoVivo}|${nivel}`)
    setNovas(0)
  }

  useLayoutEffect(() => {
    const el = caixa.current
    if (!el) return
    const chegaram = linhas.length - vistas.current
    vistas.current = linhas.length
    if (noFim.current) el.scrollTop = el.scrollHeight
    else if (chegaram > 0 && aoVivo) setNovas((n) => n + chegaram)
  }, [linhas.length, nivel, aoVivo])

  const irAoFim = () => {
    const el = caixa.current
    if (!el) return
    el.scrollTo({ top: el.scrollHeight, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
    setNovas(0)
  }

  return (
    <div className="registro">
      <div className="registro__barra">
        <div className="registro__filtro" role="group" aria-label="Linhas do registro">
          <button type="button" className="pilula" aria-pressed={nivel === 'todos'} onClick={() => setNivel('todos')}>
            Tudo <span className="num pilula__qtd">{numero(linhas.length)}</span>
          </button>
          <button type="button" className="pilula" aria-pressed={nivel === 'aviso'} onClick={() => setNivel('aviso')} disabled={!avisos}>
            Avisos e erros <span className="num pilula__qtd">{numero(avisos)}</span>
          </button>
        </div>
        {aoVivo && (
          <span className="registro__vivo">
            <span className="registro__pulso" aria-hidden /> ao vivo
          </span>
        )}
      </div>
      <div
        ref={caixa}
        className="registro__caixa"
        tabIndex={0}
        role="log"
        aria-live={aoVivo ? 'polite' : 'off'}
        aria-label="Registro da execução"
        onScroll={(e) => {
          const el = e.currentTarget
          noFim.current = el.scrollHeight - el.scrollTop - el.clientHeight < 32
          if (noFim.current) setNovas(0)
        }}
      >
        {mostradas.length === 0 ? (
          <p className="registro__vazio">
            {nivel === 'aviso' ? 'Nenhum aviso ou erro.' : aoVivo ? 'Esperando as primeiras linhas…' : 'Nenhuma linha no registro.'}
          </p>
        ) : (
          <ol className="registro__linhas">
            {mostradas.map((l) => (
              <li key={l.id} className={`registro__linha registro__linha--${l.nivel}`}>
                <time className="registro__hora num" dateTime={l.quando.replace(' ', 'T')} title={dataHora(l.quando)}>
                  {hora(l.quando, true)}
                </time>
                <span className="registro__nivel">{NIVEL_REGISTRO[l.nivel] ?? l.nivel}</span>
                <span className="registro__mensagem">{l.mensagem}</span>
              </li>
            ))}
          </ol>
        )}
      </div>
      <AnimatePresence>
        {novas > 0 && aoVivo && (
          <motion.button
            type="button"
            className="registro__novas"
            onClick={irAoFim}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            transition={{ duration: 0.2 }}
          >
            <ArrowDown size={13} aria-hidden /> {numero(novas)} {novas === 1 ? 'linha nova' : 'linhas novas'}
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  )
}

/** O que a parada guarda e o que ela descarta, dito antes de confirmar (e igual ao que a API faz). */
function efeitoDaParada(run: JobRunDetail): string {
  const gravados = run.recortes.filter((x) => x.status === 'ok').length
  const faltam = run.recortes.filter((x) => x.status === 'pendente').length
  const resto = faltam ? ` Os ${plural(faltam, 'recorte que falta não roda', 'recortes que faltam não rodam')}.` : ''
  const descarte = 'O recorte em andamento é descartado: nada do que ele já leu é gravado, e nenhum imóvel é marcado como "saiu da lista".'
  if (!gravados) return `Nada desta coleta será gravado. ${descarte}${resto}`
  return `${gravados === 1 ? 'O recorte já concluído fica gravado' : `Os ${numero(gravados)} recortes já concluídos ficam gravados`}. ${descarte}${resto}`
}

function Parar({ run }: { run: JobRunDetail }) {
  const [pedido, setPedido] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const enviar = useEnviar()
  const nomeFonte = useNomeFonte()
  const status = useRef<HTMLSpanElement>(null)
  const nome = `${nomeFonte(run.fonte)} · ${escopo(run.escopo)}`

  // O botão some ao confirmar: o foco vai para o aviso "Parando…" (e não para o <body>).
  useEffect(() => {
    if (pedido) status.current?.focus()
  }, [pedido])

  const parar = async (fechar: () => void) => {
    if (enviar.isPending) return
    setErro(null)
    try {
      await enviar.mutateAsync(() => rotas.cancelJobRun(run.id))
      fechar()
      setPedido(true)
      avisar({
        tipo: 'info',
        grupo: grupoExecucao(run.id),
        texto: `Pedido de parada enviado: ${nome}`,
        detalhe: 'O job para entre uma página e outra. O aviso de fim diz o que ficou gravado.',
      })
    } catch (e) {
      if (ehErroDaApi(e) && e.status >= 400 && e.status < 500) setErro(e.mensagens.join(' '))
      else avisarErro(e, 'A coleta não recebeu o pedido de parada', { rotulo: 'Tentar de novo', fazer: () => void parar(fechar) })
    }
  }

  if (pedido)
    return (
      <span ref={status} className="execucao__parando" role="status" tabIndex={-1}>
        Parando {nome}… o job termina a página atual.
      </span>
    )
  return (
    <Suspenso
      estilo="botao"
      rotulo="Parar coleta"
      icone={<CircleStop size={15} aria-hidden />}
      alinhar="fim"
      largura={360}
      rotuloPainel={`Parar a coleta ${nome}`}
      className="execucao__parar"
    >
      {(fechar) => (
        <div className="confirmar-parada">
          <p className="confirmar-parada__titulo">Parar a coleta {nome}?</p>
          <p className="confirmar-parada__texto">{efeitoDaParada(run)}</p>
          {erro && (
            <p className="campo__erro" role="alert">
              {erro}
            </p>
          )}
          <div className="confirmar-parada__acoes">
            <button type="button" className="botao botao--secundario" onClick={fechar}>
              Continuar rodando
            </button>
            <button type="button" className="botao botao--perigo-cheio" onClick={() => void parar(fechar)} aria-busy={enviar.isPending}>
              {enviar.isPending ? 'Parando…' : 'Parar a coleta'}
            </button>
          </div>
        </div>
      )}
    </Suspenso>
  )
}

function TituloAba({ texto }: { texto: string }) {
  useEffect(() => {
    document.title = texto
  }, [texto])
  return null
}

/**
 * Registro de execuções antigas que falharam sem a linha de erro: ela entra no fim. Só para `erro`;
 * a parada a pedido (`parada`) já tem a sua linha "Parada: …" escrita pela API.
 */
function comLinhaDeErro(r: JobRunDetail): JobRunLogLine[] {
  if (r.status !== 'erro' || !r.erro || r.registro.some((l) => l.nivel === 'erro')) return r.registro
  const ultima = r.registro.at(-1)
  const linha: JobRunLogLine = {
    id: (ultima?.id ?? 0) + 1_000_000,
    quando: r.concluida_em ?? ultima?.quando ?? r.iniciada_em,
    nivel: 'erro',
    mensagem: r.erro,
  }
  return [...r.registro, linha]
}

export function Execucao() {
  const { id: idTexto } = useParams()
  const id = Number(idTexto)
  const valido = Number.isInteger(id) && id > 0
  const agora = useAgora(5_000)
  const run = useConsulta(chaves.execucao(id), () => rotas.getJobRun(id), {
    habilitado: valido,
    intervalo: (d) => (d?.status === 'rodando' ? 2_000 : false),
  })
  const r = run.data
  const rodando = r?.status === 'rodando'

  // Ao terminar, o resto da tela (fontes, painel) precisa saber.
  const antes = useRef(r?.status)
  const qc = useQueryClient()
  const nomeFonte = useNomeFonte()
  const notaParada = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (r && r.status !== 'rodando' && (antes.current === 'rodando' || foiIniciadaAqui(r.id))) {
      void qc.invalidateQueries()
      avisarFimDaColeta(r, `${nomeFonte(r.fonte)} · ${escopo(r.escopo)}`)
      // o "Parando…" sumiu com o fim: o foco vai para a nota da parada, não para o <body>
      if (foiParada(r.status) && (document.activeElement === document.body || !document.activeElement))
        notaParada.current?.focus()
    }
    antes.current = r?.status
  }, [r, qc, nomeFonte])

  const voltar = (
    <Link to="/coletas" className="ficha__voltar">
      <ArrowLeft size={15} aria-hidden /> Voltar para coletas
    </Link>
  )

  if (!valido || (run.isError && ehErroDaApi(run.error) && run.error.naoEncontrado))
    return (
      <div className="pagina">
        <TituloAba texto="Execução não encontrada · Auction Intelligence" />
        {voltar}
        <Vazio icone={History} titulo="Execução não encontrada">
          O número {idTexto} não corresponde a nenhuma execução. Confira o link ou abra pela lista de execuções.
        </Vazio>
      </div>
    )

  if (run.isError && !r)
    return (
      <div className="pagina">
        <TituloAba texto="Execução indisponível · Auction Intelligence" />
        {voltar}
        <ErroCarga erro={run.error} oque="a execução" tentar={() => void run.refetch()} />
      </div>
    )

  if (!r)
    return (
      <div className="pagina">
        {voltar}
        <EsqueletoBloco altura={110} />
        <EsqueletoBloco altura={260} quantos={2} />
      </div>
    )

  const concluidos = r.recortes.filter((x) => x.status !== 'rodando' && x.status !== 'pendente').length
  const total = r.recortes_total || r.recortes.length
  const feitos = r.recortes_total ? r.recortes_feitos : concluidos
  const falhas = r.recortes.filter((x) => x.status === 'erro').length
  const parada = foiParada(r.status)
  const emAndamento = r.recortes.find((x) => x.status === 'rodando')
  const lotes = rodando ? lotesDo(emAndamento) : null

  return (
    <div className="pagina execucao">
      {voltar}
      <CabecalhoPagina
        sobre={`Execução nº ${r.id}`}
        tituloDocumento={`${rodando ? 'Rodando · ' : ''}Execução ${r.id}`}
        titulo={
          <span className="execucao__titulo">
            <FonteMarca fonte={r.fonte} tamanho={22} /> <span className="apagado">·</span> {escopo(r.escopo)}
          </span>
        }
        apoio={
          <span className="execucao__meta">
            <StatusExecucao status={r.status} comFalha={r.status === 'ok' && Boolean(r.erro)} />
            <span>
              Início <span className="num">{dataHora(r.iniciada_em)}</span>
            </span>
            {r.concluida_em && (
              <span>
                Fim <span className="num">{dataHora(r.concluida_em)}</span>
              </span>
            )}
            <span>
              {rodando ? 'Rodando há' : 'Durou'} <span className="num">{duracao(r.duracao_s)}</span>
            </span>
            <span>Origem: {origemExecucao(r.origem)}</span>
          </span>
        }
        acoes={rodando ? <Parar key={r.id} run={r} /> : null}
      />

      {parada ? (
        <div ref={notaParada} className="execucao__parada" role="note" tabIndex={-1}>
          <CircleStop size={16} aria-hidden />
          <p>
            <strong>Parada a pedido.</strong> {explicarParada(r)}
          </p>
        </div>
      ) : (
        r.erro && (
          <div className={r.status === 'erro' ? 'execucao__erro' : 'ressalva'} role={r.status === 'erro' ? 'alert' : 'note'}>
            <strong>{r.status === 'erro' ? 'Erro:' : 'Falha parcial:'}</strong> {r.erro}
          </div>
        )
      )}

      <section className="folha execucao__resumo" aria-label="Resumo da execução">
        <Contadores run={r} />
        {total > 1 && (
          <div className="execucao__progresso">
            <BarraProgresso feitos={feitos} total={rodando ? total : Math.max(total, feitos)} rotulo="Recortes concluídos" />
            <span className="num">
              {numero(feitos)} de {plural(total, 'recorte', 'recortes')}
              {falhas > 0 && <span className="texto-erro"> · {numero(falhas)} com erro</span>}
              {lotes && emAndamento && (
                <span className="apagado">
                  {' '}
                  · {escopo(emAndamento.recorte)}: {numero(lotes.lidos)} de {plural(lotes.total, 'lote', 'lotes')}
                </span>
              )}
            </span>
          </div>
        )}
        {total <= 1 && rodando && (
          <div className="execucao__progresso">
            {lotes ? (
              <>
                <BarraProgresso feitos={lotes.lidos} total={lotes.total} rotulo="Lotes lidos" />
                <span className="num">
                  {numero(lotes.lidos)} de {plural(lotes.total, 'lote', 'lotes')}
                </span>
              </>
            ) : (
              <span className="apagado">Lendo a fonte… o total de lotes aparece quando a primeira página chegar.</span>
            )}
          </div>
        )}
      </section>

      <div className="execucao__grade">
        <Secao titulo="Recortes" icone={ListChecks} apoio="Cada parte da fonte, na ordem em que precisa de atenção." atraso={1}>
          <Recortes recortes={r.recortes} agora={agora} rodando={rodando} />
        </Secao>
        <Secao titulo="Registro" icone={ScrollText} apoio={rodando ? 'Atualiza a cada 2 segundos.' : 'O que o job foi contando.'} atraso={2}>
          <Registro linhas={comLinhaDeErro(r)} aoVivo={rodando} />
        </Secao>
      </div>
    </div>
  )
}
