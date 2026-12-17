import type { GetAuthStateResponse } from '@auction/shared'
import { useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { CalendarClock, HandCoins, LayoutDashboard, ListFilter, LogOut, Menu, RefreshCw, ShieldCheck, Sunrise, Users, WifiOff, X, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { sessao } from '../api/cliente'
import { chaves, useConsulta } from '../api/hooks'
import { rotas } from '../api/rotas'
import { contagemCompacta, numero } from '../lib/formato'
import { useSessao } from '../lib/sessao'
import { cx, useArmadilhaFoco } from '../lib/uteis'
import { Avisos } from './Avisos'
import { FontesProvider } from './Fontes'

interface ItemNav {
  rota: string
  rotulo: string
  icone: LucideIcon
  sinal?: 'fila' | 'job'
}

const NAVEGACAO: ItemNav[] = [
  { rota: '/', rotulo: 'Painel', icone: LayoutDashboard },
  { rota: '/triagem', rotulo: 'Triagem', icone: ListFilter, sinal: 'fila' },
  { rota: '/clientes', rotulo: 'Clientes', icone: Users },
  { rota: '/funil', rotulo: 'Funil', icone: HandCoins },
  { rota: '/resumo', rotulo: 'Resumo do dia', icone: Sunrise },
  { rota: '/coletas', rotulo: 'Coletas', icone: RefreshCw, sinal: 'job' },
  { rota: '/equipe', rotulo: 'Equipe', icone: ShieldCheck },
]

/** Monograma: "A" em serifa dentro do lacre de bronze. */
function Marca() {
  return (
    <NavLink to="/" className="marca" aria-label="Auction Intelligence: ir para o painel">
      <span className="marca__selo" aria-hidden>
        A
      </span>
      <span className="marca__nome">
        <span>Auction</span> <span>Intelligence</span>
      </span>
    </NavLink>
  )
}

/** Confere a API a cada 15 s; quando ela volta, recarrega o que tinha falhado. */
function useSaude() {
  const qc = useQueryClient()
  const saude = useConsulta(chaves.saude, () => rotas.getHealth(), { intervalo: 15_000 })
  const estavaFora = useRef(false)
  useEffect(() => {
    if (saude.isError) estavaFora.current = true
    if (saude.isSuccess && estavaFora.current) {
      estavaFora.current = false
      void qc.refetchQueries({ predicate: (q) => q.state.status === 'error' })
    }
  }, [saude.isError, saude.isSuccess, saude.dataUpdatedAt, qc])
  return saude
}

function Links({ aoEscolher, marcaId = 'nav-ativo' }: { aoEscolher?: () => void; marcaId?: string }) {
  const caminho = useLocation().pathname
  const opcoes = useConsulta(chaves.opcoes, () => rotas.getPropertyOptions(), { intervalo: 60_000 })
  const rodando = useConsulta([...chaves.execucoes, { status: 'rodando' }], () => rotas.getJobRuns({ status: 'rodando', limite: 5 }), {
    intervalo: (dados) => (dados && dados.length > 0 ? 3_000 : 15_000),
  })
  const fila = opcoes.data?.estagios.identificado
  const temJob = (rodando.data?.length ?? 0) > 0
  return (
    <ul className="nav">
      {NAVEGACAO.map((item) => {
        // A ficha (/imoveis/:id) faz parte da Triagem.
        const ativoFinal =
          item.rota === '/'
            ? caminho === '/'
            : caminho === item.rota ||
              caminho.startsWith(`${item.rota}/`) ||
              (item.rota === '/triagem' && caminho.startsWith('/imoveis/')) ||
              (item.rota === '/clientes' && caminho === '/ajustes')
        return (
          <li key={item.rota}>
            <NavLink
              to={item.rota}
              end={item.rota === '/'}
              className={cx('nav__link', ativoFinal && 'nav__link--ativo')}
              aria-current={ativoFinal ? 'page' : undefined}
              onClick={aoEscolher}
            >
              {ativoFinal && (
                <motion.span layoutId={marcaId} className="nav__regua" transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }} />
              )}
              <item.icone size={17} strokeWidth={1.8} aria-hidden />
              <span className="nav__rotulo">{item.rotulo}</span>
              {item.sinal === 'fila' && fila !== undefined && fila > 0 && (
                <span className="nav__contador num" title={`${numero(fila)} imóveis na fila`}>
                  {contagemCompacta(fila)}
                </span>
              )}
              {item.sinal === 'job' && temJob && (
                <span className="nav__ponto" title="Coleta em execução">
                  <span className="sr">(coleta em execução)</span>
                </span>
              )}
            </NavLink>
          </li>
        )
      })}
    </ul>
  )
}

/** Celular: a barra lateral some, então a queda da API vira uma faixa no topo (com o que fazer). */
function FaixaApiFora() {
  const saude = useConsulta(chaves.saude, () => rotas.getHealth(), { intervalo: 15_000 })
  if (!saude.isError) return null
  return (
    <div className="faixa-api" role="alert">
      <WifiOff size={16} aria-hidden />
      <span>
        <strong>API fora do ar.</strong> O que já estava na tela fica como estava; a página tenta de novo a cada 15 segundos.
      </span>
    </div>
  )
}

/** Quem está usando, com "Sair". */
function Quem() {
  const s = useSessao()
  const qc = useQueryClient()
  const sair = async () => {
    // a sessão sai deste navegador mesmo se a API não responder
    await rotas.logout().catch(() => undefined)
    sessao.esquecer()
    qc.setQueryData<GetAuthStateResponse>(chaves.sessao, (d) => d && { ...d, usuario: null })
    // nada do usuário anterior fica em memória para o próximo
    qc.removeQueries({ predicate: (q) => q.queryKey[0] !== chaves.sessao[0] })
  }
  return (
    <div className="lateral__status lateral__quem">
      <span className="lateral__quem-nome" title={`${s.usuario.nome} (${s.usuario.papel})`}>
        {s.usuario.nome}
      </span>
      <button type="button" className="lateral__sair" onClick={() => void sair()}>
        <LogOut size={13} aria-hidden /> Sair
      </button>
    </div>
  )
}

function StatusApi() {
  const saude = useSaude()
  const estado = saude.isSuccess ? 'ok' : saude.isError ? 'erro' : 'espera'
  const texto = saude.isSuccess ? 'API conectada' : saude.isError ? 'API fora do ar' : 'Conectando…'
  return (
    <div className="lateral__rodape">
      <div
        className="lateral__status"
        title={saude.data ? `Versão ${saude.data.versao}\nBanco: ${saude.data.banco}` : undefined}
        role="status"
      >
        <span className={`ponto ponto--${estado}`} aria-hidden />
        {texto}
      </div>
      {saude.data && (
        <>
          <div
            className="lateral__status lateral__status--agenda"
            title="Agenda diária das coletas (baixar os sites), nesta API. Liga e desliga com AGENDA_ATIVA."
          >
            <CalendarClock size={13} strokeWidth={1.9} aria-hidden />
            {saude.data.agenda ? 'Coletas automáticas ligadas' : 'Coletas automáticas desligadas'}
          </div>
          <div
            className="lateral__status lateral__status--agenda"
            title="Agenda do resumo do dia (07:00), nesta API. É outra agenda: liga e desliga com RESUMO_ATIVO."
          >
            <Sunrise size={13} strokeWidth={1.9} aria-hidden />
            {saude.data.resumo ? 'Resumo das 07:00 ligado' : 'Resumo das 07:00 desligado'}
          </div>
        </>
      )}
      <Quem />
      <div className="lateral__lema">Fato com prova.</div>
    </div>
  )
}

export function Layout() {
  // A gaveta guarda a página em que abriu: trocou de página, fecha sozinha.
  const [gavetaEm, setGavetaEm] = useState<string | null>(null)
  const { pathname } = useLocation()
  const botaoMenu = useRef<HTMLButtonElement>(null)
  const painelGaveta = useRef<HTMLElement>(null)
  const saude = useConsulta(chaves.saude, () => rotas.getHealth(), { intervalo: 15_000 })

  const gaveta = gavetaEm === pathname
  // Fechar devolve o foco ao botão do menu (por Esc, pelo X ou pelo fundo).
  const setGaveta = (abrir: boolean) => {
    setGavetaEm(abrir ? pathname : null)
    if (!abrir) window.setTimeout(() => botaoMenu.current?.focus(), 0)
  }
  useArmadilhaFoco(painelGaveta, gaveta)

  useEffect(() => {
    if (!gaveta) return
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setGavetaEm(null)
        // Espera o cabeçalho sair do modo inert antes de devolver o foco ao botão.
        window.setTimeout(() => botaoMenu.current?.focus(), 0)
      }
    }
    document.addEventListener('keydown', tecla)
    return () => document.removeEventListener('keydown', tecla)
  }, [gaveta])

  return (
    <FontesProvider>
      <a href="#conteudo" className="pular">
        Pular para o conteúdo
      </a>
      <div className="app">
        <aside className="lateral" aria-label="Menu principal">
          <Marca />
          <nav aria-label="Seções">
            <Links />
          </nav>
          <StatusApi />
        </aside>

        <header className="topo-movel" inert={gaveta}>
          <Marca />
          <span
            className={`topo-movel__status topo-movel__status--${saude.isSuccess ? 'ok' : saude.isError ? 'erro' : 'espera'}`}
            role="status"
          >
            <span className={`ponto ponto--${saude.isSuccess ? 'ok' : saude.isError ? 'erro' : 'espera'}`} aria-hidden />
            <span className="topo-movel__status-texto">
              {saude.isSuccess ? 'API conectada' : saude.isError ? 'API fora do ar' : 'Conectando…'}
            </span>
          </span>
          <button
            ref={botaoMenu}
            type="button"
            className="topo-movel__menu"
            aria-label="Abrir menu"
            aria-expanded={gaveta}
            onClick={() => setGaveta(true)}
          >
            <Menu size={20} aria-hidden />
          </button>
        </header>

        <AnimatePresence>
          {gaveta && (
            <>
              <motion.div
                className="gaveta__fundo"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setGaveta(false)}
              />
              <motion.aside
                ref={painelGaveta}
                className="gaveta"
                role="dialog"
                aria-modal="true"
                aria-label="Menu"
                initial={{ x: '-100%' }}
                animate={{ x: 0, transition: { duration: 0.3, ease: [0.16, 1, 0.3, 1] } }}
                exit={{ x: '-100%', transition: { duration: 0.2, ease: [0.4, 0, 1, 1] } }}
              >
                <div className="gaveta__topo">
                  <Marca />
                  <button type="button" className="topo-movel__menu" aria-label="Fechar menu" onClick={() => setGaveta(false)} autoFocus>
                    <X size={20} aria-hidden />
                  </button>
                </div>
                <nav aria-label="Seções">
                  <Links aoEscolher={() => setGaveta(false)} marcaId="nav-ativo-gaveta" />
                </nav>
                <StatusApi />
              </motion.aside>
            </>
          )}
        </AnimatePresence>

        <main id="conteudo" className="conteudo" tabIndex={-1} inert={gaveta}>
          <FaixaApiFora />
          <Outlet />
        </main>
      </div>
      <Avisos />
    </FontesProvider>
  )
}
