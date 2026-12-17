/**
 * Copiar texto (WhatsApp, resumo do dia). Quando o navegador não deixa (permissão negada, página
 * sem HTTPS na rede do escritório), quem chama seleciona o texto e mostra a dica certa:
 * no celular "toque e segure", no computador o atalho de teclado.
 */

/** Tela de toque (celular, tablet). */
const TOQUE = typeof window !== 'undefined' && Boolean(window.matchMedia?.('(pointer: coarse)').matches)

export const DICA_COPIA = TOQUE
  ? 'O navegador não deixou copiar sozinho. O texto abaixo já está selecionado: toque e segure sobre ele e escolha “Copiar”.'
  : 'O navegador não deixou copiar sozinho. O texto abaixo já está selecionado: use o atalho de copiar do teclado (Ctrl+C ou ⌘C) ou o botão direito do mouse e “Copiar”.'

/** true = copiou; false = o navegador não deixou (selecione `caixa` e mostre `DICA_COPIA`). */
export async function copiarTexto(texto: string): Promise<boolean> {
  try {
    if (!navigator.clipboard) return false
    await navigator.clipboard.writeText(texto)
    return true
  } catch {
    return false
  }
}

/** Seleciona o texto da caixa para a pessoa copiar à mão. */
export function selecionarParaCopiar(caixa: HTMLTextAreaElement | null) {
  if (!caixa) return
  caixa.scrollIntoView({ block: 'center', behavior: 'smooth' })
  caixa.focus()
  caixa.select()
}
