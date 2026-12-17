import { motion } from 'motion/react'
import { useState } from 'react'
import { porcentagem, reais } from '../../lib/formato'

export interface Segmento {
  chave: string
  rotulo: string
  valor: number
  cor: string
}

/**
 * Barra empilhada horizontal (2 px de papel entre as partes) com legenda de valores.
 * Partes negativas ou zeradas ficam fora da barra, mas continuam na legenda.
 */
export function BarraEmpilhada({ segmentos, rotuloAcessivel }: { segmentos: Segmento[]; rotuloAcessivel: string }) {
  const [foco, setFoco] = useState<string | null>(null)
  const positivos = segmentos.filter((s) => s.valor > 0)
  const total = positivos.reduce((t, s) => t + s.valor, 0) || 1
  return (
    <div className="empilhada">
      <div className="empilhada__barra" role="img" aria-label={rotuloAcessivel}>
        {positivos.map((s, i) => (
          <motion.span
            key={s.chave}
            className="empilhada__parte"
            style={{ background: s.cor, flexGrow: s.valor, opacity: foco === null || foco === s.chave ? 1 : 0.4 }}
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1], delay: Math.min(i, 6) * 0.03 }}
            title={`${s.rotulo}: ${reais(s.valor)} (${porcentagem((s.valor / total) * 100)})`}
            onPointerEnter={() => setFoco(s.chave)}
            onPointerLeave={() => setFoco(null)}
          />
        ))}
      </div>
      <ul className="empilhada__legenda">
        {segmentos.map((s) => (
          <li
            key={s.chave}
            className="empilhada__item"
            onPointerEnter={() => setFoco(s.chave)}
            onPointerLeave={() => setFoco(null)}
            data-apagado={foco !== null && foco !== s.chave ? 'sim' : undefined}
          >
            <span className="legenda__cor" style={{ background: s.cor }} />
            <span className="empilhada__rotulo">{s.rotulo}</span>
            <span className="empilhada__valor num">{reais(s.valor)}</span>
            <span className="empilhada__parte-pct num">{s.valor > 0 ? porcentagem((s.valor / total) * 100, 0) : ''}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
