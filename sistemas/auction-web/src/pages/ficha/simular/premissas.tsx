/**
 * Simular: os campos do formulário de premissas (número e opção).
 */
import type { AssumptionDefinition, AssumptionOptionDefinition } from '@auction/shared'
import { CampoNumero } from '../../../components/Campos'
import { Dica } from '../../../components/Dica'
import { cx } from '../../../lib/uteis'
import { ROTULO_OPCAO, formaDoCampo } from './regras'

// ---------------------------------------------------------------------------
// Formulário

export function CampoPremissa({
  def,
  valor,
  aoMudar,
  aoValidar,
  desabilitado,
  erro,
  revelar,
  ajuda,
}: {
  def: AssumptionDefinition
  valor: number | null | undefined
  aoMudar: (v: number | null) => void
  aoValidar: (erro: string | null) => void
  desabilitado?: boolean
  /** Erro decidido fora do campo (API recusou, falta o lance). */
  erro?: string | null
  /** Tentou salvar: mostra os erros mesmo sem ter saído do campo. */
  revelar?: boolean
  /** Ajuda extra em âmbar (ex.: a fonte não publicou preço). */
  ajuda?: string | null
}) {
  const id = `premissa-${def.chave}`
  const forma = formaDoCampo(def.unidade)
  const destaque = def.chave === 'valor_venda' || def.chave === 'lance'
  const idDica = `${id}-dica`
  const idAjuda = `${id}-ajuda`
  const textoAjuda = ajuda ?? (destaque ? def.explicacao : null)
  return (
    <div className={cx('premissa', desabilitado && 'premissa--inativa')}>
      <div className="premissa__topo">
        <label htmlFor={id} className="campo__rotulo premissa__rotulo">
          {def.rotulo}
        </label>
        {!destaque && <Dica id={idDica} texto={def.explicacao} />}
      </div>
      <CampoNumero
        id={id}
        valor={valor}
        aoMudar={aoMudar}
        aoValidar={aoValidar}
        prefixo={forma.prefixo}
        sufixo={forma.sufixo}
        casas={forma.casas}
        placeholder={def.padrao === null ? 'vazio' : undefined}
        descricao={textoAjuda ? idAjuda : destaque ? undefined : idDica}
        erroExterno={erro}
        revelarErro={revelar}
      />
      {textoAjuda && (
        <span
          id={idAjuda}
          className={cx('campo__ajuda', (ajuda || (def.chave === 'valor_venda' && valor == null)) && 'campo__ajuda--ressalva')}
        >
          {textoAjuda}
        </span>
      )}
    </div>
  )
}

export function CampoOpcao({
  def,
  valor,
  aoMudar,
}: {
  def: AssumptionOptionDefinition
  valor: string | undefined
  aoMudar: (v: string) => void
}) {
  const id = `opcao-${def.chave}`
  return (
    <div className="premissa">
      <div className="premissa__topo">
        <label htmlFor={id} className="campo__rotulo premissa__rotulo">
          {def.rotulo}
        </label>
        <Dica id={`${id}-dica`} texto={def.explicacao} />
      </div>
      <select
        id={id}
        className="selecao"
        value={valor ?? def.padrao}
        aria-describedby={`${id}-dica`}
        onChange={(e) => aoMudar(e.target.value)}
      >
        {def.valores.map((v) => (
          <option key={v} value={v}>
            {ROTULO_OPCAO[v] ?? v}
          </option>
        ))}
      </select>
    </div>
  )
}
