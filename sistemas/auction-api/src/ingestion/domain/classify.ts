/**
 * Classificação derivada, igual para toda fonte.
 * Nunca altera o valor da fonte: o `tipo` continua como veio; `categoria` agrupa tipos parecidos.
 */
import type { CapturedProperty } from './captured-property.js';

export const CATEGORIAS: Record<string, string> = {
  casa: 'casa',
  sobrado: 'casa',
  apartamento: 'apartamento',
  terreno: 'terreno',
  gleba: 'terreno',
  'gleba urbana': 'terreno',
  comercial: 'comercial',
  loja: 'comercial',
  sala: 'comercial',
  galpao: 'comercial',
  predio: 'comercial',
  'imovel rural': 'rural',
  salao: 'comercial',
  // tipos conhecidos sem categoria própria
  'vaga de garagem': 'outros',
  outros: 'outros',
};

/** Itens de construção que a Caixa lista depois das áreas, ex.: "2 qto(s), WC, cozinha". */
const COMODOS =
  /\bqto\(s\)|\bsala\(s\)|\bwc\b|\bcozinha\b|\ba\.serv\b|\bvaga\(s\)/i;

const VAGA = /\b(vaga|garagem|box|boxe|escaninho|deposito)\b/i;

export function categoria(tipo: string | null | undefined): string {
  return Object.hasOwn(CATEGORIAS, tipo ?? '')
    ? CATEGORIAS[tipo ?? '']
    : 'outros';
}

/** Códigos separados por vírgula ("" se nenhum). Só marca; não corrige a fonte. */
export function alertas(im: CapturedProperty): string {
  const cods: string[] = [];
  if (im.area_terreno !== null && im.area_terreno <= 1.0)
    cods.push('area_terreno_suspeita');
  if (
    categoria(im.tipo) === 'terreno' &&
    ((im.area_total ?? 0) > 0 || COMODOS.test(im.descricao ?? ''))
  ) {
    cods.push('terreno_com_construcao');
  }
  if (
    im.area_privativa === null &&
    im.area_terreno === null &&
    im.area_total === null
  )
    cods.push('sem_area');
  // área construída (ou terreno) abaixo de 10 m²: quase sempre erro de digitação na fonte
  // ("1.068" lido como 1,068); vaga de garagem e box ficam de fora
  const pequena = (v: number | null, min = 0) =>
    v !== null && v > min && v < 10;
  if (
    !VAGA.test(`${im.tipo} ${im.descricao ?? ''}`.slice(0, 200)) &&
    (pequena(im.area_privativa) ||
      pequena(im.area_total) ||
      pequena(im.area_terreno, 1))
  )
    cods.push('area_suspeita');
  if (im.preco === null) cods.push('preco_ausente');
  return cods.join(',');
}

/** Preenche os campos derivados de cada imóvel e devolve avisos (ex.: tipo novo). */
export function classificar(imoveis: CapturedProperty[]): string[] {
  const desconhecidos = new Map<string, number>();
  for (const im of imoveis) {
    im.categoria = categoria(im.tipo);
    im.alertas = alertas(im);
    if (!Object.hasOwn(CATEGORIAS, im.tipo))
      desconhecidos.set(im.tipo, (desconhecidos.get(im.tipo) ?? 0) + 1);
  }
  return [...desconhecidos.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(
      ([t, n]) =>
        `tipo fora da lista de categorias: '${t}' (${n} imóveis), classificado como outros`,
    );
}
