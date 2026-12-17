import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

/** Volta ao topo ao trocar de página (não ao mudar só os filtros). */
export function RolarParaTopo() {
  const { pathname } = useLocation()
  useEffect(() => {
    // Em navegadores novos scrollTo devolve uma Promise: não pode ser o retorno do efeito.
    void window.scrollTo({ top: 0 })
  }, [pathname])
  return null
}
