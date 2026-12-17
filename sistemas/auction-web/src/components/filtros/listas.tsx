/**
 * Filtros da triagem: lista de marcar (fonte, estado, cidade, categoria...) com busca sem acento.
 */
import { Search } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import type { FiltrosTriagem } from '../../lib/filtros'
import { numero } from '../../lib/formato'
import { nomeProprio } from '../../lib/imovel'

export type Mudar = (parcial: Partial<FiltrosTriagem>) => void

export interface Opcao {
  valor: string
  rotulo: ReactNode
  texto: string
  n?: number
}

const semAcento = (t: string) =>
  t
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')

/**
 * Lista de caixas de marcar, com busca opcional. Os marcados vêm primeiro, mas a ordem é
 * fixada ao abrir o painel: marcar um item não o faz pular sob o ponteiro.
 */
export function ListaMarcar({
  titulo,
  opcoes,
  marcados,
  aoMudar,
  comBusca = false,
  fechar,
  contagemNoRecorte,
}: {
  titulo: string
  opcoes: Opcao[]
  marcados: string[]
  aoMudar: (v: string[]) => void
  comBusca?: boolean
  fechar: () => void
  /** As contagens já respeitam os outros filtros ativos. */
  contagemNoRecorte?: boolean
}) {
  const [busca, setBusca] = useState('')
  const [marcadosAoAbrir] = useState(() => new Set(marcados))
  const visiveis = useMemo(() => {
    const termo = semAcento(busca.trim())
    const filtradas = termo ? opcoes.filter((o) => semAcento(o.texto).includes(termo)) : opcoes
    // Marcados (ao abrir) no topo; no resto, a ordem da API (mais imóveis primeiro).
    const marc = filtradas.filter((o) => marcadosAoAbrir.has(o.valor))
    const resto = filtradas.filter((o) => !marcadosAoAbrir.has(o.valor))
    return [...marc, ...resto].slice(0, 250)
  }, [opcoes, busca, marcadosAoAbrir])
  // Marcado que não está mais nas opções (ex.: cidade sem imóveis com os outros filtros) continua visível para desmarcar.
  const orfaos = marcados.filter((m) => !opcoes.some((o) => o.valor === m))

  const alternar = (v: string) => aoMudar(marcados.includes(v) ? marcados.filter((m) => m !== v) : [...marcados, v])

  return (
    <>
      <div className="suspenso__titulo">
        {titulo}
        {marcados.length > 0 && <span className="num">{marcados.length} marcados</span>}
      </div>
      {comBusca && (
        <div className="campo-busca campo-busca--painel">
          <Search size={15} aria-hidden className="campo-busca__lupa" />
          <input
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder={`Buscar ${titulo.toLowerCase()}`}
            aria-label={`Buscar ${titulo.toLowerCase()}`}
          />
        </div>
      )}
      {contagemNoRecorte && <p className="suspenso__nota">Os números já contam os outros filtros ligados.</p>}
      <div className="suspenso__lista" role="group" aria-label={titulo}>
        {orfaos.map((v) => (
          <label key={`o-${v}`} className="marcar">
            <input type="checkbox" checked onChange={() => alternar(v)} />
            <span className="marcar__texto">{nomeProprio(v)}</span>
            <span className="marcar__qtd num">0</span>
          </label>
        ))}
        {visiveis.map((o) => (
          <label key={o.valor} className="marcar">
            <input type="checkbox" checked={marcados.includes(o.valor)} onChange={() => alternar(o.valor)} />
            <span className="marcar__texto">{o.rotulo}</span>
            {o.n !== undefined && <span className="marcar__qtd num">{numero(o.n)}</span>}
          </label>
        ))}
        {visiveis.length === 0 && orfaos.length === 0 && (
          <p className="suspenso__nada">{busca ? `Nada com “${busca}”.` : 'Nenhuma opção com os outros filtros ligados.'}</p>
        )}
      </div>
      <div className="suspenso__rodape">
        <button type="button" className="botao botao--texto botao--pequeno" onClick={() => aoMudar([])} disabled={!marcados.length}>
          Limpar
        </button>
        <button type="button" className="botao botao--secundario botao--pequeno" onClick={fechar}>
          Pronto
        </button>
      </div>
    </>
  )
}
