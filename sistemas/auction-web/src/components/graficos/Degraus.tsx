import { motion } from 'motion/react'
import { dataCurta, paraData, reaisCompacto } from '../../lib/formato'
import { escala, useLargura } from '../../lib/grafico'

export interface PontoPreco {
  quando: string
  valor: number
}

/** Histórico do preço em degraus (cada mudança registrada numa coleta). */
export function DegrausPreco({ pontos, ate, altura = 92 }: { pontos: PontoPreco[]; ate: string; altura?: number }) {
  const [ref, largura] = useLargura<HTMLDivElement>(320)
  if (pontos.length < 2) return null
  const tempos = pontos.map((p) => paraData(p.quando)?.getTime() ?? 0)
  const fim = Math.max(paraData(ate)?.getTime() ?? 0, tempos[tempos.length - 1] + 1)
  const valores = pontos.map((p) => p.valor)
  const min = Math.min(...valores)
  const max = Math.max(...valores)
  const folga = (max - min) * 0.15 || max * 0.05 || 1
  const margem = { esq: 56, dir: 8, topo: 10, base: 18 }
  const x = escala(tempos[0], fim, margem.esq, largura - margem.dir)
  const y = escala(min - folga, max + folga, altura - margem.base, margem.topo)
  let d = `M${x(tempos[0])},${y(valores[0])}`
  for (let i = 1; i < pontos.length; i++) d += `H${x(tempos[i])}V${y(valores[i])}`
  d += `H${x(fim)}`
  return (
    <div className="grafico" ref={ref}>
      <svg width={largura} height={altura} role="img" aria-label="Histórico do preço em degraus">
        <line className="grafico__grade" x1={margem.esq} x2={largura - margem.dir} y1={y(max)} y2={y(max)} />
        <line className="grafico__grade" x1={margem.esq} x2={largura - margem.dir} y1={y(min)} y2={y(min)} />
        <text className="grafico__eixo grafico__eixo--fim" x={margem.esq - 6} y={y(max) + 3.5}>
          {reaisCompacto(max)}
        </text>
        {min !== max && (
          <text className="grafico__eixo grafico__eixo--fim" x={margem.esq - 6} y={y(min) + 3.5}>
            {reaisCompacto(min)}
          </text>
        )}
        <motion.path
          d={d}
          fill="none"
          stroke="var(--indigo)"
          strokeWidth={2}
          strokeLinejoin="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
        />
        {pontos.map((p, i) => (
          <circle key={i} cx={x(tempos[i])} cy={y(p.valor)} r={4} fill="var(--indigo)" stroke="var(--folha)" strokeWidth={2}>
            <title>{`${dataCurta(p.quando)}: ${reaisCompacto(p.valor)}`}</title>
          </circle>
        ))}
        <text className="grafico__eixo" x={margem.esq} y={altura - 3}>
          {dataCurta(pontos[0].quando)}
        </text>
        <text className="grafico__eixo grafico__eixo--fim" x={largura - margem.dir} y={altura - 3}>
          hoje
        </text>
      </svg>
    </div>
  )
}
