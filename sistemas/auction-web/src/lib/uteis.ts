import { useEffect, useState, type RefObject } from 'react'

/** Valor que só muda depois de `ms` sem mudanças (busca, prévia do simulador). */
export function useAdiado<T>(valor: T, ms: number): T {
  const [adiado, setAdiado] = useState(valor)
  useEffect(() => {
    const t = window.setTimeout(() => setAdiado(valor), ms)
    return () => window.clearTimeout(t)
  }, [valor, ms])
  return adiado
}

/** "Agora", atualizado a cada `ms` (tempo relativo, dias até a praça). */
export function useAgora(ms = 30_000): Date {
  const [agora, setAgora] = useState(() => new Date())
  useEffect(() => {
    const t = window.setInterval(() => setAgora(new Date()), ms)
    return () => window.clearInterval(t)
  }, [ms])
  return agora
}

/** Foco está num campo de texto (atalhos de teclado não valem aí). */
export function focoEmCampo(alvo: EventTarget | null): boolean {
  if (!(alvo instanceof HTMLElement)) return false
  if (alvo.isContentEditable) return true
  const tag = alvo.tagName
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true
  if (tag === 'INPUT') {
    const tipo = (alvo as HTMLInputElement).type
    return !['checkbox', 'radio', 'button', 'submit', 'reset'].includes(tipo)
  }
  return false
}

export const esperar = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms))

/** Junta classes, ignorando as vazias. */
export const cx = (...classes: (string | false | null | undefined)[]) => classes.filter(Boolean).join(' ')

const FOCAVEIS =
  'a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/** Elementos que recebem Tab dentro de `caixa`, na ordem do documento (só os visíveis). */
function focaveis(caixa: HTMLElement): HTMLElement[] {
  return [...caixa.querySelectorAll<HTMLElement>(FOCAVEIS)].filter((el) => el.getClientRects().length > 0)
}

/**
 * Prende o Tab dentro de uma camada aberta (painel suspenso, gaveta): do último volta ao
 * primeiro e vice-versa. Esc e a devolução do foco ficam com quem abriu a camada.
 */
export function useArmadilhaFoco(caixa: RefObject<HTMLElement | null>, ativo: boolean) {
  useEffect(() => {
    if (!ativo) return
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !caixa.current) return
      const itens = focaveis(caixa.current)
      if (!itens.length) {
        e.preventDefault()
        return
      }
      const primeiro = itens[0]
      const ultimo = itens[itens.length - 1]
      const atual = document.activeElement
      const dentro = atual instanceof Node && caixa.current.contains(atual)
      if (e.shiftKey && (atual === primeiro || !dentro)) {
        e.preventDefault()
        ultimo.focus()
      } else if (!e.shiftKey && (atual === ultimo || !dentro)) {
        e.preventDefault()
        primeiro.focus()
      }
    }
    document.addEventListener('keydown', tecla)
    return () => document.removeEventListener('keydown', tecla)
  }, [caixa, ativo])
}
