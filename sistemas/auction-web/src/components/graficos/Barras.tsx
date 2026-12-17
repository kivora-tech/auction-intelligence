import { motion } from 'motion/react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

export interface ItemBarra {
  chave: string
  rotulo: ReactNode
  valor: number
  /** Texto do valor na ponta (um número só). */
  texto: string
  /** Parte destacada dentro da barra (ex.: novos dos últimos 7 dias), mesma escala. */
  destaque?: number
  link?: string
  titulo?: string
}

/** Barras horizontais com rótulo, valor na ponta e (opcional) link para a triagem filtrada. */
export function BarrasHorizontais({ itens, maximo }: { itens: ItemBarra[]; maximo?: number }) {
  const max = Math.max(1, maximo ?? Math.max(...itens.map((i) => i.valor), 0))
  return (
    <ul className="barras-h">
      {itens.map((item, i) => {
        const conteudo = (
          <>
            <span className="barras-h__rotulo">{item.rotulo}</span>
            <span className="barras-h__trilho" aria-hidden>
              <motion.span
                className="barras-h__barra barras-h__barra--secundaria"
                style={{ width: `${(item.valor / max) * 100}%`, originX: 0 }}
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1], delay: Math.min(i, 6) * 0.03 }}
              />
              <motion.span
                className="barras-h__barra"
                style={{ width: `${((item.destaque ?? item.valor) / max) * 100}%`, originX: 0 }}
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1], delay: Math.min(i, 6) * 0.03 + 0.05 }}
              />
            </span>
            <span className="barras-h__valor num">{item.texto}</span>
          </>
        )
        return (
          <li key={item.chave}>
            {item.link ? (
              <Link className="barras-h__item" to={item.link} title={item.titulo}>
                {conteudo}
              </Link>
            ) : (
              <div className="barras-h__item" title={item.titulo}>
                {conteudo}
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

export interface ColunaHistograma {
  chave: string
  rotulo: string
  valor: number
  link?: string
  titulo: string
}

/** Histograma em colunas (faixas de desconto). Cada coluna leva à triagem daquela faixa. */
export function Histograma({ colunas, altura = 150 }: { colunas: ColunaHistograma[]; altura?: number }) {
  const max = Math.max(1, ...colunas.map((c) => c.valor))
  return (
    <div className="histograma" style={{ height: altura }}>
      {colunas.map((c, i) => {
        const pct = (c.valor / max) * 100
        const corpo = (
          <>
            <span className="histograma__valor num">{c.valor > 0 ? c.valor.toLocaleString('pt-BR') : ''}</span>
            <span className="histograma__trilho">
              <motion.span
                className="histograma__barra"
                style={{ height: `${Math.max(c.valor > 0 ? 2 : 0, pct)}%`, originY: 1 }}
                initial={{ scaleY: 0 }}
                animate={{ scaleY: 1 }}
                transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1], delay: Math.min(i, 6) * 0.03 }}
              />
            </span>
            <span className="histograma__rotulo num">{c.rotulo}</span>
          </>
        )
        return c.link ? (
          <Link key={c.chave} to={c.link} className="histograma__coluna" title={c.titulo} aria-label={c.titulo}>
            {corpo}
          </Link>
        ) : (
          <div key={c.chave} className="histograma__coluna" title={c.titulo}>
            {corpo}
          </div>
        )
      })}
    </div>
  )
}
