/** Funções puras de limpeza de texto e números */

/** Tira acentos (NFKD sem as marcas combinantes). */
export function semAcento(texto: string | null | undefined): string {
  return (texto ?? '').normalize('NFKD').replace(/\p{M}/gu, '');
}

/** Texto comparável: sem acento, minúsculo, só letras e números. */
export function chave(texto: string | null | undefined): string {
  return semAcento(texto ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Área como as fontes escrevem: em pt-BR, ponto seguido de exatamente 3 dígitos é milhar
 * ("1.068 m²" = 1068, "40.750,0" = 40750). O resto segue `numeroBr`.
 */
export function areaBr(texto: string | null | undefined): number | null {
  const t = (texto ?? '').replace(/[^\d,.]/g, '');
  if (/^\d{1,3}(\.\d{3})+$/.test(t)) return numeroBr(t.replace(/\./g, ''));
  return numeroBr(t);
}

/** Converte '1.234.567,89', '150000.00' ou 'R$ 90.000,00' em número. Vazio vira null. */
export function numeroBr(texto: string | null | undefined): number | null {
  let t = (texto ?? '').replace(/[^\d,.-]/g, '');
  if (!t) return null;
  if (t.includes(',')) {
    // formato brasileiro: ponto é milhar
    t = t.replace(/\./g, '').replace(/,/g, '.');
  } else if ((t.match(/\./g) ?? []).length > 1) {
    // 1.234.567 sem decimais
    t = t.replace(/\./g, '');
  }
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

const ABREV: Record<string, string> = {
  r: 'rua',
  av: 'avenida',
  avn: 'avenida',
  al: 'alameda',
  trav: 'travessa',
  tv: 'travessa',
  rod: 'rodovia',
  estr: 'estrada',
  pc: 'praca',
  pca: 'praca',
  n: '',
  no: '',
  num: '',
  numero: '',
};

/**
 * Chave para sugerir o mesmo imóvel vindo de fontes diferentes.
 * É só uma sugestão: endereços variam muito e uma pessoa precisa confirmar.
 */
export function chaveEndereco(
  uf: string,
  cidade: string,
  endereco: string,
): string {
  const palavras = chave(endereco)
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => (Object.hasOwn(ABREV, p) ? ABREV[p] : p));
  return [chave(uf), chave(cidade), palavras.filter((p) => p).join(' ')].join(
    '|',
  );
}

/** Lista das UFs (recortes da Caixa e de outras fontes nacionais). */
export const UFS = [
  'AC',
  'AL',
  'AM',
  'AP',
  'BA',
  'CE',
  'DF',
  'ES',
  'GO',
  'MA',
  'MG',
  'MS',
  'MT',
  'PA',
  'PB',
  'PE',
  'PI',
  'PR',
  'RJ',
  'RN',
  'RO',
  'RR',
  'RS',
  'SC',
  'SE',
  'SP',
  'TO',
] as const;

/** É a sigla de um estado brasileiro? */
export function ehUf(uf: string): boolean {
  return (UFS as readonly string[]).includes(uf);
}
