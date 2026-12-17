/**
 * Leitura da descrição da fonte por regras fixas (não é IA): quartos, vagas, ocupação e o trecho
 * que prova cada coisa. O que a descrição não diz fica null ("não informado"), nunca chutado.
 */
import type { OccupancyState } from '@auction/shared';
import { mascararDadosPessoais } from '../common/domain/dados-pessoais.js';

/** Trecho máximo mostrado como prova. */
export const TRECHO_MAX = 260;

/** Partes da descrição: os "|" das fontes e o fim de cada frase. */
export function frases(texto: string): string[] {
  return texto
    .split(/\s*\|\s*|(?<=[.;!?])\s+(?=[A-ZÀ-Ý0-9("“])/)
    .map((f) => f.replace(/\s+/g, ' ').trim())
    .filter((f) => f.length > 1);
}

/**
 * A frase em volta de `inicio..fim` (posições em `frase`), cortada em até `max` caracteres
 * com reticências, e com CPF e RG mascarados.
 */
export function recortar(
  frase: string,
  inicio = 0,
  fim = inicio,
  max = TRECHO_MAX,
): string {
  let t = frase;
  if (t.length > max) {
    const meio = Math.floor((inicio + fim) / 2);
    let a = Math.max(0, meio - Math.floor(max / 2));
    const b = Math.min(t.length, a + max);
    a = Math.max(0, b - max);
    // não corta palavra no meio
    const ini = a > 0 ? t.indexOf(' ', a) + 1 || a : 0;
    const fimCorte = b < t.length ? t.lastIndexOf(' ', b) || b : t.length;
    t = `${ini > 0 ? '… ' : ''}${t.slice(ini, fimCorte).trim()}${fimCorte < frase.length ? ' …' : ''}`;
  }
  return mascararDadosPessoais(t);
}

/** Primeira frase que bate com `re`, já recortada; null se nenhuma. */
function trechoDe(texto: string | null | undefined, re: RegExp): string | null {
  if (!texto) return null;
  for (const f of frases(texto)) {
    const m = re.exec(f);
    if (m) return recortar(f, m.index, m.index + m[0].length);
  }
  return null;
}

const POR_EXTENSO: Record<string, number> = {
  um: 1,
  uma: 1,
  dois: 2,
  duas: 2,
  tres: 3,
  três: 3,
  quatro: 4,
  cinco: 5,
  seis: 6,
};
const NUM = '(\\d{1,2}|um|uma|dois|duas|tr[êe]s|quatro|cinco|seis)';
const numeroDe = (t: string) => POR_EXTENSO[t.toLowerCase()] ?? Number(t);

export interface Contagem {
  n: number;
  trecho: string;
}

/** Primeira contagem achada pelas regras, na ordem; acima de `teto` é ignorada (ex.: "300 vagas" do condomínio). */
function contar(
  texto: string | null | undefined,
  regras: RegExp[],
  teto: number,
): Contagem | null {
  if (!texto) return null;
  const partes = frases(texto);
  for (const re of regras) {
    for (const f of partes) {
      const m = re.exec(f);
      if (!m) continue;
      const n = m[1] === undefined ? 1 : numeroDe(m[1]);
      if (!Number.isFinite(n) || n > teto) continue;
      return { n, trecho: recortar(f, m.index, m.index + m[0].length) };
    }
  }
  return null;
}

const REGRAS_QUARTOS = [
  new RegExp(`(?:dormit[óo]rios?|quartos?)\\s*:\\s*${NUM}`, 'i'),
  new RegExp(`\\b${NUM}\\s*qto\\(?s?\\)?`, 'i'),
  new RegExp(`\\b${NUM}\\s*(?:dormit[óo]rios?|dorms?\\.?|quartos?)\\b`, 'i'),
];

const REGRAS_VAGAS = [
  new RegExp(`vagas?(?: de garagem)?\\s*:\\s*${NUM}`, 'i'),
  new RegExp(`\\b${NUM}\\s*vagas?(?:\\(s\\))?\\b`, 'i'),
  // "com direito a vaga de garagem" sem número: uma
  /\bdireito (?:a|à|de uso de) (?:uma )?vaga\b/i,
];

export function lerQuartos(texto: string | null | undefined): Contagem | null {
  return contar(texto, REGRAS_QUARTOS, 12);
}

export function lerVagas(texto: string | null | undefined): Contagem | null {
  return contar(texto, REGRAS_VAGAS, 20);
}

/** "ocupado", "Desocupado", "" → estado. */
export function estadoOcupacao(
  ocupacao: string | null | undefined,
): OccupancyState {
  const t = (ocupacao ?? '').toLowerCase();
  if (/desocupad/.test(t)) return 'desocupado';
  if (/ocupad/.test(t)) return 'ocupado';
  return 'nao_informado';
}

/** A frase da descrição que fala da ocupação, se houver. */
export function trechoOcupacao(
  texto: string | null | undefined,
): string | null {
  return trechoDe(texto, /\b(?:des)?ocupad[oa]s?\b|\bocupa[çc][ãa]o\b/i);
}
