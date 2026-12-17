import type { PropertyDetail, Stage } from '@auction/shared'
import { motion } from 'motion/react'
import { ArrowLeft, ArrowRight, ArrowUpRight, Calculator, Clock, FileText, MapPin, Undo2 } from 'lucide-react'
import { useEffect } from 'react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { chaves, useConsulta, useEnviar } from '../api/hooks'
import { rotas } from '../api/rotas'
import { ehErroDaApi } from '../api/cliente'
import { Chip, SeloEstagio, TipoIcone } from '../components/Chips'
import { Dica } from '../components/Dica'
import { EsqueletoBloco, ErroCarga, Vazio } from '../components/Estados'
import { SecaoLeituraCaixa } from '../components/LeituraCaixa'
import { FonteMarca } from '../components/Fontes'
import { ReguaDesconto } from '../components/Numeros'
import { Suspenso } from '../components/Suspenso'
import { avisar, avisarErro } from '../lib/avisos'
import { dataHora, porcentagem, reais } from '../lib/formato'
import { comArtigo, fonteNoInicio } from '../lib/fontes'
import { descontoDaFonte, nivelDesconto, nomeProprio, numeroNaFonte, rotuloPreco } from '../lib/imovel'
import { categoria, estagio, ESTAGIOS } from '../lib/rotulos'
import { cx, useAgora } from '../lib/uteis'
import { Historico } from './ficha/Historico'
import { Descricao, Leilao, Resumo } from './ficha/Imovel'
import { Documentos, OutrosPortais, Pagamento } from './ficha/Provas'
import { ParaCliente, Riscos } from './ficha/Riscos'
import { Simular } from './ficha/Simular'

type Aba = 'imovel' | 'simular'

/** Decisão da triagem na ficha: os quatro estágios, o atual marcado; desfazer grava uma linha nova. */
function Decisao({ im, aba }: { im: PropertyDetail; aba: Aba }) {
  const enviar = useEnviar()
  const triar = async (para: Stage) => {
    try {
      await enviar.mutateAsync(() => rotas.screenProperty(im.id, { para }))
      avisar({
        tipo: 'ok',
        texto: estagio(para).feito,
        acao: { rotulo: 'Desfazer', fazer: () => void desfazer() },
      })
    } catch (erro) {
      avisarErro(erro, 'A triagem não foi gravada', { rotulo: 'Tentar de novo', fazer: () => void triar(para) })
    }
  }
  const desfazer = async () => {
    try {
      const r = await enviar.mutateAsync(() => rotas.undoScreening(im.id))
      avisar({ tipo: 'info', texto: `Desfeito: ${estagio(r.estagio).feito.toLowerCase()}`, detalhe: 'A mudança anterior continua no histórico.' })
    } catch (erro) {
      avisarErro(erro, 'Não deu para desfazer')
    }
  }
  const triagens = [...im.triagens].sort((a, b) => b.quando.localeCompare(a.quando))
  return (
    <div className="decisao">
      <span className="decisao__rotulo">Triagem</span>
      <div className="decisao__opcoes" role="group" aria-label="Mudar o estágio da triagem">
        {ESTAGIOS.map((e) => {
          const atual = e.id === im.estagio
          const primario = !atual && e.id === 'analisar' && aba === 'imovel'
          return (
            <button
              key={e.id}
              type="button"
              aria-pressed={atual}
              disabled={enviar.isPending}
              className={cx(
                'botao botao--pequeno',
                atual ? 'decisao__atual' : primario ? 'botao--primario' : e.id === 'descartado' ? 'botao--perigo' : 'botao--secundario',
              )}
              onClick={() => !atual && void triar(e.id)}
            >
              {atual ? e.selo : e.id === 'identificado' ? 'Voltar à fila' : e.acao}
              {primario && <ArrowRight size={14} className="seta" aria-hidden />}
            </button>
          )
        })}
      </div>
      {triagens.length > 0 && (
        <div className="decisao__mais">
          <button type="button" className="botao botao--texto botao--pequeno" onClick={() => void desfazer()} disabled={enviar.isPending}>
            <Undo2 size={14} aria-hidden /> Desfazer
          </button>
          <Suspenso
            estilo="botao"
            rotulo={`Histórico (${triagens.length})`}
            icone={<Clock size={14} aria-hidden />}
            largura={320}
            alinhar="fim"
            rotuloPainel="Histórico da triagem"
          >
            {() => (
              <>
                <div className="suspenso__titulo">Histórico da triagem</div>
                <ol className="historico-triagem">
                  {triagens.map((t) => (
                    <li key={t.id}>
                      <span>
                        {estagio(t.de).selo} <ArrowRight size={11} aria-label="para" /> <strong>{estagio(t.para).selo}</strong>
                      </span>
                      <span className="num apagado">{dataHora(t.quando)}</span>
                      {t.nota && <span className="historico-triagem__nota">“{t.nota}”</span>}
                    </li>
                  ))}
                </ol>
                <p className="apagado historico-triagem__rodape">Nada é apagado: desfazer grava uma linha nova.</p>
              </>
            )}
          </Suspenso>
        </div>
      )}
    </div>
  )
}

/** Rótulo do link de volta conforme de onde a pessoa veio. */
function rotuloVoltar(destino: string): string {
  if (destino === '/' || destino.startsWith('/?')) return 'Voltar para o painel'
  if (destino.startsWith('/coletas')) return 'Voltar para as coletas'
  return 'Voltar para a triagem'
}

function Cabecalho({ im, voltar }: { im: PropertyDetail; voltar: string }) {
  const cidade = nomeProprio(im.cidade)
  const nf = numeroNaFonte(im.id_fonte)
  const daFonte = descontoDaFonte(im)
  const titulo = nomeProprio(im.endereco?.trim()) || [nomeProprio(im.bairro), cidade].filter(Boolean).join(', ') || `${categoria(im.categoria)} nº ${nf.numero}`
  useEffect(() => {
    document.title = `${cidade || categoria(im.categoria)} · ${im.preco !== null ? reais(im.preco) : 'sem preço'} · Auction Intelligence`
  }, [cidade, im.categoria, im.preco])
  return (
    <motion.header
      className="ficha__cabecalho"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
    >
      <Link to={voltar} className="ficha__voltar">
        <ArrowLeft size={15} aria-hidden /> {rotuloVoltar(voltar)}
      </Link>
      <div className="ficha__topo">
        <TipoIcone categoria={im.categoria} tamanho={48} />
        <div className="ficha__titulos">
          <div className="ficha__categoria">
            {categoria(im.categoria)}
            {im.tipo && im.tipo.toLowerCase() !== categoria(im.categoria).toLowerCase() && <span> · {im.tipo}</span>}
          </div>
          <h1 className="ficha__endereco">{titulo}</h1>
          <div className="ficha__local">
            <MapPin size={14} aria-hidden />
            <span>
              {cidade || 'Cidade não informada'}
              {im.uf && `/${im.uf}`}
              {im.bairro && im.endereco && <span className="apagado"> · {nomeProprio(im.bairro)}</span>}
            </span>
          </div>
          <div className="ficha__fonte">
            <FonteMarca fonte={im.fonte} rotulo={im.fonte_rotulo} />
            <span className="apagado">
              {nf.site && <>{nf.site} · </>}
              <span className="num">nº {nf.numero}</span>
            </span>
            {im.link && (
              <a href={im.link} target="_blank" rel="noopener noreferrer" className="ficha__fonte-link">
                Abrir {comArtigo('em', im.fonte_rotulo)} <ArrowUpRight size={13} aria-hidden />
                <span className="sr">(abre em outra aba)</span>
              </a>
            )}
            {im.situacao === 'saiu_da_lista' && <Chip tom="alerta">Saiu da lista da fonte</Chip>}
            <SeloEstagio valor={im.estagio} />
          </div>
        </div>
        <div className="ficha__preco">
          <span className="rotulo">{rotuloPreco(im.modalidade)}</span>
          {im.preco !== null ? (
            <span className="ficha__preco-valor num">{reais(im.preco)}</span>
          ) : (
            <Chip tom="tracejado">preço não informado</Chip>
          )}
          {im.desconto_pct !== null && im.desconto_pct > 0 && (
            <span className="ficha__desconto">
              <span
                className={`num card__desconto-valor ${daFonte ? 'card__desconto-valor--fonte' : `card__desconto-valor--n${nivelDesconto(im.desconto_pct)}`}`}
              >
                −{porcentagem(im.desconto_pct, 0)}
              </span>
              <ReguaDesconto desconto={im.desconto_pct} daFonte={daFonte} />
            </span>
          )}
          <span className="ficha__avaliacao">
            {im.valor_avaliacao !== null ? (
              <>
                avaliação <span className="num">{reais(im.valor_avaliacao)}</span>
                {im.desconto_pct !== null && im.desconto_pct > 0 && <> · desconto sobre ela</>}
                <Dica texto={`Avaliação informada ${comArtigo('por', im.fonte_rotulo)}. Não é valor de mercado.`} />
              </>
            ) : daFonte ? (
              <>
                desconto informado {comArtigo('por', im.fonte_rotulo)} (avaliação não publicada)
                <Dica texto={`${fonteNoInicio(im.fonte_rotulo)} publica o desconto, mas não a avaliação sobre a qual ele é calculado.`} />
              </>
            ) : (
              <>
                avaliação não informada
                <Dica texto={`${im.fonte_rotulo} não publicou a avaliação deste imóvel; sem ela não há desconto para calcular.`} />
              </>
            )}
          </span>
        </div>
      </div>
    </motion.header>
  )
}

function Abas({ aba, mudar }: { aba: Aba; mudar: (a: Aba) => void }) {
  const itens: { id: Aba; rotulo: string; icone: typeof FileText }[] = [
    { id: 'imovel', rotulo: 'O imóvel', icone: FileText },
    { id: 'simular', rotulo: 'Simular', icone: Calculator },
  ]
  return (
    <div className="ficha__abas" role="tablist" aria-label="Partes da ficha">
      {itens.map((i) => (
        <button
          key={i.id}
          type="button"
          role="tab"
          id={`aba-${i.id}`}
          aria-selected={aba === i.id}
          aria-controls={`painel-${i.id}`}
          className="ficha__aba"
          onClick={() => mudar(i.id)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
              e.preventDefault()
              const outro = i.id === 'imovel' ? 'simular' : 'imovel'
              mudar(outro)
              document.getElementById(`aba-${outro}`)?.focus()
            }
          }}
          tabIndex={aba === i.id ? 0 : -1}
        >
          <i.icone size={15} aria-hidden />
          {i.rotulo}
          {aba === i.id && <motion.span layoutId="ficha-aba" className="aba__sublinhado" transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }} />}
        </button>
      ))}
    </div>
  )
}

export function Ficha() {
  const { id: idTexto } = useParams()
  const id = Number(idTexto)
  const valido = Number.isInteger(id) && id > 0
  const [params, setParams] = useSearchParams()
  const aba: Aba = params.get('aba') === 'simular' ? 'simular' : 'imovel'
  const local = useLocation()
  const voltar = (local.state as { de?: string } | null)?.de ?? '/triagem'
  const agora = useAgora(60_000)
  const imovel = useConsulta(chaves.imovel(id), () => rotas.getProperty(id), { habilitado: valido })

  const mudarAba = (a: Aba) => {
    const p = new URLSearchParams(params)
    if (a === 'imovel') p.delete('aba')
    else p.set('aba', a)
    setParams(p, { replace: true, state: local.state })
  }

  const naoEncontrado = !valido || (imovel.isError && ehErroDaApi(imovel.error) && imovel.error.naoEncontrado)
  useEffect(() => {
    if (naoEncontrado) document.title = 'Imóvel não encontrado · Auction Intelligence'
    else if (imovel.isError && !imovel.data) document.title = 'Ficha indisponível · Auction Intelligence'
  }, [naoEncontrado, imovel.isError, imovel.data])

  // "Ocupado — prever desocupação": abre o simulador já no campo de desocupação.
  const simularDesocupacao = () => {
    mudarAba('simular')
    window.setTimeout(() => {
      const el = document.getElementById('premissa-desocupacao')
      el?.focus()
      el?.scrollIntoView({ block: 'center' })
    }, 350)
  }

  if (naoEncontrado) {
    return (
      <div className="pagina">
        <Vazio
          icone={MapPin}
          titulo="Imóvel não encontrado"
          acao={
            <Link to={voltar} className="botao botao--secundario">
              {rotuloVoltar(voltar)}
            </Link>
          }
        >
          O número {idTexto} não corresponde a nenhum imóvel coletado. Nada é apagado aqui: confira o link.
        </Vazio>
      </div>
    )
  }

  if (imovel.isError && !imovel.data) {
    return (
      <div className="pagina">
        <Link to={voltar} className="ficha__voltar">
          <ArrowLeft size={15} aria-hidden /> {rotuloVoltar(voltar)}
        </Link>
        <ErroCarga erro={imovel.error} oque="a ficha do imóvel" tentar={() => void imovel.refetch()} />
      </div>
    )
  }

  const im = imovel.data
  if (!im) {
    return (
      <div className="pagina">
        <EsqueletoBloco altura={150} />
        <EsqueletoBloco altura={48} />
        <div className="ficha__colunas">
          <EsqueletoBloco altura={420} quantos={2} />
          <EsqueletoBloco altura={240} quantos={2} />
        </div>
      </div>
    )
  }

  return (
    <div className="pagina ficha">
      <Cabecalho im={im} voltar={voltar} />
      <Decisao im={im} aba={aba} />
      <Abas aba={aba} mudar={mudarAba} />
      <motion.div
        key={aba}
        id={`painel-${aba}`}
        role="tabpanel"
        aria-labelledby={`aba-${aba}`}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.2 }}
      >
        {aba === 'imovel' ? (
          <div className="ficha__colunas">
            <div className="ficha__principal">
              <Resumo im={im} aoSimular={simularDesocupacao} />
              <Riscos im={im} />
              {im.fonte === 'caixa' && <SecaoLeituraCaixa imovelId={im.id} />}
              <Leilao im={im} agora={agora} aoSimular={simularDesocupacao} />
              <Pagamento im={im} />
              <Descricao texto={im.descricao ?? ''} fonte={im.fonte_rotulo} />
            </div>
            <aside className="ficha__lateral" aria-label="Clientes, documentos, outros portais e histórico">
              <ParaCliente im={im} />
              <Documentos im={im} />
              <OutrosPortais im={im} />
              <Historico im={im} />
              <button type="button" className="botao botao--secundario ficha__ir-simular" onClick={() => mudarAba('simular')}>
                <Calculator size={15} aria-hidden /> Simular o retorno
              </button>
            </aside>
          </div>
        ) : (
          <Simular im={im} />
        )}
      </motion.div>
    </div>
  )
}
