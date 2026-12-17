/**
 * Um imóvel que casa com o cliente: o essencial do card, por que casa, o que falta confirmar
 * e as ações do consultor (ofertar, descartar só para este cliente, ficha para mandar).
 */
import type { Client, ClientMatch } from '@auction/shared'
import { motion } from 'motion/react'
import { Ban, CalendarClock, Gavel, Printer, Send, Sparkles, TrendingDown, TriangleAlert } from 'lucide-react'
import { useId, useState } from 'react'
import { Link } from 'react-router-dom'
import { useEnviar } from '../../api/hooks'
import { rotas } from '../../api/rotas'
import { Chip, ChipOcupacao, ChipsPagamento, ChipsRisco, TipoIcone } from '../../components/Chips'
import { FonteMarca } from '../../components/Fontes'
import { BotaoLeituraCaixa } from '../../components/LeituraCaixa'
import { Suspenso } from '../../components/Suspenso'
import { avisar, avisarErro } from '../../lib/avisos'
import { area, dataHora, porcentagem, reais } from '../../lib/formato'
import { descontoDaFonte, diasParaPraca, ehVendaDireta, nomeProprio, numeroNaFonte, rotuloPreco, textoDias, urgenciaPraca } from '../../lib/imovel'
import { categoria } from '../../lib/rotulos'
import { Criterios } from './Partes'

export function MatchItem({ m, cliente, agora, indice }: { m: ClientMatch; cliente: Client; agora: Date; indice: number }) {
  const enviar = useEnviar()
  const im = m.imovel
  const dias = diasParaPraca(im, agora)
  const urg = urgenciaPraca(dias)
  const nf = numeroNaFonte(im.id_fonte)
  const areaPrincipal = im.area_privativa ?? im.area_total ?? im.area_terreno

  const fatos = m.fatos
  const mover = async (para: 'ofertado' | 'descartado', motivo: string | null = null) => {
    try {
      await enviar.mutateAsync(() => rotas.moveFunnel(cliente.id, { imovel_id: im.id, etapa: para, motivo }))
      avisar({
        tipo: 'ok',
        texto: para === 'ofertado' ? `Ofertado para ${cliente.nome}` : `Não serve para ${cliente.nome}`,
        detalhe: para === 'ofertado' ? 'Saiu das sugestões e entrou no funil dele.' : 'Continua aparecendo para os outros clientes.',
        acao: { rotulo: 'Desfazer', fazer: () => void desfazer() },
      })
    } catch (erro) {
      avisarErro(erro, para === 'ofertado' ? 'A oferta não foi gravada' : 'O descarte não foi gravado')
    }
  }
  const desfazer = async () => {
    try {
      await enviar.mutateAsync(() => rotas.undoFunnel(cliente.id, im.id))
      avisar({ tipo: 'info', texto: 'Desfeito: voltou para as sugestões', detalhe: 'A mudança continua no histórico.' })
    } catch (erro) {
      avisarErro(erro, 'Não deu para desfazer')
    }
  }

  return (
    <motion.li
      className="match"
      layout="position"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0, transition: { duration: 0.3, ease: [0.16, 1, 0.3, 1], delay: Math.min(indice, 8) * 0.025 } }}
    >
      <div className="match__topo">
        <TipoIcone categoria={im.categoria} tamanho={36} />
        <div className="match__onde">
          <Link to={`/imoveis/${im.id}`} state={{ de: `/clientes/${cliente.id}` }} className="match__titulo">
            {categoria(im.categoria)} em {nomeProprio(im.cidade) || 'cidade não informada'}
            {im.bairro && <span className="match__bairro"> · {nomeProprio(im.bairro)}</span>}
          </Link>
          <div className="match__fonte">
            <FonteMarca fonte={im.fonte} />
            <span className="num apagado">nº {nf.numero}</span>
            {m.mudanca === 'novo' && (
              <Chip tom="indigo" icone={Sparkles} titulo="Visto pela primeira vez dentro da janela escolhida">
                Novo
              </Chip>
            )}
            {m.mudanca === 'alterado' && (
              <Chip tom="indigo" icone={TrendingDown} titulo={m.mudanca_texto ?? undefined}>
                {m.mudanca_texto ?? 'Mudou'}
              </Chip>
            )}
          </div>
        </div>
        <div className="match__preco">
          <span className="rotulo">{rotuloPreco(im.modalidade)}</span>
          <span className="match__preco-valor num">{im.preco !== null ? reais(im.preco) : 'não informado'}</span>
          {fatos.desconto_real !== null && im.desconto_pct !== null ? (
            <span className="match__desconto num" title="Desconto sobre a avaliação somando ao preço os débitos que o anúncio diz que ficam com o arrematante">
              −{porcentagem(fatos.desconto_real, 0)} real
              <span className="apagado"> (anúncio: −{porcentagem(im.desconto_pct, 0)})</span>
            </span>
          ) : im.desconto_pct !== null && im.desconto_pct > 0 ? (
            <span className="match__desconto num">
              −{porcentagem(im.desconto_pct, 0)}
              {descontoDaFonte(im) && <span className="apagado"> (informado pela fonte)</span>}
            </span>
          ) : (
            fatos.desconto_a_confirmar && cliente.desconto_min !== null && <span className="match__desconto apagado">desconto a confirmar</span>
          )}
        </div>
      </div>

      <dl className="match__fatos">
        <div>
          <dt>Área</dt>
          <dd className="num">{area(areaPrincipal)}</dd>
        </div>
        <div>
          <dt>Quartos · vagas</dt>
          <dd className="num">
            {im.quartos ?? '?'} · {im.vagas ?? '?'}
          </dd>
        </div>
        {fatos.debitos_arrematante !== null && (
          <div>
            <dt>Débitos do arrematante</dt>
            <dd className="num">
              {reais(fatos.debitos_arrematante)}
              {im.preco !== null && <span className="apagado"> · total {reais(im.preco + fatos.debitos_arrematante)}</span>}
            </dd>
          </div>
        )}
        {fatos.debitos_a_confirmar !== null && (
          <div>
            <dt>Débitos citados</dt>
            <dd>
              <span className="num">{reais(fatos.debitos_a_confirmar)}</span>{' '}
              <Chip tom="alerta" titulo="O anúncio cita o débito sem dizer quem paga: confira no edital. Na ordem por desconto, vai para o fim.">
                quem paga: a confirmar
              </Chip>
            </dd>
          </div>
        )}
        {fatos.valor_alvo !== null && (
          <div>
            <dt>Valor alvo do banco</dt>
            <dd className="num">{reais(fatos.valor_alvo)}</dd>
          </div>
        )}
        <div className="match__praca">
          <dt>
            <Gavel size={12} strokeWidth={2.2} aria-hidden /> Próxima praça
          </dt>
          <dd>
            {im.proxima_praca ? (
              <>
                <span className="num">{dataHora(im.proxima_praca)}</span>
                {dias !== null && dias >= 0 && (
                  <Chip tom={urg === 'normal' ? 'neutro' : urg} icone={CalendarClock}>
                    {textoDias(dias)}
                  </Chip>
                )}
                {im.pagina_caixa?.praca_da_pagina && (
                  <span className="apagado"> · lida na página da Caixa em {dataHora(im.pagina_caixa.quando)}</span>
                )}
              </>
            ) : ehVendaDireta(im.modalidade) ? (
              <span className="apagado">Venda direta: sem praça</span>
            ) : (
              <span className="apagado">Data não informada</span>
            )}
          </dd>
        </div>
      </dl>

      {im.pagina_caixa?.erro && (
        <p className="match__aviso" role="note">
          <TriangleAlert size={14} aria-hidden />
          <span>
            <strong>Pode ter saído do site da Caixa.</strong> A leitura de {dataHora(im.pagina_caixa.quando)} não trouxe dados:{' '}
            {im.pagina_caixa.erro.replace(/^A página do imóvel na Caixa /, 'a página ').replace(/\.$/, '')}. Confira o anúncio antes de ofertar.
          </span>
        </p>
      )}

      <div className="match__chips">
        <ChipOcupacao estado={im.situacao_ocupacao ?? 'nao_informado'} />
        <ChipsPagamento item={im} />
        <ChipsRisco riscos={im.riscos ?? []} max={3} />
      </div>

      <Criterios criterios={m.criterios} />

      <div className="match__acoes">
        <button type="button" className="botao botao--secundario botao--pequeno" onClick={() => void mover('ofertado')} disabled={enviar.isPending}>
          <Send size={14} aria-hidden /> Ofertar para {cliente.nome}
        </button>
        <Link className="botao botao--texto botao--pequeno" to={`/imprimir/imoveis/${im.id}?cliente=${cliente.id}`}>
          <Printer size={14} aria-hidden /> Ficha para {cliente.nome}
        </Link>
        {im.fonte === 'caixa' && <BotaoLeituraCaixa imovelId={im.id} />}
        <NaoServe nome={cliente.nome} ocupado={enviar.isPending} aoConfirmar={(motivo) => void mover('descartado', motivo)} />
      </div>
    </motion.li>
  )
}

const MOTIVOS_RAPIDOS = ['Bairro', 'Preço', 'Tamanho', 'Ocupado', 'Débitos', 'Cliente não gostou']

/** "Não serve": some das sugestões deste cliente, com o motivo (opcional) no histórico. */
function NaoServe({ nome, ocupado, aoConfirmar }: { nome: string; ocupado: boolean; aoConfirmar: (motivo: string | null) => void }) {
  const id = useId()
  const [motivo, setMotivo] = useState('')
  return (
    <Suspenso
      estilo="texto"
      className="match__descartar"
      rotulo={`Não serve para ${nome}`}
      icone={<Ban size={14} aria-hidden />}
      largura={300}
      alinhar="fim"
      rotuloPainel={`Por que não serve para ${nome}`}
    >
      {(fechar) => (
        <form
          className="mover-etapa"
          onSubmit={(e) => {
            e.preventDefault()
            aoConfirmar(motivo.trim() || null)
            setMotivo('')
            fechar()
          }}
        >
          <div className="campo">
            <label className="campo__rotulo" htmlFor={`${id}-motivo`}>
              Por que não serve (opcional)
            </label>
            <input id={`${id}-motivo`} className="entrada" maxLength={200} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
            <div className="motivos-rapidos" role="group" aria-label="Motivos comuns">
              {MOTIVOS_RAPIDOS.map((m) => (
                <button key={m} type="button" className="pilula pilula--pequena" aria-pressed={motivo === m} onClick={() => setMotivo(m)}>
                  {m}
                </button>
              ))}
            </div>
            <span className="campo__ajuda">Some só das sugestões de {nome}; os outros clientes continuam vendo. O motivo fica no histórico.</span>
          </div>
          <div className="suspenso__rodape">
            <button type="button" className="botao botao--texto botao--pequeno" onClick={fechar}>
              Cancelar
            </button>
            <button type="submit" className="botao botao--secundario botao--pequeno" disabled={ocupado}>
              Tirar das sugestões
            </button>
          </div>
        </form>
      )}
    </Suspenso>
  )
}
