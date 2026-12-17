/**
 * Regras da página do imóvel na Caixa lida sob demanda (sem banco nem rede):
 * quando pode ler de novo e o teto de cada despesa que a página informa.
 */
import type { CaixaPageExpense } from '@auction/shared';
import { isoLocal } from '../../common/clock.js';

/** Horas até poder ler de novo o mesmo imóvel. */
const VALIDADE_HORAS = 24;
/** Leituras por dia, somando todos os imóveis (sob demanda, nunca em massa). */
export const LIMITE_POR_DIA = 30;

/** Por que não dá para ler agora (null = dá). */
export function impedimentoDeLeitura(
  fonte: string,
  ultima: { quando: string; erro: string | null } | null,
  agora: Date,
  lidasHoje: number,
): string | null {
  if (fonte !== 'caixa')
    return 'Só imóveis da Caixa têm página lida pelo sistema.';
  if (ultima && !ultima.erro) {
    const horas =
      (agora.getTime() - new Date(ultima.quando).getTime()) / 3_600_000;
    if (horas < VALIDADE_HORAS) {
      // "13/12/2026 às 05:33"
      const [a, m, d, h] = isoLocal(
        new Date(
          new Date(ultima.quando).getTime() + VALIDADE_HORAS * 3_600_000,
        ),
      ).split(/[-T]/);
      return `Lida há menos de ${VALIDADE_HORAS} h: dá para ler de novo a partir de ${d}/${m}/${a} às ${h.slice(0, 5)}.`;
    }
  }
  if (lidasHoje >= LIMITE_POR_DIA)
    return `Limite de ${LIMITE_POR_DIA} leituras por dia atingido (leitura sob demanda, nunca em massa). Amanhã libera.`;
  return null;
}

/**
 * "Condomínio: Sob responsabilidade do comprador, até o limite de 10% em relação ao valor de
 * avaliação do imóvel..." → rótulo "Condomínio" e teto de 10% da avaliação em reais. Sem
 * porcentagem ou sem avaliação, o teto fica em branco (a tela mostra só o texto).
 */
export function despesasDaPagina(
  despesas: readonly string[],
  avaliacao: number | null,
): CaixaPageExpense[] {
  return despesas.map((texto) => {
    const rotulo = /^([^:]{2,40}):/.exec(texto)?.[1].trim() ?? 'Despesa';
    const pct =
      /(\d+(?:,\d+)?)\s*%\s*(?:em rela[çc][ãa]o ao|d[oa])\s*valor de avalia[çc][ãa]o/i.exec(
        texto,
      );
    const teto =
      pct && avaliacao
        ? Math.round(avaliacao * Number(pct[1].replace(',', '.'))) / 100
        : null;
    return { rotulo, texto, teto };
  });
}
