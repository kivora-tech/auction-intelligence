/**
 * Painel: a faixa de números do topo.
 */
import type { GetDashboardResponse } from '@auction/shared'
import { Gavel, TrendingDown } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { NumeroAnimado } from '../../components/Numeros'
import { linkTriagem } from '../../lib/filtros'
import { numero, porcentagem } from '../../lib/formato'

// ---------------------------------------------------------------------------
// Faixa de números

function Indicador({
  rotulo,
  valor,
  formatar = (v) => numero(Math.round(v)),
  apoio,
  link,
  ancora,
  icone,
}: {
  rotulo: string
  valor: number | null
  formatar?: (v: number) => string
  apoio?: ReactNode
  link?: string
  /** id de uma seção desta página (rola até ela em vez de trocar de página). */
  ancora?: string
  icone?: ReactNode
}) {
  const corpo = (
    <>
      <span className="indicador__rotulo">
        {icone}
        {rotulo}
      </span>
      <NumeroAnimado className="indicador__valor" valor={valor} formatar={formatar} />
      {apoio && <span className="indicador__apoio">{apoio}</span>}
    </>
  )
  if (ancora)
    return (
      <a
        href={`#${ancora}`}
        className="indicador indicador--link"
        onClick={(e) => {
          e.preventDefault()
          const alvo = document.getElementById(ancora)
          alvo?.scrollIntoView({ behavior: 'smooth', block: 'start' })
          alvo?.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true })
        }}
      >
        {corpo}
      </a>
    )
  return link ? (
    <Link to={link} className="indicador indicador--link">
      {corpo}
    </Link>
  ) : (
    <div className="indicador">{corpo}</div>
  )
}

export function Indicadores({ d }: { d: GetDashboardResponse }) {
  const i = d.imoveis
  return (
    <div className="indicadores">
      <Indicador
        rotulo="Imóveis ativos"
        valor={i.ativos}
        apoio={<>anúncios nas fontes</>}
        link="/triagem?mostrar_repetidos=1"
      />
      <Indicador rotulo="Únicos" valor={i.unicos} apoio={<>cada imóvel uma vez</>} link="/triagem" />
      <Indicador
        rotulo="Novos hoje"
        valor={i.novos_hoje}
        apoio={
          <>
            <span className="num">{numero(i.novos_7d)}</span> em 7 dias · <span className="num">{numero(i.saidos_7d)}</span> saíram
          </>
        }
        link={linkTriagem({ ordem: 'recente' })}
      />
      <Indicador
        rotulo="Quedas de preço"
        valor={i.quedas_preco_7d}
        apoio={<>nos últimos 7 dias</>}
        icone={<TrendingDown size={13} aria-hidden />}
        ancora="quedas-recentes"
      />
      <Indicador
        rotulo="Desconto médio"
        valor={i.desconto_medio}
        formatar={(v) => porcentagem(v)}
        apoio={<>sobre a avaliação, ou o informado pela fonte</>}
        link={linkTriagem({ ordem: 'desconto' })}
      />
      <Indicador
        rotulo="Com financiamento"
        valor={i.com_financiamento}
        apoio={<>com prova na fonte</>}
        link={linkTriagem({ financiamento: true })}
      />
      <Indicador
        rotulo="Leilões em 7 dias"
        valor={i.leiloes_7d}
        apoio={<>praças nos próximos 7 dias</>}
        link={linkTriagem({ ordem: 'leilao' })}
        icone={<Gavel size={13} aria-hidden />}
      />
    </div>
  )
}
