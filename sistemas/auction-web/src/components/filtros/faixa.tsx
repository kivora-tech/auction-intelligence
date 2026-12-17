/**
 * Filtros da triagem: painel de faixa (desconto, preço, área, terreno).
 */
import { useRef, useState } from 'react'
import { CampoNumero } from '../Campos'

interface CampoFaixa {
  id: string
  rotulo: string
  valor: number | null
  prefixo?: string
  sufixo?: string
  casas?: number
  exemplo?: string
  maximo?: number
}

/**
 * Faixa numérica com "Aplicar" (não busca a cada tecla). Campo inválido ou mínimo acima do
 * máximo nunca é aplicado em silêncio: o painel continua aberto, com o erro no campo.
 */
export function PainelFaixa({
  titulo,
  nota,
  campos,
  aoAplicar,
  fechar,
  atalhos,
}: {
  titulo: string
  /** Uma linha sob o título: de onde vem o número. */
  nota?: string
  campos: CampoFaixa[]
  aoAplicar: (valores: (number | null)[]) => void
  fechar: () => void
  atalhos?: { rotulo: string; valores: (number | null)[] }[]
}) {
  const [valores, setValores] = useState(campos.map((c) => c.valor))
  const [erros, setErros] = useState<(string | null)[]>(campos.map(() => null))
  const [revelar, setRevelar] = useState(false)
  const [conferirFaixa, setConferirFaixa] = useState(false)
  const refs = useRef<(HTMLInputElement | null)[]>([])

  const ehFaixa = campos.length === 2
  const invertida = ehFaixa && valores[0] !== null && valores[1] !== null && valores[0] > valores[1]
  const erroFaixa = invertida && conferirFaixa ? 'O mínimo passa do máximo. Troque os valores ou apague um deles.' : null

  const aplicar = () => {
    const primeiro = erros.findIndex(Boolean)
    if (primeiro >= 0) {
      setRevelar(true)
      refs.current[primeiro]?.focus()
      return
    }
    if (invertida) {
      setConferirFaixa(true)
      refs.current[1]?.focus()
      return
    }
    aoAplicar(valores)
    fechar()
  }
  return (
    <>
      <div className="suspenso__titulo">{titulo}</div>
      {nota && <p className="campo__ajuda faixa__nota">{nota}</p>}
      {atalhos && (
        <div className="faixa__atalhos">
          {atalhos.map((a) => (
            <button
              key={a.rotulo}
              type="button"
              className="pilula"
              aria-pressed={a.valores.every((v, i) => v === campos[i].valor)}
              onClick={() => {
                aoAplicar(a.valores)
                fechar()
              }}
            >
              {a.rotulo}
            </button>
          ))}
        </div>
      )}
      <div className="faixa__campos">
        {campos.map((c, i) => (
          <div key={c.id} className="campo">
            <label className="campo__rotulo" htmlFor={c.id}>
              {c.rotulo}
            </label>
            <CampoNumero
              ref={(el) => {
                refs.current[i] = el
              }}
              id={c.id}
              valor={valores[i]}
              casas={c.casas ?? 0}
              prefixo={c.prefixo}
              sufixo={c.sufixo}
              exemplo={c.exemplo}
              minimo={0}
              maximo={c.maximo}
              placeholder="qualquer"
              revelarErro={revelar}
              erroExterno={i === 1 ? erroFaixa : null}
              aoValidar={(e) => setErros((es) => es.map((x, j) => (j === i ? e : x)))}
              aoSair={() => {
                if (ehFaixa) setConferirFaixa(true)
              }}
              aoMudar={(v) => setValores((vs) => vs.map((x, j) => (j === i ? v : x)))}
              aoConfirmar={aplicar}
            />
          </div>
        ))}
      </div>
      <div className="suspenso__rodape">
        <button
          type="button"
          className="botao botao--texto botao--pequeno"
          onClick={() => {
            aoAplicar(campos.map(() => null))
            fechar()
          }}
          disabled={campos.every((c) => c.valor === null)}
        >
          Limpar
        </button>
        <button type="button" className="botao botao--secundario botao--pequeno" onClick={aplicar}>
          Aplicar
        </button>
      </div>
    </>
  )
}
