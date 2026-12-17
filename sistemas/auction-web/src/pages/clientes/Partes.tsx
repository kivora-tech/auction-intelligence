/**
 * Peças das telas de clientes e funil: critérios do match, mudança de etapa e a linha do funil.
 */
import type { FunnelEntry, FunnelStage, MatchCriterion } from '@auction/shared'
import { ArrowRight, Check, CircleHelp, History, ListChecks, Printer, Quote, Undo2 } from 'lucide-react'
import { useId, useState } from 'react'
import { Link } from 'react-router-dom'
import { useEnviar } from '../../api/hooks'
import { rotas } from '../../api/rotas'
import { CampoNumero } from '../../components/Campos'
import { Chip, ChipOcupacao, TipoIcone, type Tom } from '../../components/Chips'
import { Suspenso } from '../../components/Suspenso'
import { avisar, avisarErro } from '../../lib/avisos'
import { data, dataHora, porcentagem, reais, TRACO } from '../../lib/formato'
import { diasParaPraca, nomeProprio, textoDias, urgenciaPraca } from '../../lib/imovel'
import { categoria, etapa, ETAPAS_ABERTAS, ETAPAS_FUNIL } from '../../lib/rotulos'
import { cx } from '../../lib/uteis'

/** Ok com o que a fonte diz; "a confirmar" quando a fonte não diz (com o trecho, se houver). */
export function Criterios({ criterios, aberto = false }: { criterios: MatchCriterion[]; aberto?: boolean }) {
  const ok = criterios.filter((c) => c.estado === 'ok')
  const falta = criterios.filter((c) => c.estado === 'confirmar')
  if (!criterios.length) return null
  return (
    <details className="criterios" open={aberto || undefined}>
      <summary className="criterios__resumo">
        <span className="criterios__conta">
          <Check size={13} strokeWidth={2.4} aria-hidden className="criterios__ok" />
          <span className="num">{ok.length}</span> {ok.length === 1 ? 'confere' : 'conferem'}
        </span>
        {falta.length > 0 && (
          <span className="criterios__conta criterios__conta--falta">
            <CircleHelp size={13} strokeWidth={2.2} aria-hidden />
            <span className="num">{falta.length}</span> a confirmar: {falta.map((c) => c.rotulo.toLowerCase()).join(', ')}
          </span>
        )}
      </summary>
      <ul className="criterios__lista">
        {[...falta, ...ok].map((c) => (
          <li key={c.criterio} className={cx('criterio', `criterio--${c.estado}`)}>
            <span className="criterio__marca" aria-hidden>
              {c.estado === 'ok' ? <Check size={13} strokeWidth={2.4} /> : <CircleHelp size={13} strokeWidth={2.2} />}
            </span>
            <span className="criterio__texto">
              <strong>{c.rotulo}</strong>
              <span className="sr">{c.estado === 'ok' ? ' (confere)' : ' (a confirmar)'}</span>: {c.texto}
              {c.trecho && (
                <span className="criterio__trecho">
                  <Quote size={11} aria-hidden /> “{c.trecho}”
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
    </details>
  )
}

const TOM_ETAPA: Record<FunnelStage, Tom> = {
  ofertado: 'neutro',
  interessado: 'indigo',
  visita: 'indigo',
  lance: 'indigo',
  arrematado: 'ok',
  perdido: 'neutro',
  descartado: 'neutro',
  reaberto: 'tracejado',
}

function SeloEtapa({ valor }: { valor: FunnelStage }) {
  return <Chip tom={TOM_ETAPA[valor]}>{etapa(valor).rotulo}</Chip>
}

/** Muda a etapa (linha nova). Lance e arrematado pedem o valor; perdido pede o motivo. */
function MoverEtapa({
  clienteId,
  clienteNome,
  imovelId,
  atual,
  valorAtual = null,
}: {
  clienteId: number
  clienteNome: string
  imovelId: number
  atual: FunnelStage
  /** Lance (ou arrematação) informado na oferta atual. */
  valorAtual?: number | null
}) {
  const enviar = useEnviar()
  const id = useId()
  const [para, setPara] = useState<FunnelStage | null>(null)
  const [valor, setValor] = useState<number | null>(null)
  const [erroValor, setErroValor] = useState<string | null>(null)
  const [motivo, setMotivo] = useState('')
  const [nota, setNota] = useState('')
  const [tentou, setTentou] = useState(false)
  const pedeValor = para === 'lance' || para === 'arrematado'
  // já em Lance: "Lance novo" registra o novo valor (linha nova; o anterior fica no histórico)
  const lanceNovo = para === 'lance' && atual === 'lance'
  const pedeMotivo = para === 'perdido'
  const soNota = !para && nota.trim().length > 0
  const faltaValor = lanceNovo && valor === null

  const gravar = async (fechar: () => void) => {
    setTentou(true)
    if ((!para && !soNota) || erroValor || faltaValor) return
    try {
      await enviar.mutateAsync(() =>
        rotas.moveFunnel(clienteId, {
          imovel_id: imovelId,
          etapa: para ?? atual,
          valor: pedeValor ? valor : null,
          motivo: pedeMotivo ? motivo.trim() || null : null,
          nota: nota.trim() || null,
        }),
      )
      fechar()
      if (para)
        avisar({
          tipo: 'ok',
          texto: lanceNovo && valor !== null ? `Lance novo de ${reais(valor)} para ${clienteNome}` : `${etapa(para).rotulo} para ${clienteNome}`,
          acao: { rotulo: 'Desfazer', fazer: () => void desfazer() },
        })
      else avisar({ tipo: 'ok', texto: `Nota gravada no histórico de ${clienteNome}` })
      setPara(null)
      setValor(null)
      setMotivo('')
      setNota('')
      setTentou(false)
    } catch (erro) {
      avisarErro(erro, 'A etapa não foi gravada')
    }
  }
  const desfazer = async () => {
    try {
      const r = await enviar.mutateAsync(() => rotas.undoFunnel(clienteId, imovelId))
      avisar({ tipo: 'info', texto: r.historico.at(-1)?.texto ?? 'Desfeito', detalhe: 'A mudança continua no histórico.' })
    } catch (erro) {
      avisarErro(erro, 'Não deu para desfazer')
    }
  }

  return (
    <Suspenso estilo="botao" rotulo="Mudar etapa" largura={320} alinhar="inicio" rotuloPainel={`Mudar a etapa para ${clienteNome}`}>
      {(fechar) => (
        <form
          className="mover-etapa"
          onSubmit={(e) => {
            e.preventDefault()
            void gravar(fechar)
          }}
        >
          <fieldset className="mover-etapa__etapas">
            <legend className="suspenso__titulo">Nova etapa</legend>
            {ETAPAS_FUNIL.filter((e) => e.id !== atual || e.id === 'lance').map((e) => (
              <label key={e.id} className="marcar">
                <input type="radio" name={`${id}-etapa`} value={e.id} checked={para === e.id} onChange={() => setPara(e.id)} />
                <span>{e.id === 'lance' && atual === 'lance' ? 'Lance novo (o cliente mudou o valor)' : e.rotulo}</span>
              </label>
            ))}
          </fieldset>
          {tentou && !para && !soNota && (
            <span className="campo__erro" role="alert">
              Escolha a etapa ou escreva uma nota.
            </span>
          )}
          {pedeValor && (
            <div className="campo">
              <label className="campo__rotulo" htmlFor={`${id}-valor`}>
                {lanceNovo ? 'Valor do lance novo' : para === 'lance' ? 'Valor do lance (opcional)' : 'Valor da arrematação (opcional)'}
              </label>
              <CampoNumero id={`${id}-valor`} valor={valor} aoMudar={setValor} aoValidar={setErroValor} prefixo="R$" casas={0} revelarErro={tentou} />
              {tentou && faltaValor ? (
                <span className="campo__erro" role="alert">
                  Informe o valor do lance novo{valorAtual !== null ? ` (o atual é ${reais(valorAtual)})` : ''}.
                </span>
              ) : (
                <span className="campo__ajuda">
                  {lanceNovo
                    ? `O lance de ${valorAtual !== null ? reais(valorAtual) : 'antes'} fica no histórico; desfazer volta para ele.`
                    : valorAtual !== null
                      ? `Sem valor, vale o último lance informado (${reais(valorAtual)}).`
                      : 'Sem valor, o honorário é estimado pelo preço da fonte.'}
                </span>
              )}
            </div>
          )}
          {pedeMotivo && (
            <div className="campo">
              <label className="campo__rotulo" htmlFor={`${id}-motivo`}>
                Por que perdeu (opcional)
              </label>
              <input id={`${id}-motivo`} className="entrada" maxLength={200} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
            </div>
          )}
          <div className="campo">
            <label className="campo__rotulo" htmlFor={`${id}-nota`}>
              Nota (opcional)
            </label>
            <textarea
              id={`${id}-nota`}
              className="entrada entrada--area"
              rows={2}
              maxLength={1000}
              value={nota}
              onChange={(e) => setNota(e.target.value)}
            />
            <span className="campo__ajuda">Fica no histórico. Sem escolher etapa, grava só a nota e o imóvel continua em {etapa(atual).rotulo.toLowerCase()}.</span>
          </div>
          <div className="suspenso__rodape">
            <button type="button" className="botao botao--texto botao--pequeno" onClick={fechar}>
              Cancelar
            </button>
            <button type="submit" className="botao botao--secundario botao--pequeno" disabled={enviar.isPending}>
              {lanceNovo ? 'Gravar lance novo' : para ? `Mover para ${etapa(para).rotulo.toLowerCase()}` : soNota ? 'Gravar nota' : 'Mover'}
            </button>
          </div>
        </form>
      )}
    </Suspenso>
  )
}

/** Desfazer a última mudança de etapa (grava uma linha nova). */
function DesfazerEtapa({ clienteId, imovelId }: { clienteId: number; imovelId: number }) {
  const enviar = useEnviar()
  const desfazer = async () => {
    try {
      const r = await enviar.mutateAsync(() => rotas.undoFunnel(clienteId, imovelId))
      avisar({ tipo: 'info', texto: r.historico.at(-1)?.texto ?? 'Desfeito', detalhe: 'A mudança continua no histórico.' })
    } catch (erro) {
      avisarErro(erro, 'Não deu para desfazer')
    }
  }
  return (
    <button type="button" className="botao botao--texto botao--pequeno" onClick={() => void desfazer()} disabled={enviar.isPending}>
      <Undo2 size={14} aria-hidden /> Desfazer
    </button>
  )
}

/** Um imóvel no funil: etapa, honorário (informado ou estimado), praça e histórico. */
export function LinhaFunil({ e, agora, mostrarCliente = false }: { e: FunnelEntry; agora: Date; mostrarCliente?: boolean }) {
  const im = e.imovel
  const dias = diasParaPraca(im, agora)
  const urg = urgenciaPraca(dias)
  const aberta = ETAPAS_ABERTAS.includes(e.etapa)
  const historico = [...e.historico].reverse()
  return (
    <li className="funil-linha">
      <TipoIcone categoria={im.categoria} tamanho={36} />
      <div className="funil-linha__onde">
        {mostrarCliente && (
          <Link to={`/clientes/${e.cliente_id}`} className="funil-linha__cliente">
            {e.cliente_nome}
          </Link>
        )}
        <Link to={`/imoveis/${im.id}`} state={{ de: mostrarCliente ? '/funil' : `/clientes/${e.cliente_id}` }} className="funil-linha__titulo">
          {categoria(im.categoria)} em {nomeProprio(im.cidade) || 'cidade não informada'}
          {im.bairro && <span className="apagado"> · {nomeProprio(im.bairro)}</span>}
        </Link>
        <div className="funil-linha__fatos">
          <SeloEtapa valor={e.etapa} />
          <span className="apagado">
            desde <span className="num">{data(e.desde)}</span>
          </span>
          <ChipOcupacao estado={im.situacao_ocupacao ?? 'nao_informado'} />
          {aberta && im.proxima_praca && dias !== null && dias >= 0 && (
            <Chip
              tom={urg === 'normal' ? 'neutro' : urg}
              titulo={`Próxima praça em ${dataHora(im.proxima_praca)}${im.pagina_caixa?.praca_da_pagina ? ` (lida na página da Caixa em ${dataHora(im.pagina_caixa.quando)})` : ''}`}
            >
              Praça {textoDias(dias)}
              {im.pagina_caixa?.praca_da_pagina && <span className="apagado"> · página da Caixa</span>}
            </Chip>
          )}
          {im.pagina_caixa?.erro && (
            <Chip tom="alerta" titulo={im.pagina_caixa.erro}>
              Pode ter saído do site da Caixa
            </Chip>
          )}
          {e.veio_do_match === true && (
            <Chip tom="neutro" icone={ListChecks} titulo="Casava com o que o cliente pediu quando foi ofertado">
              Veio do match
            </Chip>
          )}
          {e.veio_do_match === false && (
            <Chip tom="tracejado" titulo="Ofertado fora do match (não casava com o pedido naquele momento)">
              Fora do match
            </Chip>
          )}
          {e.etapa === 'perdido' && e.historico.at(-1)?.motivo && <span className="apagado">“{e.historico.at(-1)?.motivo}”</span>}
        </div>
      </div>
      <div className="funil-linha__valor">
        <span className="rotulo">{e.etapa === 'arrematado' ? 'Honorário' : e.etapa === 'perdido' ? 'Honorário que escapou' : 'Honorário em jogo'}</span>
        <span className="funil-linha__honorario num">{e.honorario !== null ? reais(e.honorario) : TRACO}</span>
        <span className="funil-linha__base">
          {e.base_honorario !== null ? (
            <>
              {porcentagem(e.honorario_pct, e.honorario_pct % 1 ? 1 : 0)} de <span className="num">{reais(e.base_honorario)}</span>
              {` (${/\(([^)]+)\)$/.exec(e.honorario_texto ?? '')?.[1] ?? (e.base_estimada ? 'preço da fonte, estimativa' : 'lance informado')})`}
            </>
          ) : (
            'sem preço nem lance informado'
          )}
        </span>
      </div>
      <div className="funil-linha__acoes">
        <MoverEtapa clienteId={e.cliente_id} clienteNome={e.cliente_nome} imovelId={im.id} atual={e.etapa} valorAtual={e.valor} />
        <Suspenso estilo="botao" rotulo={`Histórico (${e.historico.length})`} icone={<History size={14} aria-hidden />} largura={320} alinhar="inicio">
          {() => (
            <>
              <div className="suspenso__titulo">Histórico com {e.cliente_nome}</div>
              <ol className="historico-triagem">
                {historico.map((h) => (
                  <li key={h.id}>
                    <span>
                      <ArrowRight size={11} aria-hidden /> {h.texto}
                    </span>
                    <span className="num apagado">
                      {dataHora(h.quando)}
                      {h.usuario && <span> · {h.usuario}</span>}
                    </span>
                  </li>
                ))}
              </ol>
              <p className="apagado historico-triagem__rodape">Nada é apagado: desfazer grava uma linha nova.</p>
              <div className="suspenso__rodape suspenso__rodape--fim">
                <DesfazerEtapa clienteId={e.cliente_id} imovelId={im.id} />
              </div>
            </>
          )}
        </Suspenso>
        <Link className="botao botao--texto botao--pequeno" to={`/imprimir/imoveis/${im.id}?cliente=${e.cliente_id}`}>
          <Printer size={14} aria-hidden /> Ficha para {e.cliente_nome}
        </Link>
      </div>
    </li>
  )
}
