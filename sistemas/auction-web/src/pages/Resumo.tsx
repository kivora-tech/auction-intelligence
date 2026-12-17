/**
 * Resumo do dia: gerado às 07:00 pela própria API (ou na hora, pelo botão). Para cada cliente,
 * o que entrou ou mudou desde ontem; e os lembretes de praça dos imóveis do funil (D-3, D-2,
 * amanhã e hoje). Não manda e-mail nem WhatsApp: copiar ou imprimir.
 */
import type { DailyReminder, DailySummary, GetDailySummaryResponse } from '@auction/shared'
import { BellRing, CalendarClock, ClipboardCopy, Clock, Printer, RotateCw, Sunrise, Users } from 'lucide-react'
import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { chaves, useConsulta, useEnviar } from '../api/hooks'
import { rotas } from '../api/rotas'
import { Chip } from '../components/Chips'
import { EsqueletoBloco, ErroCarga, Vazio } from '../components/Estados'
import { CabecalhoPagina, Secao } from '../components/Pagina'
import { avisar, avisarErro } from '../lib/avisos'
import { copiarTexto, DICA_COPIA, selecionarParaCopiar } from '../lib/copiar'
import { dataHora, numero, porcentagem, reais } from '../lib/formato'
import { etapa } from '../lib/rotulos'

const QUANDO: Record<number, { rotulo: string; tom: 'erro' | 'alerta' }> = {
  0: { rotulo: 'Hoje', tom: 'erro' },
  1: { rotulo: 'Amanhã', tom: 'erro' },
  2: { rotulo: 'Em 2 dias', tom: 'alerta' },
  3: { rotulo: 'Em 3 dias', tom: 'alerta' },
}

function Lembrete({ l }: { l: DailyReminder }) {
  const q = QUANDO[l.dias] ?? { rotulo: `Em ${l.dias} dias`, tom: 'alerta' as const }
  return (
    <li className="resumo-lembrete">
      <Chip tom={q.tom} icone={CalendarClock}>
        {q.rotulo}
      </Chip>
      <div className="resumo-lembrete__texto">
        <Link to={`/imoveis/${l.imovel_id}`} state={{ de: '/resumo' }} className="resumo-lembrete__titulo">
          {l.titulo}
        </Link>
        <span className="apagado">
          <Link to={`/clientes/${l.cliente_id}`}>{l.cliente_nome}</Link> · {etapa(l.etapa).rotulo}
          {l.valor !== null && (
            <>
              {' '}
              · lance <span className="num">{reais(l.valor)}</span>
            </>
          )}
        </span>
      </div>
      <span className="num resumo-lembrete__data">{dataHora(l.praca)}</span>
    </li>
  )
}

function Conteudo({ r }: { r: DailySummary }) {
  const tudoNovo = r.primeira_coleta && r.desde && r.primeira_coleta >= r.desde
  return (
    <>
      <p className="resumo__meta">
        Gerado em <span className="num">{dataHora(r.gerado_em)}</span> {r.origem === 'agenda' ? 'pela agenda das 07:00' : 'pelo botão'} · “novo”
        conta desde <span className="num">{r.desde ? dataHora(r.desde) : '—'}</span>
        {r.ultima_coleta && (
          <>
            {' '}
            · última coleta concluída em <span className="num">{dataHora(r.ultima_coleta)}</span>
          </>
        )}
      </p>
      {tudoNovo && (
        <p className="ressalva ressalva--suave" role="note">
          <CalendarClock size={16} aria-hidden />
          <span>
            A base começou em <span className="num">{dataHora(r.primeira_coleta)}</span>. A primeira coleta de cada fonte (ou região) é a base
            inicial e não conta como “novo”: conta o que apareceu depois dela, e o que mudou de preço ou de dados.
          </span>
        </p>
      )}

      <Secao
        titulo="Praças chegando"
        icone={BellRing}
        id="lembretes"
        atraso={1}
        apoio="Imóveis do funil (ofertado a lance) com praça nos próximos 3 dias: hoje, amanhã, em 2 e em 3 dias."
      >
        {r.lembretes.length === 0 ? (
          <Vazio compacto titulo="Nenhuma praça de imóvel do funil nos próximos 3 dias">
            Os lembretes aparecem aqui para os imóveis do funil com data de praça. Imóvel da Caixa sem data na lista ganha a data quando a
            página dele é lida (botão “Ler página da Caixa”).
          </Vazio>
        ) : (
          <ul className="resumo-lembretes">
            {r.lembretes.map((l) => (
              <Lembrete key={`${l.cliente_id}-${l.imovel_id}`} l={l} />
            ))}
          </ul>
        )}
      </Secao>

      <Secao titulo="Por cliente" icone={Users} id="por-cliente" atraso={2} apoio="Novos ou que mudaram desde ontem, na lista principal do match (o desconto a confirmar fica à parte).">
        {r.clientes.length === 0 ? (
          <Vazio
            compacto
            titulo="Nenhum cliente ativo"
            acao={
              <Link to="/clientes/novo" className="botao botao--secundario botao--pequeno">
                Cadastrar cliente
              </Link>
            }
          />
        ) : (
          <ul className="resumo-clientes">
            {r.clientes.map((c) => (
              <li key={c.cliente_id} className="resumo-cliente">
                <div className="resumo-cliente__topo">
                  <Link to={`/clientes/${c.cliente_id}`} className="resumo-cliente__nome">
                    {c.cliente_nome}
                  </Link>
                  <span className="apagado">
                    {c.novos === 0 ? (
                      'nada novo desde ontem'
                    ) : (
                      <>
                        <span className="num">{numero(c.novos)}</span> {c.novos === 1 ? 'novo ou alterado' : 'novos ou alterados'} ·{' '}
                        <span className="num">{numero(c.novos_conferem)}</span> conferem tudo
                      </>
                    )}
                    {c.abertos > 0 && (
                      <>
                        {' '}
                        · <span className="num">{numero(c.abertos)}</span> no funil
                      </>
                    )}
                  </span>
                </div>
                {c.itens.length > 0 && (
                  <ul className="resumo-cliente__itens">
                    {c.itens.map((i) => (
                      <li key={i.imovel_id}>
                        <Link to={`/imoveis/${i.imovel_id}`} state={{ de: '/resumo' }}>
                          {i.titulo}
                        </Link>
                        <span className="num">{i.preco !== null ? reais(i.preco) : 'preço não informado'}</span>
                        {i.desconto !== null && <span className="num apagado">−{porcentagem(i.desconto, 0)}</span>}
                        <span className="apagado">
                          {i.proxima_praca ? (
                            <>
                              praça <span className="num">{dataHora(i.proxima_praca)}</span>
                            </>
                          ) : (
                            'sem data de praça'
                          )}
                        </span>
                        {i.mudanca_texto && <span className="apagado">{i.mudanca_texto}</span>}
                      </li>
                    ))}
                  </ul>
                )}
                {c.novos > c.itens.length && (
                  <Link to={`/clientes/${c.cliente_id}#matches`} className="resumo-cliente__mais">
                    Ver os {numero(c.novos)} na página de {c.cliente_nome}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        )}
      </Secao>
    </>
  )
}

/** Quem gera o resumo, quando gerou sozinho pela última vez e por que a barra diz "coletas desligadas". */
function Agenda({ d }: { d: GetDailySummaryResponse }) {
  return (
    <section className="resumo__agenda" aria-label="Como o resumo é gerado">
      <p>
        <Clock size={14} aria-hidden />{' '}
        {d.horario ? (
          <>
            <strong>Agenda do resumo ligada: todo dia às {d.horario}.</strong> Quem gera é a própria API (não o navegador): basta o computador e
            a API ligados. Se ligar depois das {d.horario}, gera no primeiro minuto.
          </>
        ) : (
          <>
            <strong>Agenda do resumo desligada nesta instalação</strong> (RESUMO_ATIVO=0): só o botão “Gerar agora”.
          </>
        )}
      </p>
      <p>
        Último gerado sozinho:{' '}
        {d.ultima_automatica ? <span className="num">{dataHora(d.ultima_automatica)}</span> : <span>ainda nenhum nesta instalação.</span>}
      </p>
      {!d.coletas_automaticas && (
        <p className="apagado">
          “Coletas automáticas desligadas”, na barra lateral, é outra agenda: a que baixa os sites. Ela está desligada nesta API (iniciada com
          AGENDA_ATIVA=0) e o resumo não depende dela; ele usa o que as coletas já trouxeram.
        </p>
      )}
    </section>
  )
}

export function Resumo() {
  const consulta = useConsulta(chaves.resumo, () => rotas.getDailySummary())
  const enviar = useEnviar()
  const [copiaManual, setCopiaManual] = useState(false)
  const caixa = useRef<HTMLTextAreaElement>(null)
  const d = consulta.data
  const r = d?.resumo ?? null

  const gerar = async () => {
    try {
      const tinha = Boolean(r)
      await enviar.mutateAsync(() => rotas.generateDailySummary())
      avisar({ tipo: 'ok', texto: 'Resumo gerado agora', detalhe: tinha ? 'O anterior continua guardado.' : undefined })
    } catch (erro) {
      avisarErro(erro, 'O resumo não foi gerado')
    }
  }
  const copiar = async () => {
    if (!r) return
    if (await copiarTexto(r.texto)) {
      setCopiaManual(false)
      avisar({ tipo: 'ok', texto: 'Resumo copiado', detalhe: 'Cole onde quiser (anotações, WhatsApp para você mesmo).' })
    } else {
      setCopiaManual(true)
      selecionarParaCopiar(caixa.current)
    }
  }

  return (
    <div className="pagina resumo">
      <CabecalhoPagina
        titulo="Resumo do dia"
        apoio={
          d?.horario
            ? `Gerado todo dia às ${d.horario} pela própria API. Não manda e-mail nem WhatsApp: copie ou imprima.`
            : 'A agenda do resumo está desligada nesta instalação: use “Gerar agora”. Não manda e-mail nem WhatsApp: copie ou imprima.'
        }
        acoes={
          r && (
            <div className="resumo__acoes">
              <button type="button" className="botao botao--texto" onClick={() => void gerar()} disabled={enviar.isPending}>
                <RotateCw size={15} aria-hidden /> Gerar agora
              </button>
              <button type="button" className="botao botao--secundario" onClick={() => window.print()}>
                <Printer size={15} aria-hidden /> Imprimir
              </button>
              <button type="button" className="botao botao--primario" onClick={() => void copiar()}>
                <ClipboardCopy size={15} aria-hidden /> Copiar texto
              </button>
            </div>
          )
        }
      />

      {d && <Agenda d={d} />}

      {consulta.isError && !d ? (
        <ErroCarga erro={consulta.error} oque="o resumo do dia" tentar={() => void consulta.refetch()} />
      ) : !d ? (
        <EsqueletoBloco altura={160} quantos={2} />
      ) : !r ? (
        <Vazio
          icone={Sunrise}
          titulo="O resumo de hoje ainda não foi gerado"
          acao={
            <button type="button" className="botao botao--secundario" onClick={() => void gerar()} disabled={enviar.isPending}>
              <RotateCw size={15} aria-hidden /> Gerar agora
            </button>
          }
        >
          {d.horario ? `A agenda gera às ${d.horario}. Se precisar antes, gere agora: fica guardado do mesmo jeito.` : 'Gere agora: fica guardado.'}
        </Vazio>
      ) : (
        <>
          <Conteudo r={r} />
          <section className="resumo__texto" aria-labelledby="texto-resumo">
            <h2 id="texto-resumo">Texto para copiar</h2>
            {copiaManual && (
              <p className="ressalva ressalva--suave" role="status">
                <ClipboardCopy size={16} aria-hidden />
                <span>{DICA_COPIA}</span>
              </p>
            )}
            <textarea
              ref={caixa}
              className="entrada impressao__texto"
              readOnly
              value={r.texto}
              rows={Math.min(14, r.texto.split('\n').length + 1)}
              aria-label="Texto do resumo do dia"
              onFocus={(e) => copiaManual && e.currentTarget.select()}
            />
          </section>
        </>
      )}
    </div>
  )
}
