/** Contas dos gráficos em SVG (sem biblioteca): largura medida, escalas, marcas arredondadas. */
import { useLayoutEffect, useRef, useState } from 'react'

/** Mede a largura do elemento (o SVG é desenhado no tamanho real: texto nítido em qualquer tela). */
export function useLargura<T extends HTMLElement>(inicial = 600) {
  const ref = useRef<T>(null)
  const [largura, setLargura] = useState(inicial)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const medir = () => setLargura(Math.max(120, Math.round(el.getBoundingClientRect().width)))
    medir()
    const obs = new ResizeObserver(medir)
    obs.observe(el)
    return () => obs.disconnect()
  }, [])
  return [ref, largura] as const
}

/** Escala linear [d0, d1] -> [r0, r1]. */
export function escala(d0: number, d1: number, r0: number, r1: number) {
  const span = d1 - d0 || 1
  return (v: number) => r0 + ((v - d0) / span) * (r1 - r0)
}

/** Marcas "redondas" para o eixo (0, 50, 100…), no máximo `quantas`. */
export function marcasEixo(min: number, max: number, quantas = 4): number[] {
  if (max === min) return [min]
  const bruto = (max - min) / quantas
  const potencia = 10 ** Math.floor(Math.log10(Math.abs(bruto)))
  const passo = [1, 2, 2.5, 5, 10].map((m) => m * potencia).find((p) => p >= bruto) ?? bruto
  const ini = Math.ceil(min / passo) * passo
  const saida: number[] = []
  for (let v = ini; v <= max + passo * 1e-9; v += passo) saida.push(Math.round(v * 1e6) / 1e6)
  return saida
}

/** Teto "redondo" para o máximo de uma escala que começa em zero. */
export function tetoRedondo(v: number): number {
  if (v <= 0) return 1
  const m = marcasEixo(0, v, 4)
  const ultimo = m[m.length - 1]
  return ultimo >= v ? ultimo : ultimo + (m[1] - m[0] || ultimo)
}

/**
 * Coluna com ponta arredondada (4 px) e base reta. `y0` é a base; `y1` a ponta
 * (acima da base para cima, abaixo para baixo).
 */
export function caminhoColuna(x: number, largura: number, y0: number, y1: number, raio = 4): string {
  const altura = Math.abs(y1 - y0)
  if (altura < 0.5) return ''
  const r = Math.min(raio, largura / 2, altura)
  if (y1 < y0) {
    return `M${x},${y0}V${y1 + r}Q${x},${y1} ${x + r},${y1}H${x + largura - r}Q${x + largura},${y1} ${x + largura},${y1 + r}V${y0}Z`
  }
  return `M${x},${y0}V${y1 - r}Q${x},${y1} ${x + r},${y1}H${x + largura - r}Q${x + largura},${y1} ${x + largura},${y1 - r}V${y0}Z`
}
