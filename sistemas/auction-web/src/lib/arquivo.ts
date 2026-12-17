/** Lê um arquivo escolhido no navegador e devolve o conteúdo em base64 (sem o prefixo data:). */
export function lerComoBase64(arquivo: File): Promise<string> {
  return new Promise((resolver, rejeitar) => {
    const leitor = new FileReader()
    leitor.onerror = () => rejeitar(new Error('Não consegui ler o arquivo escolhido.'))
    leitor.onload = () => {
      const texto = String(leitor.result ?? '')
      const virgula = texto.indexOf(',')
      resolver(virgula >= 0 ? texto.slice(virgula + 1) : texto)
    }
    leitor.readAsDataURL(arquivo)
  })
}

/** 1536 -> "1,5 KB". */
export function tamanhoArquivo(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} KB`
  return `${(bytes / 1024 / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`
}
