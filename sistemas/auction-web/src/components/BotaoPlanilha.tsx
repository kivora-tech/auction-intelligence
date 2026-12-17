import { Download } from 'lucide-react'
import { useState } from 'react'
import { avisarErro } from '../lib/avisos'

/** "Baixar planilha": busca o CSV com a sessão (com login ligado, link direto não serve). */
export function BotaoPlanilha({ baixar }: { baixar: () => Promise<void> }) {
  const [baixando, setBaixando] = useState(false)
  const clicar = async () => {
    setBaixando(true)
    try {
      await baixar()
    } catch (erro) {
      avisarErro(erro, 'A planilha não foi baixada')
    } finally {
      setBaixando(false)
    }
  }
  return (
    <button type="button" className="botao botao--secundario" onClick={() => void clicar()} disabled={baixando}>
      <Download size={15} aria-hidden /> {baixando ? 'Baixando…' : 'Baixar planilha'}
    </button>
  )
}
