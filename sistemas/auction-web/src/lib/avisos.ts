import { useSyncExternalStore } from 'react'
import { ehErroDaApi, URL_API } from '../api/cliente'

/**
 * Avisos rápidos (toasts) no pé da tela. Qualquer parte do app chama `avisar(...)`.
 * Erro nunca culpa a pessoa e sempre diz o que fazer em seguida.
 */
export type TipoAviso = 'ok' | 'erro' | 'info'

export interface Aviso {
  id: number
  tipo: TipoAviso
  texto: string
  detalhe?: string
  acao?: { rotulo: string; fazer: () => void }
  /** ms até sumir; 0 = fica até fechar. */
  duracao: number
  /**
   * Avisos do mesmo assunto (ex.: `execucao:19`): o novo substitui o anterior, para o
   * "Coleta iniciada · Acompanhar" não ficar na tela depois do "concluída".
   */
  grupo?: string
}

let lista: Aviso[] = []
let proximoId = 1
const ouvintes = new Set<() => void>()
const emitir = () => ouvintes.forEach((o) => o())

export function avisar(aviso: Omit<Aviso, 'id' | 'duracao'> & { duracao?: number }): number {
  const id = proximoId++
  const duracao = aviso.duracao ?? (aviso.tipo === 'erro' ? 9000 : aviso.acao ? 12000 : 4500)
  const outros = aviso.grupo ? lista.filter((a) => a.grupo !== aviso.grupo) : lista
  // No máximo 3 na tela: o mais antigo sai.
  lista = [...outros.slice(-2), { ...aviso, id, duracao }]
  emitir()
  return id
}

export function fecharAviso(id: number) {
  lista = lista.filter((a) => a.id !== id)
  emitir()
}

/**
 * Aviso de erro a partir do que a API devolveu. `oque` diz o que não aconteceu
 * ("A triagem não foi gravada"); a ação opcional é o caminho para seguir.
 */
export function avisarErro(erro: unknown, oque: string, acao?: Aviso['acao']) {
  let detalhe: string
  if (ehErroDaApi(erro) && erro.foraDoAr) {
    detalhe = `A API não respondeu (${URL_API}). Confira se ela está rodando e tente de novo.`
  } else if (ehErroDaApi(erro)) {
    detalhe = erro.mensagens.join(' ')
  } else if (erro instanceof Error) {
    detalhe = erro.message
  } else {
    detalhe = 'Tente de novo em instantes.'
  }
  // 4xx: repetir o mesmo pedido dá o mesmo erro; sem botão de "tentar de novo".
  const pedidoRecusado = ehErroDaApi(erro) && erro.status >= 400 && erro.status < 500
  return avisar({ tipo: 'erro', texto: oque, detalhe, acao: pedidoRecusado ? undefined : acao })
}

export function useAvisos(): Aviso[] {
  return useSyncExternalStore(
    (ouvir) => {
      ouvintes.add(ouvir)
      return () => ouvintes.delete(ouvir)
    },
    () => lista,
  )
}

