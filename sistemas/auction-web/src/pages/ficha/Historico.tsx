import type { PropertyDetail } from '@auction/shared'
import { ArrowRight, History, LogIn, LogOut, PencilLine, Sparkles, Stamp, type LucideIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Secao } from '../../components/Pagina'
import { dataHora, porcentagem, reais } from '../../lib/formato'
import { campoHistorico, estagio, EVENTO_HISTORICO } from '../../lib/rotulos'

interface Evento {
  chave: string
  quando: string
  tipo: 'coleta' | 'triagem'
  icone: LucideIcon
  titulo: ReactNode
  detalhe?: ReactNode
}

function valorCampo(campo: string | null, texto: string | null): string {
  if (texto === null || texto === '') return 'vazio'
  const n = Number(texto)
  if (Number.isFinite(n) && (campo === 'preco' || campo === 'valor_avaliacao')) return reais(n)
  if (Number.isFinite(n) && campo === 'desconto_pct') return porcentagem(n)
  return texto
}

function eventos(im: PropertyDetail): Evento[] {
  const lista: Evento[] = []
  im.historico.forEach((h, i) => {
    const base = { chave: `h${i}`, quando: h.quando, tipo: 'coleta' as const }
    if (h.evento === 'alterado') {
      lista.push({
        ...base,
        icone: PencilLine,
        titulo: <>{campoHistorico(h.campo)} mudou na fonte</>,
        detalhe: (
          <span className="evento__de-para num">
            <s>{valorCampo(h.campo, h.valor_antigo)}</s>
            <ArrowRight size={12} aria-label="para" />
            <strong>{valorCampo(h.campo, h.valor_novo)}</strong>
          </span>
        ),
      })
    } else {
      lista.push({
        ...base,
        icone: h.evento === 'novo' ? Sparkles : h.evento === 'saiu_da_lista' ? LogOut : LogIn,
        titulo: EVENTO_HISTORICO[h.evento] ?? h.evento,
      })
    }
  })
  im.triagens.forEach((t) => {
    lista.push({
      chave: `t${t.id}`,
      quando: t.quando,
      tipo: 'triagem',
      icone: Stamp,
      titulo: (
        <>
          Triagem: {estagio(t.de).selo} <ArrowRight size={12} aria-label="para" /> <strong>{estagio(t.para).selo}</strong>
        </>
      ),
      detalhe: t.nota ? <span className="evento__nota">“{t.nota}”</span> : undefined,
    })
  })
  return lista.sort((a, b) => b.quando.localeCompare(a.quando))
}

export function Historico({ im }: { im: PropertyDetail }) {
  const todos = eventos(im)
  const [todosVisiveis, setTodosVisiveis] = useState(false)
  const visiveis = todosVisiveis ? todos : todos.slice(0, 8)
  return (
    <Secao titulo="Histórico" icone={History} id="historico" atraso={3} apoio="Coletas e triagens. Nada é apagado.">
      {todos.length === 0 ? (
        <p className="apagado">Nenhuma mudança registrada desde que o imóvel apareceu.</p>
      ) : (
        <>
          <ol className="linha-tempo">
            {visiveis.map((e) => (
              <li key={e.chave} className={`evento evento--${e.tipo}`}>
                <span className="evento__marca" aria-hidden>
                  <e.icone size={12} strokeWidth={2} />
                </span>
                <div className="evento__corpo">
                  <div className="evento__titulo">{e.titulo}</div>
                  {e.detalhe && <div className="evento__detalhe">{e.detalhe}</div>}
                  <div className="evento__quando num">{dataHora(e.quando)}</div>
                </div>
              </li>
            ))}
          </ol>
          {todos.length > 8 && (
            <button type="button" className="botao botao--texto botao--pequeno" onClick={() => setTodosVisiveis((v) => !v)}>
              {todosVisiveis ? 'Mostrar só os recentes' : `Mostrar todos (${todos.length})`}
            </button>
          )}
        </>
      )}
    </Secao>
  )
}
