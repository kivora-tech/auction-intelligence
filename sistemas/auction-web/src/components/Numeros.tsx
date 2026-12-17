import { animate, useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { TRACO } from '../lib/formato'
import { nivelDesconto } from '../lib/imovel'
import { cx } from '../lib/uteis'

/**
 * Número que conta do valor anterior até o novo (380 ms, desacelerando) e brilha
 * um instante. Sem valor anterior, só aparece. Com "reduzir movimento", troca direto.
 */
export function NumeroAnimado({
  valor,
  formatar,
  className,
}: {
  valor: number | null | undefined
  formatar: (v: number) => string
  className?: string
}) {
  const reduzir = useReducedMotion()
  const [mostrado, setMostrado] = useState<number | null>(valor ?? null)
  const [brilho, setBrilho] = useState(0)
  const anterior = useRef<number | null>(valor ?? null)

  useEffect(() => {
    const de = anterior.current
    const para = valor ?? null
    anterior.current = para
    if (para === null || de === null || de === para || reduzir) {
      setMostrado(para)
      return
    }
    setBrilho((b) => b + 1)
    const controle = animate(de, para, {
      duration: 0.3,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => setMostrado(v),
    })
    return () => controle.stop()
  }, [valor, reduzir])

  return (
    <span key={brilho} className={cx('num', brilho > 0 && 'brilha', className)}>
      {mostrado === null ? TRACO : formatar(mostrado)}
    </span>
  )
}

/** Barra de progresso (recortes feitos / total). Sem total conhecido, fica indeterminada. */
export function BarraProgresso({
  feitos,
  total,
  rotulo,
  fina = false,
}: {
  feitos: number
  total: number
  rotulo: string
  fina?: boolean
}) {
  const conhecido = total > 0
  const pct = conhecido ? Math.min(100, Math.max(0, (feitos / total) * 100)) : 0
  return (
    <div
      className={cx('progresso', fina && 'progresso--fina', !conhecido && 'progresso--indeterminado')}
      role="progressbar"
      aria-label={rotulo}
      aria-valuemin={0}
      aria-valuemax={conhecido ? total : undefined}
      aria-valuenow={conhecido ? feitos : undefined}
    >
      <span className="progresso__barra" style={conhecido ? { width: `${pct}%` } : undefined} />
    </div>
  )
}

/**
 * Régua do desconto: o lance mínimo como parte da avaliação da fonte
 * (a parte cheia é o que se paga; o resto, o desconto).
 */
export function ReguaDesconto({
  desconto,
  largura = 76,
  daFonte = false,
}: {
  desconto: number | null
  largura?: number
  /** Desconto publicado pela fonte, sem a avaliação: régua neutra (não é conta nossa). */
  daFonte?: boolean
}) {
  if (desconto === null || desconto <= 0) return null
  const paga = Math.max(0, Math.min(100, 100 - desconto))
  return (
    <span className={`regua-desconto ${daFonte ? 'regua-desconto--fonte' : `regua-desconto--n${nivelDesconto(desconto)}`}`} style={{ width: largura }} aria-hidden>
      <span className="regua-desconto__paga" style={{ width: `${paga}%` }} />
    </span>
  )
}
