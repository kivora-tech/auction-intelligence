/**
 * Ficha para o cliente: uma página para imprimir (ou salvar em PDF) e o texto pronto para o
 * WhatsApp. Fora do menu do sistema: sem botões internos, sem estágio, sem honorário,
 * sem nome nem CPF de terceiros. A barra de cima só aparece na tela.
 */
import type { ClientSheet } from '@auction/shared'
import { ArrowLeft, Check, CircleHelp, ClipboardCopy, Link2, Link2Off, Printer, Quote, Settings2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { chaves, useConsulta } from '../api/hooks'
import { rotas } from '../api/rotas'
import { Avisos } from '../components/Avisos'
import { EsqueletoBloco, ErroCarga } from '../components/Estados'
import { avisar } from '../lib/avisos'
import { copiarTexto, DICA_COPIA, selecionarParaCopiar } from '../lib/copiar'
import { area, data, dataHora, porcentagem, reais } from '../lib/formato'
import { nomeProprio } from '../lib/imovel'
import { CATEGORIAS } from '../lib/rotulos'
import { cx } from '../lib/uteis'

const OCUPACAO_TEXTO = {
  ocupado: 'Ocupado, segundo o anúncio. Prever o custo e o prazo de desocupação.',
  desocupado: 'Desocupado, segundo o anúncio.',
  nao_informado: 'O anúncio não informa. A confirmar antes do lance.',
}

const VALOR_PAGAMENTO_TEXTO = {
  permitido: 'aceita',
  nao_permitido: 'não aceita',
  conflito: 'as fontes divergem',
  nao_informado: 'não informado',
}

function Folha({ s }: { s: ClientSheet }) {
  const im = s.imovel
  const areaPrincipal = im.area_privativa ?? im.area_total ?? im.area_terreno
  const onde = [nomeProprio(im.bairro), im.cidade ? `${nomeProprio(im.cidade)}${im.uf ? `/${im.uf}` : ''}` : null].filter(Boolean).join(', ')
  const atencao = s.riscos.filter((r) => r.natureza !== 'favoravel')
  const favoravel = s.riscos.filter((r) => r.natureza === 'favoravel')
  const pg = s.pagina_caixa
  const daPagina = im.pracas.length === 0 && pg?.datas.some((d) => d.data === im.proxima_praca)
  return (
    <article className="folha-cliente">
      <header className="folha-cliente__topo">
        <div>
          <div className="folha-cliente__marca">{s.marca.nome ?? 'Ficha do imóvel'}</div>
          {s.cliente && <div className="folha-cliente__para">Preparada para {s.cliente.nome}</div>}
        </div>
        <div className="folha-cliente__data">
          <span className="num">{data(s.gerado_em)}</span>
        </div>
      </header>

      <h1 className="folha-cliente__titulo">
        {CATEGORIAS[im.categoria ?? 'outros']}
        {onde && ` em ${onde}`}
      </h1>
      {im.endereco && <p className="folha-cliente__endereco">{im.endereco}</p>}

      <dl className="folha-cliente__numeros">
        <div>
          <dt>{im.rotulo_preco}</dt>
          <dd className="num">{im.preco !== null ? reais(im.preco) : 'não informado'}</dd>
        </div>
        <div>
          <dt>Avaliação</dt>
          <dd className="num">{im.valor_avaliacao !== null ? reais(im.valor_avaliacao) : 'não publicada'}</dd>
        </div>
        <div>
          <dt>Desconto</dt>
          <dd className="num">
            {im.desconto_pct !== null && im.desconto_pct > 0 ? `${porcentagem(im.desconto_pct, 0)}${im.desconto_da_fonte ? ' (do leiloeiro)' : ''}` : '—'}
          </dd>
        </div>
        <div>
          <dt>Área</dt>
          <dd className="num">{area(areaPrincipal)}</dd>
        </div>
        <div>
          <dt>Quartos</dt>
          <dd className="num">{im.quartos ?? 'não informado'}</dd>
        </div>
        <div>
          <dt>Vagas</dt>
          <dd className="num">{im.vagas ?? 'não informado'}</dd>
        </div>
      </dl>

      <section className="folha-cliente__bloco">
        <h2>Modalidade e datas</h2>
        <p>
          {im.modalidade ?? 'Modalidade não informada'}
          {im.proxima_praca ? (
            <>
              {' '}
              · próxima data <strong className="num">{dataHora(im.proxima_praca)}</strong>
              {daPagina && s.pagina_caixa && <> (página da Caixa, lida em <span className="num">{dataHora(s.pagina_caixa.lida_em)}</span>)</>}
            </>
          ) : null}
        </p>
        {im.pracas.length > 1 && (
          <ul className="folha-cliente__pracas">
            {im.pracas.map((p) => (
              <li key={p.numero}>
                {p.numero}ª praça: <span className="num">{p.data ? dataHora(p.data) : 'data não informada'}</span>
                {p.valor !== null && <span className="num"> · {reais(p.valor)}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="folha-cliente__bloco">
        <h2>Ocupação</h2>
        <p>{OCUPACAO_TEXTO[im.ocupacao]}</p>
        {im.ocupacao_trecho && <blockquote className="folha-cliente__trecho">“{im.ocupacao_trecho}”</blockquote>}
      </section>

      <section className="folha-cliente__bloco">
        <h2>Pagamento</h2>
        {s.somente_a_vista && <p><strong>Só à vista</strong>, segundo a fonte.</p>}
        <ul className="folha-cliente__pagamento">
          {s.pagamento
            .filter((p) => p.condicao !== 'a_vista' || p.valor !== 'nao_informado')
            .map((p) => (
              <li key={p.condicao}>
                <strong>{p.rotulo}:</strong> {VALOR_PAGAMENTO_TEXTO[p.valor] ?? p.valor}
                {p.ressalva && ` (${p.ressalva})`}
                {p.valor === 'nao_informado' && ' — a confirmar'}
              </li>
            ))}
        </ul>
      </section>

      {s.custos && (
        <section className="folha-cliente__bloco">
          <h2>Quanto custa arrematar</h2>
          <table className="folha-cliente__custos">
            <tbody>
              {s.custos.itens.map((c) => (
                <tr key={c.rotulo}>
                  <th scope="row">{c.rotulo}</th>
                  <td className="num">{reais(c.valor)}</td>
                </tr>
              ))}
              <tr className="folha-cliente__total">
                <th scope="row">Total para arrematar</th>
                <td className="num">{reais(s.custos.total)}</td>
              </tr>
            </tbody>
          </table>
          {s.custos.no_valor_alvo && (
            <p>
              O banco cita um valor alvo de <span className="num">{reais(s.custos.no_valor_alvo.valor_alvo)}</span>. Partindo dele, o total
              fica em cerca de <span className="num">{reais(s.custos.no_valor_alvo.total)}</span>; pelo lance mínimo, só se o banco aceitar.
            </p>
          )}
          {s.custos.financiamento?.parcela_1 && (
            <p>
              Financiado: 1ª parcela de <span className="num">{reais(s.custos.financiamento.parcela_1)}</span> em{' '}
              {s.custos.financiamento.parcelas} meses ({s.custos.financiamento.sistema}).
            </p>
          )}
          <p className="folha-cliente__nota">
            {s.custos.simulacao_salva ? `Conta da simulação feita em ${data(s.custos.quando)}.` : 'Estimativa com premissas padrão.'}
            {s.custos.debitos_incluidos !== null && ' Inclui os débitos que o anúncio diz que ficam com o arrematante.'} Sem custos mensais
            (condomínio, IPTU) até a mudança ou a venda.
          </p>
        </section>
      )}

      {pg && pg.despesas.length > 0 && (
        <section className="folha-cliente__bloco">
          <h2>Despesas em atraso, segundo a página da Caixa</h2>
          <ul className="folha-cliente__riscos">
            {pg.despesas.map((d) => (
              <li key={d.rotulo}>
                <strong>{d.rotulo}:</strong>{' '}
                {d.teto !== null ? (
                  <>
                    por conta do comprador até <span className="num">{reais(d.teto)}</span>, pela regra da página.
                  </>
                ) : (
                  'veja a regra abaixo.'
                )}
                <blockquote className="folha-cliente__trecho">“{d.texto}”</blockquote>
              </li>
            ))}
          </ul>
          <p className="folha-cliente__nota">Página lida em {dataHora(pg.lida_em)}. O valor em atraso, se houver, não é publicado: confirmar antes do lance.</p>
        </section>
      )}

      {(atencao.length > 0 || favoravel.length > 0) && (
        <section className="folha-cliente__bloco">
          <h2>Pontos de atenção citados no anúncio</h2>
          <ul className="folha-cliente__riscos">
            {atencao.map((r) => (
              <li key={r.tipo}>
                <strong>{r.rotulo}.</strong> {r.resumo}
                {r.trechos[0] && <blockquote className="folha-cliente__trecho">“{r.trechos[0]}”</blockquote>}
              </li>
            ))}
            {favoravel.map((r) => (
              <li key={r.tipo}>
                <strong>A favor: {r.rotulo.toLowerCase()}.</strong> {r.resumo}
              </li>
            ))}
          </ul>
        </section>
      )}

      {s.criterios && s.criterios.length > 0 && s.cliente && (
        <section className="folha-cliente__bloco">
          <h2>Por que pode servir para {s.cliente.nome}</h2>
          <ul className="folha-cliente__criterios">
            {[...s.criterios]
              .sort((a, b) => (a.estado === b.estado ? 0 : a.estado === 'ok' ? -1 : 1))
              .map((c) => (
                <li key={c.criterio} className={`criterio--${c.estado}`}>
                  {c.estado === 'ok' ? <Check size={13} aria-label="confere" /> : <CircleHelp size={13} aria-label="a confirmar" />}{' '}
                  <strong>{c.rotulo}:</strong> {c.texto}
                  {c.estado === 'confirmar' && ' (a confirmar)'}
                </li>
              ))}
          </ul>
        </section>
      )}

      <footer className="folha-cliente__rodape">
        {s.avisos.map((a) => (
          <p key={a}>{a}</p>
        ))}
        <p>
          Anúncio nº <span className="num">{im.numero}</span> ({im.fonte_rotulo})
          {im.link && (
            <>
              : <span className="folha-cliente__link">{im.link}</span>
            </>
          )}
        </p>
        {(s.marca.nome || s.marca.contato) && (
          <p className="folha-cliente__assinatura">{[s.marca.nome, s.marca.contato].filter(Boolean).join(' · ')}</p>
        )}
      </footer>
    </article>
  )
}

export function FichaCliente() {
  const { id: idTexto } = useParams()
  const id = Number(idTexto)
  const [params, setParams] = useSearchParams()
  const clienteTexto = params.get('cliente')
  const cliente = clienteTexto ? Number(clienteTexto) : undefined
  const semLink = params.get('sem_link') === '1'
  const navegar = useNavigate()
  const local = useLocation()
  const [copiado, setCopiado] = useState(false)
  // Sem acesso à área de transferência (navegador bloqueou): o texto fica selecionado e a dica aparece junto dele
  const [copiaManual, setCopiaManual] = useState(false)
  const caixaTexto = useRef<HTMLTextAreaElement>(null)
  const consulta = { cliente, sem_link: semLink ? (1 as const) : undefined }
  const ficha = useConsulta([...chaves.fichaCliente(id), consulta], () => rotas.getClientSheet(id, consulta), {
    habilitado: Number.isInteger(id) && id > 0,
    manterAnterior: true,
  })
  const s = ficha.data
  useEffect(() => {
    document.title = s ? `Ficha ${s.cliente ? `para ${s.cliente.nome} ` : ''}· ${CATEGORIAS[s.imovel.categoria ?? 'outros']} em ${nomeProprio(s.imovel.cidade)}` : 'Ficha para o cliente'
  }, [s])

  const copiar = async () => {
    if (!s) return
    if (await copiarTexto(s.whatsapp)) {
      setCopiado(true)
      setCopiaManual(false)
      window.setTimeout(() => setCopiado(false), 2500)
      avisar({ tipo: 'ok', texto: 'Texto copiado', detalhe: 'Cole na conversa do WhatsApp e revise antes de enviar.' })
    } else {
      setCopiaManual(true)
      selecionarParaCopiar(caixaTexto.current)
    }
  }
  const voltar = () => {
    if (local.key !== 'default') navegar(-1)
    else navegar(cliente ? `/clientes/${cliente}` : `/imoveis/${id}`)
  }

  return (
    <div className="impressao">
      <div className="impressao__barra" role="toolbar" aria-label="Ações da ficha">
        <button type="button" className="botao botao--texto" onClick={voltar}>
          <ArrowLeft size={15} aria-hidden /> Voltar
        </button>
        <div className="impressao__acoes">
          <button
            type="button"
            className="botao botao--secundario"
            aria-pressed={!semLink}
            onClick={() => {
              const p = new URLSearchParams(params)
              if (semLink) p.delete('sem_link')
              else p.set('sem_link', '1')
              setParams(p, { replace: true })
            }}
            title="O link leva ao site do leiloeiro. Tire se não quiser que o cliente veja a fonte."
          >
            {semLink ? <Link2Off size={15} aria-hidden /> : <Link2 size={15} aria-hidden />}
            {semLink ? 'Sem o link do anúncio' : 'Com o link do anúncio'}
          </button>
          <button type="button" className="botao botao--secundario" onClick={() => void copiar()} disabled={!s}>
            <ClipboardCopy size={15} aria-hidden /> {copiado ? 'Copiado' : 'Copiar texto do WhatsApp'}
          </button>
          <button type="button" className="botao botao--primario" onClick={() => window.print()} disabled={!s}>
            <Printer size={15} aria-hidden /> Imprimir ou salvar PDF
          </button>
        </div>
        {s?.pagina_caixa?.erro && (
          <p className="ressalva impressao__copia" role="alert">
            <CircleHelp size={16} aria-hidden />
            <span>
              <strong>Pode ter saído do site da Caixa.</strong> A leitura de {dataHora(s.pagina_caixa.erro_em ?? s.pagina_caixa.lida_em)} não trouxe
              dados. Confira o anúncio antes de mandar. (Este aviso não sai na impressão.)
            </span>
          </p>
        )}
        <p className="impressao__nota">
          Nomes de terceiros (executado, proprietário) e CPF/RG saem ocultos. Revise antes de enviar.{' '}
          {s && !s.marca.nome && (
            <Link to="/ajustes">
              <Settings2 size={13} aria-hidden /> Pôr seu nome na ficha
            </Link>
          )}
        </p>
      </div>

      {ficha.isError && !s ? (
        <div className="impressao__pagina">
          <ErroCarga erro={ficha.error} oque="a ficha" tentar={() => void ficha.refetch()} />
        </div>
      ) : !s ? (
        <div className="impressao__pagina">
          <EsqueletoBloco altura={480} />
        </div>
      ) : (
        <div className={cx('impressao__pagina', ficha.isFetching && 'impressao__pagina--atualizando')}>
          <Folha s={s} />
          <section className="impressao__whatsapp" aria-labelledby="texto-whatsapp">
            <h2 id="texto-whatsapp">
              <Quote size={14} aria-hidden /> Texto para o WhatsApp
            </h2>
            {copiaManual && (
              <p className="ressalva ressalva--suave impressao__copia" role="status">
                <CircleHelp size={16} aria-hidden />
                <span>{DICA_COPIA}</span>
              </p>
            )}
            <textarea
              ref={caixaTexto}
              className="entrada impressao__texto"
              readOnly
              value={s.whatsapp}
              rows={Math.min(16, s.whatsapp.split('\n').length + 1)}
              aria-label="Texto para o WhatsApp"
              onFocus={(e) => copiaManual && e.currentTarget.select()}
            />
          </section>
        </div>
      )}
      <Avisos />
    </div>
  )
}
