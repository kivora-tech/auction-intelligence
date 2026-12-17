/**
 * Regras do match (puras, sem banco): um imóvel casa com o desejo do cliente?
 *
 * - O que a fonte diz e bate com o desejo vira critério `ok`, com o texto e, quando há, o trecho.
 * - O que a fonte não diz vira `confirmar`: o imóvel aparece, marcado, nunca escondido nem
 *   fingindo que casa.
 * - Só sai da lista o que a fonte diz e contraria o desejo (o motivo é contado na tela).
 * - O que o sistema já leu no anúncio entra na conta: débito que fica com o arrematante soma ao
 *   preço (orçamento e desconto real), valor alvo acima do orçamento tira o imóvel, fração ou
 *   direitos sai para quem precisa financiar, e desconto sem avaliação fica "a confirmar"
 *   (numa lista à parte para quem pediu desconto mínimo).
 */
import type {
  Client,
  MatchCostFacts,
  MatchCriterion,
  MatchCriterionKey,
  OccupancyState,
  PaymentValue,
  RiskFlag,
} from '@auction/shared';
import { chave } from '../../common/domain/normalize.js';
import type { Contagem } from '../../properties/descricao.js';

export interface Candidato {
  id: number;
  cidade: string | null;
  bairro: string | null;
  categoria: string | null;
  preco: number | null;
  valor_avaliacao: number | null;
  desconto_pct: number | null;
  /** Área principal (privativa; sem ela, total; sem ela, terreno). */
  area: number | null;
  modalidade: string | null;
  ocupacao: OccupancyState;
  trecho_ocupacao: string | null;
  financiamento: PaymentValue | null;
  fgts: PaymentValue | null;
  parcelamento: PaymentValue | null;
  somente_a_vista: boolean;
  proxima_praca: string | null;
  quartos: Contagem | null;
  vagas: Contagem | null;
  /** Riscos lidos na descrição (`lerRiscos`). */
  riscos: RiskFlag[];
}

export type Avaliacao =
  | { casa: true; criterios: MatchCriterion[]; fatos: MatchCostFacts }
  | { casa: false; motivo: string };

/** Motivos de ficar de fora (a tela mostra quantos saíram por cada um). */
const FORA = {
  bairro: 'Fora dos bairros pedidos',
  bairro_excluido: 'Em bairro que o cliente exclui',
  preco: 'Acima do orçamento',
  desconto: 'Desconto abaixo do mínimo',
  area: 'Área fora da faixa',
  quartos: 'Menos quartos que o pedido',
  vagas: 'Menos vagas que o pedido',
  ocupado: 'Ocupado (o cliente não aceita)',
  so_a_vista: 'Só à vista (o cliente precisa financiar)',
  financiamento: 'A fonte diz que não financia',
  fgts: 'A fonte diz que não aceita FGTS',
  judicial: 'Leilão judicial (o cliente não aceita)',
  valor_alvo: 'Valor alvo do banco acima do orçamento',
  preco_com_debitos: 'Com os débitos do arrematante, passa do orçamento',
  desconto_real: 'Desconto real abaixo do mínimo (somando os débitos)',
  fracao: 'Fração ou direitos (não dá para financiar)',
} as const;

const DEBITOS: RiskFlag['tipo'][] = ['debito_imovel', 'debito_acao'];
/** Riscos que não mudam a conta, mas pedem conferência na matrícula ou no edital. */
const OUTROS_RISCOS: RiskFlag['tipo'][] = [
  'penhora',
  'indisponibilidade',
  'hipoteca',
  'falencia',
  'preco_suspeito',
];

/** O que o sistema já leu e muda a conta do cliente. */
function fatosDeCusto(im: Candidato): MatchCostFacts {
  const soma = (rs: RiskFlag[]) => {
    const v = rs.reduce((t, r) => t + (r.valor ?? 0), 0);
    return v > 0 ? v : null;
  };
  const debitos = im.riscos.filter((r) => DEBITOS.includes(r.tipo));
  const doArrematante = soma(debitos.filter((r) => r.do_arrematante));
  const aConfirmar = soma(debitos.filter((r) => !r.do_arrematante));
  // avaliação: a publicada; sem ela, a que o desconto informado pelo leiloeiro implica
  const avaliacao =
    im.valor_avaliacao ??
    (im.preco !== null &&
    im.desconto_pct !== null &&
    im.desconto_pct > 0 &&
    im.desconto_pct < 100
      ? im.preco / (1 - im.desconto_pct / 100)
      : null);
  const descontoReal =
    doArrematante !== null && avaliacao && im.preco !== null
      ? Math.round((1 - (im.preco + doArrematante) / avaliacao) * 1000) / 10
      : null;
  return {
    debitos_arrematante: doArrematante,
    debitos_a_confirmar: aConfirmar,
    desconto_real: descontoReal,
    desconto_a_confirmar: im.desconto_pct === null,
    valor_alvo: im.riscos.find((r) => r.tipo === 'valor_alvo')?.valor ?? null,
  };
}

const CATEGORIA: Record<string, string> = {
  apartamento: 'Apartamento',
  casa: 'Casa',
  terreno: 'Terreno',
  comercial: 'Comercial',
  rural: 'Rural',
  outros: 'Outros',
};

export const reais = (v: number) =>
  `R$ ${Math.round(v).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`;
const m2 = (v: number) =>
  `${v.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} m²`;
const pct = (v: number) =>
  `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
/** "2027-03-31" → "31/03/2027" */
const dataBr = (d: string) => {
  const [a, m, dia] = d.slice(0, 10).split('-');
  return `${dia}/${m}/${a}`;
};

function ehJudicial(modalidade: string | null): boolean {
  const k = chave(modalidade);
  return /(^| )judicial( |$)/.test(k);
}

const NAO_DIZ: Record<string, string> = {
  nao_informado: 'não informado na fonte',
  conflito: 'as fontes divergem',
};

/** Confere o imóvel contra o desejo. */
export function avaliar(c: Client, im: Candidato): Avaliacao {
  const criterios: MatchCriterion[] = [];
  const ok = (
    criterio: MatchCriterionKey,
    rotulo: string,
    texto: string,
    trecho: string | null = null,
  ) => criterios.push({ criterio, rotulo, estado: 'ok', texto, trecho });
  const confirmar = (
    criterio: MatchCriterionKey,
    rotulo: string,
    texto: string,
    trecho: string | null = null,
  ) => criterios.push({ criterio, rotulo, estado: 'confirmar', texto, trecho });
  const fora = (motivo: string): Avaliacao => ({ casa: false, motivo });
  const fatos = fatosDeCusto(im);
  const risco = (t: RiskFlag['tipo']) => im.riscos.find((r) => r.tipo === t);

  // cidade e categoria já vêm filtradas pela triagem (os mesmos filtros)
  if (c.cidades.length) ok('cidade', 'Cidade', im.cidade ?? 'cidade da lista');
  if (c.categorias.length)
    ok(
      'categoria',
      'Categoria',
      CATEGORIA[im.categoria ?? ''] ?? im.categoria ?? '',
    );

  const bairro = chave(im.bairro);
  if (c.bairros_excluidos.length && bairro) {
    if (c.bairros_excluidos.some((b) => chave(b) && bairro.includes(chave(b))))
      return fora(FORA.bairro_excluido);
  }
  if (c.bairros.length) {
    if (!bairro) confirmar('bairro', 'Bairro', 'bairro não informado na fonte');
    else if (c.bairros.some((b) => chave(b) && bairro.includes(chave(b))))
      ok('bairro', 'Bairro', im.bairro ?? '');
    else return fora(FORA.bairro);
  }

  const debArr = fatos.debitos_arrematante;
  const trechoDebArr = im.riscos.find(
    (r) => DEBITOS.includes(r.tipo) && r.do_arrematante,
  )?.trechos[0];
  if (c.orcamento_max !== null) {
    if (im.preco === null)
      confirmar('preco', 'Preço', 'preço não informado na fonte');
    else if (im.preco > c.orcamento_max) return fora(FORA.preco);
    else if (debArr !== null && im.preco + debArr > c.orcamento_max)
      return fora(FORA.preco_com_debitos);
    else
      ok(
        'preco',
        'Preço',
        debArr !== null
          ? `${reais(im.preco)} + ${reais(debArr)} de débitos que ficam com o arrematante = ${reais(im.preco + debArr)} (até ${reais(c.orcamento_max)})`
          : `${reais(im.preco)} (até ${reais(c.orcamento_max)})`,
        debArr !== null ? (trechoDebArr ?? null) : null,
      );
  }
  const alvo = risco('valor_alvo');
  if (fatos.valor_alvo !== null && alvo) {
    if (c.orcamento_max !== null && fatos.valor_alvo > c.orcamento_max)
      return fora(FORA.valor_alvo);
    ok(
      'valor_alvo',
      'Valor alvo',
      `o banco quer ${reais(fatos.valor_alvo)}${c.orcamento_max !== null ? ', dentro do orçamento' : ''}; abaixo disso depende do vendedor`,
      alvo.trechos[0] ?? null,
    );
  }

  if (c.desconto_min !== null) {
    if (im.desconto_pct === null)
      confirmar(
        'desconto',
        'Desconto',
        'a fonte não publica avaliação: desconto a confirmar',
      );
    else if (im.desconto_pct < c.desconto_min) return fora(FORA.desconto);
    else if (
      fatos.desconto_real !== null &&
      fatos.desconto_real < c.desconto_min
    )
      return fora(FORA.desconto_real);
    else
      ok(
        'desconto',
        'Desconto',
        fatos.desconto_real !== null
          ? `−${pct(im.desconto_pct)} no anúncio; −${pct(fatos.desconto_real)} somando os débitos do arrematante (mínimo ${pct(c.desconto_min)})`
          : `−${pct(im.desconto_pct)}${im.valor_avaliacao === null ? ' (informado pelo leiloeiro)' : ''} (mínimo ${pct(c.desconto_min)})`,
      );
  }

  // débitos citados sem dizer quem paga, ou sem valor
  const debitos = im.riscos.filter((r) => DEBITOS.includes(r.tipo));
  const semQuemPaga = debitos.filter((r) => !r.do_arrematante);
  const semValor = debitos.filter((r) => r.do_arrematante && r.valor === null);
  if (semQuemPaga.length)
    confirmar(
      'debitos',
      'Débitos',
      fatos.debitos_a_confirmar !== null
        ? `${reais(fatos.debitos_a_confirmar)} citados; confira no edital quem paga`
        : 'citados sem valor; confira no edital o valor e quem paga',
      semQuemPaga[0].trechos[0] ?? null,
    );
  else if (semValor.length)
    confirmar(
      'debitos',
      'Débitos',
      'ficam com o arrematante, mas a fonte não diz o valor: peça antes do lance',
      semValor[0].trechos[0] ?? null,
    );

  const fracao = risco('fracao_direitos');
  if (fracao) {
    if (c.precisa_financiamento || c.usa_fgts) return fora(FORA.fracao);
    confirmar(
      'fracao',
      'Fração ou direitos',
      fracao.resumo,
      fracao.trechos[0] ?? null,
    );
  }

  if (c.area_min !== null || c.area_max !== null) {
    if (im.area === null)
      confirmar('area', 'Área', 'área não informada na fonte');
    else if (
      (c.area_min !== null && im.area < c.area_min) ||
      (c.area_max !== null && im.area > c.area_max)
    )
      return fora(FORA.area);
    else ok('area', 'Área', m2(im.area));
  }

  if (c.quartos_min !== null && c.quartos_min > 0) {
    if (!im.quartos)
      confirmar('quartos', 'Quartos', 'a descrição não diz quantos quartos');
    else if (im.quartos.n < c.quartos_min) return fora(FORA.quartos);
    else
      ok(
        'quartos',
        'Quartos',
        `${im.quartos.n} ${im.quartos.n === 1 ? 'quarto' : 'quartos'} (lido na descrição)`,
        im.quartos.trecho,
      );
  }

  if (c.vagas_min !== null && c.vagas_min > 0) {
    if (!im.vagas)
      confirmar('vagas', 'Vagas', 'a descrição não diz se tem vaga');
    else if (im.vagas.n < c.vagas_min) return fora(FORA.vagas);
    else
      ok(
        'vagas',
        'Vagas',
        `${im.vagas.n} ${im.vagas.n === 1 ? 'vaga' : 'vagas'} (lido na descrição)`,
        im.vagas.trecho,
      );
  }

  if (!c.aceita_ocupado) {
    if (im.ocupacao === 'ocupado') return fora(FORA.ocupado);
    if (im.ocupacao === 'desocupado')
      ok('ocupacao', 'Ocupação', 'desocupado', im.trecho_ocupacao);
    else confirmar('ocupacao', 'Ocupação', 'ocupação não informada na fonte');
  } else {
    ok(
      'ocupacao',
      'Ocupação',
      im.ocupacao === 'ocupado'
        ? 'ocupado (o cliente aceita; prever desocupação)'
        : im.ocupacao === 'desocupado'
          ? 'desocupado'
          : 'não informada (o cliente aceita ocupado)',
      im.ocupacao === 'nao_informado' ? null : im.trecho_ocupacao,
    );
  }

  if (c.precisa_financiamento) {
    const f = im.financiamento ?? 'nao_informado';
    const parcelado = c.aceita_parcelado && im.parcelamento === 'permitido';
    if (im.somente_a_vista) return fora(FORA.so_a_vista);
    if (f === 'permitido')
      ok('financiamento', 'Financiamento', 'a fonte aceita');
    else if (parcelado)
      ok(
        'financiamento',
        'Financiamento',
        'não financia, mas aceita parcelado (o cliente aceita)',
      );
    else if (f === 'nao_permitido') return fora(FORA.financiamento);
    else
      confirmar(
        'financiamento',
        'Financiamento',
        NAO_DIZ[f] ?? 'não informado na fonte',
      );
  }

  if (c.usa_fgts) {
    const g = im.fgts ?? 'nao_informado';
    if (im.somente_a_vista) return fora(FORA.so_a_vista);
    if (g === 'permitido') ok('fgts', 'FGTS', 'a fonte aceita');
    else if (g === 'nao_permitido') return fora(FORA.fgts);
    else confirmar('fgts', 'FGTS', NAO_DIZ[g] ?? 'não informado na fonte');
  }

  if (!c.aceita_judicial) {
    if (ehJudicial(im.modalidade)) return fora(FORA.judicial);
    ok('modalidade', 'Modalidade', `${im.modalidade ?? 'não judicial'}`);
  }

  if (c.prazo && im.proxima_praca) {
    if (im.proxima_praca.slice(0, 10) > c.prazo)
      confirmar(
        'prazo',
        'Prazo',
        `praça em ${dataBr(im.proxima_praca)}, depois do prazo do cliente (${dataBr(c.prazo)})`,
      );
    else ok('prazo', 'Prazo', `praça antes de ${dataBr(c.prazo)}`);
  }

  const outros = im.riscos.filter((r) => OUTROS_RISCOS.includes(r.tipo));
  if (outros.length)
    confirmar(
      'riscos',
      'Riscos citados',
      `${outros.map((r) => r.rotulo.toLowerCase()).join(', ')}: confira na matrícula e no edital`,
      outros.find((r) => r.trechos.length)?.trechos[0] ?? null,
    );

  return { casa: true, criterios, fatos };
}
