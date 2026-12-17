import { Search, X } from 'lucide-react'
import { useEffect, useRef, useState, type InputHTMLAttributes, type Ref } from 'react'
import { dinheiroParaTexto, mascaraDinheiro, numeroParaTexto, textoParaNumero } from '../lib/formato'
import { cx } from '../lib/uteis'

/** Exemplo da mensagem de erro, pela unidade do campo ("como 30" para %, "como 250" para m²). */
function exemploPadrao(prefixo?: string, sufixo?: string, casas = 2): string {
  const s = (sufixo ?? '').toLowerCase()
  if (prefixo === 'R$') return '1.234,56'
  if (s.includes('%')) return '30'
  if (s.includes('m²')) return '250'
  if (s.includes('mes') || s.includes('mês')) return '12'
  if (s.includes('ano')) return '5'
  return casas === 0 ? '12' : '1.234,56'
}

/**
 * Campo de número no formato brasileiro: aceita "1.234,56", "1234,5" e "1234.5".
 * Com prefixo R$, é campo de dinheiro: formata a cada tecla, com os dígitos entrando pela
 * direita (com 2 casas, "2" -> "0,02" -> "0,20" -> "2,00"; sem casas, "250000" -> "250.000").
 * O cursor fica sempre no fim do valor; colar "R$ 1.234,56" põe o valor inteiro.
 *
 * O erro só aparece ao sair do campo (ou quando o pai pede, ao tentar enviar) e some
 * assim que o texto volta a ser número. Texto inválido nunca chega em `aoMudar`:
 * o pai fica sabendo por `aoValidar` e não deve enviar nada enquanto houver erro.
 */
export function CampoNumero({
  id,
  valor,
  aoMudar,
  aoValidar,
  aoSair,
  prefixo,
  sufixo,
  casas = 2,
  placeholder,
  rotuloAcessivel,
  descricao,
  className,
  aoConfirmar,
  minimo,
  maximo,
  exemplo,
  erroExterno,
  revelarErro,
  ref,
}: {
  id?: string
  valor: number | null | undefined
  aoMudar: (v: number | null) => void
  /** Avisa o pai quando o campo fica inválido (mensagem) ou volta a valer (null). */
  aoValidar?: (erro: string | null) => void
  /** Saiu do campo (validação entre campos, como mínimo e máximo). */
  aoSair?: () => void
  prefixo?: string
  sufixo?: string
  casas?: number
  placeholder?: string
  rotuloAcessivel?: string
  /** id do texto de ajuda (aria-describedby). */
  descricao?: string
  className?: string
  /** Enter dentro do campo. */
  aoConfirmar?: () => void
  minimo?: number
  maximo?: number
  /** Exemplo da mensagem de erro; por padrão vem da unidade. */
  exemplo?: string
  /** Erro decidido pelo pai (faixa invertida, valor recusado pela API). Aparece sempre. */
  erroExterno?: string | null
  /** O pai tentou enviar: mostra o erro do campo mesmo sem ter saído dele. */
  revelarErro?: boolean
  ref?: Ref<HTMLInputElement>
}) {
  const dinheiro = prefixo === 'R$'
  const casasDinheiro: 0 | 2 = casas >= 2 ? 2 : 0
  const paraTexto = (v: number | null | undefined) => (dinheiro ? dinheiroParaTexto(v, casasDinheiro) : numeroParaTexto(v, casas))
  const [texto, setTexto] = useState(() => paraTexto(valor))
  const [erro, setErro] = useState<string | null>(null)
  const [mostrarErro, setMostrarErro] = useState(false)
  const [focado, setFocado] = useState(false)
  const [visto, setVisto] = useState({ valor, casas })
  const avisar = useRef(aoValidar)
  useEffect(() => {
    avisar.current = aoValidar
  })

  // Valor mudou por fora (padrão restaurado, link com filtro): mostra o novo, se não estiver digitando.
  if (visto.valor !== valor || visto.casas !== casas) {
    setVisto({ valor, casas })
    if (!focado && (valor ?? null) !== textoParaNumero(texto)) {
      setTexto(paraTexto(valor))
      setErro(null)
      setMostrarErro(false)
    }
  }

  // O pai sabe a validade sempre que ela muda (inclusive ao restaurar por fora).
  useEffect(() => {
    avisar.current?.(erro)
  }, [erro])

  const mudar = (novo: string) => {
    setTexto(novo)
    const n = textoParaNumero(novo)
    if (n !== null && Number.isNaN(n)) {
      setErro(`Use só números, como ${exemplo ?? exemploPadrao(prefixo, sufixo, casas)}`)
      return
    }
    if (n !== null && minimo !== undefined && n < minimo) {
      setErro(`O mínimo é ${numeroParaTexto(minimo, casas)}`)
      return
    }
    if (n !== null && maximo !== undefined && n > maximo) {
      setErro(`O máximo é ${numeroParaTexto(maximo, casas)}${sufixo ? ` ${sufixo}` : ''}`)
      return
    }
    setErro(null)
    setMostrarErro(false)
    aoMudar(n)
  }

  const idErro = id ? `${id}-erro` : undefined
  const mensagem = (erro && (mostrarErro || revelarErro) ? erro : null) ?? erroExterno ?? null
  const invalido = Boolean(mensagem)
  return (
    <div className={cx('campo-numero', invalido && 'campo-numero--invalido', className)}>
      <div className="campo-numero__caixa">
        {prefixo && <span className="campo-numero__afixo">{prefixo}</span>}
        <input
          ref={ref}
          id={id}
          className="campo-numero__entrada num"
          type="text"
          inputMode={dinheiro ? 'numeric' : 'decimal'}
          autoComplete="off"
          value={texto}
          placeholder={placeholder ?? (dinheiro ? dinheiroParaTexto(0, casasDinheiro) : undefined)}
          aria-label={rotuloAcessivel}
          aria-invalid={invalido || undefined}
          aria-describedby={cx(invalido && idErro, descricao) || undefined}
          onFocus={() => setFocado(true)}
          onChange={(e) => mudar(dinheiro ? mascaraDinheiro(e.target.value, casasDinheiro, texto) : e.target.value)}
          onSelect={(e) => {
            // Dinheiro entra sempre pela direita: clique ou seta no meio do número leva o cursor
            // para o fim. Seleção (para digitar por cima) continua valendo.
            if (!dinheiro) return
            const el = e.currentTarget
            const fim = el.value.length
            if (el.selectionStart === el.selectionEnd && el.selectionStart !== fim) el.setSelectionRange(fim, fim)
          }}
          onPaste={(e) => {
            if (!dinheiro) return
            // Valor colado inteiro ("R$ 1.234,56", "1234,5"): entra como está, não dígito a dígito.
            const n = textoParaNumero(e.clipboardData.getData('text'))
            if (n === null || Number.isNaN(n) || n < 0) return
            e.preventDefault()
            mudar(paraTexto(n))
          }}
          onBlur={() => {
            setFocado(false)
            if (erro) {
              setMostrarErro(true)
              aoSair?.()
              return
            }
            setTexto(paraTexto(textoParaNumero(texto)))
            aoSair?.()
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && aoConfirmar) {
              e.preventDefault()
              aoConfirmar()
            }
          }}
        />
        {sufixo && <span className="campo-numero__afixo campo-numero__afixo--fim">{sufixo}</span>}
      </div>
      {invalido && (
        <span className="campo__erro" id={idErro} role="alert">
          {mensagem}
        </span>
      )}
    </div>
  )
}

/** Liga/desliga (agendas). */
export function Interruptor({
  ligado,
  aoMudar,
  rotulo,
  desabilitado,
}: {
  ligado: boolean
  aoMudar: (v: boolean) => void
  rotulo: string
  desabilitado?: boolean
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={ligado}
      aria-label={rotulo}
      className="interruptor"
      disabled={desabilitado}
      onClick={() => aoMudar(!ligado)}
    >
      <span className="interruptor__trilho" aria-hidden>
        <span className="interruptor__bolinha" />
      </span>
    </button>
  )
}

/** Busca com lupa e botão de limpar. */
export function CampoBusca({
  valor,
  aoMudar,
  className,
  ref,
  ...resto
}: { valor: string; aoMudar: (v: string) => void; className?: string; ref?: Ref<HTMLInputElement> } & Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'value' | 'onChange' | 'className'
>) {
  return (
    <div className={cx('campo-busca', className)}>
      <Search size={16} strokeWidth={2} aria-hidden className="campo-busca__lupa" />
      <input ref={ref} type="search" value={valor} onChange={(e) => aoMudar(e.target.value)} {...resto} />
      {valor && (
        <button type="button" className="campo-busca__limpar" aria-label="Limpar busca" onClick={() => aoMudar('')}>
          <X size={14} aria-hidden />
        </button>
      )}
    </div>
  )
}
