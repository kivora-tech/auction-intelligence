/**
 * Estado de um imóvel no funil de um cliente, lido das linhas de `funil_eventos` (puro, sem banco).
 *
 * - Cada mudança de etapa empilha; cada "desfazer" tira a do topo. A etapa atual é o topo.
 * - Uma oferta nova (depois de "voltar às sugestões", descarte, perda ou arrematação) começa do
 *   zero: lance de oferta antiga ou desfeito nunca vira base de honorário.
 * - Nota sem mudança de etapa não empilha (desfazer não apaga nota).
 * - Cada linha ganha um texto em português, inclusive as gravadas antes desta regra.
 */
import type { FunnelStage } from '@auction/shared';
import { reais } from './match.js';

export const MARCA_DESFEITO = 'Desfeito: ';

export const ROTULO_ETAPA: Record<FunnelStage, string> = {
  ofertado: 'Ofertado',
  interessado: 'Interessado',
  visita: 'Visita / análise',
  lance: 'Lance',
  arrematado: 'Arrematado',
  perdido: 'Perdido',
  descartado: 'Não serve',
  reaberto: 'De volta às sugestões',
};

/** Etapas que encerram uma oferta: o que vier depois é oferta nova. */
const FIM_DE_OFERTA: FunnelStage[] = [
  'reaberto',
  'descartado',
  'perdido',
  'arrematado',
];

export interface EventoFunil {
  id: number;
  etapa: FunnelStage;
  valor: number | null;
  motivo: string | null;
  nota: string | null;
  quando: string;
  veio_do_match?: number | null;
}

export interface EstadoFunil<E extends EventoFunil = EventoFunil> {
  /** Etapa atual ("reaberto" quando tudo foi desfeito). */
  etapa: FunnelStage;
  /** Lance ou arrematação da oferta atual (null = não informado). */
  valor: number | null;
  /** Etapa da linha de onde veio o valor ("arrematado" sem valor vale o último lance). */
  valorDe: FunnelStage | null;
  /** Mudanças de etapa ainda de pé, da mais antiga à atual. */
  pilha: E[];
  /** Primeira linha da oferta atual (de onde vem "veio do match"). */
  inicio: E | null;
  /** Texto de cada linha, por id. */
  textos: Map<number, string>;
}

/** "Voltou de Lance para Ofertado; lance de R$ 265.000 cancelado". */
export function textoDesfazer(
  saiu: Pick<EventoFunil, 'etapa' | 'valor'> | undefined,
  ficou: Pick<EventoFunil, 'etapa' | 'valor'> | undefined,
): string {
  const cancelado =
    saiu?.valor != null
      ? saiu.etapa === 'arrematado'
        ? `arrematação de ${reais(saiu.valor)} cancelada`
        : `lance de ${reais(saiu.valor)} cancelado`
      : '';
  if (saiu && ficou && saiu.etapa === ficou.etapa)
    return `${cancelado || `${ROTULO_ETAPA[saiu.etapa]} desfeito`}${
      ficou.valor != null ? `; volta a valer ${reais(ficou.valor)}` : ''
    }`;
  const de = saiu ? ROTULO_ETAPA[saiu.etapa] : 'a etapa anterior';
  const para = ficou ? ROTULO_ETAPA[ficou.etapa] : 'as sugestões';
  return `voltou de ${de} para ${para}${cancelado ? `; ${cancelado}` : ''}`;
}

const ehDesfazer = (e: EventoFunil) =>
  Boolean(e.nota?.startsWith(MARCA_DESFEITO));

function oQueFoi(e: EventoFunil): string {
  const valor = e.valor !== null ? reais(e.valor) : null;
  let t: string;
  switch (e.etapa) {
    case 'lance':
      t = valor ? `Lance de ${valor}` : 'Lance (sem valor informado)';
      break;
    case 'arrematado':
      t = valor ? `Arrematado por ${valor}` : 'Arrematado';
      break;
    case 'perdido':
      t = e.motivo ? `Perdido: ${e.motivo}` : 'Perdido';
      break;
    case 'descartado':
      t = e.motivo ? `Não serve: ${e.motivo}` : 'Não serve';
      break;
    default:
      t = ROTULO_ETAPA[e.etapa];
  }
  return e.nota ? `${t}. Nota: ${e.nota}` : t;
}

/** Lê as linhas (na ordem em que foram gravadas) e devolve o estado atual. */
export function estadoDoFunil<E extends EventoFunil>(
  hist: E[],
): EstadoFunil<E> {
  const pilha: E[] = [];
  const textos = new Map<number, string>();
  for (const ev of hist) {
    const topo = pilha.at(-1);
    if (ehDesfazer(ev)) {
      const saiu = pilha.pop();
      textos.set(ev.id, `Desfeito: ${textoDesfazer(saiu, pilha.at(-1))}`);
      continue;
    }
    if (
      topo &&
      ev.etapa === topo.etapa &&
      ev.valor === null &&
      !ev.motivo &&
      ev.nota
    ) {
      textos.set(ev.id, `Nota: ${ev.nota}`);
      continue;
    }
    // o cliente subiu (ou baixou) o lance: linha nova, o anterior fica no histórico
    if (
      topo &&
      ev.etapa === 'lance' &&
      topo.etapa === 'lance' &&
      ev.valor !== null &&
      topo.valor !== null
    ) {
      pilha.push(ev);
      textos.set(
        ev.id,
        `Lance novo: ${reais(ev.valor)} (antes ${reais(topo.valor)})${ev.nota ? `. Nota: ${ev.nota}` : ''}`,
      );
      continue;
    }
    pilha.push(ev);
    textos.set(ev.id, oQueFoi(ev));
  }
  // a oferta atual começa depois do último fim de oferta que não é o topo
  let i = pilha.length - 2;
  while (i >= 0 && !FIM_DE_OFERTA.includes(pilha[i].etapa)) i--;
  const oferta = pilha.slice(i + 1);
  const topo = pilha.at(-1);
  const deOnde =
    topo && topo.etapa !== 'reaberto' && topo.etapa !== 'descartado'
      ? ([...oferta].reverse().find((e) => e.valor !== null) ?? null)
      : null;
  return {
    etapa: topo?.etapa ?? 'reaberto',
    valor: deOnde?.valor ?? null,
    valorDe: deOnde?.etapa ?? null,
    pilha,
    inicio: oferta[0] ?? null,
    textos,
  };
}
