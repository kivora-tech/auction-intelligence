import type { SimulationTimelinePoint } from '@auction/shared'
import { motion } from 'motion/react'
import { useId, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { porcentagem, reais, reaisCompacto } from '../../lib/formato'
import { escala, marcasEixo, useLargura } from '../../lib/grafico'

/**
 * "Retorno no tempo": lucro se a venda acontecer no mês X. Linha índigo de 2 px; acima do zero
 * um véu verde (lucro), abaixo um véu vermelho (prejuízo). Linha tracejada no prazo escolhido.
 */
export function CurvaRetorno({
  pontos,
  prazo,
  altura = 240,
}: {
  pontos: SimulationTimelinePoint[]
  prazo: number | null
  altura?: number
}) {
  const [ref, largura] = useLargura<HTMLDivElement>()
  const [foco, setFoco] = useState<number | null>(null)
  const id = useId().replace(/:/g, '')
  if (pontos.length < 2) return null

  const margem = { topo: 16, base: 26, esq: 64, dir: 12 }
  const meses = pontos.map((p) => p.mes)
  const lucros = pontos.map((p) => p.lucro)
  // Folga acima (e abaixo, se houver prejuízo): a linha nunca encosta na borda.
  const folga = (Math.max(0, ...lucros) - Math.min(0, ...lucros)) * 0.2 || 1
  const min = Math.min(0, ...lucros) - (Math.min(...lucros) < 0 ? folga : 0)
  const max = Math.max(0, ...lucros) + (Math.max(...lucros) > 0 ? folga : 0)
  const marcas = marcasEixo(min, max, 4)
  const yMin = Math.min(min, marcas[0])
  const yMax = Math.max(max, marcas[marcas.length - 1])
  const x = escala(meses[0], meses[meses.length - 1], margem.esq, largura - margem.dir)
  const y = escala(yMin, yMax, altura - margem.base, margem.topo)
  const zero = y(0)

  const linha = pontos.map((p, i) => `${i ? 'L' : 'M'}${x(p.mes).toFixed(1)},${y(p.lucro).toFixed(1)}`).join('')
  const area = `${linha}L${x(meses[meses.length - 1])},${zero}L${x(meses[0])},${zero}Z`
  const passoX = Math.max(1, Math.ceil(pontos.length / Math.max(2, Math.floor((largura - margem.esq) / 48))))
  const pontoPrazo = prazo !== null ? pontos.find((p) => p.mes === prazo) : undefined
  const atual = foco === null ? null : pontos[foco]

  const aoMover = (e: PointerEvent<SVGRectElement>) => {
    const caixa = e.currentTarget.getBoundingClientRect()
    const px = e.clientX - caixa.left + margem.esq
    let melhor = 0
    let dist = Infinity
    pontos.forEach((p, i) => {
      const d = Math.abs(x(p.mes) - px)
      if (d < dist) {
        dist = d
        melhor = i
      }
    })
    setFoco(melhor)
  }

  // Teclado: setas percorrem os meses; Home/End vão às pontas. O foco começa no prazo escolhido.
  const inicio = () => Math.max(0, pontoPrazo ? pontos.indexOf(pontoPrazo) : 0)
  const aoTeclar = (e: KeyboardEvent<HTMLDivElement>) => {
    const atualI = foco ?? inicio()
    let novo: number | null = null
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') novo = Math.min(pontos.length - 1, atualI + 1)
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') novo = Math.max(0, atualI - 1)
    else if (e.key === 'Home') novo = 0
    else if (e.key === 'End') novo = pontos.length - 1
    else if (e.key === 'Escape') {
      setFoco(null)
      return
    }
    if (novo === null) return
    e.preventDefault()
    setFoco(novo)
  }

  return (
    <div
      className="grafico grafico--navegavel"
      ref={ref}
      tabIndex={0}
      role="group"
      aria-label="Lucro conforme o mês da venda. Use as setas para percorrer os meses."
      onKeyDown={aoTeclar}
      onFocus={(e) => {
        if (e.target === e.currentTarget && foco === null) setFoco(inicio())
      }}
      onBlur={() => setFoco(null)}
    >
      <span className="so-leitor" aria-live="polite">
        {atual
          ? `Vendendo no mês ${atual.mes}: lucro ${reais(atual.lucro)}, retorno ${porcentagem(atual.roi_pct)}, TIR ao ano ${porcentagem(atual.tir_aa_pct)}.`
          : ''}
      </span>
      <svg
        width={largura}
        height={altura}
        role="img"
        aria-label={`Lucro conforme o mês da venda, de ${meses[0]} a ${meses[meses.length - 1]} meses`}
      >
        <defs>
          <clipPath id={`acima-${id}`}>
            <rect x={0} y={0} width={largura} height={Math.max(0, zero)} />
          </clipPath>
          <clipPath id={`abaixo-${id}`}>
            <rect x={0} y={zero} width={largura} height={Math.max(0, altura - zero)} />
          </clipPath>
        </defs>
        {marcas.map((m) => (
          <g key={m}>
            <line className={m === 0 ? 'grafico__base' : 'grafico__grade'} x1={margem.esq} x2={largura - margem.dir} y1={y(m)} y2={y(m)} />
            <text className="grafico__eixo grafico__eixo--fim" x={margem.esq - 8} y={y(m) + 3.5}>
              {reaisCompacto(m)}
            </text>
          </g>
        ))}
        {pontos.map((p, i) =>
          i % passoX === 0 || i === pontos.length - 1 ? (
            <text key={p.mes} className="grafico__eixo grafico__eixo--meio" x={x(p.mes)} y={altura - 8}>
              {p.mes}
            </text>
          ) : null,
        )}
        <path d={area} fill="var(--verde)" opacity={0.12} clipPath={`url(#acima-${id})`} />
        <path d={area} fill="var(--vermelho)" opacity={0.12} clipPath={`url(#abaixo-${id})`} />
        <motion.path
          d={linha}
          fill="none"
          stroke="var(--indigo)"
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
        />
        {pontoPrazo && (
          <g>
            <line className="grafico__referencia" x1={x(pontoPrazo.mes)} x2={x(pontoPrazo.mes)} y1={margem.topo} y2={altura - margem.base} />
            <text className="grafico__eixo" x={Math.min(x(pontoPrazo.mes) + 6, largura - 110)} y={margem.topo + 8}>
              seu prazo · {pontoPrazo.mes} meses
            </text>
            <circle cx={x(pontoPrazo.mes)} cy={y(pontoPrazo.lucro)} r={5} fill="var(--indigo)" stroke="var(--folha)" strokeWidth={2} />
          </g>
        )}
        {atual && (
          <g>
            <line className="grafico__mira" x1={x(atual.mes)} x2={x(atual.mes)} y1={margem.topo} y2={altura - margem.base} />
            <circle cx={x(atual.mes)} cy={y(atual.lucro)} r={4.5} fill="var(--indigo)" stroke="var(--folha)" strokeWidth={2} />
          </g>
        )}
        <rect
          className="grafico__alvo"
          x={margem.esq}
          y={0}
          width={Math.max(0, largura - margem.esq - margem.dir)}
          height={altura}
          onPointerMove={aoMover}
          onPointerDown={aoMover}
          onPointerLeave={(e) => {
            // No toque o balão fica até o próximo toque; no mouse some ao sair.
            if (e.pointerType !== 'touch') setFoco(null)
          }}
        />
      </svg>
      {atual && (
        <div
          aria-hidden
          className="grafico__dica"
          style={{ left: Math.min(Math.max(x(atual.mes), 90), largura - 90), top: Math.max(70, y(Math.max(atual.lucro, 0))) }}
        >
          <strong>Vendendo no mês {atual.mes}</strong>
          <span className="grafico__dica-linha">
            Lucro <span className="num">{reais(atual.lucro)}</span>
          </span>
          <span className="grafico__dica-linha">
            Retorno <span className="num">{porcentagem(atual.roi_pct)}</span>
          </span>
          <span className="grafico__dica-linha">
            TIR ao ano <span className="num">{porcentagem(atual.tir_aa_pct)}</span>
          </span>
        </div>
      )}
    </div>
  )
}
