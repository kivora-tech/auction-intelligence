import { MapPin } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Vazio } from '../components/Estados'
import { CabecalhoPagina } from '../components/Pagina'

export function NaoEncontrada() {
  return (
    <div className="pagina">
      <CabecalhoPagina titulo="Página não encontrada" />
      <Vazio
        icone={MapPin}
        titulo="Este endereço não existe aqui"
        acao={
          <>
            <Link className="botao botao--secundario" to="/">
              Ir para o painel
            </Link>
            <Link className="botao botao--texto" to="/triagem">
              Abrir a triagem
            </Link>
          </>
        }
      >
        O link pode ter mudado. Siga pelo painel ou pela triagem.
      </Vazio>
    </div>
  )
}
