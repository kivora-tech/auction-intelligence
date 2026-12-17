import type { GetDashboardResponse, PropertyCategory } from '@auction/shared'
import { ArrowRight, CalendarClock, ChartColumn, Filter, Layers, Percent, RefreshCw, Sparkles, TrendingDown } from 'lucide-react'
import { Link } from 'react-router-dom'
import { chaves, useConsulta } from '../api/hooks'
import { rotas } from '../api/rotas'
import { TipoIcone } from '../components/Chips'
import { EsqueletoBloco, ErroCarga, Vazio } from '../components/Estados'
import { FonteMarca } from '../components/Fontes'
import { CabecalhoPagina, Secao } from '../components/Pagina'
import { BarrasHorizontais, Histograma } from '../components/graficos/Barras'
import { ColunasEspelhadas, LegendaColunas } from '../components/graficos/Colunas'
import { linkTriagem } from '../lib/filtros'
import { useNomeFonte } from '../lib/fontes'
import { data, dataCurta, dataHora, diaDaSemana, hora, numero, porcentagem } from '../lib/formato'
import { CATEGORIAS, estagio, ESTAGIOS } from '../lib/rotulos'
import { useAgora } from '../lib/uteis'
import { Indicadores } from './painel/Indicadores'
import { Jobs } from './painel/Jobs'
import { Oportunidades, ProximosLeiloes, QuedasRecentes } from './painel/ListasDeImoveis'

// ---------------------------------------------------------------------------

function Funil({ d }: { d: GetDashboardResponse }) {
  const total = ESTAGIOS.reduce((t, e) => t + (d.por_estagio[e.id] ?? 0), 0)
  return (
    <BarrasHorizontais
      itens={ESTAGIOS.map((e) => ({
        chave: e.id,
        rotulo: e.aba,
        valor: d.por_estagio[e.id] ?? 0,
        texto: numero(d.por_estagio[e.id] ?? 0),
        link: linkTriagem({ estagio: e.id }),
        titulo: `${estagio(e.id).aba}: ${numero(d.por_estagio[e.id] ?? 0)} de ${numero(total)} (${porcentagem(total ? ((d.por_estagio[e.id] ?? 0) / total) * 100 : 0)})`,
      }))}
    />
  )
}

function Conteudo({ d }: { d: GetDashboardResponse }) {
  const agora = useAgora(30_000)
  const nomeFonte = useNomeFonte()
  const atividade = d.atividade.map((a) => ({
    chave: a.dia,
    rotulo: dataCurta(a.dia),
    titulo: diaDaSemana(a.dia),
    cima: a.novos,
    baixo: a.saidos,
    ponto: a.quedas_preco,
  }))
  const series = { cima: 'Novos', baixo: 'Saíram da lista', ponto: 'Quedas de preço' }
  const somaNovos = d.atividade.reduce((t, a) => t + a.novos, 0)
  const somaSaidos = d.atividade.reduce((t, a) => t + a.saidos, 0)

  if (d.imoveis.ativos === 0 && d.jobs.recentes.length === 0) {
    return (
      <Vazio
        icone={RefreshCw}
        titulo="Nenhum imóvel coletado ainda"
        acao={
          <Link to="/coletas" className="botao botao--primario">
            Rodar a primeira coleta <ArrowRight size={15} className="seta" aria-hidden />
          </Link>
        }
      >
        O painel se monta com os dados das coletas. Comece por uma fonte em Coletas.
      </Vazio>
    )
  }

  return (
    <>
      <Indicadores d={d} />

      <div className="painel__grade painel__grade--2-1">
        <Secao
          titulo="Atividade das coletas"
          icone={ChartColumn}
          apoio={
            <>
              Últimos 14 dias: <span className="num">{numero(somaNovos)}</span> novos,{' '}
              <span className="num">{numero(somaSaidos)}</span> saíram da lista
            </>
          }
          acoes={<LegendaColunas series={series} />}
          atraso={0}
        >
          {atividade.length ? (
            <ColunasEspelhadas
              dados={atividade}
              series={series}
              rotuloAcessivel={`Imóveis novos e que saíram da lista por dia, nos últimos ${atividade.length} dias`}
            />
          ) : (
            <Vazio compacto titulo="Sem atividade registrada nos últimos 14 dias" />
          )}
        </Secao>
        <Secao titulo="Funil da triagem" icone={Filter} apoio="Clique para abrir a lista do estágio" atraso={1}>
          <Funil d={d} />
          <div className="funil__nota apagado">
            Nada é apagado: cada mudança de estágio fica no histórico do imóvel.
          </div>
        </Secao>
      </div>

      <div className="painel__grade painel__grade--1-1">
        <Secao
          titulo="Oportunidades"
          icone={Sparkles}
          apoio="Maior desconto, com área e preço informados"
          acoes={
            <Link to={linkTriagem({ ordem: 'desconto', sem_alertas: true })} className="botao botao--texto botao--pequeno">
              Ver na triagem
            </Link>
          }
          atraso={2}
        >
          <Oportunidades itens={d.oportunidades} />
        </Secao>
        <Secao
          titulo="Próximos leilões"
          icone={CalendarClock}
          acoes={
            <Link to={linkTriagem({ ordem: 'leilao' })} className="botao botao--texto botao--pequeno">
              Ver todos
            </Link>
          }
          atraso={3}
        >
          <ProximosLeiloes itens={d.proximos_leiloes} agora={agora} />
        </Secao>
      </div>

      <div className="painel__grade painel__grade--3">
        <Secao titulo="Por fonte" icone={Layers} apoio="Imóveis ativos em cada portal" atraso={4}>
          {d.por_fonte.length ? (
            <BarrasHorizontais
              itens={d.por_fonte.map((f) => ({
                chave: f.fonte,
                rotulo: <FonteMarca fonte={f.fonte} rotulo={f.rotulo || nomeFonte(f.fonte)} />,
                valor: f.ativos,
                texto: numero(f.ativos),
                link: linkTriagem({ fontes: [f.fonte] }),
                titulo: `${f.rotulo}: ${numero(f.ativos)} ativos, ${numero(f.novos_7d)} novos em 7 dias`,
              }))}
            />
          ) : (
            <Vazio compacto titulo="Nenhuma fonte com imóveis ativos" />
          )}
        </Secao>
        <Secao titulo="Por categoria" icone={Layers} atraso={5}>
          {d.por_categoria.length ? (
            <BarrasHorizontais
              itens={d.por_categoria.map((c) => ({
                chave: c.valor,
                rotulo: (
                  <>
                    <TipoIcone categoria={c.valor as PropertyCategory} tamanho={20} />
                    {CATEGORIAS[c.valor as PropertyCategory] ?? c.valor}
                  </>
                ),
                valor: c.n,
                texto: numero(c.n),
                link: linkTriagem({ categorias: [c.valor] }),
              }))}
            />
          ) : (
            <Vazio compacto titulo="Sem categorias por enquanto" />
          )}
        </Secao>
        <Secao titulo="Faixas de desconto" icone={Percent} apoio="Lance mínimo sobre a avaliação da fonte, ou o desconto que ela informa" atraso={6}>
          {d.faixas_desconto.length ? (
            <Histograma
              colunas={d.faixas_desconto.map((f) => ({
                chave: f.faixa,
                // "acima de 65%" não cabia na coluna; "≥ 65%" diz o mesmo (o título da coluna tem o texto inteiro).
                rotulo: f.ate === null ? `≥ ${porcentagem(f.de, 0)}` : f.faixa,
                valor: f.n,
                link: f.de > 0 ? linkTriagem({ desconto_min: f.de }) : undefined,
                titulo: `${numero(f.n)} imóveis com desconto ${f.ate === null ? `a partir de ${porcentagem(f.de, 0)}` : `entre ${porcentagem(f.de, 0)} e ${porcentagem(f.ate, 0)}`}`,
              }))}
            />
          ) : (
            <Vazio compacto titulo="Sem descontos informados" />
          )}
          <p className="painel__nota apagado">Avaliação da fonte não é valor de mercado.</p>
        </Secao>
      </div>

      <div className="painel__grade painel__grade--1-1">
        <Secao titulo="Quedas de preço recentes" icone={TrendingDown} id="quedas-recentes" atraso={7}>
          <QuedasRecentes quedas={d.quedas_recentes} agora={agora} />
        </Secao>
        <Secao
          titulo="Coletas"
          icone={RefreshCw}
          acoes={
            <Link to="/coletas" className="botao botao--texto botao--pequeno">
              Abrir coletas
            </Link>
          }
          atraso={8}
        >
          <Jobs jobs={d.jobs} agora={agora} />
        </Secao>
      </div>
    </>
  )
}

export function Painel() {
  const painel = useConsulta(chaves.painel, () => rotas.getDashboard(), {
    intervalo: (d) => (d && d.jobs.em_execucao.length > 0 ? 15_000 : 60_000),
  })
  const d = painel.data
  return (
    <div className="pagina painel">
      <CabecalhoPagina
        titulo="Painel"
        apoio={
          d ? (
            <>
              <span>
                {data(d.gerado_em)} · atualizado às <span className="num">{hora(d.gerado_em)}</span>
              </span>
              {d.jobs.em_execucao.length > 0 && (
                <span className="painel__rodando">
                  <span className="ponto ponto--ok" aria-hidden /> coleta em execução
                </span>
              )}
            </>
          ) : (
            'O dia em números: o que entrou, o que mudou e o que vem por aí.'
          )
        }
        acoes={
          <Link to="/triagem" className="botao botao--primario">
            Abrir a fila <ArrowRight size={15} className="seta" aria-hidden />
          </Link>
        }
      />
      {painel.isError && !d ? (
        <ErroCarga erro={painel.error} oque="o painel" tentar={() => void painel.refetch()} />
      ) : !d ? (
        <>
          <EsqueletoBloco quantos={1} altura={92} />
          <div className="painel__grade painel__grade--2-1">
            <EsqueletoBloco altura={280} />
            <EsqueletoBloco altura={280} />
          </div>
          <div className="painel__grade painel__grade--2-1">
            <EsqueletoBloco altura={300} />
            <EsqueletoBloco altura={300} />
          </div>
        </>
      ) : (
        <Conteudo d={d} />
      )}
      {d && painel.isError && (
        <p className="painel__aviso-velho apagado" role="status">
          Mostrando os dados de {dataHora(d.gerado_em)}: a API não respondeu na última tentativa.
        </p>
      )}
    </div>
  )
}
