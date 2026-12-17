import type { JobRun, JobSchedule, SourceInfo } from '@auction/shared'
import { Play, Upload } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { foiParada, lotesDo } from '../../api/contrato'
import { chaves, useConsulta, useEnviar } from '../../api/hooks'
import { rotas } from '../../api/rotas'
import { StatusExecucao } from '../../components/Chips'
import { Vazio } from '../../components/Estados'
import { FonteMarca } from '../../components/Fontes'
import { ColunasEspelhadas } from '../../components/graficos/Colunas'
import { BarraProgresso } from '../../components/Numeros'
import { Suspenso } from '../../components/Suspenso'
import { lerComoBase64, tamanhoArquivo } from '../../lib/arquivo'
import { avisar, avisarErro } from '../../lib/avisos'
import { ehErroDaApi } from '../../api/cliente'
import { acompanharExecucao, explicarParada, grupoExecucao } from '../../lib/execucoes'
import { comArtigo } from '../../lib/fontes'
import { dataHora, duracao, numero, paraData, plural, relativo } from '../../lib/formato'
import { escopo } from '../../lib/rotulos'
import { useAgora } from '../../lib/uteis'

/** Escopos que a fonte aceita: "todos" primeiro (quando aceita), depois cada recorte; sem recortes, "". */
function escoposDe(f: SourceInfo): string[] {
  if (!f.recortes.length) return ['']
  return [...(f.aceita_todos ? ['todos'] : []), ...f.recortes]
}

/** O JSON da API aceita até 60 MB; em base64 o arquivo cresce 4/3. */
const MAX_ARQUIVO = 40 * 1024 * 1024

/**
 * Recorte que o painel abre marcado: o caso comum e seguro, não "todos".
 * Ordem: o da agenda da fonte, o da última execução, SP, o primeiro.
 */
function escopoInicial(f: SourceInfo, escopos: string[], agendas: JobSchedule[], execucoes: JobRun[]): string {
  const valido = (e: string | null | undefined) => (e && escopos.includes(e) ? e : null)
  const daAgenda = agendas.find((a) => a.fonte === f.nome && a.ativo)?.escopo
  const daUltima = execucoes.find((r) => r.fonte === f.nome)?.escopo
  const especificos = escopos.filter((e) => e !== 'todos')
  return (
    valido(daAgenda) ??
    valido(daUltima) ??
    valido('SP') ??
    especificos[0] ??
    escopos[0]
  )
}

/** "Lista_imoveis_SP.csv" → "SP", quando o recorte existe na fonte. */
function escopoDoNome(nome: string, recortes: string[]): string | null {
  const m = nome.toUpperCase().match(/(?:^|[^A-Z])([A-Z]{2})(?=[^A-Z]*\.[A-Z0-9]+$)/)
  return m && recortes.includes(m[1]) ? m[1] : null
}

/**
 * Arquivo de um estado enviado com outro recorte: a coleta marcaria como "saiu da lista" os imóveis
 * do recorte escolhido que não estão no arquivo. Devolve o erro, ou null se bate (ou se o nome não diz).
 */
function conflitoArquivo(arquivo: File | null, esc: string, recortes: string[]): string | null {
  if (!arquivo || esc === 'todos') return null
  const doNome = escopoDoNome(arquivo.name, recortes)
  if (!doNome || doNome === esc) return null
  return `Pelo nome, o arquivo é de ${doNome}. Enviado como ${escopo(esc)}, os imóveis de ${escopo(esc)} que não estão nele seriam marcados como "saíram". Escolha ${doNome} ou troque o arquivo.`
}

function PainelExecutar({
  fonte,
  agendas,
  execucoes,
  fechar,
}: {
  fonte: SourceInfo
  agendas: JobSchedule[]
  execucoes: JobRun[]
  fechar: () => void
}) {
  const id = useId()
  const escopos = escoposDe(fonte)
  const [esc, setEsc] = useState(() => escopoInicial(fonte, escopos, agendas, execucoes))
  const [confirmarTodos, setConfirmarTodos] = useState(false)
  const [arquivo, setArquivo] = useState<File | null>(null)
  const [erroArquivo, setErroArquivo] = useState<string | null>(null)
  const [erroEscopo, setErroEscopo] = useState<string | null>(null)
  const [notaEscopo, setNotaEscopo] = useState<string | null>(null)
  const [erroApi, setErroApi] = useState<string | null>(null)
  const entradaArquivo = useRef<HTMLInputElement>(null)
  const selecao = useRef<HTMLSelectElement>(null)
  const enviar = useEnviar()
  const navegar = useNavigate()
  const todos = esc === 'todos'
  const n = fonte.recortes.length

  const executar = async (comArquivo: boolean) => {
    if (enviar.isPending) return
    setErroApi(null)
    if (comArquivo) {
      if (!arquivo) {
        setErroArquivo('Escolha o arquivo CSV antes de enviar.')
        return
      }
      if (todos) {
        setErroEscopo('Um arquivo vale para um recorte só. Escolha o recorte dele (ex.: SP).')
        selecao.current?.focus()
        return
      }
      const conflito = conflitoArquivo(arquivo, esc, fonte.recortes)
      if (conflito) {
        setErroEscopo(conflito)
        selecao.current?.focus()
        return
      }
    }
    try {
      const corpo = { fonte: fonte.nome, escopo: esc } as Parameters<typeof rotas.startJobRun>[0]
      if (comArquivo && arquivo) {
        corpo.arquivo_base64 = await lerComoBase64(arquivo)
        corpo.nome_arquivo = arquivo.name
      }
      const run = await enviar.mutateAsync(() => rotas.startJobRun(corpo))
      acompanharExecucao(run.id)
      fechar()
      avisar({
        tipo: 'ok',
        grupo: grupoExecucao(run.id),
        texto: `Coleta iniciada: ${fonte.rotulo}`,
        detalhe: `${escopo(esc)}${comArquivo && arquivo ? ` · arquivo ${arquivo.name}` : ''}. Ela roda em segundo plano.`,
        acao: { rotulo: 'Acompanhar', fazer: () => navegar(`/coletas/${run.id}`) },
      })
    } catch (erro) {
      // 4xx: o pedido precisa mudar; o motivo fica aqui, no painel, sem "tentar de novo".
      if (ehErroDaApi(erro) && erro.status >= 400 && erro.status < 500) {
        setErroApi(erro.mensagens.join(' ') || 'A API recusou o pedido.')
        return
      }
      avisarErro(erro, `A coleta não começou: ${fonte.rotulo}`, { rotulo: 'Tentar de novo', fazer: () => void executar(comArquivo) })
    }
  }

  const escolherArquivo = (f: File | null) => {
    setErroApi(null)
    setNotaEscopo(null)
    if (!f) {
      setArquivo(null)
      return
    }
    if (!/\.csv$/i.test(f.name)) {
      setArquivo(null)
      setErroArquivo(`"${f.name}" não é um CSV. Envie o arquivo .csv baixado do site.`)
      return
    }
    if (f.size > MAX_ARQUIVO) {
      setArquivo(null)
      setErroArquivo(`O arquivo tem ${tamanhoArquivo(f.size)}; o limite é ${tamanhoArquivo(MAX_ARQUIVO)}.`)
      return
    }
    setErroArquivo(null)
    setArquivo(f)
    const pelo = escopoDoNome(f.name, fonte.recortes)
    if (pelo && pelo !== esc) {
      setEsc(pelo)
      setErroEscopo(null)
      setNotaEscopo(`Recorte ${escopo(pelo)}, pelo nome do arquivo. Troque se não for.`)
    } else if (todos) {
      setErroEscopo('Um arquivo vale para um recorte só. Escolha o recorte dele (ex.: SP).')
    }
  }

  const idErroEscopo = `${id}-erro-escopo`
  const idNotaEscopo = `${id}-nota-escopo`
  const idErroArquivo = `${id}-erro-arquivo`
  const ocupado = enviar.isPending || fonte.em_execucao
  const rotuloExecutar = fonte.em_execucao
    ? 'Já está rodando'
    : enviar.isPending && !arquivo
      ? 'Iniciando…'
      : todos
        ? `Executar ${plural(n, 'recorte', 'recortes')}`
        : 'Executar agora'

  return (
    <div className="executar">
      <div className="suspenso__titulo">Executar {fonte.rotulo}</div>
      {escopos.length > 1 || escopos[0] !== '' ? (
        <div className="campo">
          <label className="campo__rotulo" htmlFor={`${id}-escopo`}>
            Recorte
          </label>
          <select
            ref={selecao}
            id={`${id}-escopo`}
            className="selecao"
            value={esc}
            aria-invalid={erroEscopo ? true : undefined}
            aria-describedby={erroEscopo ? idErroEscopo : notaEscopo ? idNotaEscopo : undefined}
            onChange={(e) => {
              setEsc(e.target.value)
              setConfirmarTodos(false)
              setErroEscopo(
                arquivo && e.target.value === 'todos'
                  ? 'Um arquivo vale para um recorte só. Escolha o recorte dele (ex.: SP).'
                  : conflitoArquivo(arquivo, e.target.value, fonte.recortes),
              )
              setNotaEscopo(null)
            }}
          >
            {escopos.map((e) => (
              <option key={e} value={e}>
                {e === 'todos' ? `Todos os recortes (${n}, um por vez)` : escopo(e)}
              </option>
            ))}
          </select>
          {erroEscopo ? (
            <span id={idErroEscopo} className="campo__erro" role="alert">
              {erroEscopo}
            </span>
          ) : notaEscopo ? (
            <span id={idNotaEscopo} className="campo__ajuda">
              {notaEscopo}
            </span>
          ) : null}
        </div>
      ) : (
        <p className="campo__ajuda">Esta fonte tem um recorte só: a coleta lê a fonte inteira.</p>
      )}

      {confirmarTodos && todos ? (
        <div className="executar__confirmar" role="group" aria-labelledby={`${id}-confirmar`}>
          <p id={`${id}-confirmar`}>
            Ler os <span className="num">{n}</span> recortes {comArtigo('de', fonte.rotulo)}, um por vez? Pode levar muitos minutos; dá para parar
            pela página da execução.
          </p>
          <div className="executar__confirmar-acoes">
            <button type="button" className="botao botao--secundario" onClick={() => setConfirmarTodos(false)} autoFocus>
              Voltar
            </button>
            <button type="button" className="botao botao--primario" onClick={() => void executar(false)} disabled={ocupado} aria-busy={enviar.isPending}>
              <Play size={14} aria-hidden /> {enviar.isPending ? 'Iniciando…' : `Executar ${plural(n, 'recorte', 'recortes')}`}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className={`botao ${arquivo ? 'botao--secundario' : 'botao--primario'} executar__botao`}
          onClick={() => (todos ? setConfirmarTodos(true) : void executar(false))}
          // com um arquivo escolhido, o caminho é "Enviar e executar" (a coleta pela rede fica para depois)
          disabled={fonte.em_execucao || Boolean(arquivo)}
          aria-busy={enviar.isPending && !arquivo}
        >
          <Play size={14} aria-hidden /> {rotuloExecutar}
        </button>
      )}

      {fonte.aceita_arquivo && (
        <div className="executar__arquivo">
          <div className="executar__ou">Ou envie o arquivo baixado</div>
          <p className="campo__ajuda">
            Quando o site bloqueia o robô (ex.: a lista CSV da Caixa), baixe o arquivo no navegador e envie aqui. A coleta lê esse arquivo.
          </p>
          <input
            ref={entradaArquivo}
            type="file"
            accept=".csv,text/csv"
            className="sr"
            id={`${id}-arquivo`}
            tabIndex={-1}
            aria-hidden
            onChange={(e) => {
              escolherArquivo(e.target.files?.[0] ?? null)
              e.target.value = ''
            }}
          />
          <div className="executar__escolha">
            <button
              type="button"
              className="botao botao--secundario botao--pequeno"
              onClick={() => entradaArquivo.current?.click()}
              aria-describedby={erroArquivo ? idErroArquivo : undefined}
            >
              <Upload size={14} aria-hidden /> {arquivo ? 'Trocar arquivo' : 'Escolher arquivo CSV'}
            </button>
            {arquivo && (
              <span className="executar__nome" title={arquivo.name}>
                {arquivo.name} <span className="num apagado">{tamanhoArquivo(arquivo.size)}</span>
              </span>
            )}
          </div>
          {erroArquivo && (
            <span id={idErroArquivo} className="campo__erro" role="alert">
              {erroArquivo}
            </span>
          )}
          {arquivo && (
            <button
              type="button"
              className={`botao ${confirmarTodos ? 'botao--secundario' : 'botao--primario'} executar__botao`}
              onClick={() => void executar(true)}
              disabled={fonte.em_execucao}
              aria-busy={enviar.isPending}
            >
              <Upload size={14} aria-hidden /> {enviar.isPending ? 'Enviando…' : todos ? 'Enviar e executar' : `Enviar e executar ${escopo(esc)}`}
            </button>
          )}
        </div>
      )}

      {erroApi && (
        <p className="campo__erro" role="alert">
          A coleta não começou: {erroApi}
        </p>
      )}
    </div>
  )
}

function Contadores({ run }: { run: JobRun }) {
  const itens: [string, number | null, string][] = [
    ['lidos', run.total, ''],
    ['novos', run.novos, 'contador--novos'],
    ['alterados', run.alterados, ''],
    ['saíram', run.saidos, 'contador--saidos'],
    ['avisos', run.avisos, 'contador--avisos'],
  ]
  return (
    <dl className="contadores">
      {itens.map(([rotulo, v, classe]) => (
        <div key={rotulo} className={v ? classe : undefined}>
          <dd className="num">{v === null ? '—' : numero(v)}</dd>
          <dt>{rotulo}</dt>
        </div>
      ))}
    </dl>
  )
}

/** Tempo desde o início, contando a cada segundo (a lista de fontes só chega a cada 3 s). */
function Decorrido({ desde }: { desde: string }) {
  const agora = useAgora(1_000)
  const inicio = paraData(desde)
  return <span className="num">{duracao(inicio ? Math.max(0, (agora.getTime() - inicio.getTime()) / 1000) : null)}</span>
}

/** Progresso da coleta que roda agora: lotes (fonte de um recorte) ou recortes. O tempo fica em "Última execução". */
function ProgressoFonte({ fonte, run }: { fonte: SourceInfo; run: JobRun }) {
  // A lista não traz os recortes; o detalhe (o mesmo da página da execução) traz os lotes.
  const detalhe = useConsulta(chaves.execucao(run.id), () => rotas.getJobRun(run.id), { intervalo: 2_000 })
  const lotes = lotesDo(detalhe.data?.recortes.find((x) => x.status === 'rodando'))
  const varios = run.recortes_total > 1
  return (
    <Link to={`/coletas/${run.id}`} className="cartao-fonte__rodando">
      {varios || !lotes ? (
        <BarraProgresso feitos={run.recortes_feitos} total={varios ? run.recortes_total : 0} rotulo={`Progresso da coleta ${fonte.rotulo}`} />
      ) : (
        <BarraProgresso feitos={lotes.lidos} total={lotes.total} rotulo={`Lotes lidos na coleta ${fonte.rotulo}`} />
      )}
      <span className="cartao-fonte__progresso num">
        {varios
          ? `${numero(run.recortes_feitos)} de ${plural(run.recortes_total, 'recorte', 'recortes')}`
          : lotes
            ? `${numero(lotes.lidos)} de ${plural(lotes.total, 'lote', 'lotes')}`
            : 'Lendo a fonte…'}
        <span className="cartao-fonte__acompanhar">Acompanhar →</span>
      </span>
    </Link>
  )
}

function CartaoFonte({
  fonte,
  execucoes,
  agendas,
  agora,
}: {
  fonte: SourceInfo
  execucoes: JobRun[]
  agendas: JobSchedule[]
  agora: Date
}) {
  const ultima = fonte.ultima_execucao
  const rodando = fonte.em_execucao ? (execucoes.find((r) => r.fonte === fonte.nome && r.status === 'rodando') ?? ultima) : null
  const daFonte = execucoes.filter((r) => r.fonte === fonte.nome)
  const tendencia = daFonte
    .slice(0, 14)
    .reverse()
    .map((r) => ({
      chave: String(r.id),
      rotulo: '',
      titulo: `${dataHora(r.iniciada_em)} · ${escopo(r.escopo)}`,
      cima: r.novos ?? 0,
      baixo: r.saidos ?? 0,
      erro: r.status === 'erro',
    }))
  const parada = ultima ? foiParada(ultima.status) : false

  return (
    <article className="cartao-fonte" aria-labelledby={`fonte-${fonte.nome}`}>
      <header className="cartao-fonte__topo">
        <h3 id={`fonte-${fonte.nome}`} className="cartao-fonte__nome">
          <FonteMarca fonte={fonte.nome} rotulo={fonte.rotulo} tamanho={18} />
        </h3>
        {rodando ? (
          <StatusExecucao status="rodando" />
        ) : ultima ? (
          <StatusExecucao status={ultima.status} comFalha={ultima.status === 'ok' && Boolean(ultima.erro)} />
        ) : (
          <span className="chip chip--tracejado">Nunca rodou</span>
        )}
      </header>
      <p className="cartao-fonte__descricao">{fonte.descricao}</p>

      <dl className="cartao-fonte__fatos">
        <div>
          <dt>Imóveis ativos</dt>
          <dd className="num cartao-fonte__ativos">{numero(fonte.imoveis_ativos)}</dd>
        </div>
        <div>
          <dt>Recortes</dt>
          <dd>{fonte.recortes.length ? plural(fonte.recortes.length, 'recorte', 'recortes') : 'Único'}</dd>
        </div>
        <div>
          <dt>Última execução</dt>
          <dd>
            {rodando ? (
              <span title={`Começou em ${dataHora(rodando.iniciada_em)}`}>
                rodando há <Decorrido desde={rodando.iniciada_em} />
              </span>
            ) : ultima ? (
              <>
                <span title={dataHora(ultima.iniciada_em)}>{relativo(ultima.concluida_em ?? ultima.iniciada_em, agora)}</span>
                {ultima.duracao_s !== null && <span className="apagado"> · durou <span className="num">{duracao(ultima.duracao_s)}</span></span>}
              </>
            ) : (
              '—'
            )}
          </dd>
        </div>
      </dl>

      {rodando ? (
        <ProgressoFonte fonte={fonte} run={rodando} />
      ) : ultima ? (
        <Contadores run={ultima} />
      ) : null}

      {ultima && parada && !rodando ? (
        <p className="cartao-fonte__erro cartao-fonte__erro--neutro">Parada a pedido. {explicarParada(ultima)}</p>
      ) : (
        ultima?.erro &&
        !rodando && <p className={ultima.status === 'erro' ? 'cartao-fonte__erro' : 'cartao-fonte__erro cartao-fonte__erro--aviso'}>{ultima.erro}</p>
      )}

      {tendencia.length > 1 && tendencia.every((t) => t.cima === 0 && t.baixo === 0) ? (
        <p className="cartao-fonte__tendencia-titulo cartao-fonte__sem-mudanca">
          Últimas {tendencia.length} execuções: nenhum imóvel novo nem saído.
          {tendencia.some((t) => t.erro) && (
            <span className="apagado"> {plural(tendencia.filter((t) => t.erro).length, 'parou com erro', 'pararam com erro')}.</span>
          )}
        </p>
      ) : tendencia.length > 1 && (
        <div className="cartao-fonte__tendencia">
          <div className="cartao-fonte__tendencia-titulo">
            Últimas {tendencia.length} execuções <span className="apagado">· novos para cima, saíram para baixo</span>
          </div>
          <ColunasEspelhadas
            dados={tendencia}
            series={{ cima: 'Novos', baixo: 'Saíram' }}
            altura={56}
            compacto
            rotuloAcessivel={`Novos e saídos nas últimas ${tendencia.length} execuções ${comArtigo('de', fonte.rotulo)}`}
          />
        </div>
      )}

      <footer className="cartao-fonte__acoes">
        <Suspenso estilo="botao" rotulo="Executar agora" icone={<Play size={14} aria-hidden />} largura={330} rotuloPainel={`Executar ${fonte.rotulo}`}>
          {(fechar) => <PainelExecutar fonte={fonte} agendas={agendas} execucoes={daFonte} fechar={fechar} />}
        </Suspenso>
        {fonte.aceita_arquivo && <span className="cartao-fonte__dica">aceita arquivo</span>}
        {fonte.importa_link && <span className="cartao-fonte__dica">importa por link</span>}
      </footer>
    </article>
  )
}

export function Fontes({
  fontes,
  execucoes,
  agendas,
  agora,
}: {
  fontes: SourceInfo[]
  execucoes: JobRun[]
  agendas: JobSchedule[]
  agora: Date
}) {
  if (!fontes.length)
    return (
      <Vazio titulo="Nenhuma fonte registrada na API">
        As fontes (Caixa, leiloeiros, portais) são adaptadores da API. Quando ela registrar alguma, aparece aqui.
      </Vazio>
    )
  return (
    <div className="cartoes-fonte">
      {fontes.map((f) => (
        <CartaoFonte key={f.nome} fonte={f} execucoes={execucoes} agendas={agendas} agora={agora} />
      ))}
    </div>
  )
}
