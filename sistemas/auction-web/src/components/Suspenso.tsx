import { AnimatePresence, motion } from 'motion/react'
import { ChevronDown } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { cx, useArmadilhaFoco } from '../lib/uteis'

type Lado = 'inicio' | 'fim'

/** Folga mínima entre o painel e a borda da tela. */
const MARGEM = 8

/**
 * Onde o painel abre sem sair da tela: o lado pedido; se não couber, o outro; se nenhum
 * couber, encostado na margem esquerda (desvio em px a partir da borda da pílula).
 */
function posicionar(caixa: HTMLElement | null, pedido: Lado, largura: number): { lado: Lado; desvio: number } {
  if (!caixa) return { lado: pedido, desvio: 0 }
  const r = caixa.getBoundingClientRect()
  const tela = document.documentElement.clientWidth
  const w = Math.min(largura, tela - 32)
  const cabe = { inicio: r.left + w <= tela - MARGEM, fim: r.right - w >= MARGEM }
  if (cabe[pedido]) return { lado: pedido, desvio: 0 }
  const outro: Lado = pedido === 'inicio' ? 'fim' : 'inicio'
  if (cabe[outro]) return { lado: outro, desvio: 0 }
  return { lado: 'inicio', desvio: MARGEM - r.left }
}

/**
 * Pílula com painel suspenso (filtros da triagem, "Executar agora" das coletas).
 * Fecha com Esc, clique fora ou `fechar()`; o foco volta para a pílula.
 * O painel abre para o lado que cabe na tela (perto da borda direita, abre para a esquerda).
 */
export function Suspenso({
  rotulo,
  resumo,
  ativo = false,
  children,
  alinhar = 'inicio',
  largura = 300,
  estilo = 'pilula',
  icone,
  desabilitado = false,
  rotuloPainel,
  className,
}: {
  rotulo: ReactNode
  /** Texto curto do que está escolhido ("2 fontes"). */
  resumo?: ReactNode
  ativo?: boolean
  children: (fechar: () => void) => ReactNode
  alinhar?: 'inicio' | 'fim'
  largura?: number
  estilo?: 'pilula' | 'botao' | 'texto'
  icone?: ReactNode
  desabilitado?: boolean
  rotuloPainel?: string
  className?: string
}) {
  const [aberto, setAberto] = useState(false)
  const [posicao, setPosicao] = useState<{ lado: Lado; desvio: number }>({ lado: alinhar, desvio: 0 })
  const caixa = useRef<HTMLDivElement>(null)
  const painel = useRef<HTMLDivElement>(null)
  const id = useId()
  useArmadilhaFoco(painel, aberto)

  const fechar = (devolverFoco = true) => {
    setAberto(false)
    if (devolverFoco) document.getElementById(`${id}-botao`)?.focus()
  }

  useEffect(() => {
    if (!aberto) return
    const fora = (e: PointerEvent) => {
      if (caixa.current && !caixa.current.contains(e.target as Node)) setAberto(false)
    }
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setAberto(false)
        document.getElementById(`${id}-botao`)?.focus()
      }
    }
    const redimensionar = () => setPosicao(posicionar(caixa.current, alinhar, largura))
    document.addEventListener('pointerdown', fora)
    document.addEventListener('keydown', tecla)
    window.addEventListener('resize', redimensionar)
    // Foco no primeiro campo do painel.
    const t = window.setTimeout(() => {
      const alvo = painel.current?.querySelector<HTMLElement>(
        'input:not([type=hidden]):not([disabled]), select, textarea, button:not([disabled])',
      )
      alvo?.focus()
    }, 30)
    return () => {
      document.removeEventListener('pointerdown', fora)
      document.removeEventListener('keydown', tecla)
      window.removeEventListener('resize', redimensionar)
      window.clearTimeout(t)
    }
  }, [aberto, id, alinhar, largura])

  return (
    <div className={cx('suspenso', aberto && 'suspenso--aberto', className)} ref={caixa}>
      <button
        id={`${id}-botao`}
        type="button"
        className={cx(
          estilo === 'pilula' ? 'pilula pilula--menu' : estilo === 'texto' ? 'botao botao--texto botao--pequeno' : 'botao botao--secundario',
          ativo && 'pilula--ativa',
        )}
        aria-expanded={aberto}
        aria-controls={id}
        disabled={desabilitado}
        onClick={() => {
          if (!aberto) setPosicao(posicionar(caixa.current, alinhar, largura))
          setAberto(!aberto)
        }}
      >
        {icone}
        <span>{rotulo}</span>
        {resumo && <span className="pilula__resumo">{resumo}</span>}
        <ChevronDown size={14} strokeWidth={2.2} aria-hidden className="pilula__seta" />
      </button>
      <AnimatePresence>
        {aberto && (
          <>
            <motion.div
              className="suspenso__fundo"
              aria-hidden
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => fechar(false)}
            />
            <motion.div
              ref={painel}
              id={id}
              role="dialog"
              aria-label={rotuloPainel ?? (typeof rotulo === 'string' ? rotulo : undefined)}
              className={cx('suspenso__painel', `suspenso__painel--${posicao.lado}`)}
              style={{ width: largura, left: posicao.desvio ? posicao.desvio : undefined }}
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0, transition: { duration: 0.2, ease: [0.16, 1, 0.3, 1] } }}
              exit={{ opacity: 0, transition: { duration: 0.15 } }}
            >
              {children(() => fechar())}
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  )
}
