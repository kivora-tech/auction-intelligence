import type { AppUser } from '@auction/shared'
import { createContext, useContext } from 'react'

/** Quem está usando. Só existe depois do login: o Portão não abre as telas sem ele. */
export interface Sessao {
  usuario: AppUser
}

export const ContextoSessao = createContext<Sessao | null>(null)

export function useSessao(): Sessao {
  const s = useContext(ContextoSessao)
  if (!s) throw new Error('useSessao fora do Portão (sem login)')
  return s
}
