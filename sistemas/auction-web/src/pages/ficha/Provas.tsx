import type { PaymentConditionSummary, PaymentEvidence, PaymentValue, PropertyDetail } from '@auction/shared'
import { ArrowUpRight, Banknote, Check, Copy, ExternalLink, FileText, Quote, TriangleExclamationPoint, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Chip, type Tom } from '../../components/Chips'
import { Vazio } from '../../components/Estados'
import { FonteMarca } from '../../components/Fontes'
import { Secao } from '../../components/Pagina'
import { useNomeFonte } from '../../lib/fontes'
import { CONDICOES, DOCUMENTOS, ORIGEM_PAGAMENTO, valorPagamento } from '../../lib/rotulos'
import { cx } from '../../lib/uteis'

const TOM_VALOR: Record<PaymentValue, Tom> = {
  permitido: 'ok',
  nao_permitido: 'erro',
  nao_informado: 'tracejado',
  conflito: 'alerta',
}

const ICONE_VALOR = {
  permitido: Check,
  nao_permitido: X,
  conflito: TriangleExclamationPoint,
  nao_informado: undefined,
}

function ChipValor({ valor, ressalva }: { valor: string; ressalva?: string | null }) {
  const v = valor as PaymentValue
  if (v === 'permitido' && ressalva) {
    return (
      <Chip tom="alerta" icone={TriangleExclamationPoint} titulo={`A fonte aceita, mas escreve: ${ressalva}`}>
        Aceita, com ressalva
      </Chip>
    )
  }
  return (
    <Chip tom={TOM_VALOR[v] ?? 'neutro'} icone={ICONE_VALOR[v]}>
      {valorPagamento(valor)}
    </Chip>
  )
}

/** "https://www.biasileiloes.com.br/..." -> "biasileiloes.com.br"; null se não for endereço. */
function hostDe(ref: string): string | null {
  try {
    const u = new URL(ref)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null
    return u.host.replace(/^www\./, '')
  } catch {
    return null
  }
}

/** Referência da prova: endereço vira link para a fonte; o resto (página do edital) fica como texto. */
function Referencia({ referencia }: { referencia: string }) {
  const host = hostDe(referencia)
  if (!host) return <span className="num">{referencia}</span>
  return (
    <a href={referencia} target="_blank" rel="noopener noreferrer" className="prova__link">
      Abrir na fonte ({host}) <ArrowUpRight size={12} aria-hidden />
      <span className="sr">(abre em outra aba)</span>
    </a>
  )
}

/** Bloco de prova: o trecho original em itálico, entre aspas, com a origem e a referência. */
function Prova({
  ev,
  origens,
  divergente = false,
  prova,
}: {
  ev: PaymentEvidence
  origens: PropertyDetail['pagamento']['origens']
  divergente?: boolean
  /** O que este trecho prova (quando o mesmo trecho vale para várias condições). */
  prova?: ReactNode
}) {
  const origem = origens?.[ev.origem] ?? ORIGEM_PAGAMENTO[ev.origem] ?? ev.origem
  return (
    <figure className={cx('prova', divergente && 'prova--divergente')}>
      {prova && <div className="prova__prova">{prova}</div>}
      <blockquote className="prova__trecho">
        <Quote size={12} aria-hidden className="prova__aspas" />“{ev.trecho.trim()}”
      </blockquote>
      <figcaption className="prova__origem">
        <span>{origem}</span>
        {ev.referencia && <Referencia referencia={ev.referencia} />}
        {ev.geral && <span>regra geral da fonte, vale para todos os imóveis dela</span>}
        {divergente && <ChipValor valor={ev.valor} />}
      </figcaption>
    </figure>
  )
}

function Condicao({ c, origens }: { c: PaymentConditionSummary; origens: PropertyDetail['pagamento']['origens'] }) {
  const origem = c.origem ? (origens?.[c.origem] ?? ORIGEM_PAGAMENTO[c.origem]) : null
  const ressalva = c.valor === 'permitido' ? (c.ressalva ?? null) : null
  return (
    <div className={cx(`condicao condicao--${c.valor}`, ressalva && 'condicao--ressalva')}>
      <div className="condicao__topo">
        <span className="condicao__nome">{c.rotulo || CONDICOES[c.condicao]}</span>
        <ChipValor valor={c.valor} ressalva={ressalva} />
      </div>
      {ressalva && <div className="condicao__ressalva">“{ressalva}”: a fonte permite, mas não garante.</div>}
      <div className="condicao__origem">{origem ? `segundo: ${origem}` : c.valor === 'nao_informado' ? 'nenhuma fonte fala disso' : ''}</div>
    </div>
  )
}

interface GrupoProva {
  ev: PaymentEvidence
  condicoes: PaymentConditionSummary[]
  restricao: boolean
}

const chaveProva = (ev: PaymentEvidence) => `${ev.trecho.trim().replace(/\s+/g, ' ')}|${ev.referencia ?? ''}|${ev.origem}`

/** Um trecho aparece uma vez só, com a lista de condições que ele prova. */
function agruparProvas(condicoes: PaymentConditionSummary[], restricoes: PaymentEvidence[]): { grupos: GrupoProva[]; soltas: PaymentEvidence[] } {
  const grupos = new Map<string, GrupoProva>()
  for (const c of condicoes) {
    for (const ev of c.evidencias) {
      const k = chaveProva(ev)
      const g = grupos.get(k)
      if (g) {
        if (!g.condicoes.includes(c)) g.condicoes.push(c)
      } else grupos.set(k, { ev, condicoes: [c], restricao: false })
    }
  }
  const soltas: PaymentEvidence[] = []
  for (const ev of restricoes) {
    const g = grupos.get(chaveProva(ev))
    if (g) g.restricao = true
    else soltas.push(ev)
  }
  return { grupos: [...grupos.values()], soltas }
}

export function Pagamento({ im }: { im: PropertyDetail }) {
  const p = im.pagamento
  const condicoes = p?.condicoes ?? []
  const { grupos, soltas } = agruparProvas(condicoes, p?.restricoes ?? [])
  const divergentes = condicoes.filter((c) => (c.divergencias?.length ?? 0) > 0)
  return (
    <Secao
      titulo="Condições de pagamento"
      icone={Banknote}
      id="pagamento"
      atraso={2}
      apoio="Só vale o que está escrito na fonte. Sem trecho que prove, fica “não informado”."
    >
      {p?.somente_a_vista && (
        <div className="ressalva" role="note">
          <TriangleExclamationPoint size={16} aria-hidden />
          <div>
            <strong>Somente à vista.</strong> A fonte diz que este imóvel não aceita financiamento nem parcelamento: a conta do
            simulador deve considerar o lance inteiro na arrematação.
          </div>
        </div>
      )}
      {condicoes.length === 0 ? (
        <Vazio compacto titulo="Nenhuma condição de pagamento lida ainda">
          A página do imóvel e o edital ainda não foram lidos para este anúncio.
        </Vazio>
      ) : (
        <>
          <div className="condicoes">
            {condicoes.map((c) => (
              <Condicao key={c.condicao} c={c} origens={p.origens} />
            ))}
          </div>
          {(grupos.length > 0 || divergentes.length > 0) && (
            <div className="provas">
              <div className="provas__titulo">{grupos.length === 1 ? 'O trecho que prova' : 'Os trechos que provam'}</div>
              {grupos.map((g, i) => (
                <Prova
                  key={i}
                  ev={g.ev}
                  origens={p.origens}
                  prova={
                    <>
                      <span className="apagado">Prova:</span>
                      {g.condicoes.map((c) => (
                        <span key={c.condicao} className="prova__condicao">
                          {c.rotulo || CONDICOES[c.condicao]}{' '}
                          <ChipValor valor={c.valor} ressalva={c.valor === 'permitido' ? (c.ressalva ?? null) : null} />
                        </span>
                      ))}
                      {g.restricao && (
                        <span className="prova__condicao">
                          <Chip tom="alerta">Restrição</Chip>
                        </span>
                      )}
                    </>
                  }
                />
              ))}
              {divergentes.map((c) => (
                <div key={c.condicao} className="provas__grupo">
                  <div className="provas__divergem">
                    <TriangleExclamationPoint size={13} aria-hidden /> {c.rotulo || CONDICOES[c.condicao]}: outra fonte diz diferente
                  </div>
                  {c.divergencias?.map((ev, i) => (
                    <Prova key={`d${i}`} ev={ev} origens={p.origens} divergente />
                  ))}
                </div>
              ))}
            </div>
          )}
        </>
      )}
      {soltas.length > 0 && (
        <div className="provas__grupo provas__grupo--restricoes">
          <div className="provas__titulo">Restrições</div>
          {soltas.map((ev, i) => (
            <Prova key={i} ev={ev} origens={p.origens} />
          ))}
        </div>
      )}
    </Secao>
  )
}

// ---------------------------------------------------------------------------

/** "Matrícula" e "MATRICULA" são o mesmo rótulo: compara sem acento, caixa e espaços extras. */
const normalizar = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()

export function Documentos({ im }: { im: PropertyDetail }) {
  return (
    <Secao titulo="Documentos da fonte" icone={FileText} id="documentos" atraso={1}>
      {im.documentos.length === 0 ? (
        <Vazio compacto titulo="A fonte não publicou documentos">
          Procure o edital e a matrícula no site {im.link ? 'do anúncio' : 'do leiloeiro'}.
          {im.link && (
            <>
              {' '}
              <a href={im.link} target="_blank" rel="noopener noreferrer">
                Abrir o anúncio
              </a>
              .
            </>
          )}
        </Vazio>
      ) : (
        <ul className="documentos">
          {im.documentos.map((d, i) => (
            <li key={`${d.url}-${i}`}>
              <a href={d.url} target="_blank" rel="noopener noreferrer" className="documento">
                <FileText size={16} strokeWidth={1.8} aria-hidden className="documento__icone" />
                <span className="documento__texto">
                  <span className="documento__tipo">{DOCUMENTOS[d.tipo] ?? d.tipo}</span>
                  {d.rotulo && normalizar(d.rotulo) !== normalizar(DOCUMENTOS[d.tipo] ?? d.tipo) && (
                    <span className="documento__rotulo">{d.rotulo}</span>
                  )}
                </span>
                <ExternalLink size={14} aria-hidden className="documento__sair" />
                <span className="sr">(abre em outra aba)</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </Secao>
  )
}

export function OutrosPortais({ im }: { im: PropertyDetail }) {
  const nomeFonte = useNomeFonte()
  if (!im.outros_anuncios.length) return null
  return (
    <Secao
      titulo="Outros portais"
      icone={Copy}
      id="outros"
      atraso={2}
      apoio="O mesmo imóvel anunciado em outro lugar. Aparece uma vez só na triagem."
    >
      <ul className="outros">
        {im.outros_anuncios.map((o, i) => (
          <li key={`${o.fonte}-${o.id ?? i}`} className="outro">
            <FonteMarca fonte={o.fonte} rotulo={nomeFonte(o.fonte)} />
            <span className="outro__acoes">
              {o.id !== null && (
                <Link to={`/imoveis/${o.id}`} className="botao botao--texto botao--pequeno">
                  Ver ficha
                </Link>
              )}
              <a href={o.link} target="_blank" rel="noopener noreferrer" className="botao botao--texto botao--pequeno">
                Anúncio <ArrowUpRight size={13} aria-hidden />
                <span className="sr">(abre em outra aba)</span>
              </a>
            </span>
          </li>
        ))}
      </ul>
    </Secao>
  )
}
