import { ChevronLeft, ChevronRight } from 'lucide-react'
import { numero } from '../lib/formato'

/** 1 … 4 5 [6] 7 8 … 20: primeira, última e duas de cada lado da atual. */
function paginasVisiveis(atual: number, total: number): (number | '…')[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1)
  const conjunto = new Set([1, total, atual - 2, atual - 1, atual, atual + 1, atual + 2].filter((p) => p >= 1 && p <= total))
  const ordenadas = [...conjunto].sort((a, b) => a - b)
  const saida: (number | '…')[] = []
  ordenadas.forEach((p, i) => {
    if (i > 0 && p - ordenadas[i - 1] > 1) {
      // Uma página só no buraco: mostra o número em vez de "…".
      if (p - ordenadas[i - 1] === 2) saida.push(p - 1)
      else saida.push('…')
    }
    saida.push(p)
  })
  return saida
}

export function Paginacao({ atual, total, irPara }: { atual: number; total: number; irPara: (pagina: number) => void }) {
  if (total <= 1) return null
  return (
    <nav className="paginacao" aria-label="Páginas">
      <button
        type="button"
        className="paginacao__seta"
        onClick={() => irPara(atual - 1)}
        disabled={atual <= 1}
        aria-label="Página anterior"
      >
        <ChevronLeft size={16} aria-hidden />
        <span className="paginacao__texto" aria-hidden>
          Anterior
        </span>
      </button>
      {paginasVisiveis(atual, total).map((p, i) =>
        p === '…' ? (
          <span key={`r${i}`} className="paginacao__reticencias" aria-hidden>
            …
          </span>
        ) : (
          <button
            key={p}
            type="button"
            className="paginacao__num num"
            aria-current={p === atual ? 'page' : undefined}
            aria-label={`Página ${p}`}
            onClick={() => irPara(p)}
          >
            {numero(p)}
          </button>
        ),
      )}
      {/* No celular os números dão lugar a "página 3 de 138". */}
      <span className="paginacao__onde">
        página <span className="num">{numero(atual)}</span> de <span className="num">{numero(total)}</span>
      </span>
      <button
        type="button"
        className="paginacao__seta"
        onClick={() => irPara(atual + 1)}
        disabled={atual >= total}
        aria-label="Próxima página"
      >
        <span className="paginacao__texto" aria-hidden>
          Próxima
        </span>
        <ChevronRight size={16} aria-hidden />
      </button>
    </nav>
  )
}
