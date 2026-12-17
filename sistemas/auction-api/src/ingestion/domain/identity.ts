/**
 * Mesmo imóvel em portais diferentes: regra fixa, explicável.
 *
 * A identidade de um imóvel no Brasil é a matrícula no cartório de registro (CRI). Cada portal escreve o
 * cartório de um jeito ("6º CRI DE SÃO PAULO", "SÃO PAULO/SP", "1° CRI DE PONTAL"), e cidades grandes têm
 * vários cartórios com numerações próprias (São Paulo tem 18): a mesma matrícula pode existir em dois
 * cartórios da mesma cidade. Por isso:
 *
 * - certo:    mesma matrícula + mesmo município + mesmo número de CRI (os dois informados);
 * - provável: mesma matrícula + mesmo município, CRI ausente em um dos lados, e área parecida (até 5%)
 *             ou o mesmo endereço normalizado;
 * - endereço: sem matrícula, mesmo endereço normalizado com número (sugestão fraca, como já era).
 *
 * Anúncios da mesma fonte nunca são agrupados entre si (cada fonte já tem o seu identificador).
 */
import { chave } from '../../common/domain/normalize.js';

const AREA_TOL = 0.05;

export type MotivoIdentidade = 'matricula' | 'matricula_provavel' | 'endereco';

/** O que a regra precisa de cada anúncio. Campos ausentes valem como vazios. */
export interface IdentityRecord {
  id: number;
  fonte: string;
  cidade?: string | null;
  area_privativa?: number | null;
  area_total?: number | null;
  area_terreno?: number | null;
  chave_endereco?: string | null;
  matricula?: string | null;
  cartorio?: string | null;
}

/** '120.044' -> '120044'; '00784' -> '784'. Vazio quando não há número. */
export function matriculaNum(texto: string | null | undefined): string {
  return (texto || '').replace(/\P{Nd}/gu, '').replace(/^0+/, '');
}

/** Número do cartório ("6º CRI - SÃO PAULO/SP" -> 6) ou null quando não há número. */
export function numeroCri(cartorio: string | null | undefined): number | null {
  const c = chave(cartorio);
  const m =
    /\b(\d{1,2})\s*o?\s*(?:cri|ri|oficial|oficio|cartorio|registro)/.exec(c) ??
    /(?:oficial|oficio|cartorio|registro)[a-z ]{0,30}?\b(\d{1,2})\b/.exec(c);
  return m ? Number.parseInt(m[1], 10) : null;
}

function area(r: IdentityRecord): number | null | undefined {
  return r.area_privativa || r.area_total || r.area_terreno;
}

function perto(
  a: number | null | undefined,
  b: number | null | undefined,
): boolean {
  return Boolean(a && b) && Math.abs(a! - b!) / Math.max(a!, b!) <= AREA_TOL;
}

/** Motivo ('matricula', 'matricula_provavel', 'endereco') ou null. */
export function mesmoImovel(
  a: IdentityRecord,
  b: IdentityRecord,
): MotivoIdentidade | null {
  if (a.fonte === b.fonte || chave(a.cidade) !== chave(b.cidade)) return null;
  const ma = matriculaNum(a.matricula);
  const mb = matriculaNum(b.matricula);
  if (ma && mb) {
    if (ma !== mb) return null;
    const ca = numeroCri(a.cartorio);
    const cb = numeroCri(b.cartorio);
    if (ca !== null && cb !== null) return ca === cb ? 'matricula' : null;
    const mesmoEnd =
      Boolean(a.chave_endereco) && a.chave_endereco === b.chave_endereco;
    return perto(area(a), area(b)) || mesmoEnd ? 'matricula_provavel' : null;
  }
  const ea = a.chave_endereco || '';
  const eb = b.chave_endereco || '';
  if (ea && ea === eb && /\p{Nd}/u.test(ea.split('|').at(-1)!))
    return 'endereco';
  return null;
}

const FORCA: Record<string, number> = {
  matricula: 3,
  matricula_provavel: 2,
  endereco: 1,
};

function forca(motivo: string): number {
  return Object.hasOwn(FORCA, motivo) ? FORCA[motivo] : 0;
}

/**
 * {id: {grupo, motivo mais forte do grupo}} só para quem tem par. grupo = menor id do grupo.
 * Compara dentro da mesma cidade (barato e é a única forma de ser o mesmo imóvel).
 */
export function agrupar(
  registros: readonly IdentityRecord[],
): Map<number, { grupo: number; motivo: string }> {
  const pai = new Map<number, number>(registros.map((r) => [r.id, r.id]));
  const motivo = new Map<number, string>();
  const raiz = (x: number): number => {
    while (pai.get(x) !== x) {
      pai.set(x, pai.get(pai.get(x)!)!);
      x = pai.get(x)!;
    }
    return x;
  };
  const porCidade = new Map<string, IdentityRecord[]>();
  for (const r of registros) {
    const k = chave(r.cidade);
    const lista = porCidade.get(k);
    if (lista) lista.push(r);
    else porCidade.set(k, [r]);
  }
  for (const lista of porCidade.values()) {
    for (let i = 0; i < lista.length; i++) {
      const a = lista[i];
      for (const b of lista.slice(i + 1)) {
        const m = mesmoImovel(a, b);
        if (!m) continue;
        const ra = raiz(a.id);
        const rb = raiz(b.id);
        const novo = Math.min(ra, rb);
        pai.set(ra, novo);
        pai.set(rb, novo);
        // o mais forte entre os dois grupos e o novo par (empate: o primeiro, como o max do Python)
        let atual = motivo.get(ra) ?? '';
        for (const k of [motivo.get(rb) ?? '', m])
          if (forca(k) > forca(atual)) atual = k;
        motivo.set(novo, atual);
      }
    }
  }
  const grupos = new Map<number, number[]>();
  for (const r of registros) {
    const g = raiz(r.id);
    const ids = grupos.get(g);
    if (ids) ids.push(r.id);
    else grupos.set(g, [r.id]);
  }
  const saida = new Map<number, { grupo: number; motivo: string }>();
  for (const [g, ids] of grupos) {
    if (ids.length > 1) {
      const grupo = ids.reduce((a, b) => Math.min(a, b));
      for (const i of ids)
        saida.set(i, { grupo, motivo: motivo.get(g) ?? 'endereco' });
    }
  }
  return saida;
}
