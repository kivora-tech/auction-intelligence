import { motion } from 'motion/react'
import { useState, type ReactNode } from 'react'
import { numero } from '../../lib/formato'
import { caminhoColuna, useLargura } from '../../lib/grafico'

export interface ColunaEspelhada {
  chave: string
  /** Rótulo do eixo X ("11/12"). */
  rotulo: string
  /** Título da dica ("qui, 11/12"). */
  titulo: ReactNode
  cima: number
  baixo: number
  /** Terceira contagem, na mesma escala, como ponto (quedas de preço). */
  ponto?: number
  /** Marca a coluna como falha (ponto vermelho na base). */
  erro?: boolean
}

export interface SeriesColunas {
  cima: string
  baixo: string
  ponto?: string
}

/**
 * Colunas espelhadas numa base: a de cima em índigo, a de baixo em bronze, na mesma escala.
 * Um ponto verde opcional (mesma unidade, mesma escala). Dica por coluna ao passar o mouse.
 */
export function ColunasEspelhadas({
  dados,
  series,
  altura = 180,
  compacto = false,
  rotuloAcessivel,
}: {
  dados: ColunaEspelhada[]
  series: SeriesColunas
  altura?: number
  compacto?: boolean
  rotuloAcessivel: string
}) {
  const [ref, largura] = useLargura<HTMLDivElement>()
  const [foco, setFoco] = useState<number | null>(null)

  const margemTopo = compacto ? 6 : 14
  const margemBase = compacto ? 8 : 22
  const margemEsq = compacto ? 0 : 30
  const util = altura - margemTopo - margemBase
  const maxCima = Math.max(1, ...dados.map((d) => Math.max(d.cima, d.ponto ?? 0)))
  const maxBaixo = Math.max(0, ...dados.map((d) => d.baixo))
  // Mesma escala para cima e para baixo: a altura de cada lado segue o maior valor do lado.
  const k = util / (maxCima + maxBaixo || 1)
  const base = margemTopo + maxCima * k
  const faixa = (largura - margemEsq) / Math.max(1, dados.length)
  const larguraColuna = Math.max(3, Math.min(24, faixa * 0.62))
  const xDe = (i: number) => margemEsq + i * faixa + (faixa - larguraColuna) / 2
  const passoRotulo = faixa < 34 ? Math.ceil(34 / faixa) : 1
  const atual = foco === null ? null : dados[foco]

  return (
    <div className="grafico" ref={ref}>
      <svg width={largura} height={altura} role="img" aria-label={rotuloAcessivel}>
        {!compacto && (
          <>
            <text className="grafico__eixo grafico__eixo--fim" x={margemEsq - 8} y={margemTopo + 4}>
              {numero(maxCima)}
            </text>
            {/* Marca do meio: dá para ler a altura das colunas sem passar o mouse. */}
            {maxCima >= 4 && (
              <>
                <line
                  className="grafico__grade"
                  x1={margemEsq}
                  x2={largura}
                  y1={base - Math.round(maxCima / 2) * k}
                  y2={base - Math.round(maxCima / 2) * k}
                />
                <text className="grafico__eixo grafico__eixo--fim" x={margemEsq - 8} y={base - Math.round(maxCima / 2) * k + 3.5}>
                  {numero(Math.round(maxCima / 2))}
                </text>
              </>
            )}
            {maxBaixo > 0 && (
              <text className="grafico__eixo grafico__eixo--fim" x={margemEsq - 8} y={altura - margemBase}>
                {numero(maxBaixo)}
              </text>
            )}
            <text className="grafico__eixo grafico__eixo--fim" x={margemEsq - 8} y={base + 3.5}>
              0
            </text>
          </>
        )}
        {dados.map((d, i) => {
          const x = xDe(i)
          return (
            <g key={d.chave} opacity={foco === null || foco === i ? 1 : 0.45} style={{ transition: 'opacity 140ms' }}>
              {d.cima > 0 && (
                <motion.path
                  d={caminhoColuna(x, larguraColuna, base - 1, base - 1 - d.cima * k)}
                  fill="var(--indigo)"
                  initial={{ scaleY: 0 }}
                  animate={{ scaleY: 1 }}
                  transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1], delay: Math.min(i, 10) * 0.02 }}
                  style={{ originY: 1 }}
                />
              )}
              {d.baixo > 0 && (
                <motion.path
                  d={caminhoColuna(x, larguraColuna, base + 1, base + 1 + d.baixo * k)}
                  fill="var(--bronze)"
                  initial={{ scaleY: 0 }}
                  animate={{ scaleY: 1 }}
                  transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1], delay: Math.min(i, 10) * 0.02 }}
                  style={{ originY: 0 }}
                />
              )}
              {d.ponto !== undefined && d.ponto > 0 && (
                <circle
                  cx={x + larguraColuna / 2}
                  cy={base - 1 - d.ponto * k}
                  r={4.5}
                  fill="var(--verde)"
                  stroke="var(--folha)"
                  strokeWidth={2}
                />
              )}
              {d.erro && <circle cx={x + larguraColuna / 2} cy={base + 7} r={3.5} fill="var(--vermelho)" stroke="var(--folha)" strokeWidth={1.5} />}
              {!compacto && (dados.length - 1 - i) % passoRotulo === 0 && (
                <text className="grafico__eixo grafico__eixo--meio" x={x + larguraColuna / 2} y={altura - 6}>
                  {d.rotulo}
                </text>
              )}
              <rect
                className="grafico__alvo"
                x={margemEsq + i * faixa}
                y={0}
                width={faixa}
                height={altura}
                onPointerEnter={() => setFoco(i)}
                onPointerLeave={() => setFoco((f) => (f === i ? null : f))}
              />
            </g>
          )
        })}
        <line className="grafico__base" x1={margemEsq} x2={largura} y1={base} y2={base} />
      </svg>
      {atual && foco !== null && (
        <div
          className="grafico__dica"
          style={{
            left: Math.min(Math.max(xDe(foco) + larguraColuna / 2, 80), largura - 80),
            top: Math.max(margemTopo + 40, base - atual.cima * k),
          }}
        >
          <strong>{atual.titulo}</strong>
          <span className="grafico__dica-linha">
            {series.cima} <span className="num">{numero(atual.cima)}</span>
          </span>
          <span className="grafico__dica-linha">
            {series.baixo} <span className="num">{numero(atual.baixo)}</span>
          </span>
          {series.ponto && atual.ponto !== undefined && (
            <span className="grafico__dica-linha">
              {series.ponto} <span className="num">{numero(atual.ponto)}</span>
            </span>
          )}
          {atual.erro && <span className="grafico__dica-linha">Terminou com erro</span>}
        </div>
      )}
    </div>
  )
}

/** Legenda das colunas espelhadas. */
export function LegendaColunas({ series }: { series: SeriesColunas }) {
  return (
    <div className="legenda">
      <span className="legenda__item">
        <span className="legenda__cor" style={{ background: 'var(--indigo)' }} />
        {series.cima}
      </span>
      <span className="legenda__item">
        <span className="legenda__cor" style={{ background: 'var(--bronze)' }} />
        {series.baixo}
      </span>
      {series.ponto && (
        <span className="legenda__item">
          <span className="legenda__cor legenda__cor--ponto" style={{ background: 'var(--verde)' }} />
          {series.ponto}
        </span>
      )}
    </div>
  )
}
