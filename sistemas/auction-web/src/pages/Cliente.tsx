/**
 * Página do cliente: o que ele procura, os imóveis que casam hoje (os novos desde ontem em
 * destaque, com o que falta confirmar) e o funil dele, com o honorário em jogo.
 */
import type { Client, FunnelEntry, MatchGroup, MatchOrder, MatchWindow } from '@auction/shared'
import { Archive, ArrowLeft, Ban, CalendarClock, CircleHelp, HandCoins, Inbox, ListChecks, Pencil, RotateCcw, Undo2, UserRound } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ehErroDaApi } from '../api/cliente'
import { chaves, useConsulta, useEnviar } from '../api/hooks'
import { rotas } from '../api/rotas'
import { Chip } from '../components/Chips'
import { EsqueletoBloco, ErroCarga, Vazio } from '../components/Estados'
import { CabecalhoPagina, Fato, Secao } from '../components/Pagina'
import { Paginacao } from '../components/Paginacao'
import { avisar, avisarErro } from '../lib/avisos'
import { area, data, dataHora, numero, plural, porcentagem, reais } from '../lib/formato'
import { nomeProprio } from '../lib/imovel'
import { CATEGORIAS, perfil } from '../lib/rotulos'
import { useAgora } from '../lib/uteis'
import { MatchItem } from './clientes/MatchItem'
import { LinhaFunil } from './clientes/Partes'

const POR_PAGINA = 20

const ORDENS_MATCH: { valor: MatchOrder; rotulo: string }[] = [
  { valor: 'praca', rotulo: 'Praça mais próxima' },
  { valor: 'aderencia', rotulo: 'Menos a confirmar primeiro' },
  { valor: 'desconto', rotulo: 'Maior desconto' },
  { valor: 'novos', rotulo: 'Novos primeiro' },
]

type Janela = 'ontem' | '7d' | 'todos'

const GRUPOS: { valor: MatchGroup; rotulo: string; ajuda: string }[] = [
  { valor: 'principal', rotulo: 'Principal', ajuda: 'Inclui o que tem algo a confirmar.' },
  { valor: 'confere', rotulo: 'Só o que confere tudo', ajuda: 'Nada a confirmar: tudo o que ele pediu está escrito na fonte.' },
  {
    valor: 'desconto_a_confirmar',
    rotulo: 'Desconto a confirmar',
    ajuda: 'A fonte não publica avaliação: o desconto mínimo que ele pediu não dá para provar. Ficam à parte.',
  },
]

const sim = (v: boolean) => (v ? 'sim' : 'não')
const faixa = (min: number | null, max: number | null, fmt: (v: number) => string) =>
  min === null && max === null ? 'qualquer' : `${min !== null ? fmt(min) : 'sem mínimo'} a ${max !== null ? fmt(max) : 'sem teto'}`

function Desejo({ c, padraoHonorario }: { c: Client; padraoHonorario: number | undefined }) {
  return (
    <Secao titulo="O que procura" icone={UserRound} id="desejo" atraso={1}>
      <dl className="fatos fatos--lista">
        <Fato rotulo="Lance máximo" mono>
          {c.orcamento_max !== null ? reais(c.orcamento_max) : 'sem limite'}
        </Fato>
        {c.desembolso_max !== null && (
          <Fato rotulo="Desembolso total" mono>
            até {reais(c.desembolso_max)}
          </Fato>
        )}
        <Fato rotulo="Cidades">{c.cidades.length ? c.cidades.map(nomeProprio).join(', ') : 'qualquer'}</Fato>
        {(c.bairros.length > 0 || c.bairros_excluidos.length > 0) && (
          <Fato rotulo="Bairros">
            {c.bairros.length ? c.bairros.join(', ') : 'qualquer'}
            {c.bairros_excluidos.length > 0 && <span className="apagado"> · menos {c.bairros_excluidos.join(', ')}</span>}
          </Fato>
        )}
        <Fato rotulo="Tipo">{c.categorias.length ? c.categorias.map((x) => CATEGORIAS[x]).join(', ') : 'qualquer'}</Fato>
        <Fato rotulo="Área">{faixa(c.area_min, c.area_max, area)}</Fato>
        <Fato rotulo="Quartos · vagas">
          {c.quartos_min ? `${c.quartos_min}+ quartos` : 'quartos: tanto faz'} · {c.vagas_min ? `${c.vagas_min}+ vagas` : 'vaga: tanto faz'}
        </Fato>
        <Fato rotulo="Desconto mínimo">{c.desconto_min !== null ? porcentagem(c.desconto_min, 0) : 'qualquer'}</Fato>
        <Fato rotulo="Pagamento">
          {c.precisa_financiamento ? 'precisa financiar' : 'não precisa financiar'}
          {c.usa_fgts && ' · usa FGTS'}
          {c.aceita_parcelado && ' · aceita parcelado'}
        </Fato>
        <Fato rotulo="Aceita ocupado">{sim(c.aceita_ocupado)}</Fato>
        <Fato rotulo="Aceita judicial">{sim(c.aceita_judicial)}</Fato>
        {c.prazo && <Fato rotulo="Compra até">{data(c.prazo)}</Fato>}
        {c.telefone && <Fato rotulo="WhatsApp">{c.telefone}</Fato>}
        <Fato rotulo="Honorário">
          {c.honorario_pct !== null
            ? porcentagem(c.honorario_pct, c.honorario_pct % 1 ? 1 : 0)
            : padraoHonorario !== undefined
              ? `${porcentagem(padraoHonorario, padraoHonorario % 1 ? 1 : 0)} (o padrão)`
              : 'o padrão'}
        </Fato>
        {c.observacao && <Fato rotulo="Observação">{c.observacao}</Fato>}
      </dl>
    </Secao>
  )
}

function Matches({ c }: { c: Client }) {
  const [params, setParams] = useSearchParams()
  const agora = useAgora(60_000)
  const janela: Janela = params.get('janela') === '7d' ? '7d' : params.get('janela') === 'todos' ? 'todos' : 'ontem'
  const ordem = (ORDENS_MATCH.find((o) => o.valor === params.get('ordem'))?.valor ?? 'praca') as MatchOrder
  const pagina = Math.max(1, Math.floor(Number(params.get('pagina')) || 1))
  const grupos = GRUPOS.filter((g) => g.valor !== 'desconto_a_confirmar' || c.desconto_min !== null)
  const grupo = grupos.find((g) => g.valor === params.get('grupo'))?.valor ?? 'principal'
  const desde: MatchWindow = janela === '7d' ? '7d' : 'ontem'
  const consulta = {
    desde,
    grupo,
    so_mudancas: janela === 'todos' ? (0 as const) : (1 as const),
    ordem,
    limite: POR_PAGINA,
    deslocamento: (pagina - 1) * POR_PAGINA,
  }
  const lista = useConsulta([...chaves.matches(c.id), consulta], () => rotas.getClientMatches(c.id, consulta), { manterAnterior: true })
  const mudar = (p: Record<string, string | null>) => {
    const novo = new URLSearchParams(params)
    for (const [k, v] of Object.entries(p)) {
      if (v === null) novo.delete(k)
      else novo.set(k, v)
    }
    if (!('pagina' in p)) novo.delete('pagina')
    setParams(novo, { replace: true })
  }
  const r = lista.data
  const tudoNovo = r?.primeira_coleta && r.desde && r.primeira_coleta >= r.desde

  return (
    <Secao
      titulo="Imóveis que casam"
      icone={ListChecks}
      id="matches"
      atraso={2}
      apoio="Mesmo filtro da triagem (cidade e tipo), mais o resto do que o cliente pediu. O que a fonte não informa aparece marcado “a confirmar”, nunca escondido."
    >
      <div className="matches__barra">
        <div className="pagamento-rapido" role="group" aria-label="Quais imóveis mostrar">
          <button type="button" className="pilula" aria-pressed={janela === 'ontem'} onClick={() => mudar({ janela: null })}>
            Novos ou mudaram desde ontem
            {r && janela === 'ontem' && <span className="pilula__qtd num">{numero(r.novos)}</span>}
          </button>
          <button type="button" className="pilula" aria-pressed={janela === '7d'} onClick={() => mudar({ janela: '7d' })}>
            Na semana
          </button>
          <button type="button" className="pilula" aria-pressed={janela === 'todos'} onClick={() => mudar({ janela: 'todos' })}>
            Todos que casam
            {r && <span className="pilula__qtd num">{numero(r.total)}</span>}
          </button>
        </div>
        <label className="triagem__ordem">
          <span>Lista</span>
          <select className="selecao" value={grupo} onChange={(e) => mudar({ grupo: e.target.value === 'principal' ? null : e.target.value })}>
            {grupos.map((g) => (
              <option key={g.valor} value={g.valor}>
                {g.rotulo}
                {r ? ` (${numero(r.grupos[g.valor])})` : ''}
              </option>
            ))}
          </select>
        </label>
        <label className="triagem__ordem">
          <span>Ordenar</span>
          <select className="selecao" value={ordem} onChange={(e) => mudar({ ordem: e.target.value === 'praca' ? null : e.target.value })}>
            {ORDENS_MATCH.map((o) => (
              <option key={o.valor} value={o.valor}>
                {o.rotulo}
              </option>
            ))}
          </select>
        </label>
      </div>

      {r && (
        <p className="matches__resumo" aria-live="polite">
          <strong className="num">{numero(r.total)}</strong> {r.total === 1 ? 'imóvel casa' : 'imóveis casam'} com {c.nome}
          {r.total > 0 && (
            <>
              {' '}
              · <span className="num">{numero(r.total - r.a_confirmar)}</span> sem nada a confirmar ·{' '}
              <span className="num">{numero(r.a_confirmar)}</span> com algo a confirmar
            </>
          )}
          {janela !== 'todos' && (
            <>
              {' '}
              · mostrando os <span className="num">{numero(r.total_lista)}</span> novos ou que mudaram desde{' '}
              <span className="num">{r.desde ? dataHora(r.desde) : ''}</span>
            </>
          )}
          {grupo !== 'principal' && <> · {GRUPOS.find((g) => g.valor === grupo)?.ajuda}</>}
        </p>
      )}
      {r && grupo === 'principal' && r.grupos.desconto_a_confirmar > 0 && (
        <p className="ressalva ressalva--suave" role="note">
          <CircleHelp size={16} aria-hidden />
          <span>
            <span className="num">{numero(r.grupos.desconto_a_confirmar)}</span> sem avaliação na fonte (desconto a confirmar) ficam à parte, para
            não se misturar com o desconto confirmado.{' '}
            <button type="button" className="botao-link" onClick={() => mudar({ grupo: 'desconto_a_confirmar' })}>
              Ver esses
            </button>
          </span>
        </p>
      )}
      {tudoNovo && janela !== 'todos' && (
        <p className="ressalva ressalva--suave" role="note">
          <CalendarClock size={16} aria-hidden />
          <span>
            A base começou em <span className="num">{dataHora(r.primeira_coleta)}</span>. A primeira coleta de cada fonte (ou região) é a
            base inicial e não conta como “novo”: aqui entra o que apareceu depois dela ou mudou de preço ou de dados.
          </span>
        </p>
      )}

      {lista.isError && !r ? (
        <ErroCarga erro={lista.error} oque="os imóveis que casam" tentar={() => void lista.refetch()} compacto />
      ) : !r ? (
        <EsqueletoBloco altura={200} quantos={3} />
      ) : r.itens.length === 0 ? (
        <Vazio
          icone={Inbox}
          compacto
          titulo={janela === 'todos' ? 'Nenhum imóvel casa hoje' : 'Nada novo para este cliente'}
          acao={
            janela !== 'todos' ? (
              <button type="button" className="botao botao--secundario botao--pequeno" onClick={() => mudar({ janela: 'todos' })}>
                Ver todos que casam ({numero(r.total)})
              </button>
            ) : (
              <Link to={`/clientes/${c.id}/editar`} className="botao botao--secundario botao--pequeno">
                <Pencil size={14} aria-hidden /> Rever o que ele procura
              </Link>
            )
          }
        >
          {janela !== 'todos'
            ? 'Nenhum imóvel entrou ou mudou de preço desde então, dentro do que ele procura.'
            : 'Veja abaixo o que ficou de fora e por quê: às vezes um limite (orçamento, quartos, ocupação) corta quase tudo.'}
        </Vazio>
      ) : (
        <ul className="matches__lista" aria-busy={lista.isFetching || undefined}>
          {r.itens.map((m, i) => (
            <MatchItem key={m.imovel.id} m={m} cliente={c} agora={agora} indice={i} />
          ))}
        </ul>
      )}
      {r && (
        <Paginacao
          atual={pagina}
          total={Math.ceil(r.total_lista / POR_PAGINA)}
          irPara={(p) => {
            mudar({ pagina: p > 1 ? String(p) : null })
            document.getElementById('matches')?.scrollIntoView({ block: 'start' })
          }}
        />
      )}
      {r && r.fora.length > 0 && (
        <details className="fora">
          <summary>
            Ficaram de fora <span className="num">{numero(r.fora.reduce((s, f) => s + f.n, 0))}</span> imóveis da cidade e do tipo
            dele: ver por quê
          </summary>
          <ul className="fora__lista">
            {r.fora.map((f) => (
              <li key={f.motivo}>
                <span>{f.motivo}</span>
                <span className="num">{numero(f.n)}</span>
              </li>
            ))}
          </ul>
          <p className="apagado fora__nota">
            Só sai da lista o que a fonte diz e contraria o pedido. O que a fonte não diz fica, marcado “a confirmar”.
          </p>
        </details>
      )}
    </Secao>
  )
}

function Reabrir({ e }: { e: FunnelEntry }) {
  const enviar = useEnviar()
  const reabrir = async () => {
    try {
      await enviar.mutateAsync(() => rotas.moveFunnel(e.cliente_id, { imovel_id: e.imovel.id, etapa: 'reaberto' }))
      avisar({ tipo: 'ok', texto: `Voltou para as sugestões de ${e.cliente_nome}` })
    } catch (erro) {
      avisarErro(erro, 'Não deu para reabrir')
    }
  }
  return (
    <button type="button" className="botao botao--texto botao--pequeno" onClick={() => void reabrir()} disabled={enviar.isPending}>
      <Undo2 size={14} aria-hidden /> Voltar às sugestões
    </button>
  )
}

function FunilDoCliente({ c }: { c: Client }) {
  const agora = useAgora(60_000)
  const funil = useConsulta([...chaves.funil, { cliente: c.id }], () => rotas.getFunnel({ cliente: c.id }))
  const f = funil.data
  return (
    <Secao
      titulo={`Funil de ${c.nome}`}
      icone={HandCoins}
      id="funil-cliente"
      atraso={3}
      apoio={
        f && f.itens.length > 0 ? (
          <>
            Em jogo: <strong className="num">{reais(f.em_jogo.honorario)}</strong> em {plural(f.em_jogo.n, 'imóvel', 'imóveis')}
            {f.em_jogo.estimados > 0 && <> ({f.em_jogo.estimados} pelo preço da fonte, sem lance informado)</>}
            {f.arrematado.n > 0 && (
              <>
                {' '}
                · arrematado: <strong className="num">{reais(f.arrematado.honorario)}</strong>
              </>
            )}
          </>
        ) : undefined
      }
    >
      {funil.isError && !f ? (
        <ErroCarga erro={funil.error} oque="o funil" tentar={() => void funil.refetch()} compacto />
      ) : !f ? (
        <EsqueletoBloco altura={80} quantos={2} />
      ) : f.itens.length === 0 ? (
        <Vazio icone={HandCoins} compacto titulo="Nada ofertado ainda">
          Use “Ofertar para {c.nome}” num imóvel que casa: ele sai das sugestões e entra aqui, com o honorário estimado.
        </Vazio>
      ) : (
        <ul className="funil-lista">
          {f.itens.map((e) => (
            <LinhaFunil key={e.imovel.id} e={e} agora={agora} />
          ))}
        </ul>
      )}
      {f && f.descartados.length > 0 && (
        <details className="fora">
          <summary>
            <Ban size={13} aria-hidden /> Descartados só para {c.nome}: <span className="num">{f.descartados.length}</span>
          </summary>
          <ul className="fora__lista">
            {f.descartados.map((e) => (
              <li key={e.imovel.id}>
                <Link to={`/imoveis/${e.imovel.id}`} state={{ de: `/clientes/${c.id}` }}>
                  {CATEGORIAS[e.imovel.categoria ?? 'outros']} em {nomeProprio(e.imovel.cidade)}
                  {e.imovel.bairro && ` · ${nomeProprio(e.imovel.bairro)}`}
                </Link>
                <span className="apagado">{motivoDoDescarte(e) ? `“${motivoDoDescarte(e)}”` : 'sem motivo anotado'}</span>
                <Reabrir e={e} />
              </li>
            ))}
          </ul>
        </details>
      )}
    </Secao>
  )
}

/** O motivo do último "Não serve" (Bairro, Preço, Débitos...). */
function motivoDoDescarte(e: FunnelEntry): string | null {
  return [...e.historico].reverse().find((h) => h.etapa === 'descartado')?.motivo ?? null
}

export function Cliente() {
  const { id: idTexto } = useParams()
  const id = Number(idTexto)
  const valido = Number.isInteger(id) && id > 0
  const enviar = useEnviar()
  const cliente = useConsulta(chaves.cliente(id), () => rotas.getClient(id), { habilitado: valido })
  const ajustes = useConsulta(chaves.ajustes, () => rotas.getSettings())
  const [confirmar, setConfirmar] = useState(false)
  const c = cliente.data
  useEffect(() => {
    if (!valido || (cliente.isError && ehErroDaApi(cliente.error) && cliente.error.naoEncontrado))
      document.title = 'Cliente não encontrado · Auction Intelligence'
  }, [valido, cliente.isError, cliente.error])

  const arquivar = async (sim: boolean) => {
    try {
      await enviar.mutateAsync(() => (sim ? rotas.archiveClient(id) : rotas.unarchiveClient(id)))
      setConfirmar(false)
      avisar({
        tipo: 'ok',
        texto: sim ? `${c?.nome ?? 'Cliente'} arquivado` : `${c?.nome ?? 'Cliente'} reativado`,
        detalhe: sim ? 'Nada foi apagado: o cadastro e o funil continuam guardados.' : undefined,
        acao: sim ? { rotulo: 'Desfazer', fazer: () => void arquivar(false) } : undefined,
      })
    } catch (erro) {
      avisarErro(erro, sim ? 'Não deu para arquivar' : 'Não deu para reativar')
    }
  }

  if (!valido || (cliente.isError && ehErroDaApi(cliente.error) && cliente.error.naoEncontrado)) {
    return (
      <div className="pagina">
        <Vazio
          icone={UserRound}
          titulo="Cliente não encontrado"
          acao={
            <Link to="/clientes" className="botao botao--secundario">
              Voltar para os clientes
            </Link>
          }
        >
          O número {idTexto} não corresponde a nenhum cliente. Cliente arquivado continua aqui: confira em “Com os arquivados”.
        </Vazio>
      </div>
    )
  }
  if (cliente.isError && !c) {
    return (
      <div className="pagina">
        <ErroCarga erro={cliente.error} oque="o cliente" tentar={() => void cliente.refetch()} />
      </div>
    )
  }
  if (!c) {
    return (
      <div className="pagina">
        <EsqueletoBloco altura={110} />
        <EsqueletoBloco altura={320} quantos={2} />
      </div>
    )
  }

  return (
    <div className="pagina">
      <Link to="/clientes" className="ficha__voltar">
        <ArrowLeft size={15} aria-hidden /> Voltar para os clientes
      </Link>
      <CabecalhoPagina
        sobre={`Cliente · ${perfil(c.perfil)}`}
        titulo={c.nome}
        tituloDocumento={`${c.nome} · Clientes`}
        apoio={
          <>
            Cadastrado em <span className="num">{data(c.criado_em)}</span>
            {c.atualizado_em !== c.criado_em && (
              <>
                {' '}
                · alterado em <span className="num">{data(c.atualizado_em)}</span> (a versão anterior fica guardada)
              </>
            )}
          </>
        }
        acoes={
          c.arquivado ? (
            <button type="button" className="botao botao--secundario" onClick={() => void arquivar(false)} disabled={enviar.isPending}>
              <RotateCcw size={15} aria-hidden /> Reativar
            </button>
          ) : (
            <>
              <Link to={`/clientes/${c.id}/editar`} className="botao botao--secundario">
                <Pencil size={15} aria-hidden /> Editar o que procura
              </Link>
              {confirmar ? (
                <span className="confirmar-arquivo" role="group" aria-label={`Arquivar ${c.nome}?`}>
                  <span>Arquivar {c.nome}?</span>
                  <button type="button" className="botao botao--perigo botao--pequeno" onClick={() => void arquivar(true)} disabled={enviar.isPending}>
                    Arquivar {c.nome}
                  </button>
                  <button type="button" className="botao botao--texto botao--pequeno" onClick={() => setConfirmar(false)} autoFocus>
                    Cancelar
                  </button>
                </span>
              ) : (
                <button type="button" className="botao botao--texto" onClick={() => setConfirmar(true)}>
                  <Archive size={15} aria-hidden /> Arquivar
                </button>
              )}
            </>
          )
        }
      />
      {c.arquivado && (
        <p className="ressalva" role="note">
          <Archive size={16} aria-hidden />
          <span>
            <strong>Arquivado em {c.arquivado_em ? data(c.arquivado_em) : ''}.</strong> O match não roda para clientes arquivados; o
            cadastro e o funil continuam guardados. Reative para voltar a receber imóveis.
          </span>
        </p>
      )}
      <div className="cliente__colunas">
        <div className="cliente__principal">
          {!c.arquivado && <Matches c={c} />}
          <FunilDoCliente c={c} />
        </div>
        <aside className="cliente__lateral">
          <Desejo c={c} padraoHonorario={ajustes.data?.honorario_pct_padrao} />
          <p className="apagado cliente__sem-cpf">
            <Chip tom="neutro">Sem CPF</Chip> O cadastro guarda só o que o match usa.
          </p>
        </aside>
      </div>
    </div>
  )
}
