/**
 * Pílulas rápidas de pagamento (financiamento, FGTS, parcelado), ao lado da busca da triagem.
 */
import type { GetPropertyOptionsResponse } from '@auction/shared'
import { temFiltroPagamento, type FiltrosTriagem } from '../../lib/filtros'
import { numero } from '../../lib/formato'
import { cx } from '../../lib/uteis'
import type { Mudar } from './listas'

/** Pílulas rápidas de pagamento, ao lado da busca. */
export function PilulasPagamento({
  filtros,
  opcoes,
  mudar,
  className,
}: {
  filtros: FiltrosTriagem
  opcoes: GetPropertyOptionsResponse | undefined
  mudar: Mudar
  className?: string
}) {
  const itens = [
    { chave: 'financiamento' as const, rotulo: 'Financiamento' },
    { chave: 'fgts' as const, rotulo: 'FGTS' },
    { chave: 'parcelamento' as const, rotulo: 'Parcelado' },
  ]
  return (
    <div className={cx('pagamento-rapido', className)} role="group" aria-label="Aceita como pagamento (dito na fonte)">
      <span className="pagamento-rapido__rotulo">Aceita</span>
      {itens.map((i) => {
        const n = opcoes?.pagamento?.[i.chave]?.permitido
        return (
          <button key={i.chave} type="button" className="pilula" aria-pressed={filtros[i.chave]} onClick={() => mudar({ [i.chave]: !filtros[i.chave] })}>
            {i.rotulo}
            {n !== undefined && <span className="pilula__qtd num">{numero(n)}</span>}
          </button>
        )
      })}
      {temFiltroPagamento(filtros) && (
        <button
          type="button"
          className="pilula pilula--confirmar"
          aria-pressed={filtros.pagamento_a_confirmar}
          title="Inclui também os imóveis em que a fonte não diz nada sobre essa forma de pagamento (como a maior parte da Caixa). Quem a fonte diz que não aceita, ou que é só à vista, continua fora."
          onClick={() => mudar({ pagamento_a_confirmar: !filtros.pagamento_a_confirmar })}
        >
          {filtros.pagamento_a_confirmar ? 'Com os “a confirmar”' : '+ a confirmar'}
          {!filtros.pagamento_a_confirmar && opcoes && opcoes.pagamento_a_confirmar > 0 && (
            <span className="pilula__qtd num">{numero(opcoes.pagamento_a_confirmar)}</span>
          )}
        </button>
      )}
    </div>
  )
}
