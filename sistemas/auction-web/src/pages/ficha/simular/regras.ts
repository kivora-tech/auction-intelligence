/**
 * Simular: grupos e rótulos das premissas, como cada campo se apresenta e como a validação da API
 * vira erro no campo (sem tela).
 */
import type { AssumptionDefinition, AssumptionGroup, AssumptionOptionDefinition, GetPropertySimulationResponse, SimulationAssumptions } from '@auction/shared'
import { ehErroDaApi } from '../../../api/cliente'

export type Chave = keyof SimulationAssumptions

export const GRUPOS: { id: AssumptionGroup; titulo: string; apoio: string }[] = [
  { id: 'compra', titulo: 'Compra', apoio: 'Lance e taxas pagas na arrematação' },
  { id: 'custos', titulo: 'Custos até vender', apoio: 'Débitos, desocupação, reforma e despesas mensais' },
  { id: 'venda', titulo: 'Venda', apoio: 'Quando e por quanto você espera vender' },
  { id: 'financiamento', titulo: 'Financiamento ou parcelamento', apoio: 'Só vale fora da compra à vista' },
]

export const OPCAO_GRUPO: Record<AssumptionOptionDefinition['chave'], AssumptionGroup> = {
  modalidade_compra: 'compra',
  sistema_amortizacao: 'financiamento',
  periodo_correcao: 'financiamento',
}

export const ROTULO_OPCAO: Record<string, string> = {
  vista: 'À vista',
  parcelado: 'Parcelado (judicial)',
  financiado: 'Financiado (banco)',
  SAC: 'SAC · parcela cai',
  PRICE: 'PRICE · parcela fixa',
  mensal: 'Mensal',
  anual: 'Anual',
}

/** Unidade da premissa -> como o campo se apresenta. */
export function formaDoCampo(unidade: string): { prefixo?: string; sufixo?: string; casas: number } {
  switch (unidade) {
    case 'R$':
      return { prefixo: 'R$', casas: 2 }
    case 'R$/m²':
      return { prefixo: 'R$', sufixo: '/m²', casas: 2 }
    case 'R$/mês':
      return { prefixo: 'R$', sufixo: '/mês', casas: 2 }
    case '%':
      return { sufixo: '%', casas: 2 }
    case 'meses':
      return { sufixo: 'meses', casas: 0 }
    case 'm²':
      return { sufixo: 'm²', casas: 2 }
    default:
      return { sufixo: unidade, casas: 2 }
  }
}

export function iniciais(s: GetPropertySimulationResponse): SimulationAssumptions {
  return { ...s.padrao, ...(s.salva?.premissas ?? {}) }
}

export const igual = (a: SimulationAssumptions | null, b: SimulationAssumptions | null) => JSON.stringify(a) === JSON.stringify(b)

// ---------------------------------------------------------------------------

/** Mensagem de validação da API ("Lance / preço de compra: informe um valor") -> erro no campo. */
export function errosPorCampo(erro: unknown, defs: AssumptionDefinition[]): { campos: Partial<Record<Chave, string>>; resto: string[] } {
  const campos: Partial<Record<Chave, string>> = {}
  const resto: string[] = []
  if (!ehErroDaApi(erro) || erro.status < 400 || erro.status >= 500) return { campos, resto }
  for (const m of erro.mensagens) {
    const def = defs.find((d) => m.toLowerCase().startsWith(`${d.rotulo.toLowerCase()}:`))
    if (def) {
      const texto = m.slice(def.rotulo.length + 1).trim()
      campos[def.chave] = texto ? texto[0].toUpperCase() + texto.slice(1) : 'Confira este valor'
    } else resto.push(m)
  }
  return { campos, resto }
}

export function semChave<T extends object>(obj: T, chave: keyof T): T {
  const copia = { ...obj }
  delete copia[chave]
  return copia
}

export const ehValidacao = (erro: unknown) => ehErroDaApi(erro) && erro.status >= 400 && erro.status < 500
