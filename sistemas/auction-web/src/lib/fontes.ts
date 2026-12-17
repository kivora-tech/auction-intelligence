import { createContext, useContext } from 'react'

/**
 * Nome de cada fonte para pessoas ("Mega Leilões"). A lista vem da API (/properties/options e
 * /ingestion/sources) e fica num contexto: os cards só mandam o código (`megaleiloes`).
 */
const NOMES_CONHECIDOS: Record<string, string> = {
  caixa: 'Caixa',
  megaleiloes: 'Mega Leilões',
  zuk: 'Portal Zuk',
  soleon: 'Soleon',
  biasi: 'Biasi Leilões',
}

export type NomeFonte = (fonte: string | null | undefined) => string

export const nomePadrao: NomeFonte = (fonte) => {
  if (!fonte) return 'Fonte'
  return NOMES_CONHECIDOS[fonte] ?? fonte.charAt(0).toUpperCase() + fonte.slice(1)
}

export const ContextoFontes = createContext<NomeFonte>(nomePadrao)

export const useNomeFonte = () => useContext(ContextoFontes)

const CONTRACAO = {
  artigo: { a: 'a', o: 'o', os: 'os' },
  de: { a: 'da', o: 'do', os: 'dos' },
  por: { a: 'pela', o: 'pelo', os: 'pelos' },
  em: { a: 'na', o: 'no', os: 'nos' },
} as const

/**
 * Nome da fonte com a preposição certa: "pelo Portal Zuk", "pelos Leiloeiros Soleon",
 * "pela Caixa", "da Mega Leilões" ("artigo": "o Portal Zuk"). O gênero sai da primeira palavra.
 */
export function comArtigo(preposicao: keyof typeof CONTRACAO, rotulo: string): string {
  const artigo = /^(portal|site|banco|grupo)\b/i.test(rotulo) ? 'o' : /^leiloeiros\b/i.test(rotulo) ? 'os' : 'a'
  return `${CONTRACAO[preposicao][artigo]} ${rotulo}`
}

/** Início de frase: "O Portal Zuk", "A Caixa". */
export const fonteNoInicio = (rotulo: string) => {
  const t = comArtigo('artigo', rotulo)
  return t.charAt(0).toUpperCase() + t.slice(1)
}
