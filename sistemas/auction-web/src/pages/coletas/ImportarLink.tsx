import type { SourceInfo } from '@auction/shared'
import { Link2 } from 'lucide-react'
import { useRef, useState, type FormEvent } from 'react'
import { useEnviar } from '../../api/hooks'
import { rotas } from '../../api/rotas'
import { ehErroDaApi } from '../../api/cliente'
import { sitesLinkDe } from '../../api/contrato'
import { avisar, avisarErro } from '../../lib/avisos'

const semWww = (host: string) => host.toLowerCase().replace(/^www\./, '')

/** Sites aceitos, vindos da API (`sites_link` de cada fonte); null se ela não informou (aí só a API decide). */
function sitesAceitos(fontes: SourceInfo[]): string[] | null {
  const sites: string[] = []
  for (const f of fontes.filter((x) => x.importa_link)) {
    const daFonte = sitesLinkDe(f)
    if (!daFonte) return null
    sites.push(...daFonte.map(semWww))
  }
  return sites
}

function validar(texto: string, sites: string[] | null): string | null {
  const t = texto.trim()
  if (!t) return 'Cole o endereço da oferta, começando por https://'
  let u: URL
  try {
    u = new URL(t)
  } catch {
    return 'Cole o endereço completo da oferta, começando por https://'
  }
  if (u.protocol !== 'https:') return 'O link precisa começar por https:// (copie da barra de endereço do site).'
  if (sites && !sites.includes(semWww(u.hostname)))
    return `${semWww(u.hostname)} não é um dos sites que importam por link (veja a lista abaixo).`
  return null
}

/** Importa um imóvel avulso pelo link da oferta e abre a ficha nova. */
export function ImportarLink({ fontes }: { fontes: SourceInfo[] }) {
  const [url, setUrl] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const campo = useRef<HTMLInputElement>(null)
  const enviar = useEnviar()
  const importam = fontes.filter((f) => f.importa_link)
  const sites = sitesAceitos(fontes)
  const aceitam = importam.map((f) => {
    const n = sitesLinkDe(f)?.length ?? 0
    return n > 1 ? `${f.rotulo} (${n} sites)` : f.rotulo
  })

  const importar = async (e: FormEvent) => {
    e.preventDefault()
    if (enviar.isPending) return
    const problema = validar(url, sites)
    if (problema) {
      setErro(problema)
      campo.current?.focus()
      return
    }
    setErro(null)
    try {
      const r = await enviar.gravarESair(
        () => rotas.importLink({ url: url.trim() }),
        (resposta) => `/imoveis/${resposta.id}`,
      )
      avisar({
        tipo: r.avisos.length ? 'info' : 'ok',
        texto: 'Imóvel importado',
        detalhe: r.avisos.length ? r.avisos.join(' ') : `Nº ${r.id_fonte} na fonte. A ficha está aberta.`,
        duracao: r.avisos.length ? 10_000 : undefined,
      })
      setUrl('')
    } catch (falha) {
      // A API recusou o link: o motivo fica só aqui, junto do campo. Fora do ar ou 5xx: aviso com "tentar de novo".
      if (ehErroDaApi(falha) && falha.status >= 400 && falha.status < 500) {
        setErro(`A API não aceitou este link: ${falha.mensagens.join(' ')}`)
        campo.current?.focus()
      } else {
        avisarErro(falha, 'O imóvel não foi importado', { rotulo: 'Tentar de novo', fazer: () => void importar(e) })
      }
    }
  }

  return (
    <form className="importar" onSubmit={(e) => void importar(e)} noValidate>
      <div className="campo">
        <label className="campo__rotulo" htmlFor="importar-link">
          Link da oferta
        </label>
        <div className="importar__linha">
          <input
            ref={campo}
            id="importar-link"
            className="entrada"
            type="url"
            inputMode="url"
            autoComplete="off"
            value={url}
            placeholder="https://www.megaleiloes.com.br/…"
            onChange={(e) => {
              setUrl(e.target.value)
              setErro(null)
            }}
            onBlur={() => setErro(url.trim() ? validar(url, sites) : null)}
            aria-invalid={erro ? true : undefined}
            aria-describedby={erro ? 'importar-erro importar-ajuda' : 'importar-ajuda'}
          />
          <button type="submit" className="botao botao--secundario" aria-busy={enviar.isPending}>
            <Link2 size={15} aria-hidden /> {enviar.isPending ? 'Importando…' : 'Importar imóvel'}
          </button>
        </div>
      </div>
      {erro && (
        <span id="importar-erro" className="campo__erro" role="alert">
          {erro}
        </span>
      )}
      <span className="campo__ajuda" id="importar-ajuda">
        {aceitam.length
          ? `Aceita links de: ${aceitam.join(', ')}. O imóvel entra na fila como os coletados.`
          : 'Cole o link de uma oferta de uma fonte que importa por link. O imóvel entra na fila como os coletados.'}
      </span>
      {sites && sites.length > importam.length && (
        <details className="importar__sites">
          <summary>Ver os {sites.length} sites aceitos</summary>
          <ul>
            {importam.map((f) => (
              <li key={f.nome}>
                <span className="importar__fonte">{f.rotulo}:</span> {(sitesLinkDe(f) ?? []).join(', ')}
              </li>
            ))}
          </ul>
        </details>
      )}
    </form>
  )
}
