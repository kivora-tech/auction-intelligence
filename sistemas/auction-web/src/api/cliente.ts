import type { ApiError } from '@auction/shared'

export const URL_API: string = (import.meta.env.VITE_API_URL as string | undefined) || 'http://127.0.0.1:3100'

/** Erro devolvido pela API, com as mensagens já em lista. `status` 0 = a API não respondeu. */
export class ErroDaApi extends Error {
  readonly status: number
  readonly mensagens: string[]

  constructor(status: number, mensagens: string[]) {
    super(mensagens.join('\n'))
    this.status = status
    this.mensagens = mensagens
  }

  /** A API não respondeu (desligada, porta errada, rede). */
  get foraDoAr(): boolean {
    return this.status === 0
  }

  get naoEncontrado(): boolean {
    return this.status === 404
  }
}

export const ehErroDaApi = (erro: unknown): erro is ErroDaApi => erro instanceof ErroDaApi

export type Metodo = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

/**
 * Sessão (login da equipe). O token fica neste navegador e vai no cabeçalho Authorization;
 * nunca na URL. Sem usuários cadastrados na API, não há token e tudo segue como antes.
 */
const CHAVE_SESSAO = 'auction.sessao'
export const EVENTO_SESSAO = 'auction:sessao'

export const sessao = {
  token: (): string | null => {
    try {
      return localStorage.getItem(CHAVE_SESSAO)
    } catch {
      return null
    }
  },
  guardar: (token: string) => {
    localStorage.setItem(CHAVE_SESSAO, token)
    window.dispatchEvent(new Event(EVENTO_SESSAO))
  },
  esquecer: () => {
    localStorage.removeItem(CHAVE_SESSAO)
    window.dispatchEvent(new Event(EVENTO_SESSAO))
  },
}

function cabecalhos(extra: Record<string, string> = {}): Record<string, string> {
  const token = sessao.token()
  return token ? { ...extra, Authorization: `Bearer ${token}` } : extra
}

/** Chama a API (com o token da sessão, se houver). */
export async function api<T>(caminho: string, metodo: Metodo = 'GET', corpo?: unknown, sinal?: AbortSignal): Promise<T> {
  const headers = cabecalhos({ Accept: 'application/json' })
  if (corpo !== undefined) headers['Content-Type'] = 'application/json'

  let resposta: Response
  try {
    resposta = await fetch(`${URL_API}${caminho}`, {
      method: metodo,
      headers,
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
      signal: sinal,
    })
  } catch (erro) {
    // Cancelada pela própria tela (ex.: a prévia do simulador mudou): repassa como está.
    if (erro instanceof DOMException && erro.name === 'AbortError') throw erro
    throw new ErroDaApi(0, [`A API não respondeu em ${URL_API}.`])
  }

  if (!resposta.ok) {
    // sessão vencida ou encerrada: a tela volta para "Entrar"
    if (resposta.status === 401 && !caminho.startsWith('/auth/')) window.dispatchEvent(new Event(EVENTO_SESSAO))
    const erro = (await resposta.json().catch(() => null)) as ApiError | null
    const mensagens = erro?.message ?? `Erro ${resposta.status}`
    throw new ErroDaApi(resposta.status, Array.isArray(mensagens) ? mensagens : [mensagens])
  }
  if (resposta.status === 204) return undefined as T
  return (await resposta.json()) as T
}

export function querystring(params?: Record<string, string | number | undefined | null>): string {
  if (!params) return ''
  const qs = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') qs.set(k, String(v))
  const texto = qs.toString()
  return texto ? `?${texto}` : ''
}

/** Baixa um arquivo da API (planilha) com o token da sessão e salva com o nome dado. */
export async function baixarArquivo(caminho: string, nome: string): Promise<void> {
  let resposta: Response
  try {
    resposta = await fetch(`${URL_API}${caminho}`, { headers: cabecalhos() })
  } catch {
    throw new ErroDaApi(0, [`A API não respondeu em ${URL_API}.`])
  }
  if (!resposta.ok) {
    if (resposta.status === 401) window.dispatchEvent(new Event(EVENTO_SESSAO))
    const erro = (await resposta.json().catch(() => null)) as ApiError | null
    const mensagens = erro?.message ?? `Erro ${resposta.status}`
    throw new ErroDaApi(resposta.status, Array.isArray(mensagens) ? mensagens : [mensagens])
  }
  const url = URL.createObjectURL(await resposta.blob())
  const a = document.createElement('a')
  a.href = url
  a.download = nome
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
