import type { OccupancyState, PaymentValue, PropertyCategory, PropertyListItem, RiskFlag, Stage } from '@auction/shared'
import {
  Building,
  Check,
  CircleStop,
  Clock,
  DoorOpen,
  House,
  KeyRound,
  LandPlot,
  LoaderCircle,
  Shapes,
  Store,
  TriangleExclamationPoint,
  Wheat,
  X,
  type LucideIcon,
} from 'lucide-react'
import type { ReactNode } from 'react'
import type { StatusQualquer } from '../api/contrato'
import { ALERTAS_EXPLICACAO, alerta, CATEGORIAS, estagio, OCUPACAO, STATUS_EXECUCAO, VALOR_PAGAMENTO } from '../lib/rotulos'
import { cx } from '../lib/uteis'

export type Tom = 'ok' | 'alerta' | 'erro' | 'neutro' | 'tracejado' | 'indigo'

/** Etiqueta que afirma um fato. Não é clicável. */
export function Chip({
  tom = 'neutro',
  icone: Icone,
  children,
  titulo,
  className,
}: {
  tom?: Tom
  icone?: LucideIcon
  children: ReactNode
  titulo?: string
  className?: string
}) {
  return (
    <span className={cx('chip', `chip--${tom}`, className)} title={titulo}>
      {Icone && <Icone size={12} strokeWidth={2.4} aria-hidden className="chip__icone" />}
      {children}
    </span>
  )
}

// ---------------------------------------------------------------------------
// Pagamento

const PAGAMENTO_TOM: Record<PaymentValue, { tom: Tom; icone?: LucideIcon }> = {
  permitido: { tom: 'ok', icone: Check },
  nao_permitido: { tom: 'neutro', icone: X },
  conflito: { tom: 'alerta', icone: TriangleExclamationPoint },
  nao_informado: { tom: 'tracejado' },
}

function ChipPagamento({ nome, valor }: { nome: string; valor: PaymentValue | null }) {
  const v = valor ?? 'nao_informado'
  const { tom, icone } = PAGAMENTO_TOM[v] ?? PAGAMENTO_TOM.nao_informado
  const estado = VALOR_PAGAMENTO[v] ?? v
  return (
    <Chip tom={tom} icone={icone} titulo={`${nome}: ${estado.toLowerCase()}`} className={v === 'nao_permitido' ? 'chip--riscado' : undefined}>
      {nome}
      <span className="sr">: {estado.toLowerCase()}</span>
    </Chip>
  )
}

/** Financiamento, FGTS e Parcelado sempre aparecem, cada um com seu estado; "Só à vista" quando a fonte diz. */
export function ChipsPagamento({ item }: { item: Pick<PropertyListItem, 'pg_financiamento' | 'pg_fgts' | 'pg_parcelamento' | 'pg_somente_a_vista'> }) {
  return (
    <span className="chips-pagamento" role="group" aria-label="Formas de pagamento">
      <ChipPagamento nome="Financiamento" valor={item.pg_financiamento} />
      <ChipPagamento nome="FGTS" valor={item.pg_fgts} />
      <ChipPagamento nome="Parcelado" valor={item.pg_parcelamento} />
      {item.pg_somente_a_vista === 1 && (
        <Chip tom="alerta" titulo="A fonte diz que o pagamento é somente à vista">
          Só à vista
        </Chip>
      )}
    </span>
  )
}

export function ChipsAlerta({ alertas }: { alertas: string[] }) {
  if (!alertas.length) return null
  return (
    <>
      {alertas.map((a) => (
        <Chip key={a} tom="alerta" icone={TriangleExclamationPoint} titulo={ALERTAS_EXPLICACAO[a]}>
          {alerta(a)}
        </Chip>
      ))}
    </>
  )
}

// ---------------------------------------------------------------------------
// Ocupação e riscos citados no anúncio

/** Ocupado em âmbar (custo e prazo de desocupação), desocupado em verde, sem informação tracejado. */
export function ChipOcupacao({ estado }: { estado: OccupancyState }) {
  if (estado === 'ocupado')
    return (
      <Chip tom="alerta" icone={KeyRound} titulo="A fonte diz que o imóvel está ocupado: prever desocupação">
        Ocupado
      </Chip>
    )
  if (estado === 'desocupado')
    return (
      <Chip tom="ok" icone={DoorOpen} titulo="A fonte diz que o imóvel está desocupado">
        Desocupado
      </Chip>
    )
  return (
    <Chip tom="tracejado" titulo="A fonte não diz se está ocupado: confirmar no edital ou com o leiloeiro">
      {OCUPACAO.nao_informado}
    </Chip>
  )
}

/** Dica do chip: o resumo e o trecho que prova (regra fixa sobre o texto da fonte, não IA). */
const dicaRisco = (r: RiskFlag) =>
  [r.resumo, r.trechos[0] ? `“${r.trechos[0]}”` : null, r.origem === 'calculo' ? 'Hipótese calculada pelo preço por m².' : 'Lido no anúncio da fonte.']
    .filter(Boolean)
    .join('\n')

/**
 * Riscos citados no anúncio (débitos, penhora, valor alvo…), no máximo `max` chips e um "+N".
 * Favorável (débitos pagos pelo vendedor) fica de fora do card: aparece na ficha.
 */
export function ChipsRisco({ riscos, max = 2 }: { riscos: RiskFlag[]; max?: number }) {
  const pesam = riscos.filter((r) => r.natureza !== 'favoravel')
  if (!pesam.length) return null
  const resto = pesam.length - max
  return (
    <>
      {pesam.slice(0, max).map((r) => (
        <Chip
          key={r.tipo}
          tom={r.natureza === 'hipotese' ? 'tracejado' : 'alerta'}
          icone={TriangleExclamationPoint}
          titulo={dicaRisco(r)}
          className="chip--risco"
        >
          {r.rotulo}
        </Chip>
      ))}
      {resto > 0 && (
        <Chip tom="neutro" titulo={pesam.slice(max).map((r) => r.rotulo).join('\n')}>
          +{resto} {resto === 1 ? 'risco' : 'riscos'}
        </Chip>
      )}
    </>
  )
}

// ---------------------------------------------------------------------------
// Estágio e execução

const ESTAGIO_TOM: Record<Stage, Tom> = {
  identificado: 'neutro',
  analisar: 'indigo',
  depois: 'neutro',
  descartado: 'erro',
}

export function SeloEstagio({ valor }: { valor: Stage }) {
  return (
    <Chip tom={ESTAGIO_TOM[valor]} icone={valor === 'depois' ? Clock : undefined}>
      {estagio(valor).selo}
    </Chip>
  )
}

export function StatusExecucao({
  status,
  comFalha = false,
}: {
  status: StatusQualquer
  /** Concluiu, mas parte dos recortes falhou (o `erro` veio com status ok). */
  comFalha?: boolean
}) {
  if (status === 'rodando')
    return (
      <span className="chip chip--indigo chip--rodando">
        <LoaderCircle size={12} strokeWidth={2.4} aria-hidden className="chip__icone gira" />
        Rodando
      </span>
    )
  if (status === 'ok' && comFalha)
    return (
      <Chip tom="alerta" icone={TriangleExclamationPoint}>
        Concluída com falhas
      </Chip>
    )
  if (status === 'ok')
    return (
      <Chip tom="ok" icone={Check}>
        {STATUS_EXECUCAO.ok}
      </Chip>
    )
  if (status === 'erro')
    return (
      <Chip tom="erro" icone={X}>
        {STATUS_EXECUCAO.erro}
      </Chip>
    )
  // Parada a pedido não é falha: selo neutro, sem vermelho.
  if (status === 'parada' || status === 'parado')
    return (
      <Chip tom="neutro" icone={CircleStop}>
        {STATUS_EXECUCAO[status]}
      </Chip>
    )
  return (
    <Chip tom="tracejado" icone={Clock}>
      {STATUS_EXECUCAO.pendente}
    </Chip>
  )
}

// ---------------------------------------------------------------------------
// Tipo do imóvel

const TIPO_ICONE: Record<PropertyCategory, LucideIcon> = {
  apartamento: Building,
  casa: House,
  terreno: LandPlot,
  comercial: Store,
  rural: Wheat,
  outros: Shapes,
}

/** Quadrado com o ícone da categoria: a âncora visual do card (a coleta não guarda fotos). */
export function TipoIcone({ categoria, tamanho = 40 }: { categoria: PropertyCategory | null; tamanho?: number }) {
  const c = categoria ?? 'outros'
  const Icone = TIPO_ICONE[c] ?? Shapes
  return (
    <span className={`tipo-icone tipo-icone--${c}`} style={{ width: tamanho, height: tamanho }} title={CATEGORIAS[c]}>
      <Icone size={Math.round(tamanho * 0.48)} strokeWidth={1.7} aria-hidden />
    </span>
  )
}
