/**
 * Regras puras do imóvel visto pela equipe (sem banco): como uma linha do banco vira item da
 * lista, o nome oficial da cidade, as ressalvas que tiram a certeza de um "permitido" e os
 * valores aceitos em categoria e ocupação.
 */
import type {
  OccupancyState,
  PaymentEvidence,
  PropertyListItem,
} from '@auction/shared';
import { mascararDadosPessoais } from '../../common/domain/dados-pessoais.js';
import { chave } from '../../common/domain/normalize.js';
import { CATEGORIAS } from '../../ingestion/domain/classify.js';
import { estadoOcupacao, lerQuartos, lerVagas } from '../descricao.js';
import { nomeDaCidade } from '../municipios.js';
import { lerRiscos } from '../riscos.js';

export const CATEGORIAS_VALIDAS = [
  ...new Set([...Object.values(CATEGORIAS), 'outros']),
].sort();

export const ESTADOS_OCUPACAO: OccupancyState[] = [
  'ocupado',
  'desocupado',
  'nao_informado',
];

/** Ressalvas que tiram a certeza de um "permitido" (o texto vem sem acento, em minúsculas). */
const RESSALVAS: [RegExp, string][] = [
  [
    /\bsujeit[oa]s? (?:a )?(?:previa )?(?:analise|aprovacao)/,
    'sujeito à análise',
  ],
  [/\bsob consulta\b/, 'sob consulta'],
  [/\ba criterio\b/, 'a critério'],
  [
    /\bmediante (?:previa )?(?:analise|aprovacao|consulta)/,
    'mediante aprovação',
  ],
  [/\bcondicionad[oa]s? a\b/, 'condicionado'],
];

/** "sujeito à análise · sob consulta", ou null se o trecho que prova não traz ressalva. */
export function ressalvaDe(
  evidencias: readonly PaymentEvidence[],
): string | null {
  const achadas = new Set<string>();
  for (const e of evidencias) {
    const t = chave(e.trecho);
    for (const [re, rotulo] of RESSALVAS) if (re.test(t)) achadas.add(rotulo);
  }
  return achadas.size ? [...achadas].join(' · ') : null;
}

/** Texto opcional que a fonte deixou em branco vai à tela como null ("não informado"), não como "". */
const TEXTOS_OPCIONAIS = [
  'recorte',
  'uf',
  'cidade',
  'bairro',
  'endereco',
  'modalidade',
  'tipo',
  'link',
  'data_fonte',
  'nota',
  'tipo_venda',
  'ocupacao',
  'comitente',
] as const;

export function vazioComoNulo<T extends Record<string, unknown>>(
  o: T,
  campos?: readonly string[],
): T {
  const saida: Record<string, unknown> = { ...o };
  for (const k of campos ?? Object.keys(saida)) {
    const v = saida[k];
    if (typeof v === 'string' && !v.trim()) saida[k] = null;
  }
  return saida as T;
}

/** Linha do banco (colunas de `COLUNAS_IMOVEL`) → item da lista. */
export function comoItem(r: Record<string, unknown>): PropertyListItem {
  const outros = ((r.outros_anuncios as string | null) ?? '')
    .split('\n')
    .filter(Boolean)
    .map((p) => {
      const [fonte = '', id = '', link = ''] = p.split('|');
      return { fonte, id: /^\d+$/.test(id) ? Number(id) : null, link };
    });
  const { _descricao, _caixa_quando, _caixa_erro, _sem_praca_fonte, ...linha } =
    r;
  const descricao = typeof _descricao === 'string' ? _descricao : null;
  const base = vazioComoNulo(
    linha,
    TEXTOS_OPCIONAIS,
  ) as unknown as PropertyListItem;
  const area =
    [base.area_privativa, base.area_total, base.area_terreno].find(
      (a) => a !== null && a !== undefined && a > 0,
    ) ?? null;
  return {
    ...base,
    // texto livre que a tela mostra: CPF e RG nunca saem como vieram
    endereco: mascararDadosPessoais(base.endereco),
    nota: mascararDadosPessoais(base.nota),
    alertas: ((r.alertas as string | null) ?? '').split(',').filter(Boolean),
    leilao_encerrado: Boolean(r.leilao_encerrado),
    outros_anuncios: outros,
    situacao_ocupacao: estadoOcupacao(base.ocupacao),
    quartos: lerQuartos(descricao)?.n ?? null,
    vagas: lerVagas(descricao)?.n ?? null,
    pagina_caixa:
      typeof _caixa_quando === 'string'
        ? {
            quando: _caixa_quando,
            erro: typeof _caixa_erro === 'string' ? _caixa_erro : null,
            praca_da_pagina:
              Boolean(_sem_praca_fonte) && base.proxima_praca !== null,
          }
        : null,
    riscos: lerRiscos({
      descricao,
      preco: base.preco,
      area,
      categoria: base.categoria,
    }),
  };
}

/** O item como a tela mostra: cidade com o nome oficial do município. */
export function exibir<T extends PropertyListItem>(im: T): T {
  return { ...im, cidade: nomeDaCidade(im.cidade, im.uf) };
}
