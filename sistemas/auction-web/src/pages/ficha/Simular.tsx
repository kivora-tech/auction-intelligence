import type { PropertyDetail, SimulationAssumptions } from '@auction/shared'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Calculator, ChevronDown, RefreshCw, RotateCcw, Save } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { chaves, useConsulta, useEnviar } from '../../api/hooks'
import { rotas } from '../../api/rotas'
import { EsqueletoBloco, ErroCarga, Vazio } from '../../components/Estados'
import { avisar, avisarErro } from '../../lib/avisos'
import { dataHora, porcentagem, reais } from '../../lib/formato'
import { cx, useAdiado } from '../../lib/uteis'
import { CampoPremissa, CampoOpcao } from './simular/premissas'
import { type Chave, GRUPOS, OPCAO_GRUPO, iniciais, igual, errosPorCampo, semChave, ehValidacao } from './simular/regras'
import { Resultado } from './simular/resultado'

export function Simular({ im }: { im: PropertyDetail }) {
  const defs = useConsulta(chaves.definicoes, () => rotas.getSimulationDefinitions(), { validade: Infinity })
  const sim = useConsulta(chaves.simulacao(im.id), () => rotas.getPropertySimulation(im.id))
  const enviar = useEnviar()
  const [editadas, setEditadas] = useState<SimulationAssumptions | null>(null)
  // Campos com texto que não é número: nada sai daqui enquanto houver um.
  const [invalidos, setInvalidos] = useState<Partial<Record<Chave, string>>>({})
  // Erros que a API devolveu ao salvar, já presos ao campo.
  const [errosApi, setErrosApi] = useState<Partial<Record<Chave, string>>>({})
  const [revelar, setRevelar] = useState(false)
  const [nota, setNota] = useState<string | null>(null)
  const refResultado = useRef<HTMLElement>(null)

  const salvas = useMemo(() => (sim.data ? iniciais(sim.data) : null), [sim.data])
  const premissas = editadas ?? salvas
  const adiadas = useAdiado(premissas, 300)
  const temInvalido = Object.keys(invalidos).length > 0
  const semLance = premissas !== null && premissas.lance == null
  const adiadasSemLance = adiadas !== null && adiadas.lance == null
  const precisaPrevia = adiadas !== null && (editadas !== null || !sim.data?.resultado)

  const previa = useQuery({
    queryKey: ['simulation-preview', adiadas],
    queryFn: ({ signal }) => rotas.previewSimulation({ premissas: adiadas! }, signal),
    // Sem lance ou com campo inválido a conta não roda: não há o que perguntar à API.
    enabled: precisaPrevia && !temInvalido && !adiadasSemLance,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
    retry: false,
  })
  const resultado = (precisaPrevia ? previa.data : undefined) ?? sim.data?.resultado ?? previa.data ?? null
  const alterado = editadas !== null && !igual(editadas, salvas)
  const errosPrevia = useMemo(
    () => (defs.data && previa.isError ? errosPorCampo(previa.error, defs.data.premissas) : { campos: {}, resto: [] }),
    [defs.data, previa.isError, previa.error],
  )

  const mudar = (chave: Chave, valor: unknown) => {
    if (!premissas) return
    setEditadas({ ...premissas, [chave]: valor })
    setNota(null)
    if (errosApi[chave]) setErrosApi((atual) => semChave(atual, chave))
  }

  const validar = (chave: Chave, erro: string | null) =>
    setInvalidos((atual) => {
      if ((atual[chave] ?? null) === erro) return atual
      return erro ? { ...atual, [chave]: erro } : semChave(atual, chave)
    })

  const focar = (chave: Chave) => {
    const el = document.getElementById(`premissa-${chave}`)
    el?.focus()
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }

  const salvar = async () => {
    if (!premissas || !defs.data) return
    const ordem = defs.data.premissas.map((d) => d.chave)
    const primeiro = ordem.find((c) => invalidos[c])
    if (primeiro) {
      setRevelar(true)
      setNota('Corrija os campos marcados antes de salvar. Nada foi salvo.')
      focar(primeiro)
      return
    }
    if (premissas.lance == null) {
      setErrosApi((e) => ({ ...e, lance: 'Informe o lance para salvar a simulação' }))
      setNota('Falta o lance. Nada foi salvo.')
      focar('lance')
      return
    }
    if (!alterado && sim.data?.salva) {
      setNota('Nada mudou desde a última vez que você salvou.')
      return
    }
    setNota(null)
    try {
      const r = await enviar.mutateAsync(() => rotas.savePropertySimulation(im.id, { premissas }))
      setEditadas(null)
      setRevelar(false)
      setErrosApi({})
      avisar({ tipo: 'ok', texto: 'Simulação salva', detalhe: `Vale a partir de agora: ${dataHora(r.quando)}.` })
    } catch (erro) {
      if (ehValidacao(erro)) {
        // A API recusou um valor: o erro vai para o campo, sem "tentar de novo" (repetir não resolve).
        const { campos, resto } = errosPorCampo(erro, defs.data.premissas)
        setErrosApi(campos)
        const alvo = ordem.find((c) => campos[c])
        if (alvo) focar(alvo)
        setNota(resto.length ? `Nada foi salvo: ${resto.join(' ')}` : 'Corrija o campo marcado. Nada foi salvo.')
        return
      }
      avisarErro(erro, 'A simulação não foi salva', { rotulo: 'Tentar de novo', fazer: () => void salvar() })
    }
  }

  if ((defs.isError && !defs.data) || (sim.isError && !sim.data)) {
    return <ErroCarga erro={defs.error ?? sim.error} oque="o simulador" tentar={() => void Promise.all([defs.refetch(), sim.refetch()])} />
  }
  if (!defs.data || !sim.data || !premissas) {
    return (
      <div className="simular">
        <EsqueletoBloco altura={520} />
        <EsqueletoBloco altura={520} />
      </div>
    )
  }

  const vista = (premissas.modalidade_compra ?? 'vista') === 'vista'
  const falhaPrevia = previa.isError && !ehValidacao(previa.error)
  const validacaoPrevia = previa.isError && ehValidacao(previa.error)
  // Conta pausada: há o que corrigir antes de recalcular.
  const pausada = temInvalido || semLance || validacaoPrevia
  const motivoPausa = temInvalido
    ? 'Conta pausada: há campo inválido.'
    : semLance
      ? im.preco == null
        ? 'A fonte não publicou preço. Informe o lance para ver a conta.'
        : 'Informe o lance para ver a conta.'
      : validacaoPrevia
        ? 'Conta pausada: corrija o campo marcado.'
        : null
  const erroDoCampo = (c: Chave) => errosApi[c] ?? errosPrevia.campos[c] ?? null
  const v = resultado?.venda ?? null

  return (
    <div className="simular">
      <form className="folha simular__form" onSubmit={(e) => e.preventDefault()} aria-label="Premissas da simulação" noValidate>
        <div className="folha__topo">
          <div className="folha__titulos">
            <h2 className="folha__titulo">
              <Calculator size={15} aria-hidden className="folha__icone" /> Premissas
            </h2>
            <div className="folha__apoio">Os padrões são exemplos a confirmar, não verdade. Tudo é editável.</div>
          </div>
          <button
            type="button"
            className="botao botao--texto botao--pequeno"
            onClick={() => {
              setEditadas(sim.data ? { ...sim.data.padrao } : null)
              setErrosApi({})
              setRevelar(false)
              setNota('Padrões do imóvel restaurados. A simulação salva continua a mesma até você salvar.')
            }}
          >
            <RotateCcw size={14} aria-hidden /> Voltar ao padrão
          </button>
        </div>
        {GRUPOS.map((g) => {
          const campos = defs.data.premissas.filter((d) => d.grupo === g.id)
          const opcoes = defs.data.opcoes.filter((o) => OPCAO_GRUPO[o.chave] === g.id)
          if (!campos.length && !opcoes.length) return null
          const inativo = g.id === 'financiamento' && vista
          return (
            <fieldset key={g.id} className={cx('grupo-premissas', inativo && 'grupo-premissas--inativo')}>
              <legend className="grupo-premissas__titulo">
                {g.titulo}
                <span className="grupo-premissas__apoio">{inativo ? 'Sem efeito na compra à vista' : g.apoio}</span>
              </legend>
              <div className="grupo-premissas__campos">
                {opcoes.map((o) => (
                  <CampoOpcao key={o.chave} def={o} valor={premissas[o.chave] as string | undefined} aoMudar={(v) => mudar(o.chave, v)} />
                ))}
                {campos.map((d) => (
                  <CampoPremissa
                    key={d.chave}
                    def={d}
                    valor={premissas[d.chave] as number | null | undefined}
                    aoMudar={(v) => mudar(d.chave, v)}
                    aoValidar={(e) => validar(d.chave, e)}
                    desabilitado={inativo}
                    erro={erroDoCampo(d.chave)}
                    revelar={revelar}
                    ajuda={
                      d.chave === 'lance' && premissas.lance == null
                        ? im.preco == null
                          ? 'A fonte não publicou preço. Informe o lance para simular.'
                          : 'Informe o lance para simular.'
                        : null
                    }
                  />
                ))}
              </div>
            </fieldset>
          )
        })}
        <div className="simular__salvar">
          {resultado && (
            <button
              type="button"
              className="simular__resumo-movel"
              onClick={() => refResultado.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
              aria-label="Ver o resultado da simulação"
            >
              {pausada ? (
                <span className="apagado">{motivoPausa}</span>
              ) : v ? (
                <>
                  <span className={cx('num', v.lucro >= 0 ? 'texto-ok' : 'texto-erro')}>
                    {v.lucro < 0 ? 'Prejuízo ' : 'Lucro '}
                    {reais(Math.abs(v.lucro))}
                  </span>
                  <span className="num">ROI {porcentagem(v.roi_pct)}</span>
                </>
              ) : (
                <span className="num">Investimento {reais(resultado.investimento)}</span>
              )}
              <ChevronDown size={14} aria-hidden />
            </button>
          )}
          <div className="simular__estado" aria-live="polite">
            {nota ? (
              <span className={cx(temInvalido || Object.keys(errosApi).length ? 'texto-erro' : 'apagado')}>{nota}</span>
            ) : alterado ? (
              <span className="simular__alterado">Alterações não salvas</span>
            ) : sim.data.salva ? (
              <span className="apagado">
                Salva em <span className="num">{dataHora(sim.data.salva.quando)}</span>
              </span>
            ) : (
              <span className="apagado">Ainda não salva: estes são os padrões do imóvel.</span>
            )}
          </div>
          <button type="button" className="botao botao--primario" onClick={() => void salvar()} disabled={enviar.isPending} aria-busy={enviar.isPending}>
            <Save size={15} aria-hidden /> {enviar.isPending ? 'Salvando…' : 'Salvar simulação'}
          </button>
        </div>
      </form>

      <section
        ref={refResultado}
        className="folha simular__resultado"
        aria-label="Resultado da simulação"
        aria-busy={previa.isFetching}
      >
        <div className="folha__topo">
          <h2 className="folha__titulo">Resultado</h2>
          <span className="simular__calculando" aria-live="polite">
            {pausada ? (
              <span className="texto-alerta">{motivoPausa}</span>
            ) : previa.isFetching ? (
              <>
                <RefreshCw size={13} className="gira" aria-hidden /> Calculando…
              </>
            ) : falhaPrevia && resultado ? (
              <span className="texto-erro">Não deu para recalcular. Mostrando a última conta.</span>
            ) : null}
          </span>
        </div>
        {semLance && !resultado ? (
          <Vazio titulo="Informe o lance para ver a conta">
            {im.preco == null
              ? 'A fonte não publicou preço para este imóvel. Digite o lance que pretende dar no campo "Lance" e a conta aparece aqui.'
              : 'Digite o lance no campo "Lance" e a conta aparece aqui.'}
          </Vazio>
        ) : resultado ? (
          <div className={cx(pausada && 'resultado--pausado')}>
            <Resultado r={resultado} im={im} premissas={adiadas ?? premissas} />
          </div>
        ) : validacaoPrevia ? (
          <Vazio titulo="Corrija o campo marcado para ver a conta">{errosPrevia.resto.join(' ') || 'Um valor das premissas não foi aceito.'}</Vazio>
        ) : previa.isError ? (
          <ErroCarga compacto erro={previa.error} oque="o resultado" tentar={() => void previa.refetch()} />
        ) : (
          <EsqueletoBloco altura={360} />
        )}
      </section>
    </div>
  )
}
