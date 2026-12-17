/**
 * Clientes do consultor: quem são, quantos imóveis casam hoje (e quantos são novos desde ontem),
 * quanto de honorário está em jogo com cada um. Nada se apaga: cliente se arquiva.
 */
import type { ClientListItem } from '@auction/shared'
import { motion } from 'motion/react'
import { ArrowRight, CalendarClock, HandCoins, Settings2, UserPlus, Users } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { chaves, useConsulta } from '../api/hooks'
import { planilhas, rotas } from '../api/rotas'
import { BotaoPlanilha } from '../components/BotaoPlanilha'
import { Chip } from '../components/Chips'
import { EsqueletoBloco, ErroCarga, Vazio } from '../components/Estados'
import { CabecalhoPagina } from '../components/Pagina'
import { dataHora, diasAte, numero, plural, reais, reaisCompacto, TRACO } from '../lib/formato'
import { nomeProprio, textoDias } from '../lib/imovel'
import { CATEGORIAS, perfil } from '../lib/rotulos'
import { cx, useAgora } from '../lib/uteis'

function oQueProcura(c: ClientListItem): string {
  const partes = [
    c.categorias.length ? c.categorias.map((x) => CATEGORIAS[x].toLowerCase()).join(' ou ') : 'qualquer tipo',
    c.cidades.length ? `em ${c.cidades.map(nomeProprio).join(', ')}` : 'em qualquer cidade',
    c.orcamento_max !== null ? `até ${reaisCompacto(c.orcamento_max)}` : null,
    c.desconto_min !== null ? `desconto ≥ ${numero(c.desconto_min)}%` : null,
  ]
  return partes.filter(Boolean).join(' ')
}

function LinhaCliente({ c, agora, indice }: { c: ClientListItem; agora: Date; indice: number }) {
  const dias = c.match?.proxima_praca ? diasAte(c.match.proxima_praca, agora) : null
  const exigencias = [
    c.precisa_financiamento && 'precisa financiar',
    c.usa_fgts && 'usa FGTS',
    !c.aceita_ocupado && 'não aceita ocupado',
    !c.aceita_judicial && 'não aceita judicial',
  ].filter(Boolean)
  return (
    <motion.li
      className={cx('cliente-linha', c.arquivado && 'cliente-linha--arquivado')}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0, transition: { duration: 0.3, ease: [0.16, 1, 0.3, 1], delay: Math.min(indice, 8) * 0.025 } }}
    >
      <div className="cliente-linha__quem">
        <Link to={`/clientes/${c.id}`} className="cliente-linha__nome">
          {c.nome}
        </Link>
        <div className="cliente-linha__perfil">
          <Chip tom="neutro">{perfil(c.perfil)}</Chip>
          {c.arquivado && <Chip tom="tracejado">Arquivado</Chip>}
        </div>
        <p className="cliente-linha__procura">
          {oQueProcura(c)}
          {exigencias.length > 0 && <span className="apagado"> · {exigencias.join(', ')}</span>}
        </p>
      </div>
      <dl className="cliente-linha__numeros">
        <div>
          <dt>Casam hoje</dt>
          <dd className="num">{c.match ? numero(c.match.total) : '—'}</dd>
        </div>
        <div>
          <dt>Novos ou mudaram</dt>
          <dd className="num">{c.match ? numero(c.match.novos) : '—'}</dd>
        </div>
        <div>
          <dt>Próxima praça</dt>
          <dd>
            {c.match?.proxima_praca ? (
              <span className="num" title={dataHora(c.match.proxima_praca)}>
                {textoDias(dias)}
              </span>
            ) : (
              <span className="apagado">—</span>
            )}
          </dd>
        </div>
        <div>
          <dt>Em jogo no funil</dt>
          <dd className="num">
            {c.funil.abertos > 0 ? (
              <>
                {reais(c.funil.honorario_em_jogo)} <span className="apagado">({c.funil.abertos})</span>
              </>
            ) : (
              <span className="apagado">nada ofertado</span>
            )}
          </dd>
        </div>
      </dl>
      <Link to={`/clientes/${c.id}`} className="botao botao--texto botao--pequeno cliente-linha__abrir" aria-label={`Abrir ${c.nome}`}>
        Abrir <ArrowRight size={14} aria-hidden />
      </Link>
    </motion.li>
  )
}

export function Clientes() {
  const [params, setParams] = useSearchParams()
  const arquivados = params.get('arquivados') === '1'
  const agora = useAgora(60_000)
  const lista = useConsulta([...chaves.clientes, { arquivados }], () => rotas.getClients({ arquivados: arquivados ? 1 : 0 }), {
    manterAnterior: true,
  })
  const ativos = (lista.data ?? []).filter((c) => !c.arquivado)
  // o total vem do funil: cada imóvel uma vez (somar os clientes contaria duas vezes o imóvel ofertado a dois)
  const funil = useConsulta(chaves.funil, () => rotas.getFunnel())
  const emJogo = funil.data?.em_jogo.honorario ?? null
  const abertos = ativos.reduce((s, c) => s + c.funil.abertos, 0)
  const novos = ativos.reduce((s, c) => s + (c.match?.novos ?? 0), 0)
  const pracas = ativos
    .map((c) => c.match?.proxima_praca)
    .filter((p): p is string => Boolean(p))
    .sort()

  return (
    <div className="pagina">
      <CabecalhoPagina
        titulo="Clientes"
        apoio="Cada cliente com o que procura. Os imóveis que casam são recalculados a cada coleta, com os mesmos filtros da triagem."
        acoes={
          <>
            <Link to="/ajustes" className="botao botao--texto">
              <Settings2 size={15} aria-hidden /> Marca e honorário
            </Link>
            <BotaoPlanilha baixar={planilhas.clientes} />
            <Link to="/clientes/novo" className="botao botao--primario">
              <UserPlus size={15} aria-hidden /> Novo cliente
            </Link>
          </>
        }
      />

      {ativos.length > 0 && (
        <section className="faixa-numeros" aria-label="Resumo dos clientes">
          <div className="faixa-numeros__item">
            <span className="rotulo">Clientes ativos</span>
            <span className="faixa-numeros__valor num">{numero(ativos.length)}</span>
          </div>
          <div className="faixa-numeros__item">
            <span className="rotulo">Novos ou mudaram desde ontem</span>
            <span className="faixa-numeros__valor num">{numero(novos)}</span>
            <span className="faixa-numeros__nota">somando os clientes (um imóvel pode casar com mais de um)</span>
          </div>
          <div className="faixa-numeros__item">
            <span className="rotulo">
              <HandCoins size={13} aria-hidden /> Honorário em jogo
            </span>
            <span className="faixa-numeros__valor num">{emJogo === null ? TRACO : reais(emJogo)}</span>
            <span className="faixa-numeros__nota">
              {abertos > 0 ? (
                <Link to="/funil">
                  {plural(abertos, 'imóvel ofertado', 'imóveis ofertados')} em aberto <ArrowRight size={12} aria-hidden />
                </Link>
              ) : (
                'nada ofertado ainda'
              )}
            </span>
          </div>
          <div className="faixa-numeros__item">
            <span className="rotulo">
              <CalendarClock size={13} aria-hidden /> Próxima praça que casa
            </span>
            <span className="faixa-numeros__valor num">{pracas[0] ? dataHora(pracas[0]) : '—'}</span>
          </div>
        </section>
      )}

      <div className="clientes__barra">
        <div className="pagamento-rapido" role="group" aria-label="Quais clientes mostrar">
          <button type="button" className="pilula" aria-pressed={!arquivados} onClick={() => setParams({}, { replace: true })}>
            Ativos
          </button>
          <button type="button" className="pilula" aria-pressed={arquivados} onClick={() => setParams({ arquivados: '1' }, { replace: true })}>
            Com os arquivados
          </button>
        </div>
      </div>

      {lista.isError && !lista.data ? (
        <ErroCarga erro={lista.error} oque="os clientes" tentar={() => void lista.refetch()} />
      ) : !lista.data ? (
        <EsqueletoBloco altura={92} quantos={4} />
      ) : lista.data.length === 0 ? (
        <Vazio
          icone={Users}
          titulo={arquivados ? 'Nenhum cliente cadastrado' : 'Nenhum cliente ativo'}
          acao={
            <Link to="/clientes/novo" className="botao botao--secundario">
              <UserPlus size={15} aria-hidden /> Cadastrar o primeiro cliente
            </Link>
          }
        >
          Cadastre o que cada cliente procura (cidade, tipo, orçamento, se precisa financiar, se aceita ocupado). Todo dia o
          sistema separa os imóveis que casam e o que ainda falta confirmar. Sem CPF: só o que o match usa.
        </Vazio>
      ) : (
        <ul className="clientes__lista" aria-label="Clientes">
          {lista.data.map((c, i) => (
            <LinhaCliente key={c.id} c={c} agora={agora} indice={i} />
          ))}
        </ul>
      )}
    </div>
  )
}
