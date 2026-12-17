import { CircleExclamationPoint, FileSearch, RefreshCw, Unplug, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { ehErroDaApi, URL_API } from '../api/cliente'
import { cx } from '../lib/uteis'

/**
 * Bloco cinza do tamanho de um card, enquanto carrega. Só aparece depois de um instante (CSS),
 * então uma resposta rápida não pisca na tela.
 */
export function EsqueletoBloco({ altura = 120, quantos = 1, className }: { altura?: number; quantos?: number; className?: string }) {
  return (
    <div className={cx('esqueleto esqueleto--blocos', className)} aria-busy="true" aria-label="Carregando">
      {Array.from({ length: quantos }, (_, i) => (
        <span key={i} className="esqueleto__bloco" style={{ height: altura }} />
      ))}
    </div>
  )
}

/** Nada para mostrar: diz o que falta e o que fazer. */
export function Vazio({
  icone: Icone = FileSearch,
  titulo,
  children,
  acao,
  compacto = false,
}: {
  icone?: LucideIcon
  titulo: string
  children?: ReactNode
  acao?: ReactNode
  compacto?: boolean
}) {
  return (
    <div className={cx('vazio', compacto && 'vazio--compacto')}>
      <Icone className="vazio__icone" size={compacto ? 18 : 22} strokeWidth={1.6} aria-hidden />
      <div className="vazio__titulo">{titulo}</div>
      {children && <div className="vazio__texto">{children}</div>}
      {acao && <div className="vazio__acao">{acao}</div>}
    </div>
  )
}

/**
 * Não deu para carregar. Com a API fora do ar, diz isso com o endereço e se oferece
 * para tentar de novo (a tela também volta sozinha quando a API responde).
 */
/** Frase da API sem ponto final ganha um, para a próxima frase não grudar. */
const comPonto = (t: string) => (/[.!?…:]$/.test(t.trim()) ? t.trim() : `${t.trim()}.`)

export function ErroCarga({
  erro,
  oque,
  tentar,
  compacto = false,
  acao,
}: {
  erro: unknown
  /** "o painel", "a lista de imóveis" */
  oque: string
  tentar?: () => void
  compacto?: boolean
  acao?: ReactNode
}) {
  const foraDoAr = ehErroDaApi(erro) && erro.foraDoAr
  const botao = tentar && (
    <button type="button" className="botao botao--secundario botao--pequeno" onClick={tentar}>
      <RefreshCw size={14} aria-hidden /> Tentar de novo
    </button>
  )
  if (foraDoAr) {
    return (
      <div className={cx('vazio vazio--erro', compacto && 'vazio--compacto')} role="status">
        <Unplug className="vazio__icone" size={compacto ? 18 : 22} strokeWidth={1.6} aria-hidden />
        <div className="vazio__titulo">API fora do ar</div>
        <div className="vazio__texto">
          Não consegui carregar {oque}: a API não respondeu em <span className="num">{URL_API}</span>.
          {!compacto && ' Quando ela voltar, esta tela carrega sozinha.'}
        </div>
        <div className="vazio__acao">
          {botao}
          {acao}
        </div>
      </div>
    )
  }
  const mensagens = (ehErroDaApi(erro) ? erro.mensagens : erro instanceof Error ? [erro.message] : []).map(comPonto)
  // 4xx: o pedido não muda tentando de novo; o texto diz o que corrigir e o botão some.
  const doPedido = ehErroDaApi(erro) && erro.status >= 400 && erro.status < 500
  return (
    <div className={cx('vazio vazio--erro', compacto && 'vazio--compacto')} role="alert">
      <CircleExclamationPoint className="vazio__icone" size={compacto ? 18 : 22} strokeWidth={1.6} aria-hidden />
      <div className="vazio__titulo">Não deu para carregar {oque}</div>
      <div className="vazio__texto">
        {mensagens.length ? `A API respondeu: ${mensagens.join(' ')}` : 'Algo falhou do lado da API.'}
        {!doPedido && ' Tente de novo em instantes.'}
      </div>
      {(acao || (botao && !doPedido)) && (
        <div className="vazio__acao">
          {!doPedido && botao}
          {acao}
        </div>
      )}
    </div>
  )
}
