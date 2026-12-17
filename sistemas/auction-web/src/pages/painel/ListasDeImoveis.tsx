/**
 * Painel: listas de imóveis (oportunidades, próximos leilões, quedas de preço).
 */
import type { GetDashboardResponse, PropertyListItem } from '@auction/shared'
import { ArrowRight, CalendarClock, TrendingDown } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Chip, TipoIcone } from '../../components/Chips'
import { Vazio } from '../../components/Estados'
import { FonteMarca } from '../../components/Fontes'
import { dataCurta, diasAte, hora, porcentagem, reais, relativo } from '../../lib/formato'
import { descontoDaFonte, nivelDesconto, nomeProprio, textoDias, urgenciaPraca } from '../../lib/imovel'

// ---------------------------------------------------------------------------
// Listas de imóveis

function LinhaImovel({ item, lado }: { item: PropertyListItem; lado: ReactNode }) {
  return (
    <li>
      <Link to={`/imoveis/${item.id}`} state={{ de: '/' }} className="linha-imovel">
        <TipoIcone categoria={item.categoria} tamanho={32} />
        <span className="linha-imovel__onde">
          <span className="linha-imovel__cidade">
            {nomeProprio(item.cidade) || 'Cidade não informada'}
            {item.bairro && <span className="apagado"> · {nomeProprio(item.bairro)}</span>}
          </span>
          <span className="linha-imovel__fonte">
            <FonteMarca fonte={item.fonte} tamanho={12} />
            {item.modalidade && <span className="apagado"> · {item.modalidade}</span>}
          </span>
        </span>
        <span className="linha-imovel__lado">{lado}</span>
      </Link>
    </li>
  )
}

export function Oportunidades({ itens }: { itens: PropertyListItem[] }) {
  if (!itens.length)
    return (
      <Vazio compacto titulo="Sem oportunidades destacadas">
        Quando a coleta trouxer imóveis com bom desconto e dados completos, eles aparecem aqui.
      </Vazio>
    )
  return (
    <ul className="linhas-imovel">
      {itens.slice(0, 7).map((item) => (
        <LinhaImovel
          key={item.id}
          item={item}
          lado={
            <span className="linha-imovel__pilha">
              {item.preco !== null ? (
                <span className="num linha-imovel__preco">{reais(item.preco)}</span>
              ) : (
                <span className="apagado">sem preço</span>
              )}
              {item.desconto_pct !== null && item.desconto_pct > 0 &&
                (descontoDaFonte(item) ? (
                  <span className="linha-imovel__desconto-fonte">
                    <span className="num linha-imovel__desconto card__desconto-valor--fonte">−{porcentagem(item.desconto_pct, 0)}</span>
                    <span className="linha-imovel__nota">
                      informado pela fonte<span className="sr"> (avaliação não publicada)</span>
                    </span>
                  </span>
                ) : (
                  <span className={`num linha-imovel__desconto card__desconto-valor--n${nivelDesconto(item.desconto_pct)}`}>
                    −{porcentagem(item.desconto_pct, 0)}
                  </span>
                ))}
            </span>
          }
        />
      ))}
    </ul>
  )
}

export function ProximosLeiloes({ itens, agora }: { itens: PropertyListItem[]; agora: Date }) {
  if (!itens.length)
    return (
      <Vazio compacto icone={CalendarClock} titulo="Nenhuma praça marcada">
        Imóveis de venda direta não têm data de leilão.
      </Vazio>
    )
  return (
    <ul className="linhas-imovel">
      {itens.slice(0, 7).map((item) => {
        const dias = diasAte(item.proxima_praca, agora)
        const urg = urgenciaPraca(dias)
        return (
          <LinhaImovel
            key={item.id}
            item={item}
            lado={
              <span className="linha-imovel__pilha">
                <span>
                  <span className="num linha-imovel__preco">{dataCurta(item.proxima_praca)}</span>{' '}
                  <span className="linha-imovel__hora num apagado">{hora(item.proxima_praca)}</span>
                </span>
                {dias !== null && dias >= 0 && (
                  <Chip tom={urg === 'normal' ? 'neutro' : urg} className="linha-imovel__chip">
                    {textoDias(dias)}
                  </Chip>
                )}
              </span>
            }
          />
        )
      })}
    </ul>
  )
}

export function QuedasRecentes({ quedas, agora }: { quedas: GetDashboardResponse['quedas_recentes']; agora: Date }) {
  if (!quedas.length)
    return (
      <Vazio compacto icone={TrendingDown} titulo="Nenhuma queda de preço recente">
        Quando uma coleta registrar preço menor que o anterior, a mudança aparece aqui.
      </Vazio>
    )
  return (
    <ul className="linhas-imovel">
      {quedas.slice(0, 6).map((q) => {
        const pct = q.de > 0 ? ((q.de - q.para) / q.de) * 100 : null
        return (
          <LinhaImovel
            key={`${q.imovel.id}-${q.quando}`}
            item={q.imovel}
            lado={
              <span className="queda">
                <span className="queda__valores num">
                  <s>{reais(q.de)}</s> <ArrowRight size={12} aria-label="para" /> <strong>{reais(q.para)}</strong>
                </span>
                <span className="queda__meta">
                  {pct !== null && <span className="num queda__pct">−{porcentagem(pct)}</span>}
                  <span className="apagado">{relativo(q.quando, agora)}</span>
                </span>
              </span>
            }
          />
        )
      })}
    </ul>
  )
}
