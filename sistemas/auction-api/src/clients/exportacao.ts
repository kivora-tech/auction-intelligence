/**
 * Planilhas CSV para o consultor levar os dados dele: clientes e funil.
 * UTF-8 com BOM (o Excel abre com acento), separador `;`, números no formato brasileiro.
 */
import type { Client, FunnelEntry } from '@auction/shared';
import { ROTULO_ETAPA } from './funnel.service.js';

type Celula = string | number | boolean | null | undefined;

function celula(v: Celula): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'boolean') return v ? 'sim' : 'não';
  const t =
    typeof v === 'number'
      ? v.toLocaleString('pt-BR', {
          maximumFractionDigits: 2,
          useGrouping: false,
        })
      : v;
  // fórmula no começo vira texto (o Excel não executa)
  const seguro = /^[=+\-@]/.test(t) && typeof v !== 'number' ? `'${t}` : t;
  return /[";\n\r]/.test(seguro) ? `"${seguro.replace(/"/g, '""')}"` : seguro;
}

export function csv(cabecalho: string[], linhas: Celula[][]): string {
  return (
    '﻿' +
    [cabecalho, ...linhas].map((l) => l.map(celula).join(';')).join('\r\n') +
    '\r\n'
  );
}

export function csvClientes(clientes: Client[]): string {
  return csv(
    [
      'id',
      'nome',
      'telefone',
      'perfil',
      'lance máximo',
      'desembolso máximo',
      'cidades',
      'bairros',
      'bairros excluídos',
      'categorias',
      'área mínima',
      'área máxima',
      'quartos mínimo',
      'vagas mínimo',
      'precisa financiamento',
      'usa FGTS',
      'aceita parcelado',
      'aceita ocupado',
      'aceita judicial',
      'desconto mínimo %',
      'prazo',
      'observação',
      'honorário %',
      'arquivado',
      'criado em',
      'atualizado em',
    ],
    clientes.map((c) => [
      c.id,
      c.nome,
      c.telefone,
      c.perfil,
      c.orcamento_max,
      c.desembolso_max,
      c.cidades.join(', '),
      c.bairros.join(', '),
      c.bairros_excluidos.join(', '),
      c.categorias.join(', '),
      c.area_min,
      c.area_max,
      c.quartos_min,
      c.vagas_min,
      c.precisa_financiamento,
      c.usa_fgts,
      c.aceita_parcelado,
      c.aceita_ocupado,
      c.aceita_judicial,
      c.desconto_min,
      c.prazo,
      c.observacao,
      c.honorario_pct,
      c.arquivado,
      c.criado_em,
      c.atualizado_em,
    ]),
  );
}

/** Uma linha por mudança de etapa: o histórico inteiro, não só a etapa atual. */
/** Etapas que contam honorário: descartado ("não serve") e "de volta às sugestões" saíram do funil. */
const FORA_DO_FUNIL = new Set(['descartado', 'reaberto']);

/**
 * Uma linha por mudança (o histórico inteiro). Honorário só na linha atual e só de quem ainda está
 * no funil: lance desfeito, oferta antiga e imóvel descartado não têm honorário.
 */
export function csvFunil(entradas: FunnelEntry[]): string {
  const linhas: Celula[][] = [];
  for (const e of entradas) {
    const ultima = e.historico[e.historico.length - 1]?.id;
    const noFunil = !FORA_DO_FUNIL.has(e.etapa);
    for (const h of e.historico) {
      const atual = h.id === ultima;
      linhas.push([
        e.cliente_nome,
        e.imovel.id,
        e.imovel.fonte,
        e.imovel.id_fonte,
        e.imovel.cidade,
        e.imovel.bairro,
        e.imovel.link,
        ROTULO_ETAPA[h.etapa],
        h.texto,
        h.valor,
        h.motivo,
        h.nota,
        h.quando,
        h.usuario,
        atual ? 'sim' : 'não',
        h.veio_do_match === null
          ? 'sem registro'
          : h.veio_do_match
            ? 'sim'
            : 'não',
        atual && noFunil ? e.honorario_pct : null,
        atual && noFunil ? e.honorario : null,
        atual
          ? noFunil
            ? e.base_estimada
              ? 'estimado pelo preço da fonte'
              : e.etapa === 'arrematado'
                ? 'pela arrematação informada'
                : 'pelo lance informado'
            : 'fora do funil: sem honorário'
          : null,
      ]);
    }
  }
  return csv(
    [
      'cliente',
      'imóvel (id)',
      'fonte',
      'número na fonte',
      'cidade',
      'bairro',
      'link',
      'etapa',
      'o que aconteceu',
      'valor informado',
      'motivo',
      'nota',
      'quando',
      'quem',
      'etapa atual',
      'veio do match',
      'honorário %',
      'honorário',
      'base do honorário',
    ],
    linhas,
  );
}
