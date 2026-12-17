/** Regras de exibição de um imóvel (sem tela): nível de desconto, praça, título. */
import type { PropertyListItem } from '@auction/shared'
import { diasAte } from './formato'

/** Nível de desconto para a régua verde do card: 0 sem desconto, 1 até 20%, 2 até 40%, 3 acima. */
export function nivelDesconto(pct: number | null | undefined): 0 | 1 | 2 | 3 {
  if (pct === null || pct === undefined || pct <= 0) return 0
  if (pct < 20) return 1
  if (pct < 40) return 2
  return 3
}

/**
 * Desconto que a própria fonte publica sem publicar a avaliação (a Zuk faz assim). Ele não é
 * "sobre a avaliação da fonte": a tela diz de onde vem e não inventa a base.
 */
export function descontoDaFonte(x: { desconto_pct: number | null; valor_avaliacao: number | null }): boolean {
  return x.desconto_pct !== null && x.desconto_pct > 0 && x.valor_avaliacao === null
}

/** Texto, ou null se veio vazio ('' ou só espaços): a API velha mandava '' para "não informado". */
export function preenchido(v: string | null | undefined): string | null {
  return v && v.trim() ? v : null
}

/** Urgência da praça: âmbar até 10 dias, vermelho até 3. */
export function urgenciaPraca(dias: number | null): 'normal' | 'alerta' | 'erro' {
  if (dias === null) return 'normal'
  if (dias <= 3) return 'erro'
  if (dias <= 10) return 'alerta'
  return 'normal'
}

/** "em 4 dias", "hoje", "amanhã", "há 2 dias". */
export function textoDias(dias: number | null): string {
  if (dias === null) return ''
  if (dias === 0) return 'hoje'
  if (dias === 1) return 'amanhã'
  if (dias === -1) return 'ontem'
  return dias > 0 ? `em ${dias} dias` : `há ${-dias} dias`
}

export function diasParaPraca(item: Pick<PropertyListItem, 'proxima_praca'>, agora = new Date()): number | null {
  return diasAte(item.proxima_praca, agora)
}

/** Cidade em caixa de título ("SÃO PAULO" -> "São Paulo"), sem mexer em siglas curtas. */
export function nomeProprio(texto: string | null | undefined): string {
  if (!texto) return ''
  if (texto !== texto.toUpperCase()) return texto
  const minusculas = new Set(['de', 'da', 'do', 'das', 'dos', 'e'])
  return texto
    .toLowerCase()
    .split(/(\s+|-)/)
    .map((p, i) => (i > 0 && minusculas.has(p) ? p : p.charAt(0).toUpperCase() + p.slice(1)))
    .join('')
}

/** "Rua X, 10" ou, sem endereço, o bairro; nunca vazio. */
export function enderecoOuBairro(item: Pick<PropertyListItem, 'endereco' | 'bairro' | 'cidade'>): string {
  return nomeProprio(item.endereco?.trim() || item.bairro?.trim() || item.cidade?.trim()) || 'Endereço não informado'
}

/** Venda direta ou online: não há praça nem lance mínimo, há preço de venda. */
export function ehVendaDireta(modalidade: string | null | undefined): boolean {
  return /venda\s+(direta|online)/i.test(modalidade ?? '')
}

/** Rótulo do preço conforme a modalidade. */
export function rotuloPreco(modalidade: string | null | undefined): string {
  return ehVendaDireta(modalidade) ? 'Preço de venda' : 'Lance mínimo'
}

/**
 * Número do imóvel na fonte. Fontes com vários leiloeiros gravam "site:número"
 * ("glleiloes.com.br:5080"): separa o site do número.
 */
export function numeroNaFonte(idFonte: string): { site: string | null; numero: string } {
  const m = /^([a-z0-9.-]+\.[a-z]{2,}):(.+)$/i.exec(idFonte)
  return m ? { site: m[1], numero: m[2] } : { site: null, numero: idFonte }
}
