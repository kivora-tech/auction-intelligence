/**
 * Página do imóvel no site da Caixa, lida sob demanda: ocupação escrita na página, datas dos
 * leilões, valores e formas de pagamento, com de onde veio e quando. Um imóvel por clique, no
 * máximo uma vez por dia; o sistema respeita o robots.txt do site e o intervalo entre pedidos.
 */
import type { CaixaPageReading } from '@auction/shared'
import { ArrowUpRight, CalendarClock, FileSearch, Quote, RefreshCw } from 'lucide-react'
import { chaves, useConsulta, useEnviar } from '../api/hooks'
import { rotas } from '../api/rotas'
import { avisar, avisarErro } from '../lib/avisos'
import { dataHora, reais } from '../lib/formato'
import { ChipOcupacao } from './Chips'
import { EsqueletoBloco, ErroCarga } from './Estados'
import { Secao } from './Pagina'
import { Suspenso } from './Suspenso'

function Leitura({ l }: { l: CaixaPageReading }) {
  if (l.erro)
    return (
      <p className="ressalva" role="note">
        <FileSearch size={16} aria-hidden />
        <span>
          A leitura de <span className="num">{dataHora(l.quando)}</span> não trouxe dados: {l.erro}
        </span>
      </p>
    )
  return (
    <div className="leitura-caixa">
      <p className="leitura-caixa__origem">
        Lido na{' '}
        <a href={l.url} target="_blank" rel="noreferrer">
          página do imóvel no site da Caixa <ArrowUpRight size={12} aria-hidden />
        </a>{' '}
        em <span className="num">{dataHora(l.quando)}</span>
        {l.usuario && <> por {l.usuario}</>}.
      </p>
      <dl className="leitura-caixa__fatos">
        <div>
          <dt>Ocupação</dt>
          <dd>
            <ChipOcupacao estado={l.ocupacao ?? 'nao_informado'} />
            {l.ocupacao_trecho ? (
              <span className="leitura-caixa__trecho">
                <Quote size={11} aria-hidden /> “{l.ocupacao_trecho}”
              </span>
            ) : (
              <span className="apagado"> a página não diz</span>
            )}
          </dd>
        </div>
        {(l.modalidade || l.situacao_site) && (
          <div>
            <dt>Modalidade</dt>
            <dd>
              {l.modalidade ?? 'não informada'}
              {l.situacao_site && <span className="apagado"> · {l.situacao_site}</span>}
              {l.edital && <span className="apagado"> · edital {l.edital}</span>}
            </dd>
          </div>
        )}
        <div>
          <dt>Datas</dt>
          <dd>
            {l.datas.length === 0 ? (
              <span className="apagado">a página não traz data (venda direta ou data só no edital)</span>
            ) : (
              <ul className="leitura-caixa__lista">
                {l.datas.map((d) => (
                  <li key={d.rotulo}>
                    <CalendarClock size={12} aria-hidden /> {d.rotulo}: <span className="num">{dataHora(d.data)}</span>
                  </li>
                ))}
              </ul>
            )}
          </dd>
        </div>
        {(l.valor_avaliacao !== null || l.valores.length > 0) && (
          <div>
            <dt>Valores</dt>
            <dd>
              <ul className="leitura-caixa__lista">
                {l.valor_avaliacao !== null && (
                  <li>
                    Avaliação: <span className="num">{reais(l.valor_avaliacao)}</span>
                  </li>
                )}
                {l.valores.map((v) => (
                  <li key={v.rotulo}>
                    {v.rotulo.replace(/^Valor m[íi]nimo de venda/i, 'Mínimo')}: <span className="num">{reais(v.valor)}</span>
                  </li>
                ))}
              </ul>
            </dd>
          </div>
        )}
        <div>
          <dt>Pagamento</dt>
          <dd>
            {l.formas.length ? (
              <ul className="leitura-caixa__lista">
                {l.formas.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
            ) : (
              <span className="apagado">a página não lista</span>
            )}
          </dd>
        </div>
        {l.despesas.length > 0 && (
          <div>
            <dt>Despesas</dt>
            <dd>
              <ul className="leitura-caixa__lista">
                {l.despesas.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
            </dd>
          </div>
        )}
      </dl>
    </div>
  )
}

function Painel({ imovelId }: { imovelId: number }) {
  const consulta = useConsulta(chaves.paginaCaixa(imovelId), () => rotas.getCaixaPage(imovelId))
  const enviar = useEnviar()
  const d = consulta.data
  const ler = async () => {
    try {
      const r = await enviar.mutateAsync(() => rotas.readCaixaPage(imovelId))
      if (r.leitura?.erro) avisar({ tipo: 'info', texto: 'A página não trouxe dados', detalhe: r.leitura.erro })
      else avisar({ tipo: 'ok', texto: 'Página da Caixa lida', detalhe: 'Formas de pagamento do imóvel atualizadas.' })
    } catch (erro) {
      avisarErro(erro, 'A página não foi lida')
    }
  }
  if (consulta.isError && !d) return <ErroCarga erro={consulta.error} oque="a leitura da página" tentar={() => void consulta.refetch()} compacto />
  if (!d) return <EsqueletoBloco altura={80} />
  return (
    <div className="leitura-caixa__painel">
      {d.leitura ? <Leitura l={d.leitura} /> : <p className="apagado leitura-caixa__vazio">Ainda não lida. A lista da Caixa não traz ocupação, financiamento nem a data de todos os leilões; a página do imóvel traz.</p>}
      <div className="leitura-caixa__acoes">
        <button type="button" className="botao botao--secundario botao--pequeno" onClick={() => void ler()} disabled={!d.pode_ler || enviar.isPending}>
          <RefreshCw size={14} aria-hidden /> {enviar.isPending ? 'Lendo…' : d.leitura ? 'Ler de novo' : 'Ler página da Caixa'}
        </button>
        <span className="campo__ajuda">{d.motivo ?? 'Um imóvel por clique, no máximo uma vez por dia. Respeita o robots.txt do site e espera entre pedidos.'}</span>
      </div>
    </div>
  )
}

/** Seção na ficha do imóvel (só Caixa). */
export function SecaoLeituraCaixa({ imovelId }: { imovelId: number }) {
  return (
    <Secao titulo="Página da Caixa" icone={FileSearch} id="pagina-caixa" apoio="Ocupação, datas, valores e pagamento como estão agora no site da Caixa, lidos quando você pede.">
      <Painel imovelId={imovelId} />
    </Secao>
  )
}

/** Botão na linha do match (só Caixa): abre o painel e só então consulta. */
export function BotaoLeituraCaixa({ imovelId }: { imovelId: number }) {
  return (
    <Suspenso estilo="texto" rotulo="Página da Caixa" icone={<FileSearch size={14} aria-hidden />} largura={380} alinhar="inicio" rotuloPainel="Página do imóvel no site da Caixa">
      {() => <Painel imovelId={imovelId} />}
    </Suspenso>
  )
}
