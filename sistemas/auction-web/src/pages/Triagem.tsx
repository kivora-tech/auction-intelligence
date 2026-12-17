import type { GetPropertyOptionsResponse, PropertyListItem, Stage } from '@auction/shared'
import { useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { Inbox, Keyboard, RefreshCw, SearchX } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as EventoTecla } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { chaves, useConsulta } from '../api/hooks'
import { rotas } from '../api/rotas'
import { CampoBusca } from '../components/Campos'
import { CardImovel } from '../components/CardImovel'
import { Dica } from '../components/Dica'
import { EsqueletoBloco, ErroCarga, Vazio } from '../components/Estados'
import { BarraFiltros } from '../components/FiltrosTriagem'
import { PilulasPagamento } from '../components/filtros/PilulasPagamento'
import { NumeroAnimado } from '../components/Numeros'
import { CabecalhoPagina } from '../components/Pagina'
import { Paginacao } from '../components/Paginacao'
import { avisar, avisarErro } from '../lib/avisos'
import {
  contarFiltros,
  escreverFiltros,
  lerFiltros,
  ordemPadrao,
  paraConsulta,
  paraOpcoes,
  POR_PAGINA,
  semFiltros,
  type FiltrosTriagem,
} from '../lib/filtros'
import { numero, plural, porcentagem, reaisCompacto } from '../lib/formato'
import { useNomeFonte } from '../lib/fontes'
import { nomeProprio } from '../lib/imovel'
import { CATEGORIAS, ESTAGIOS, estagio, ORDENS } from '../lib/rotulos'
import { cx, esperar, focoEmCampo, useAdiado, useAgora } from '../lib/uteis'

const TECLA_ESTAGIO: Record<string, Stage> = { a: 'analisar', d: 'depois', x: 'descartado' }

/** Abas do funil, com a contagem de cada estágio e o sublinhado índigo que desliza. */
function AbasEstagio({
  atual,
  contagens,
  atualizando,
  irPara,
}: {
  atual: Stage
  contagens: Record<Stage, number> | undefined
  /** As contagens são do filtro anterior até a resposta chegar: ficam esmaecidas. */
  atualizando: boolean
  irPara: (e: Stage) => void
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const tecla = (e: EventoTecla, i: number) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
    e.preventDefault()
    const prox = (i + (e.key === 'ArrowRight' ? 1 : -1) + ESTAGIOS.length) % ESTAGIOS.length
    refs.current[prox]?.focus()
    irPara(ESTAGIOS[prox].id)
  }
  return (
    <div className={cx('abas', atualizando && 'abas--atualizando')} role="tablist" aria-label="Estágio da triagem" aria-busy={atualizando || undefined}>
      {ESTAGIOS.map((e, i) => {
        const selecionada = e.id === atual
        return (
          <button
            key={e.id}
            ref={(el) => {
              refs.current[i] = el
            }}
            type="button"
            role="tab"
            aria-selected={selecionada}
            tabIndex={selecionada ? 0 : -1}
            className="aba"
            onClick={() => irPara(e.id)}
            onKeyDown={(ev) => tecla(ev, i)}
          >
            <span className="aba__rotulo">{e.aba}</span>
            <NumeroAnimado className="aba__contagem" valor={contagens?.[e.id] ?? null} formatar={(v) => numero(Math.round(v))} />
            {selecionada && (
              <motion.span layoutId="aba-sublinhado" className="aba__sublinhado" transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }} />
            )}
          </button>
        )
      })}
    </div>
  )
}

function Atalhos() {
  return (
    <Dica
      lado="baixo"
      className="triagem__dica-atalhos"
      texto={
        <span className="atalhos">
          <span>
            <kbd>J</kbd> <kbd>K</kbd> ou <kbd>↓</kbd> <kbd>↑</kbd> passam de um imóvel para outro
          </span>
          <span>
            <kbd>A</kbd> analisar · <kbd>D</kbd> depois · <kbd>X</kbd> descartar
          </span>
          <span>
            <kbd>Enter</kbd> abre a ficha · <kbd>U</kbd> desfaz a última · <kbd>/</kbd> busca
          </span>
        </span>
      }
    >
      <span className="triagem__atalhos">
        <Keyboard size={15} aria-hidden /> Atalhos
      </span>
    </Dica>
  )
}

/** O que está filtrando, em palavras ("busca “xyz”", "fonte Biasi Leilões"), para o estado vazio. */
function descreverFiltros(f: FiltrosTriagem, nomeFonte: (v: string) => string): string[] {
  const partes: string[] = []
  const lista = (rotulo: string, valores: string[], fmt: (v: string) => string = (v) => v) => {
    if (valores.length) partes.push(`${rotulo} ${valores.map(fmt).join(', ')}`)
  }
  if (f.busca.trim()) partes.push(`busca “${f.busca.trim()}”`)
  lista(f.fontes.length > 1 ? 'fontes' : 'fonte', f.fontes, nomeFonte)
  lista(f.ufs.length > 1 ? 'estados' : 'estado', f.ufs)
  lista(f.cidades.length > 1 ? 'cidades' : 'cidade', f.cidades, nomeProprio)
  lista(f.categorias.length > 1 ? 'categorias' : 'categoria', f.categorias, (v) => (CATEGORIAS as Record<string, string>)[v] ?? v)
  lista(f.modalidades.length > 1 ? 'modalidades' : 'modalidade', f.modalidades)
  if (f.desconto_min !== null) partes.push(`desconto ≥ ${porcentagem(f.desconto_min, 0)}`)
  if (f.preco_min !== null || f.preco_max !== null)
    partes.push(
      `preço ${f.preco_min !== null ? `de ${reaisCompacto(f.preco_min)} ` : ''}${f.preco_max !== null ? `até ${reaisCompacto(f.preco_max)}` : 'sem teto'}`,
    )
  if (f.area_min !== null || f.area_max !== null)
    partes.push(
      `área ${f.area_min !== null ? `de ${numero(f.area_min)} m² ` : ''}${f.area_max !== null ? `até ${numero(f.area_max)} m²` : 'sem teto'}`,
    )
  if (f.area_terreno_min !== null) partes.push(`terreno ≥ ${numero(f.area_terreno_min)} m²`)
  if (f.financiamento) partes.push('aceita financiamento')
  if (f.fgts) partes.push('aceita FGTS')
  if (f.parcelamento) partes.push('aceita parcelado')
  if (f.sem_alertas) partes.push('sem alertas')
  return partes
}

export function Triagem() {
  const [params, setParams] = useSearchParams()
  const filtros = useMemo(() => lerFiltros(params), [params])
  const consulta = useMemo(() => paraConsulta(filtros), [filtros])
  const navegar = useNavigate()
  const local = useLocation()
  const qc = useQueryClient()
  const reduzir = useReducedMotion()
  const agora = useAgora(60_000)

  const nomeFonte = useNomeFonte()
  // Contagens das opções dentro dos outros filtros ligados (cada dimensão sem o próprio filtro).
  const consultaOpcoes = useMemo(() => paraOpcoes(filtros), [filtros])
  const opcoes = useConsulta([...chaves.opcoes, consultaOpcoes], () => rotas.getPropertyOptions(consultaOpcoes), {
    intervalo: 60_000,
    manterAnterior: true,
  })
  // O cabeçalho fala do acervo inteiro (a mesma consulta da barra lateral, sem filtros).
  const acervo = useConsulta(chaves.opcoes, () => rotas.getPropertyOptions(), { intervalo: 60_000 })
  const chaveLista = useMemo(() => [...chaves.imoveis, consulta] as const, [consulta])
  const lista = useConsulta(chaveLista, () => rotas.getProperties(consulta), { manterAnterior: true })
  // Lista à mostra: troca inteira quando chega a resposta da consulta nova (sem animar 30 saídas).
  const chaveConsulta = JSON.stringify(consulta)
  const [chaveExibida, setChaveExibida] = useState(chaveConsulta)
  if (lista.data && !lista.isPlaceholderData && chaveExibida !== chaveConsulta) setChaveExibida(chaveConsulta)

  // ---- filtros no endereço
  const mudar = useCallback(
    (parcial: Partial<FiltrosTriagem>, substituir = false) => {
      const novo: FiltrosTriagem = { ...filtros, pagina: 1, ...parcial }
      setParams(escreverFiltros(novo), { replace: substituir })
    },
    [filtros, setParams],
  )

  // Busca: digita à vontade; o endereço muda 300 ms depois da última tecla.
  const [busca, setBusca] = useState(filtros.busca)
  const buscaAdiada = useAdiado(busca, 300)
  useEffect(() => {
    if (buscaAdiada.trim() !== filtros.busca.trim()) mudar({ busca: buscaAdiada }, true)
    // Só quando o texto adiado muda.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buscaAdiada])
  // Busca mudou por fora (Limpar filtros, voltar no navegador): o campo acompanha.
  const [buscaVista, setBuscaVista] = useState(filtros.busca)
  if (buscaVista !== filtros.busca) {
    setBuscaVista(filtros.busca)
    if (busca.trim() !== filtros.busca.trim()) setBusca(filtros.busca)
  }
  const campoBusca = useRef<HTMLInputElement>(null)

  // ---- triagem otimista
  const [carimbos, setCarimbos] = useState<Record<number, Stage>>({})
  const [ocultos, setOcultos] = useState<Set<number>>(() => new Set())
  const desfazerPilha = useRef<number[]>([])
  const ultimaSaida = useRef(0)
  const cards = useRef(new Map<number, HTMLElement>())

  const itens = useMemo(() => (lista.data?.itens ?? []).filter((i) => !ocultos.has(i.id)), [lista.data, ocultos])
  const totalVisivel = Math.max(0, (lista.data?.total ?? 0) - (lista.data?.itens ?? []).filter((i) => ocultos.has(i.id)).length)
  const paginas = Math.max(1, Math.ceil((lista.data?.total ?? 0) / POR_PAGINA))

  // Página além do fim (a lista encolheu): vai para a última.
  useEffect(() => {
    if (lista.data && !lista.isPlaceholderData && filtros.pagina > paginas) mudar({ pagina: paginas }, true)
  }, [lista.data, lista.isPlaceholderData, filtros.pagina, paginas, mudar])

  // Todas as cópias das opções (a da barra lateral e a filtrada desta tela) acompanham a triagem.
  const ajustarContagens = (de: Stage, para: Stage) =>
    qc.setQueriesData<GetPropertyOptionsResponse>({ queryKey: chaves.opcoes }, (o) =>
      o ? { ...o, estagios: { ...o.estagios, [de]: Math.max(0, o.estagios[de] - 1), [para]: o.estagios[para] + 1 } } : o,
    )

  // Depois de desfazer, o foco volta ao card que reapareceu (e não se perde no <body>).
  const focarAoVoltar = useRef<{ id: number; ate: number } | null>(null)
  useEffect(() => {
    const alvo = focarAoVoltar.current
    if (!alvo) return
    if (Date.now() > alvo.ate) {
      focarAoVoltar.current = null
      return
    }
    const el = cards.current.get(alvo.id)
    if (el) {
      focarAoVoltar.current = null
      window.setTimeout(() => el.focus({ preventScroll: false }), 60)
    }
  }, [itens])

  const recarregar = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: chaves.imoveis }),
      qc.invalidateQueries({ queryKey: chaves.opcoes }),
      qc.invalidateQueries({ queryKey: chaves.painel }),
    ])

  async function desfazer(id: number) {
    desfazerPilha.current = desfazerPilha.current.filter((x) => x !== id)
    try {
      const r = await rotas.undoScreening(id)
      focarAoVoltar.current = { id, ate: Date.now() + 6000 }
      setOcultos((s) => {
        const n = new Set(s)
        n.delete(id)
        return n
      })
      // Mesmo grupo do aviso da triagem: o "Desfazer" velho sai da tela.
      avisar({
        tipo: 'info',
        grupo: `triagem:${id}`,
        texto: `Desfeito: ${estagio(r.estagio).feito.toLowerCase()}`,
        detalhe: 'A mudança anterior continua no histórico.',
      })
    } catch (erro) {
      avisarErro(erro, 'Não deu para desfazer', { rotulo: 'Tentar de novo', fazer: () => void desfazer(id) })
    } finally {
      void recarregar()
      void qc.invalidateQueries({ queryKey: chaves.imovel(id) })
    }
  }

  const triar = async (item: PropertyListItem, para: Stage) => {
    if (para === item.estagio || carimbos[item.id]) return
    // Próximo card a receber o foco (o de baixo; no fim, o de cima).
    const pos = itens.findIndex((i) => i.id === item.id)
    const estavaFocado = document.activeElement === cards.current.get(item.id)
    const proximo = itens[pos + 1]?.id ?? itens[pos - 1]?.id

    setCarimbos((c) => ({ ...c, [item.id]: para }))
    ajustarContagens(item.estagio, para)
    const gravacao = rotas.screenProperty(item.id, { para })
    // Carimbo por um instante; depois o card se dobra e os de baixo sobem.
    const saida = esperar(reduzir ? 0 : 420).then(() => {
      ultimaSaida.current = Date.now()
      setOcultos((s) => new Set(s).add(item.id))
      setCarimbos((c) => {
        const n = { ...c }
        delete n[item.id]
        return n
      })
      if (estavaFocado && proximo !== undefined) window.setTimeout(() => cards.current.get(proximo)?.focus({ preventScroll: false }), 220)
    })
    try {
      await gravacao
      desfazerPilha.current = [...desfazerPilha.current.slice(-19), item.id]
      const onde = [nomeProprio(item.cidade), item.bairro ? nomeProprio(item.bairro) : null].filter(Boolean).join(' · ')
      avisar({
        tipo: 'ok',
        grupo: `triagem:${item.id}`,
        texto: estagio(para).feito,
        detalhe: onde || undefined,
        acao: { rotulo: 'Desfazer', fazer: () => void desfazer(item.id) },
      })
    } catch (erro) {
      await saida
      setOcultos((s) => {
        const n = new Set(s)
        n.delete(item.id)
        return n
      })
      avisarErro(erro, 'A triagem não foi gravada', { rotulo: 'Tentar de novo', fazer: () => void triar(item, para) })
    } finally {
      await saida
      void recarregar()
    }
  }

  // ---- teclado
  const focado = (): PropertyListItem | undefined => {
    const el = document.activeElement
    for (const [id, card] of cards.current) if (card === el) return itens.find((i) => i.id === id)
    return undefined
  }
  const focar = (i: number) => {
    const alvo = itens[Math.max(0, Math.min(itens.length - 1, i))]
    if (alvo) cards.current.get(alvo.id)?.focus()
  }
  const teclado = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return
    if (focoEmCampo(e.target)) return
    if (document.querySelector('.suspenso--aberto')) return
    const atual = focado()
    const pos = atual ? itens.indexOf(atual) : -1
    const k = e.key.toLowerCase()
    if (k === 'j' || (e.key === 'ArrowDown' && atual)) {
      e.preventDefault()
      focar(pos + 1)
    } else if (k === 'k' || (e.key === 'ArrowUp' && atual)) {
      e.preventDefault()
      focar(pos <= 0 ? 0 : pos - 1)
    } else if (TECLA_ESTAGIO[k] && atual) {
      e.preventDefault()
      void triar(atual, TECLA_ESTAGIO[k])
    } else if (k === 'u') {
      const id = desfazerPilha.current[desfazerPilha.current.length - 1]
      if (id !== undefined) {
        e.preventDefault()
        void desfazer(id)
      }
    } else if (e.key === '/') {
      e.preventDefault()
      campoBusca.current?.focus()
    }
  }
  // Atalhos leem o estado mais recente: o ouvinte é um só, a função é renovada a cada render.
  const refTeclado = useRef<(e: KeyboardEvent) => void>(() => {})
  useLayoutEffect(() => {
    refTeclado.current = teclado
  })
  useEffect(() => {
    const ouvir = (e: KeyboardEvent) => refTeclado.current(e)
    window.addEventListener('keydown', ouvir)
    return () => window.removeEventListener('keydown', ouvir)
  }, [])

  // ---- página
  const de = `${local.pathname}${local.search}`
  const abrir = (item: PropertyListItem) => navegar(`/imoveis/${item.id}`, { state: { de } })
  const irParaPagina = (p: number) => {
    mudar({ pagina: p })
    const resumo = document.getElementById('lista-imoveis')
    resumo?.scrollIntoView({ block: 'start', behavior: reduzir ? 'auto' : 'smooth' })
    // O foco vai junto (e não fica no botão da página, lá embaixo): o próximo Tab entra no primeiro card.
    resumo?.focus({ preventScroll: true })
  }

  const nFiltros = contarFiltros(filtros) + (filtros.busca ? 1 : 0)
  const ordemAtual = filtros.ordem ?? ordemPadrao(filtros.estagio)
  const unicos = acervo.data?.unicos

  return (
    <div className="pagina triagem">
      <CabecalhoPagina
        titulo="Fila de oportunidades"
        tituloDocumento="Triagem"
        apoio={
          unicos ? (
            <>
              <span>
                <span className="num">{numero(unicos.unicos)}</span> imóveis únicos em{' '}
                <span className="num">{numero(acervo.data?.fontes.length ?? 0)}</span> portais
              </span>
              {unicos.anuncios > unicos.unicos && (
                <span>
                  <span className="num">{numero(unicos.anuncios - unicos.unicos)}</span> anúncios repetidos agrupados
                </span>
              )}
            </>
          ) : (
            'Triagem dos imóveis coletados: analisar, deixar para depois ou descartar.'
          )
        }
        acoes={<Atalhos />}
      />

      <AbasEstagio
        atual={filtros.estagio}
        contagens={opcoes.data?.estagios}
        atualizando={opcoes.isPlaceholderData}
        irPara={(e) => mudar({ estagio: e, ordem: null })}
      />

      {lista.isError && !lista.data && (
        <ErroCarga erro={lista.error} oque="a lista de imóveis" tentar={() => void lista.refetch()} />
      )}

      <div className="triagem__barra">
        <div className="triagem__busca">
          <label htmlFor="triagem-busca" className="triagem__busca-rotulo">
            Buscar
          </label>
          <CampoBusca
            ref={campoBusca}
            id="triagem-busca"
            className="triagem__busca-campo"
            valor={busca}
            aoMudar={setBusca}
            placeholder="matrícula, nº, processo, endereço"
            aria-describedby="triagem-busca-ajuda"
            maxLength={80}
          />
          <span id="triagem-busca-ajuda" className="so-leitor">
            Busca por matrícula, número do imóvel na fonte, processo, endereço ou bairro.
          </span>
        </div>
        <PilulasPagamento
          className={cx('triagem__pagamento', opcoes.isPlaceholderData && 'triagem__pagamento--atualizando')}
          filtros={filtros}
          opcoes={opcoes.data}
          mudar={mudar}
        />
        <label className="triagem__ordem">
          <span>Ordenar</span>
          <select className="selecao" value={ordemAtual} onChange={(e) => mudar({ ordem: e.target.value as FiltrosTriagem['ordem'] })}>
            {ORDENS.map((o) => (
              <option key={o.valor} value={o.valor}>
                {o.rotulo}
              </option>
            ))}
          </select>
        </label>
        <BarraFiltros
          modo="movel"
          filtros={filtros}
          opcoes={opcoes.data}
          mudar={mudar}
          limpar={() => setParams(escreverFiltros(semFiltros(filtros)))}
        />
      </div>

      <BarraFiltros
        modo="barra"
        filtros={filtros}
        opcoes={opcoes.data}
        mudar={mudar}
        limpar={() => setParams(escreverFiltros(semFiltros(filtros)))}
      />

      <div className="triagem__resumo" id="lista-imoveis" aria-live="polite" tabIndex={-1}>
        {lista.isError && !lista.data ? null : lista.data ? (
          <>
            <strong className="num">{plural(totalVisivel, 'imóvel', 'imóveis')}</strong>
            <span className="apagado">em {estagio(filtros.estagio).aba.toLowerCase()} · {ORDENS.find((o) => o.valor === ordemAtual)?.rotulo.toLowerCase()}</span>
            {paginas > 1 && (
              <span className="apagado">
                · página <span className="num">{filtros.pagina}</span> de <span className="num">{paginas}</span>
              </span>
            )}
            {lista.isFetching && <RefreshCw size={13} className="gira apagado" aria-label="Atualizando" />}
          </>
        ) : (
          <span className="apagado">Carregando imóveis…</span>
        )}
      </div>

      {lista.isError && !lista.data ? null : !lista.data ? (
        <EsqueletoBloco quantos={5} altura={168} />
      ) : itens.length === 0 ? (
        nFiltros > 0 ? (
          <Vazio
            icone={SearchX}
            titulo={`Nenhum imóvel em ${estagio(filtros.estagio).aba.toLowerCase()} com esses filtros`}
            acao={
              <>
                {filtros.busca && (
                  <button
                    type="button"
                    className="botao botao--secundario"
                    onClick={() => {
                      setBusca('')
                      mudar({ busca: '' })
                    }}
                  >
                    Limpar a busca
                  </button>
                )}
                <button type="button" className="botao botao--secundario" onClick={() => setParams(escreverFiltros(semFiltros(filtros)))}>
                  Limpar todos os filtros
                </button>
              </>
            }
          >
            Filtrando por: {descreverFiltros(filtros, nomeFonte).join(' · ')}. Tire um deles para ver mais imóveis.
          </Vazio>
        ) : (
          <Vazio
            icone={Inbox}
            titulo={filtros.estagio === 'identificado' ? 'Fila vazia: tudo triado' : estagio(filtros.estagio).vazio}
            acao={
              filtros.estagio === 'identificado' ? (
                <Link to="/coletas" className="botao botao--secundario">
                  Ver as coletas
                </Link>
              ) : (
                <button type="button" className="botao botao--secundario" onClick={() => mudar({ estagio: 'identificado', ordem: null })}>
                  Ir para a fila
                </button>
              )
            }
          >
            {filtros.estagio === 'identificado'
              ? 'Os imóveis novos chegam com as coletas. Rode uma coleta para trazer mais.'
              : 'Os imóveis chegam aqui pelos botões dos cards da fila.'}
          </Vazio>
        )
      ) : (
        <div className={`lista-imoveis-caixa${lista.isPlaceholderData ? ' lista-imoveis--trocando' : ''}`} aria-busy={lista.isPlaceholderData}>
          <motion.div
            key={chaveExibida}
            className="lista-imoveis"
            initial={{ opacity: 0.5 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
          >
          {/* popLayout: o card triado sai por cima e os de baixo sobem na hora (sem buraco). */}
          <AnimatePresence initial={false} mode="popLayout">
            {itens.map((item, i) => (
              <CardImovel
                key={item.id}
                item={item}
                indice={i}
                agora={agora}
                linkFicha={`/imoveis/${item.id}`}
                estadoLink={{ de }}
                carimbo={carimbos[item.id] ?? null}
                aoTriar={(para) => void triar(item, para)}
                aoAbrir={() => abrir(item)}
                podeClicar={() => Date.now() - ultimaSaida.current > 350}
                registrar={(el) => {
                  if (el) cards.current.set(item.id, el)
                  else cards.current.delete(item.id)
                }}
              />
            ))}
          </AnimatePresence>
          </motion.div>
        </div>
      )}

      {lista.data && <Paginacao atual={filtros.pagina} total={paginas} irPara={irParaPagina} />}
    </div>
  )
}
