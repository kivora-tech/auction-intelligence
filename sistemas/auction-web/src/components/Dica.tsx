import { Info } from 'lucide-react'
import { useId, type ReactNode, type SyntheticEvent } from 'react'
import { cx } from '../lib/uteis'

/** Empurra o balão para dentro da janela quando a dica fica perto da borda. */
function caberNaTela(e: SyntheticEvent<HTMLElement>) {
  const balao = e.currentTarget.querySelector<HTMLElement>('.dica__balao')
  if (!balao) return
  balao.style.setProperty('--desvio', '0px')
  const r = balao.getBoundingClientRect()
  const margem = 8
  // clientWidth: a largura sem a barra de rolagem (innerWidth a inclui e o balão ia para baixo dela).
  const tela = document.documentElement.clientWidth
  let desvio = 0
  if (r.right > tela - margem) desvio = tela - margem - r.right
  if (r.left + desvio < margem) desvio = margem - r.left
  balao.style.setProperty('--desvio', `${Math.round(desvio)}px`)
}

/**
 * Explicação curta que aparece ao passar o mouse ou focar com o teclado.
 * Sem `children`, mostra um "i" pequeno ao lado do texto anterior.
 * Com `envolve`, os filhos já são focáveis (um botão): a dica aparece no foco deles
 * e o atalho vai em `<kbd>`, sem criar uma parada extra no Tab.
 */
export function Dica({
  texto,
  children,
  lado = 'cima',
  className,
  id: idFixo,
  envolve = false,
}: {
  texto: ReactNode
  children?: ReactNode
  lado?: 'cima' | 'baixo'
  className?: string
  /** id do balão, para o campo ao lado apontar com aria-describedby. */
  id?: string
  envolve?: boolean
}) {
  const gerado = useId()
  const id = idFixo ?? gerado
  return (
    <span
      className={cx('dica', `dica--${lado}`, envolve && 'dica--envolve', className)}
      tabIndex={envolve ? undefined : 0}
      aria-describedby={envolve ? undefined : id}
      onMouseEnter={caberNaTela}
      onFocus={caberNaTela}
    >
      {children ?? <Info size={13} strokeWidth={2} aria-label="Mais informações" className="dica__i" />}
      <span role="tooltip" id={id} className="dica__balao">
        {texto}
      </span>
    </span>
  )
}
