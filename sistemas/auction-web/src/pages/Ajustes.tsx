/**
 * Ajustes do consultor: a marca que vai na ficha do cliente e o honorário padrão.
 */
import type { AppSettings } from '@auction/shared'
import { ArrowLeft } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { chaves, useConsulta, useEnviar } from '../api/hooks'
import { rotas } from '../api/rotas'
import { CampoNumero } from '../components/Campos'
import { EsqueletoBloco, ErroCarga } from '../components/Estados'
import { CabecalhoPagina, Secao } from '../components/Pagina'
import { avisar, avisarErro } from '../lib/avisos'

function Formulario({ inicial }: { inicial: AppSettings }) {
  const id = useId()
  const enviar = useEnviar()
  const [d, setD] = useState(inicial)
  const [erroPct, setErroPct] = useState<string | null>(null)
  const [tentou, setTentou] = useState(false)
  const semPct = d.honorario_pct_padrao === null || d.honorario_pct_padrao === undefined

  const salvar = async (e: FormEvent) => {
    e.preventDefault()
    setTentou(true)
    if (erroPct || semPct) return
    try {
      await enviar.mutateAsync(() =>
        rotas.updateSettings({
          marca_nome: d.marca_nome?.trim() || null,
          marca_contato: d.marca_contato?.trim() || null,
          honorario_pct_padrao: d.honorario_pct_padrao,
        }),
      )
      avisar({ tipo: 'ok', texto: 'Ajustes gravados', detalhe: 'Valem para as próximas fichas e para o funil.' })
    } catch (erro) {
      avisarErro(erro, 'Os ajustes não foram gravados')
    }
  }

  return (
    <form onSubmit={(e) => void salvar(e)} noValidate className="cliente-form">
      <Secao titulo="Sua marca na ficha do cliente" atraso={1} apoio="Aparece no topo e no rodapé da ficha impressa e no fim do texto do WhatsApp.">
        <div className="cliente-form__grade">
          <div className="campo">
            <label className="campo__rotulo" htmlFor={`${id}-marca`}>
              Nome que assina
            </label>
            <input
              id={`${id}-marca`}
              className="entrada"
              maxLength={80}
              value={d.marca_nome ?? ''}
              onChange={(e) => setD({ ...d, marca_nome: e.target.value })}
              aria-describedby={`${id}-marca-ajuda`}
            />
            <span className="campo__ajuda" id={`${id}-marca-ajuda`}>
              Seu nome ou o da consultoria.
            </span>
          </div>
          <div className="campo">
            <label className="campo__rotulo" htmlFor={`${id}-contato`}>
              Contato (opcional)
            </label>
            <input
              id={`${id}-contato`}
              className="entrada"
              maxLength={120}
              value={d.marca_contato ?? ''}
              onChange={(e) => setD({ ...d, marca_contato: e.target.value })}
              aria-describedby={`${id}-contato-ajuda`}
            />
            <span className="campo__ajuda" id={`${id}-contato-ajuda`}>
              WhatsApp, site ou e-mail.
            </span>
          </div>
        </div>
      </Secao>
      <Secao titulo="Honorário" atraso={2} apoio="Percentual sobre o lance ou a arrematação. Cada cliente pode ter o seu (no cadastro dele).">
        <div className="cliente-form__grade cliente-form__grade--3">
          <div className="campo">
            <label className="campo__rotulo" htmlFor={`${id}-pct`}>
              Honorário padrão
            </label>
            <CampoNumero
              id={`${id}-pct`}
              valor={d.honorario_pct_padrao}
              aoMudar={(v) => setD({ ...d, honorario_pct_padrao: v as number })}
              aoValidar={setErroPct}
              sufixo="%"
              casas={1}
              maximo={100}
              revelarErro={tentou}
              erroExterno={tentou && semPct ? 'Informe o percentual (pode ser 0).' : null}
            />
          </div>
        </div>
      </Secao>
      <div className="cliente-form__acoes">
        <Link to="/clientes" className="botao botao--texto">
          Cancelar
        </Link>
        <button type="submit" className="botao botao--primario" disabled={enviar.isPending}>
          Gravar ajustes
        </button>
      </div>
    </form>
  )
}

export function Ajustes() {
  const ajustes = useConsulta(chaves.ajustes, () => rotas.getSettings())
  return (
    <div className="pagina pagina--estreita">
      <Link to="/clientes" className="ficha__voltar">
        <ArrowLeft size={15} aria-hidden /> Voltar para os clientes
      </Link>
      <CabecalhoPagina titulo="Marca e honorário" tituloDocumento="Ajustes" />
      {ajustes.isError && !ajustes.data ? (
        <ErroCarga erro={ajustes.error} oque="os ajustes" tentar={() => void ajustes.refetch()} />
      ) : !ajustes.data ? (
        <EsqueletoBloco altura={160} quantos={2} />
      ) : (
        <Formulario inicial={ajustes.data} />
      )}
    </div>
  )
}
