/**
 * Funil de todos os clientes: quanto honorário está em jogo em cada etapa, o que já foi
 * arrematado e as praças desta semana. Cada mudança de etapa é uma linha nova.
 */
import type { FunnelStage } from '@auction/shared'
import { CalendarClock, HandCoins, Users } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { chaves, useConsulta } from '../api/hooks'
import { planilhas, rotas } from '../api/rotas'
import { BotaoPlanilha } from '../components/BotaoPlanilha'
import { EsqueletoBloco, ErroCarga, Vazio } from '../components/Estados'
import { CabecalhoPagina, Secao } from '../components/Pagina'
import { numero, plural, porcentagem, reais } from '../lib/formato'
import { ETAPAS_FUNIL } from '../lib/rotulos'
import { cx, useAgora } from '../lib/uteis'
import { LinhaFunil } from './clientes/Partes'

export function Funil() {
  const agora = useAgora(60_000)
  const funil = useConsulta(chaves.funil, () => rotas.getFunnel())
  const [etapaVista, setEtapaVista] = useState<FunnelStage | 'todas'>('todas')
  const f = funil.data
  const itens = f ? (etapaVista === 'todas' ? f.itens : f.itens.filter((e) => e.etapa === etapaVista)) : []

  return (
    <div className="pagina">
      <CabecalhoPagina
        titulo="Funil"
        apoio={
          f ? (
            <>
              Honorário de {porcentagem(f.honorario_pct_padrao, f.honorario_pct_padrao % 1 ? 1 : 0)} sobre o lance ou a arrematação
              informados; sem valor informado, estimado pelo preço da fonte. <Link to="/ajustes">Mudar o padrão</Link>
            </>
          ) : (
            'Imóveis ofertados a cada cliente, etapa por etapa.'
          )
        }
        acoes={
          <BotaoPlanilha baixar={planilhas.funil} />
        }
      />

      {funil.isError && !f ? (
        <ErroCarga erro={funil.error} oque="o funil" tentar={() => void funil.refetch()} />
      ) : !f ? (
        <>
          <EsqueletoBloco altura={96} />
          <EsqueletoBloco altura={120} quantos={3} />
        </>
      ) : f.itens.length === 0 ? (
        <Vazio
          icone={HandCoins}
          titulo="Nada ofertado ainda"
          acao={
            <Link to="/clientes" className="botao botao--secundario">
              <Users size={15} aria-hidden /> Abrir os clientes
            </Link>
          }
        >
          Na página de cada cliente, “Ofertar” põe o imóvel no funil dele. A partir daí cada etapa (interessado, visita, lance,
          arrematado ou perdido) fica registrada, com o honorário em jogo.
        </Vazio>
      ) : (
        <>
          <section className="faixa-numeros" aria-label="Honorário no funil">
            <div className="faixa-numeros__item faixa-numeros__item--destaque">
              <span className="rotulo">
                <HandCoins size={13} aria-hidden /> Em jogo agora
              </span>
              <span className="faixa-numeros__valor num">{reais(f.em_jogo.honorario)}</span>
              <span className="faixa-numeros__nota">
                {plural(f.em_jogo.n, 'imóvel', 'imóveis')} de ofertado a lance
                {f.em_jogo.ofertas > f.em_jogo.n && ` (${numero(f.em_jogo.ofertas)} ofertas)`}
                {f.em_jogo.estimados > 0 && ` · ${f.em_jogo.estimados} pelo preço da fonte`}
              </span>
              <span className="faixa-numeros__nota">
                Cada imóvel conta uma vez, pelo maior honorário: o mesmo imóvel ofertado a dois clientes só pode ser comprado por um.
              </span>
            </div>
            <div className="faixa-numeros__item">
              <span className="rotulo">Arrematado</span>
              <span className="faixa-numeros__valor num">{reais(f.arrematado.honorario)}</span>
              <span className="faixa-numeros__nota">{plural(f.arrematado.n, 'imóvel', 'imóveis')}</span>
            </div>
            <div className="faixa-numeros__item">
              <span className="rotulo">
                <CalendarClock size={13} aria-hidden /> Praças em 7 dias
              </span>
              <span className="faixa-numeros__valor num">{numero(f.pracas_7d.length)}</span>
              <span className="faixa-numeros__nota">de imóveis em negociação</span>
            </div>
          </section>

          <div className="etapas" role="group" aria-label="Filtrar por etapa">
            <button type="button" className={cx('etapa-total', etapaVista === 'todas' && 'etapa-total--ativa')} aria-pressed={etapaVista === 'todas'} onClick={() => setEtapaVista('todas')}>
              <span className="etapa-total__nome">Todas</span>
              <span className="etapa-total__n num">{numero(f.itens.length)}</span>
            </button>
            {ETAPAS_FUNIL.map((e) => {
              const t = f.etapas.find((x) => x.etapa === e.id)
              return (
                <button
                  key={e.id}
                  type="button"
                  className={cx('etapa-total', etapaVista === e.id && 'etapa-total--ativa')}
                  aria-pressed={etapaVista === e.id}
                  onClick={() => setEtapaVista(e.id)}
                  disabled={!t?.n}
                >
                  <span className="etapa-total__nome">{e.rotulo}</span>
                  <span className="etapa-total__n num">{numero(t?.n ?? 0)}</span>
                  <span className="etapa-total__valor num">{t && t.n > 0 ? reais(t.honorario) : '—'}</span>
                </button>
              )
            })}
          </div>

          {f.pracas_7d.length > 0 && etapaVista === 'todas' && (
            <Secao titulo="Praças nos próximos 7 dias" icone={CalendarClock} id="pracas-semana" atraso={1} apoio="Imóveis em negociação com leilão marcado: confirme com o cliente antes da data.">
              <ul className="funil-lista">
                {f.pracas_7d.map((e) => (
                  <LinhaFunil key={`${e.cliente_id}-${e.imovel.id}`} e={e} agora={agora} mostrarCliente />
                ))}
              </ul>
            </Secao>
          )}

          <Secao titulo={etapaVista === 'todas' ? 'Todos os imóveis no funil' : `Na etapa ${ETAPAS_FUNIL.find((x) => x.id === etapaVista)?.rotulo.toLowerCase()}`} id="funil-todos" atraso={2}>
            {itens.length === 0 ? (
              <Vazio compacto titulo="Nenhum imóvel nesta etapa" />
            ) : (
              <ul className="funil-lista">
                {itens.map((e) => (
                  <LinhaFunil key={`${e.cliente_id}-${e.imovel.id}`} e={e} agora={agora} mostrarCliente />
                ))}
              </ul>
            )}
          </Secao>
        </>
      )}
    </div>
  )
}
