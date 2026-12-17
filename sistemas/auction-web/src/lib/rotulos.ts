/**
 * Textos da tela para os códigos que a API manda. Código desconhecido aparece
 * como veio (nunca some): a API pode ganhar um alerta novo antes desta tela.
 */
import type {
  ClientProfile,
  DuplicateReason,
  FunnelStage,
  HistoryEventType,
  JobLogLevel,
  OccupancyState,
  PaymentCondition,
  PaymentOrigin,
  PaymentValue,
  PropertyCategory,
  PropertyOrder,
  Stage,
} from '@auction/shared'
import type { StatusQualquer } from '../api/contrato'

export interface InfoEstagio {
  id: Stage
  /** Aba da triagem. */
  aba: string
  /** Selo curto ("Na fila"). */
  selo: string
  /** Botão que leva para este estágio. */
  acao: string
  /** Aviso depois de gravar. */
  feito: string
  /** Tecla de atalho na triagem. */
  tecla: string | null
  vazio: string
}

export const ESTAGIOS: InfoEstagio[] = [
  {
    id: 'identificado',
    aba: 'Fila',
    selo: 'Na fila',
    acao: 'Voltar para a fila',
    feito: 'Voltou para a fila',
    tecla: null,
    vazio: 'Nenhum imóvel na fila com esses filtros.',
  },
  {
    id: 'analisar',
    aba: 'Para analisar',
    selo: 'Para analisar',
    acao: 'Analisar',
    feito: 'Marcado para analisar',
    tecla: 'A',
    vazio: 'Nada marcado para analisar com esses filtros.',
  },
  {
    id: 'depois',
    aba: 'Depois',
    selo: 'Depois',
    acao: 'Depois',
    feito: 'Deixado para depois',
    tecla: 'D',
    vazio: 'Nada deixado para depois com esses filtros.',
  },
  {
    id: 'descartado',
    aba: 'Descartados',
    selo: 'Descartado',
    acao: 'Descartar',
    feito: 'Descartado',
    tecla: 'X',
    vazio: 'Nenhum descarte com esses filtros.',
  },
]

export const estagio = (id: Stage): InfoEstagio => ESTAGIOS.find((e) => e.id === id) ?? ESTAGIOS[0]

export const ehEstagio = (v: string | null): v is Stage => ESTAGIOS.some((e) => e.id === v)

const ALERTAS: Record<string, string> = {
  sem_area: 'Nenhuma área informada',
  preco_ausente: 'Preço não informado',
  area_terreno_suspeita: 'Área do terreno suspeita',
  terreno_com_construcao: 'Terreno com construção',
  area_suspeita: 'Área suspeita (menos de 10 m²)',
}

export const ALERTAS_EXPLICACAO: Record<string, string> = {
  sem_area: 'A fonte não informou área privativa, de terreno nem total.',
  preco_ausente: 'A fonte não informou o valor mínimo de venda.',
  area_terreno_suspeita: 'A fonte informou 1 m² ou menos de terreno: provavelmente um erro de digitação dela.',
  terreno_com_construcao: 'Anunciado como terreno, mas a descrição fala em construção.',
  area_suspeita: 'A fonte informou menos de 10 m² para um imóvel que não é vaga nem garagem: quase sempre é erro dela. Confira no edital.',
}

export const alerta = (codigo: string) => ALERTAS[codigo] ?? codigo.replaceAll('_', ' ')

export const CATEGORIAS: Record<PropertyCategory, string> = {
  apartamento: 'Apartamento',
  casa: 'Casa',
  terreno: 'Terreno',
  comercial: 'Comercial',
  rural: 'Rural',
  outros: 'Outros',
}

export const categoria = (c: string | null | undefined) =>
  c ? (CATEGORIAS[c as PropertyCategory] ?? c) : 'Imóvel'

export const CONDICOES: Record<PaymentCondition, string> = {
  financiamento: 'Financiamento',
  fgts: 'FGTS',
  parcelamento: 'Parcelado',
  a_vista: 'À vista',
}

export const VALOR_PAGAMENTO: Record<PaymentValue, string> = {
  permitido: 'Aceita',
  nao_permitido: 'Não aceita',
  nao_informado: 'Não informado',
  conflito: 'Fontes divergem',
}

export const valorPagamento = (v: string) => VALOR_PAGAMENTO[v as PaymentValue] ?? v.replaceAll('_', ' ')

export const ORIGEM_PAGAMENTO: Record<PaymentOrigin, string> = {
  pagina_fonte: 'Página do imóvel',
  anuncio: 'Anúncio',
  edital: 'Edital',
}

export const ORDENS: { valor: PropertyOrder; rotulo: string }[] = [
  { valor: 'desconto', rotulo: 'Maior desconto' },
  { valor: 'preco', rotulo: 'Menor preço' },
  { valor: 'area_terreno', rotulo: 'Maior terreno' },
  { valor: 'recente', rotulo: 'Mais recentes' },
  { valor: 'leilao', rotulo: 'Leilão mais próximo' },
  { valor: 'entrada', rotulo: 'Última triagem primeiro' },
]

export const ordem = (o: PropertyOrder) => ORDENS.find((x) => x.valor === o)?.rotulo ?? o

export const MOTIVO_REPETIDO: Record<DuplicateReason, string> = {
  matricula: 'Mesma matrícula e cartório',
  matricula_provavel: 'Matrícula provavelmente igual',
  endereco: 'Mesmo endereço',
}

export const EVENTO_HISTORICO: Record<HistoryEventType, string> = {
  novo: 'Apareceu na coleta',
  alterado: 'Mudou na fonte',
  saiu_da_lista: 'Saiu da lista da fonte',
  voltou: 'Voltou à lista da fonte',
}

const CAMPO_HISTORICO: Record<string, string> = {
  preco: 'Preço',
  valor_avaliacao: 'Avaliação',
  desconto_pct: 'Desconto',
  modalidade: 'Modalidade',
  proxima_praca: 'Próxima praça',
  situacao: 'Situação',
}

export const campoHistorico = (c: string | null) => (c ? (CAMPO_HISTORICO[c] ?? c.replaceAll('_', ' ')) : 'Campo')

export const DOCUMENTOS: Record<string, string> = {
  edital: 'Edital',
  matricula: 'Matrícula',
  laudo: 'Laudo de avaliação',
  outro: 'Documento',
}

export const STATUS_EXECUCAO: Record<StatusQualquer, string> = {
  rodando: 'Rodando',
  ok: 'Concluída',
  erro: 'Com erro',
  pendente: 'Na espera',
  parada: 'Parada',
  parado: 'Parado',
}

const ORIGEM_EXECUCAO: Record<string, string> = {
  agenda: 'Agenda',
  tela: 'Tela',
  cli: 'Linha de comando',
  manual: 'Manual',
}

export const origemExecucao = (o: string) => ORIGEM_EXECUCAO[o] ?? o

export const NIVEL_REGISTRO: Record<JobLogLevel, string> = {
  info: 'info',
  aviso: 'aviso',
  erro: 'erro',
}

/** Recorte "" é a fonte inteira (fonte de um recorte só); "todos" roda um por vez. */
export function escopo(e: string | null | undefined): string {
  if (e === null || e === undefined || e === '') return 'Único'
  if (e === 'todos') return 'Todos os recortes'
  return e
}

// ---------------------------------------------------------------------------
// Ocupação, riscos, clientes e funil

export const OCUPACAO: Record<OccupancyState, string> = {
  ocupado: 'Ocupado',
  desocupado: 'Desocupado',
  nao_informado: 'Ocupação não informada',
}

export const PERFIS: { id: ClientProfile; rotulo: string; ajuda: string }[] = [
  { id: 'familia', rotulo: 'Família', ajuda: 'Compra para morar' },
  { id: 'renda', rotulo: 'Renda', ajuda: 'Compra para alugar' },
  { id: 'revenda', rotulo: 'Revenda', ajuda: 'Compra para revender' },
  { id: 'comercial', rotulo: 'Comercial', ajuda: 'Ponto, loja ou sala' },
  { id: 'outro', rotulo: 'Outro', ajuda: '' },
]
export const perfil = (p: ClientProfile) => PERFIS.find((x) => x.id === p)?.rotulo ?? p

export interface InfoEtapa {
  id: FunnelStage
  rotulo: string
  /** Botão que move para esta etapa. */
  acao: string
}

/** Etapas do funil na ordem do negócio (descartado e reaberto ficam fora das colunas). */
export const ETAPAS_FUNIL: InfoEtapa[] = [
  { id: 'ofertado', rotulo: 'Ofertado', acao: 'Ofertar' },
  { id: 'interessado', rotulo: 'Interessado', acao: 'Interessou' },
  { id: 'visita', rotulo: 'Visita / análise', acao: 'Visita ou análise' },
  { id: 'lance', rotulo: 'Lance', acao: 'Vai dar lance' },
  { id: 'arrematado', rotulo: 'Arrematado', acao: 'Arrematou' },
  { id: 'perdido', rotulo: 'Perdido', acao: 'Perdeu' },
]
const OUTRAS_ETAPAS: InfoEtapa[] = [
  { id: 'descartado', rotulo: 'Não serve', acao: 'Não serve' },
  { id: 'reaberto', rotulo: 'De volta às sugestões', acao: 'Voltar às sugestões' },
]
export const etapa = (id: FunnelStage): InfoEtapa =>
  [...ETAPAS_FUNIL, ...OUTRAS_ETAPAS].find((e) => e.id === id) ?? ETAPAS_FUNIL[0]
export const ETAPAS_ABERTAS: FunnelStage[] = ['ofertado', 'interessado', 'visita', 'lance']
