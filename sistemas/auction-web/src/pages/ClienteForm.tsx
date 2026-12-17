/**
 * Cadastro e edição do cliente: só o que o match usa (sem CPF nem documento).
 * Erro aparece ao sair do campo e some assim que o valor volta a valer.
 */
import type { Client, ClientProfile, PropertyCategory, SaveClientRequest } from '@auction/shared'
import { ArrowLeft, Plus, X } from 'lucide-react'
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ehErroDaApi } from '../api/cliente'
import { chaves, useConsulta, useEnviar } from '../api/hooks'
import { rotas } from '../api/rotas'
import { CampoNumero } from '../components/Campos'
import { EsqueletoBloco, ErroCarga } from '../components/Estados'
import { CabecalhoPagina, Secao } from '../components/Pagina'
import { avisar, avisarErro } from '../lib/avisos'
import { numero } from '../lib/formato'
import { nomeProprio } from '../lib/imovel'
import { CATEGORIAS, PERFIS } from '../lib/rotulos'

const VAZIO: SaveClientRequest = {
  nome: '',
  telefone: null,
  perfil: 'familia',
  orcamento_max: null,
  desembolso_max: null,
  cidades: [],
  bairros: [],
  bairros_excluidos: [],
  categorias: [],
  area_min: null,
  area_max: null,
  quartos_min: null,
  vagas_min: null,
  precisa_financiamento: false,
  usa_fgts: false,
  aceita_parcelado: false,
  aceita_ocupado: false,
  aceita_judicial: true,
  desconto_min: null,
  prazo: null,
  observacao: null,
  honorario_pct: null,
}

function doCliente(c: Client): SaveClientRequest {
  const { id: _i, arquivado: _a, arquivado_em: _ae, criado_em: _c, atualizado_em: _u, ...desejo } = c
  return desejo
}

const lista = (t: string) =>
  t
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean)

/** Cidades como na triagem: escolhe da lista (com quantos imóveis cada uma tem hoje). */
function CampoCidades({ valor, aoMudar }: { valor: string[]; aoMudar: (v: string[]) => void }) {
  const id = useId()
  const [texto, setTexto] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const opcoes = useConsulta(chaves.opcoes, () => rotas.getPropertyOptions())
  const cidades = opcoes.data?.cidades ?? []
  const entrada = useRef<HTMLInputElement>(null)
  const semAcento = (t: string) =>
    t
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .trim()
  const adicionar = () => {
    const t = texto.trim()
    if (!t) return
    const achada = cidades.find((c) => semAcento(c.valor) === semAcento(t))
    if (!achada) {
      setErro(cidades.length ? `“${t}” não tem imóvel na base hoje. Escolha uma cidade da lista.` : null)
      if (cidades.length) return
    }
    const nome = achada?.valor ?? t
    if (!valor.some((v) => semAcento(v) === semAcento(nome))) aoMudar([...valor, nome])
    setTexto('')
    setErro(null)
    entrada.current?.focus()
  }
  return (
    <div className="campo">
      <label className="campo__rotulo" htmlFor={id}>
        Cidades
      </label>
      <div className="campo-cidades">
        <input
          ref={entrada}
          id={id}
          className="entrada"
          list={`${id}-lista`}
          value={texto}
          autoComplete="off"
          aria-describedby={`${id}-ajuda${erro ? ` ${id}-erro` : ''}`}
          aria-invalid={erro ? true : undefined}
          onChange={(e) => {
            setTexto(e.target.value)
            if (erro) setErro(null)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              adicionar()
            }
          }}
        />
        <datalist id={`${id}-lista`}>
          {cidades.map((c) => (
            <option key={c.valor} value={c.valor}>
              {numero(c.n)} imóveis
            </option>
          ))}
        </datalist>
        <button type="button" className="botao botao--secundario" onClick={adicionar} disabled={!texto.trim()}>
          <Plus size={15} aria-hidden /> Adicionar
        </button>
      </div>
      <span className="campo__ajuda" id={`${id}-ajuda`}>
        Digite e escolha da lista. Sem cidade, vale qualquer uma.
      </span>
      {erro && (
        <span className="campo__erro" id={`${id}-erro`} role="alert">
          {erro}
        </span>
      )}
      {valor.length > 0 && (
        <ul className="etiquetas" aria-label="Cidades escolhidas">
          {valor.map((c) => (
            <li key={c} className="etiqueta">
              {nomeProprio(c)}
              <button type="button" className="etiqueta__tirar" aria-label={`Tirar ${nomeProprio(c)}`} onClick={() => aoMudar(valor.filter((x) => x !== c))}>
                <X size={13} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function Formulario({ inicial, clienteId }: { inicial: SaveClientRequest; clienteId: number | null }) {
  const [d, setD] = useState<SaveClientRequest>(inicial)
  const [bairros, setBairros] = useState((inicial.bairros ?? []).join(', '))
  const [excluidos, setExcluidos] = useState((inicial.bairros_excluidos ?? []).join(', '))
  const [nomeTocado, setNomeTocado] = useState(false)
  const [tentou, setTentou] = useState(false)
  const [errosNumero, setErrosNumero] = useState<Record<string, string | null>>({})
  const [erroApi, setErroApi] = useState<string[]>([])
  const enviar = useEnviar()
  const navegar = useNavigate()
  const id = useId()
  const nomeRef = useRef<HTMLInputElement>(null)
  const ajustes = useConsulta(chaves.ajustes, () => rotas.getSettings())
  const mudar = (p: Partial<SaveClientRequest>) => setD((x) => ({ ...x, ...p }))
  const validar = (chave: string) => (erro: string | null) => setErrosNumero((e) => (e[chave] === erro ? e : { ...e, [chave]: erro }))

  const erroNome = !d.nome.trim() ? 'Escreva o nome ou apelido do cliente.' : null
  const erroArea = d.area_min != null && d.area_max != null && d.area_min > d.area_max ? 'A área mínima está maior que a máxima.' : null
  const temErro = Boolean(erroNome || erroArea || Object.values(errosNumero).some(Boolean))

  const salvar = async (e: FormEvent) => {
    e.preventDefault()
    setTentou(true)
    setErroApi([])
    if (temErro) {
      if (erroNome) nomeRef.current?.focus()
      return
    }
    const corpo: SaveClientRequest = { ...d, nome: d.nome.trim(), bairros: lista(bairros), bairros_excluidos: lista(excluidos) }
    try {
      const salvo = await enviar.mutateAsync(() => (clienteId ? rotas.updateClient(clienteId, corpo) : rotas.createClient(corpo)))
      avisar({
        tipo: 'ok',
        texto: clienteId ? `${salvo.nome}: alterações gravadas` : `${salvo.nome} cadastrado`,
        detalhe: clienteId ? 'A versão anterior fica guardada.' : 'Os imóveis que casam já estão na página dele.',
      })
      navegar(`/clientes/${salvo.id}`)
    } catch (erro) {
      if (ehErroDaApi(erro) && erro.status === 400) setErroApi(erro.mensagens)
      else avisarErro(erro, 'O cliente não foi gravado')
    }
  }

  const padrao = ajustes.data?.honorario_pct_padrao
  return (
    <form className="cliente-form" onSubmit={(e) => void salvar(e)} noValidate>
      <Secao titulo="Quem é" atraso={1}>
        <div className="cliente-form__grade">
          <div className="campo">
            <label className="campo__rotulo" htmlFor={`${id}-nome`}>
              Nome ou apelido
            </label>
            <input
              ref={nomeRef}
              id={`${id}-nome`}
              className="entrada"
              maxLength={60}
              value={d.nome}
              autoComplete="off"
              aria-invalid={(nomeTocado || tentou) && erroNome ? true : undefined}
              aria-describedby={(nomeTocado || tentou) && erroNome ? `${id}-nome-erro` : `${id}-nome-ajuda`}
              onChange={(e) => mudar({ nome: e.target.value })}
              onBlur={() => setNomeTocado(true)}
              autoFocus={!clienteId}
            />
            {(nomeTocado || tentou) && erroNome ? (
              <span className="campo__erro" id={`${id}-nome-erro`} role="alert">
                {erroNome}
              </span>
            ) : (
              <span className="campo__ajuda" id={`${id}-nome-ajuda`}>
                Primeiro nome basta. Sem CPF nem documento.
              </span>
            )}
          </div>
          <div className="campo">
            <label className="campo__rotulo" htmlFor={`${id}-telefone`}>
              WhatsApp (opcional)
            </label>
            <input
              id={`${id}-telefone`}
              className="entrada"
              inputMode="tel"
              maxLength={30}
              value={d.telefone ?? ''}
              onChange={(e) => mudar({ telefone: e.target.value || null })}
            />
          </div>
        </div>
        <fieldset className="cliente-form__perfis">
          <legend className="campo__rotulo">Perfil</legend>
          <div className="perfis">
            {PERFIS.map((p) => (
              <label key={p.id} className="perfil-opcao">
                <input type="radio" name={`${id}-perfil`} checked={d.perfil === p.id} onChange={() => mudar({ perfil: p.id as ClientProfile })} />
                <span>
                  <strong>{p.rotulo}</strong>
                  {p.ajuda && <span className="perfil-opcao__ajuda">{p.ajuda}</span>}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      </Secao>

      <Secao titulo="O que procura" atraso={2} apoio="Cidade e tipo usam os mesmos filtros da triagem. O resto vira critério: confere, a confirmar ou fica de fora.">
        <CampoCidades valor={d.cidades ?? []} aoMudar={(cidades) => mudar({ cidades })} />
        <fieldset className="cliente-form__tipos">
          <legend className="campo__rotulo">Tipo de imóvel</legend>
          <div className="tipos">
            {(Object.keys(CATEGORIAS) as PropertyCategory[]).map((k) => (
              <label key={k} className="marcar">
                <input
                  type="checkbox"
                  checked={(d.categorias ?? []).includes(k)}
                  onChange={(e) => mudar({ categorias: e.target.checked ? [...(d.categorias ?? []), k] : (d.categorias ?? []).filter((x) => x !== k) })}
                />
                <span>{CATEGORIAS[k]}</span>
              </label>
            ))}
          </div>
          <span className="campo__ajuda">Nenhum marcado: qualquer tipo.</span>
        </fieldset>
        <div className="cliente-form__grade">
          <div className="campo">
            <label className="campo__rotulo" htmlFor={`${id}-bairros`}>
              Bairros que quer (opcional)
            </label>
            <input id={`${id}-bairros`} className="entrada" value={bairros} onChange={(e) => setBairros(e.target.value)} aria-describedby={`${id}-bairros-ajuda`} />
            <span className="campo__ajuda" id={`${id}-bairros-ajuda`}>
              Separe por vírgula. Parte do nome basta (“Rudge” acha “Rudge Ramos”).
            </span>
          </div>
          <div className="campo">
            <label className="campo__rotulo" htmlFor={`${id}-excluidos`}>
              Bairros que não quer (opcional)
            </label>
            <input id={`${id}-excluidos`} className="entrada" value={excluidos} onChange={(e) => setExcluidos(e.target.value)} />
          </div>
        </div>
        <div className="cliente-form__grade cliente-form__grade--4">
          <div className="campo">
            <label className="campo__rotulo" htmlFor={`${id}-area-min`}>
              Área mínima
            </label>
            <CampoNumero id={`${id}-area-min`} valor={d.area_min} aoMudar={(v) => mudar({ area_min: v })} aoValidar={validar('area_min')} sufixo="m²" casas={0} revelarErro={tentou} />
          </div>
          <div className="campo">
            <label className="campo__rotulo" htmlFor={`${id}-area-max`}>
              Área máxima
            </label>
            <CampoNumero
              id={`${id}-area-max`}
              valor={d.area_max}
              aoMudar={(v) => mudar({ area_max: v })}
              aoValidar={validar('area_max')}
              sufixo="m²"
              casas={0}
              revelarErro={tentou}
              erroExterno={erroArea}
            />
          </div>
          <div className="campo">
            <label className="campo__rotulo" htmlFor={`${id}-quartos`}>
              Quartos, no mínimo
            </label>
            <CampoNumero id={`${id}-quartos`} valor={d.quartos_min} aoMudar={(v) => mudar({ quartos_min: v })} aoValidar={validar('quartos')} casas={0} maximo={20} revelarErro={tentou} />
          </div>
          <div className="campo">
            <label className="campo__rotulo" htmlFor={`${id}-vagas`}>
              Vagas, no mínimo
            </label>
            <CampoNumero id={`${id}-vagas`} valor={d.vagas_min} aoMudar={(v) => mudar({ vagas_min: v })} aoValidar={validar('vagas')} casas={0} maximo={20} revelarErro={tentou} />
          </div>
        </div>
        <p className="campo__ajuda">Quartos e vagas são lidos na descrição do anúncio. Quando ela não diz, o imóvel fica “a confirmar”.</p>
      </Secao>

      <Secao titulo="Dinheiro e condições" atraso={3}>
        <div className="cliente-form__grade cliente-form__grade--3">
          <div className="campo">
            <label className="campo__rotulo" htmlFor={`${id}-orcamento`}>
              Lance máximo
            </label>
            <CampoNumero id={`${id}-orcamento`} valor={d.orcamento_max} aoMudar={(v) => mudar({ orcamento_max: v })} aoValidar={validar('orcamento')} prefixo="R$" casas={0} revelarErro={tentou} />
            <span className="campo__ajuda">Acima disso, o imóvel fica de fora.</span>
          </div>
          <div className="campo">
            <label className="campo__rotulo" htmlFor={`${id}-desembolso`}>
              Desembolso total (opcional)
            </label>
            <CampoNumero id={`${id}-desembolso`} valor={d.desembolso_max} aoMudar={(v) => mudar({ desembolso_max: v })} aoValidar={validar('desembolso')} prefixo="R$" casas={0} revelarErro={tentou} />
            <span className="campo__ajuda">Referência para a conversa; não filtra.</span>
          </div>
          <div className="campo">
            <label className="campo__rotulo" htmlFor={`${id}-desconto`}>
              Desconto mínimo (opcional)
            </label>
            <CampoNumero id={`${id}-desconto`} valor={d.desconto_min} aoMudar={(v) => mudar({ desconto_min: v })} aoValidar={validar('desconto')} sufixo="%" casas={0} maximo={100} revelarErro={tentou} />
          </div>
        </div>
        <fieldset className="cliente-form__marcar">
          <legend className="campo__rotulo">Como vai pagar</legend>
          <label className="marcar marcar--alto">
            <input type="checkbox" checked={Boolean(d.precisa_financiamento)} onChange={(e) => mudar({ precisa_financiamento: e.target.checked })} />
            <span>
              Precisa de financiamento
              <span className="marcar__ajuda">Fica de fora o que a fonte diz que não financia ou é só à vista; sem informação, “a confirmar”.</span>
            </span>
          </label>
          <label className="marcar marcar--alto">
            <input type="checkbox" checked={Boolean(d.usa_fgts)} onChange={(e) => mudar({ usa_fgts: e.target.checked })} />
            <span>Vai usar FGTS</span>
          </label>
          <label className="marcar marcar--alto">
            <input type="checkbox" checked={Boolean(d.aceita_parcelado)} onChange={(e) => mudar({ aceita_parcelado: e.target.checked })} />
            <span>
              Aceita parcelado do leiloeiro
              <span className="marcar__ajuda">Vale como alternativa ao financiamento.</span>
            </span>
          </label>
        </fieldset>
        <fieldset className="cliente-form__marcar">
          <legend className="campo__rotulo">Aceita</legend>
          <label className="marcar marcar--alto">
            <input type="checkbox" checked={Boolean(d.aceita_ocupado)} onChange={(e) => mudar({ aceita_ocupado: e.target.checked })} />
            <span>
              Imóvel ocupado
              <span className="marcar__ajuda">Desmarcado: ocupado fica de fora e “não informado” fica a confirmar.</span>
            </span>
          </label>
          <label className="marcar marcar--alto">
            <input type="checkbox" checked={d.aceita_judicial ?? true} onChange={(e) => mudar({ aceita_judicial: e.target.checked })} />
            <span>Leilão judicial</span>
          </label>
        </fieldset>
        <div className="cliente-form__grade cliente-form__grade--3">
          <div className="campo">
            <label className="campo__rotulo" htmlFor={`${id}-prazo`}>
              Quer comprar até (opcional)
            </label>
            <input id={`${id}-prazo`} className="entrada" type="date" value={d.prazo ?? ''} onChange={(e) => mudar({ prazo: e.target.value || null })} />
          </div>
          <div className="campo">
            <label className="campo__rotulo" htmlFor={`${id}-honorario`}>
              Honorário deste cliente
            </label>
            <CampoNumero
              id={`${id}-honorario`}
              valor={d.honorario_pct}
              aoMudar={(v) => mudar({ honorario_pct: v })}
              aoValidar={validar('honorario')}
              sufixo="%"
              casas={1}
              maximo={100}
              placeholder={padrao !== undefined ? numero(padrao, padrao % 1 ? 1 : 0) : undefined}
              revelarErro={tentou}
            />
            <span className="campo__ajuda">Vazio: o padrão ({padrao !== undefined ? `${numero(padrao, padrao % 1 ? 1 : 0)}%` : 'dos ajustes'}).</span>
          </div>
        </div>
        <div className="campo">
          <label className="campo__rotulo" htmlFor={`${id}-obs`}>
            Observação (opcional)
          </label>
          <textarea
            id={`${id}-obs`}
            className="entrada cliente-form__obs"
            rows={3}
            maxLength={1000}
            value={d.observacao ?? ''}
            onChange={(e) => mudar({ observacao: e.target.value || null })}
            aria-describedby={`${id}-obs-ajuda`}
          />
          <span className="campo__ajuda" id={`${id}-obs-ajuda`}>
            Número com cara de CPF é gravado mascarado.
          </span>
        </div>
      </Secao>

      {erroApi.length > 0 && (
        <div className="vazio vazio--erro vazio--compacto" role="alert">
          <div className="vazio__titulo">A API não aceitou o cadastro</div>
          <div className="vazio__texto">{erroApi.join(' ')}</div>
        </div>
      )}
      {tentou && temErro && (
        <p className="campo__erro" role="alert">
          Corrija os campos marcados para gravar.
        </p>
      )}
      <div className="cliente-form__acoes">
        <Link to={clienteId ? `/clientes/${clienteId}` : '/clientes'} className="botao botao--texto">
          Cancelar
        </Link>
        <button type="submit" className="botao botao--primario" disabled={enviar.isPending}>
          {clienteId ? 'Gravar alterações' : 'Cadastrar cliente'}
        </button>
      </div>
    </form>
  )
}

export function ClienteForm() {
  const { id: idTexto } = useParams()
  const id = idTexto ? Number(idTexto) : null
  const cliente = useConsulta(chaves.cliente(id ?? 0), () => rotas.getClient(id ?? 0), { habilitado: id !== null })
  const titulo = id ? `Editar ${cliente.data?.nome ?? 'cliente'}` : 'Novo cliente'
  useEffect(() => {
    document.title = `${titulo} · Auction Intelligence`
  }, [titulo])
  return (
    <div className="pagina pagina--estreita">
      <Link to={id ? `/clientes/${id}` : '/clientes'} className="ficha__voltar">
        <ArrowLeft size={15} aria-hidden /> {id ? 'Voltar para o cliente' : 'Voltar para os clientes'}
      </Link>
      <CabecalhoPagina
        titulo={titulo}
        apoio="O que o cliente procura vira critério do match. Nada é apagado: cada alteração guarda a versão anterior."
      />
      {id === null ? (
        <Formulario inicial={VAZIO} clienteId={null} />
      ) : cliente.isError && !cliente.data ? (
        <ErroCarga erro={cliente.error} oque="o cliente" tentar={() => void cliente.refetch()} />
      ) : !cliente.data ? (
        <EsqueletoBloco altura={260} quantos={3} />
      ) : (
        <Formulario key={cliente.data.atualizado_em} inicial={doCliente(cliente.data)} clienteId={cliente.data.id} />
      )}
    </div>
  )
}
