/**
 * Filtros da triagem <-> endereço da página. Tudo fica na query string, com os mesmos
 * nomes da API (`fontes=caixa,zuk&desconto_min=30`): dá para voltar, recarregar e
 * mandar o link a alguém com a mesma lista.
 */
import type { GetPropertiesQuery, GetPropertyOptionsQuery, PropertyOrder, Stage } from '@auction/shared'
import { ehEstagio, ORDENS } from './rotulos'

export const POR_PAGINA = 30

export interface FiltrosTriagem {
  estagio: Stage
  fontes: string[]
  ufs: string[]
  cidades: string[]
  categorias: string[]
  modalidades: string[]
  /** ocupado, desocupado, nao_informado (segundo a fonte). */
  ocupacao: string[]
  desconto_min: number | null
  preco_min: number | null
  preco_max: number | null
  area_terreno_min: number | null
  area_min: number | null
  area_max: number | null
  financiamento: boolean
  fgts: boolean
  parcelamento: boolean
  /** Com um filtro de pagamento ligado, inclui o que a fonte não informa ("a confirmar"). */
  pagamento_a_confirmar: boolean
  sem_alertas: boolean
  mostrar_repetidos: boolean
  mostrar_leiloes_encerrados: boolean
  busca: string
  /** null = a ordem padrão do estágio. */
  ordem: PropertyOrder | null
  pagina: number
}

export type ChaveLista = 'fontes' | 'ufs' | 'cidades' | 'categorias' | 'modalidades' | 'ocupacao'
export type ChaveNumero = 'desconto_min' | 'preco_min' | 'preco_max' | 'area_terreno_min' | 'area_min' | 'area_max'
export type ChaveSimNao =
  | 'financiamento'
  | 'fgts'
  | 'parcelamento'
  | 'pagamento_a_confirmar'
  | 'sem_alertas'
  | 'mostrar_repetidos'
  | 'mostrar_leiloes_encerrados'

const LISTAS: ChaveLista[] = ['fontes', 'ufs', 'cidades', 'categorias', 'modalidades', 'ocupacao']
const OCUPACOES = ['ocupado', 'desocupado', 'nao_informado']
const NUMEROS: ChaveNumero[] = ['desconto_min', 'preco_min', 'preco_max', 'area_terreno_min', 'area_min', 'area_max']
const SIM_NAO: ChaveSimNao[] = [
  'financiamento',
  'fgts',
  'parcelamento',
  'pagamento_a_confirmar',
  'sem_alertas',
  'mostrar_repetidos',
  'mostrar_leiloes_encerrados',
]

/** Algum filtro de pagamento ligado (só aí "a confirmar" faz diferença). */
export const temFiltroPagamento = (f: Pick<FiltrosTriagem, 'financiamento' | 'fgts' | 'parcelamento'>) =>
  f.financiamento || f.fgts || f.parcelamento

/** Fila: maior desconto primeiro. As outras abas são pilhas: o último triado em cima. */
export const ordemPadrao = (e: Stage): PropertyOrder => (e === 'identificado' ? 'desconto' : 'entrada')

export function lerFiltros(sp: URLSearchParams): FiltrosTriagem {
  const lista = (k: string) =>
    (sp.get(k) ?? '')
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean)
  const num = (k: string) => {
    const v = sp.get(k)
    if (v === null || v.trim() === '') return null
    const n = Number(v)
    return Number.isFinite(n) ? n : null
  }
  const e = sp.get('estagio')
  const o = sp.get('ordem')
  const pagina = Math.max(1, Math.floor(Number(sp.get('pagina')) || 1))
  return {
    estagio: ehEstagio(e) ? e : 'identificado',
    fontes: lista('fontes'),
    ufs: lista('ufs').map((u) => u.toUpperCase()).filter((u) => /^[A-Z]{2}$/.test(u)),
    cidades: lista('cidades'),
    categorias: lista('categorias'),
    modalidades: lista('modalidades'),
    ocupacao: lista('ocupacao').filter((o) => OCUPACOES.includes(o)),
    desconto_min: num('desconto_min'),
    preco_min: num('preco_min'),
    preco_max: num('preco_max'),
    area_terreno_min: num('area_terreno_min'),
    area_min: num('area_min'),
    area_max: num('area_max'),
    financiamento: sp.get('financiamento') === '1',
    fgts: sp.get('fgts') === '1',
    parcelamento: sp.get('parcelamento') === '1',
    pagamento_a_confirmar: sp.get('pagamento_a_confirmar') === '1',
    sem_alertas: sp.get('sem_alertas') === '1',
    mostrar_repetidos: sp.get('mostrar_repetidos') === '1',
    mostrar_leiloes_encerrados: sp.get('mostrar_leiloes_encerrados') === '1',
    busca: sp.get('busca') ?? '',
    ordem: ORDENS.some((x) => x.valor === o) ? (o as PropertyOrder) : null,
    pagina,
  }
}

export function escreverFiltros(f: FiltrosTriagem): URLSearchParams {
  const sp = new URLSearchParams()
  if (f.estagio !== 'identificado') sp.set('estagio', f.estagio)
  if (f.busca.trim()) sp.set('busca', f.busca.trim())
  for (const k of LISTAS) if (f[k].length) sp.set(k, f[k].join(','))
  for (const k of NUMEROS) if (f[k] !== null) sp.set(k, String(f[k]))
  for (const k of SIM_NAO) if (f[k]) sp.set(k, '1')
  if (f.ordem && f.ordem !== ordemPadrao(f.estagio)) sp.set('ordem', f.ordem)
  if (f.pagina > 1) sp.set('pagina', String(f.pagina))
  return sp
}

export function paraConsulta(f: FiltrosTriagem): GetPropertiesQuery {
  const q: GetPropertiesQuery = {
    estagio: f.estagio,
    ordem: f.ordem ?? ordemPadrao(f.estagio),
    limite: POR_PAGINA,
    deslocamento: (f.pagina - 1) * POR_PAGINA,
  }
  if (f.busca.trim()) q.busca = f.busca.trim()
  for (const k of LISTAS) if (f[k].length) q[k] = f[k].join(',')
  for (const k of NUMEROS) if (f[k] !== null) q[k] = f[k] ?? undefined
  for (const k of SIM_NAO) if (f[k]) q[k] = 1
  if (!temFiltroPagamento(f)) delete q.pagamento_a_confirmar
  return q
}

/** Os mesmos filtros da lista, para as contagens de cada opção (`/properties/options`). */
export function paraOpcoes(f: FiltrosTriagem): GetPropertyOptionsQuery {
  const { ordem: _o, limite: _l, deslocamento: _d, ...resto } = paraConsulta(f)
  return resto
}

/**
 * Quantos filtros estão ligados, um por controle (uma faixa de preço conta 1, como a
 * pílula que a mostra). Sem contar estágio, busca, ordem e página.
 */
export function contarFiltros(f: FiltrosTriagem): number {
  let n = 0
  for (const k of LISTAS) if (f[k].length) n++
  if (f.desconto_min !== null) n++
  if (f.preco_min !== null || f.preco_max !== null) n++
  if (f.area_min !== null || f.area_max !== null) n++
  if (f.area_terreno_min !== null) n++
  for (const k of SIM_NAO) if (f[k] && (k !== 'pagamento_a_confirmar' || temFiltroPagamento(f))) n++
  return n
}

/** Mesmos filtros, sem nenhum dos opcionais (mantém o estágio). */
export function semFiltros(f: FiltrosTriagem): FiltrosTriagem {
  return {
    ...f,
    fontes: [],
    ufs: [],
    cidades: [],
    categorias: [],
    modalidades: [],
    ocupacao: [],
    desconto_min: null,
    preco_min: null,
    preco_max: null,
    area_terreno_min: null,
    area_min: null,
    area_max: null,
    financiamento: false,
    fgts: false,
    parcelamento: false,
    pagamento_a_confirmar: false,
    sem_alertas: false,
    mostrar_repetidos: false,
    mostrar_leiloes_encerrados: false,
    busca: '',
    pagina: 1,
  }
}

/** Link para a triagem já filtrada (usado pelo painel). */
export function linkTriagem(parcial: Partial<FiltrosTriagem>): string {
  const base = lerFiltros(new URLSearchParams())
  const sp = escreverFiltros({ ...base, ...parcial })
  const texto = sp.toString()
  return texto ? `/triagem?${texto}` : '/triagem'
}
