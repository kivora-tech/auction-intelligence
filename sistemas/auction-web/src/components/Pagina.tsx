import { motion } from 'motion/react'
import type { LucideIcon } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'
import { cx } from '../lib/uteis'

/** Título editorial da página (Newsreader), com linha de apoio e ações à direita. */
export function CabecalhoPagina({
  titulo,
  sobre,
  apoio,
  acoes,
  tituloDocumento,
}: {
  titulo: ReactNode
  /** Rótulo pequeno acima do título ("Coletas"). */
  sobre?: ReactNode
  apoio?: ReactNode
  acoes?: ReactNode
  /** Título da aba do navegador. */
  tituloDocumento?: string
}) {
  useEffect(() => {
    const texto = tituloDocumento ?? (typeof titulo === 'string' ? titulo : null)
    document.title = texto ? `${texto} · Auction Intelligence` : 'Auction Intelligence'
  }, [titulo, tituloDocumento])
  return (
    <motion.header
      className="cabecalho"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
    >
      <div className="cabecalho__texto">
        {sobre && <div className="cabecalho__sobre">{sobre}</div>}
        <h1 className="cabecalho__titulo">{titulo}</h1>
        {apoio && <div className="cabecalho__apoio">{apoio}</div>}
      </div>
      {acoes && <div className="cabecalho__acoes">{acoes}</div>}
    </motion.header>
  )
}

/** Folha (painel) com título de bloco e ações. */
export function Secao({
  titulo,
  icone: Icone,
  acoes,
  children,
  className,
  apoio,
  id,
  atraso = 0,
}: {
  titulo?: ReactNode
  icone?: LucideIcon
  acoes?: ReactNode
  children: ReactNode
  className?: string
  apoio?: ReactNode
  id?: string
  /** Posição na cascata de entrada (0, 1, 2…): 35 ms entre um bloco e outro. */
  atraso?: number
}) {
  return (
    <motion.section
      id={id}
      className={cx('folha', className)}
      aria-labelledby={id && titulo ? `${id}-titulo` : undefined}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1], delay: Math.min(atraso, 8) * 0.025 }}
    >
      {(titulo || acoes) && (
        <div className="folha__topo">
          <div className="folha__titulos">
            {titulo && (
              <h2 className="folha__titulo" id={id ? `${id}-titulo` : undefined} tabIndex={id ? -1 : undefined}>
                {Icone && <Icone size={15} strokeWidth={1.9} aria-hidden className="folha__icone" />}
                {titulo}
              </h2>
            )}
            {apoio && <div className="folha__apoio">{apoio}</div>}
          </div>
          {acoes && <div className="folha__acoes">{acoes}</div>}
        </div>
      )}
      {children}
    </motion.section>
  )
}

/** Rótulo + valor em lista de fatos (dl). */
export function Fato({ rotulo, children, mono = false }: { rotulo: ReactNode; children: ReactNode; mono?: boolean }) {
  return (
    <div className="fato">
      <dt>{rotulo}</dt>
      <dd className={mono ? 'num' : undefined}>{children}</dd>
    </div>
  )
}
