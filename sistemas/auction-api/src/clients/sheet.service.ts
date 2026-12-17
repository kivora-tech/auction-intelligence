/**
 * Ficha para o cliente: o imóvel em linguagem simples, para imprimir ou mandar no WhatsApp.
 * Sem nome nem CPF de terceiros (executado, proprietário, credor pessoa física), sem nada interno
 * (estágio, notas, honorário). Diz de onde vem cada coisa e o que ainda falta conferir.
 */
import { Inject, Injectable } from '@nestjs/common';
import type {
  ClientSheet,
  MatchCriterion,
  PropertyCategory,
} from '@auction/shared';
import { ocultarNomes } from '../common/domain/dados-pessoais.js';
import { CLOCK, isoLocal, type Clock } from '../common/clock.js';
import { CaixaPageUseCase } from '../ingestion/application/caixa-page.use-case.js';
import { despesasDaPagina } from '../ingestion/domain/caixa-page.js';
import { estadoOcupacao, trechoOcupacao } from '../properties/descricao.js';
import { PropertiesService } from '../properties/properties.service.js';
import { lerRiscos } from '../properties/riscos.js';
import { SimulationsService } from '../simulations/simulations.service.js';
import { ClientsStore } from './clients.store.js';
import { reais } from './domain/match.js';
import { MatchingService } from './matching.service.js';
import { SettingsService } from './settings.service.js';

/** Custos de arrematar (sem os mensais, que dependem do plano de cada um). */
const CUSTOS_DA_COMPRA = new Set([
  'Lance / preço de compra',
  'Comissão do leiloeiro',
  'ITBI',
  'Escritura e registro',
  'Débitos que ficam com o comprador',
  'Desocupação',
  'Reforma',
]);

const CATEGORIA: Record<PropertyCategory, string> = {
  apartamento: 'Apartamento',
  casa: 'Casa',
  terreno: 'Terreno',
  comercial: 'Imóvel comercial',
  rural: 'Imóvel rural',
  outros: 'Imóvel',
};

const ehVendaDireta = (m: string | null) =>
  /venda\s+(direta|online)/i.test(m ?? '');

/** "2026-12-18T14:00" → "18/12/2026 às 14:00" */
function dataHoraBr(d: string): string {
  const [dia, hora] = d.split('T');
  const [a, m, dd] = dia.split('-');
  const h = (hora ?? '').slice(0, 5);
  return `${dd}/${m}/${a}${h && h !== '00:00' ? ` às ${h}` : ''}`;
}

const m2 = (v: number) =>
  `${v.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} m²`;

@Injectable()
export class SheetService {
  constructor(
    private readonly imoveis: PropertiesService,
    private readonly simulacoes: SimulationsService,
    private readonly clientes: ClientsStore,
    private readonly match: MatchingService,
    private readonly ajustes: SettingsService,
    private readonly caixa: CaixaPageUseCase,
    @Inject(CLOCK) private readonly relogio: Clock,
  ) {}

  ficha(id: number, clienteId?: number, semLink = false): ClientSheet {
    const f = this.imoveis.ficha(id);
    const marca = this.ajustes.ler();
    const cliente =
      clienteId !== undefined ? this.clientes.obter(clienteId) : null;
    const avisos: string[] = [];

    const pag = f.pagamento;
    const pagamento = pag.condicoes.map((c) => ({
      condicao: c.condicao,
      rotulo: c.rotulo,
      valor: c.valor,
      ressalva: c.ressalva ?? null,
      trecho: c.evidencias[0]?.trecho
        ? ocultarNomes(c.evidencias[0].trecho)
        : null,
    }));

    // a ficha mascara CPF; para o cliente, some também o nome das partes
    const riscos = lerRiscos({
      descricao: f.descricao,
      preco: f.preco,
      area:
        [f.area_privativa, f.area_total, f.area_terreno].find(
          (a) => a !== null && a > 0,
        ) ?? null,
      categoria: f.categoria,
    }).map((r) => ({ ...r, trechos: r.trechos.map((t) => ocultarNomes(t)) }));

    let custos: ClientSheet['custos'] = null;
    const sim = this.simulacoes.doImovel(id);
    // o que o sistema já leu entra na conta: débitos do arrematante e o valor alvo do banco
    const debArr = riscos
      .filter((r) => r.do_arrematante && r.valor !== null)
      .reduce((t, r) => t + (r.valor ?? 0), 0);
    const alvo = riscos.find((r) => r.tipo === 'valor_alvo')?.valor ?? null;
    let resultado = sim.resultado;
    let debitosIncluidos: number | null = null;
    const premissas = sim.salva?.premissas ?? sim.padrao;
    if (resultado && debArr > 0 && !(Number(premissas.debitos) > 0)) {
      resultado = this.simulacoes.calcular({ ...premissas, debitos: debArr });
      debitosIncluidos = debArr;
    }
    if (resultado) {
      const total = (r: NonNullable<typeof resultado>) =>
        Math.round(
          r.custos
            .filter((c) => CUSTOS_DA_COMPRA.has(c.rotulo) && c.valor > 0)
            .reduce((t, c) => t + c.valor, 0) * 100,
        ) / 100;
      const itens = resultado.custos.filter(
        (c) => CUSTOS_DA_COMPRA.has(c.rotulo) && c.valor > 0,
      );
      const p = resultado.premissas;
      const fin = resultado.financiamento;
      let noAlvo: NonNullable<ClientSheet['custos']>['no_valor_alvo'] = null;
      if (alvo !== null && alvo > Number(p.lance)) {
        try {
          noAlvo = {
            valor_alvo: alvo,
            total: total(this.simulacoes.calcular({ ...p, lance: alvo })),
          };
        } catch {
          noAlvo = null;
        }
      }
      custos = {
        simulacao_salva: sim.salva !== null,
        quando: sim.salva?.quando ?? null,
        lance: p.lance as number,
        itens,
        total: total(resultado),
        debitos_incluidos: debitosIncluidos,
        no_valor_alvo: noAlvo,
        financiamento: fin
          ? {
              parcela_1: fin.parcela_1,
              parcelas: Number(p.parcelas ?? 0),
              sistema: String(p.sistema_amortizacao ?? ''),
            }
          : null,
      };
      if (!custos.simulacao_salva)
        avisos.push(
          'Custos com as premissas padrão (sem simulação salva para este imóvel): confira comissão, ITBI e registro.',
        );
    } else {
      avisos.push('A fonte não informa o preço: sem custo estimado.');
    }

    let criterios: MatchCriterion[] | null = null;
    if (cliente) {
      const c = this.match.conferir(cliente, id);
      if (c.casa)
        criterios = c.criterios.map((x) => ({
          ...x,
          trecho: x.trecho ? ocultarNomes(x.trecho) : null,
        }));
      else
        avisos.push(
          `Fora do que ${cliente.nome} pediu: ${c.motivo.toLowerCase()}.`,
        );
    }

    const ocupacao = estadoOcupacao(f.leilao?.ocupacao ?? null);
    const ocupacaoTrecho =
      ocupacao === 'nao_informado' ? null : trechoOcupacao(f.descricao);
    const numero =
      /^([a-z0-9.-]+\.[a-z]{2,}):(.+)$/i.exec(f.id_fonte)?.[2] ?? f.id_fonte;
    const pracas = f.leilao?.pracas ?? [];
    const descontoDaFonte =
      f.desconto_pct !== null &&
      f.desconto_pct > 0 &&
      f.valor_avaliacao === null;

    // página da Caixa lida pelo botão: datas, despesas e formas de pagamento entram na ficha
    let paginaCaixa: ClientSheet['pagina_caixa'] = null;
    if (f.fonte === 'caixa') {
      const boa = this.caixa.ultimaBoa(id);
      const ultima = this.caixa.ultimaLeitura(id);
      const erro = ultima?.erro ?? null;
      if (boa || erro)
        paginaCaixa = {
          lida_em: (boa ?? ultima)!.quando,
          datas: boa?.datas ?? [],
          despesas: boa
            ? despesasDaPagina(
                boa.despesas,
                boa.valor_avaliacao ?? f.valor_avaliacao,
              )
            : [],
          formas: boa?.formas ?? [],
          erro,
          erro_em: erro ? (ultima?.quando ?? null) : null,
        };
    }

    avisos.push(
      `Informações do anúncio (${f.fonte_rotulo}), vistas em ${dataHoraBr(f.ultima_vez)}. ` +
        'Não é parecer jurídico: edital e matrícula precisam ser conferidos antes de qualquer lance.',
    );

    const sheet: ClientSheet = {
      gerado_em: isoLocal(this.relogio.now()),
      marca: { nome: marca.marca_nome, contato: marca.marca_contato },
      cliente: cliente ? { id: cliente.id, nome: cliente.nome } : null,
      imovel: {
        id: f.id,
        fonte_rotulo: f.fonte_rotulo,
        numero,
        link: semLink ? null : f.link,
        categoria: f.categoria,
        tipo: f.tipo,
        cidade: f.cidade,
        uf: f.uf,
        bairro: f.bairro,
        endereco: f.endereco
          ? ocultarNomes(f.endereco, { generico: false })
          : null,
        area_privativa: f.area_privativa,
        area_total: f.area_total,
        area_terreno: f.area_terreno,
        quartos: f.quartos,
        vagas: f.vagas,
        preco: f.preco,
        rotulo_preco: ehVendaDireta(f.modalidade)
          ? 'Preço de venda'
          : 'Lance mínimo',
        valor_avaliacao: f.valor_avaliacao,
        desconto_pct: f.desconto_pct,
        desconto_da_fonte: descontoDaFonte,
        modalidade: f.modalidade,
        pracas,
        proxima_praca: f.proxima_praca,
        ocupacao,
        ocupacao_trecho: ocupacaoTrecho ? ocultarNomes(ocupacaoTrecho) : null,
        visto_em: f.ultima_vez,
      },
      pagamento,
      somente_a_vista: pag.somente_a_vista,
      riscos,
      custos,
      criterios,
      pagina_caixa: paginaCaixa,
      whatsapp: '',
      avisos,
    };
    sheet.whatsapp = textoWhatsapp(sheet);
    return sheet;
  }
}

/** "débitos de R$ 395.000 que ficam com o arrematante", "valor alvo do banco: R$ 437.000". */
function atencaoComValor(r: ClientSheet['riscos'][number]): string {
  const rot = r.rotulo.toLowerCase();
  if (r.tipo === 'valor_alvo' && r.valor !== null)
    return `valor alvo do banco: ${reais(r.valor)}`;
  if (r.tipo === 'debito_imovel' || r.tipo === 'debito_acao') {
    const v =
      r.valor !== null ? ` de ${reais(r.valor)}` : ' sem valor no anúncio';
    return r.do_arrematante
      ? `débitos${v} que ficam com o arrematante`
      : `débitos${v} (quem paga: confiro no edital)`;
  }
  return rot;
}

/** Texto curto, sem emoji, com negrito do WhatsApp só no título. */
function textoWhatsapp(s: ClientSheet): string {
  const im = s.imovel;
  const linhas: string[] = [];
  const oQue = CATEGORIA[im.categoria ?? 'outros'] ?? 'Imóvel';
  const onde = [
    im.bairro,
    im.cidade && `${im.cidade}${im.uf ? `/${im.uf}` : ''}`,
  ]
    .filter(Boolean)
    .join(', ');
  linhas.push(`*${oQue}${onde ? ` em ${onde}` : ''}*`);
  if (s.cliente)
    linhas.unshift(`${s.cliente.nome}, separei este para você:`, '');
  const area = [im.area_privativa, im.area_total, im.area_terreno].find(
    (a) => a !== null && a > 0,
  );
  const medidas = [
    area ? m2(area) : null,
    im.quartos
      ? `${im.quartos} ${im.quartos === 1 ? 'quarto' : 'quartos'}`
      : null,
    im.vagas ? `${im.vagas} ${im.vagas === 1 ? 'vaga' : 'vagas'}` : null,
  ].filter(Boolean);
  if (medidas.length) linhas.push(medidas.join(' · '));
  if (im.preco !== null) {
    let preco = `${im.rotulo_preco}: ${reais(im.preco)}`;
    if (im.valor_avaliacao && im.desconto_pct !== null)
      preco += ` (avaliado em ${reais(im.valor_avaliacao)}, ${Math.round(im.desconto_pct)}% abaixo)`;
    else if (im.desconto_da_fonte && im.desconto_pct !== null)
      preco += ` (${Math.round(im.desconto_pct)}% abaixo da avaliação, segundo o leiloeiro)`;
    linhas.push(preco);
  }
  const pg = s.pagina_caixa;
  const daPagina =
    im.proxima_praca !== null &&
    im.pracas.length === 0 &&
    pg?.datas.some((d) => d.data === im.proxima_praca);
  const praca = im.proxima_praca
    ? `${im.modalidade ?? 'Leilão'}: próxima data ${dataHoraBr(im.proxima_praca)}${
        daPagina ? ` (página da Caixa, lida em ${dataHoraBr(pg!.lida_em)})` : ''
      }`
    : im.modalidade;
  if (praca) linhas.push(praca);
  linhas.push(
    `Ocupação: ${
      im.ocupacao === 'ocupado'
        ? 'ocupado (segundo o anúncio)'
        : im.ocupacao === 'desocupado'
          ? 'desocupado (segundo o anúncio)'
          : 'o anúncio não informa'
    }`,
  );
  const minuscula = (t: string) =>
    t === t.toUpperCase() ? t : t.charAt(0).toLowerCase() + t.slice(1);
  const aceita = s.pagamento
    .filter((p) => p.valor === 'permitido' && p.condicao !== 'a_vista')
    .map((p) => minuscula(p.rotulo) + (p.ressalva ? ` (${p.ressalva})` : ''));
  const naoFinancia = s.pagamento.some(
    (p) => p.condicao === 'financiamento' && p.valor === 'nao_permitido',
  );
  const segundo =
    pg && pg.formas.length
      ? `segundo a página da Caixa lida em ${dataHoraBr(pg.lida_em)}`
      : 'segundo a fonte';
  linhas.push(
    s.somente_a_vista
      ? `Pagamento: só à vista, ${segundo}`
      : aceita.length
        ? `Pagamento: aceita ${aceita.join(', ')}${
            naoFinancia && !aceita.some((a) => a.startsWith('financiamento'))
              ? '; não aceita financiamento'
              : ''
          } (${segundo})`
        : 'Pagamento: a fonte não informa se aceita financiamento; a confirmar',
  );
  const atencao = s.riscos.filter((r) => r.natureza !== 'favoravel');
  if (atencao.length)
    linhas.push(
      `Atenção: ${atencao
        .slice(0, 3)
        .map(atencaoComValor)
        .join('; ')} (citado no anúncio; confiro no edital e na matrícula)`,
    );
  if (pg?.despesas.length) {
    // "condomínio e tributos em atraso: por conta do comprador até R$ 29.300 cada"
    const porTeto = new Map<number, string[]>();
    const semTeto: string[] = [];
    for (const d of pg.despesas) {
      if (d.teto === null)
        semTeto.push(
          `${minuscula(d.rotulo)}: ${d.texto.replace(/^[^:]{2,40}:\s*/, '')}`,
        );
      else
        porTeto.set(d.teto, [
          ...(porTeto.get(d.teto) ?? []),
          minuscula(d.rotulo),
        ]);
    }
    const caixaPagaOResto = pg.despesas.every(
      (d) =>
        d.teto === null ||
        /CAIXA (?:realizar[áa] o pagamento|paga)/i.test(d.texto),
    );
    const partes = [
      ...[...porTeto].map(
        ([teto, rotulos]) =>
          `${rotulos.join(' e ')} em atraso: por conta do comprador até ${reais(teto)}${
            rotulos.length > 1 ? ' cada' : ''
          }${caixaPagaOResto ? ' (acima disso, a Caixa paga)' : ''}`,
      ),
      ...semTeto,
    ];
    linhas.push(`Despesas (página da Caixa): ${partes.join('; ')}`);
  }
  if (s.custos) {
    const c = s.custos;
    // o que está somado no total, item por item (débitos, desocupação e reforma inclusive)
    const CURTO: Record<string, string> = {
      'Lance / preço de compra': 'lance',
      'Comissão do leiloeiro': 'comissão',
      ITBI: 'ITBI',
      'Escritura e registro': 'registro',
    };
    const partes = c.itens.map((x) =>
      CURTO[x.rotulo]
        ? CURTO[x.rotulo]
        : x.rotulo === 'Débitos que ficam com o comprador'
          ? `${reais(x.valor)} de débitos`
          : `${x.rotulo.toLowerCase()} ${reais(x.valor)}`,
    );
    const oQueEntra = `${partes.join(' + ')}${
      c.simulacao_salva ? ', pela simulação salva' : ', estimativa'
    }`;
    linhas.push(
      c.no_valor_alvo
        ? `Para arrematar pelo valor alvo do banco (${reais(c.no_valor_alvo.valor_alvo)}), cerca de ${reais(c.no_valor_alvo.total)} (${oQueEntra}). Pelo lance mínimo, ${reais(c.total)}, se o banco aceitar`
        : `Para arrematar, cerca de ${reais(c.total)} (${oQueEntra})`,
    );
  }
  if (im.link) linhas.push(`Anúncio: ${im.link}`);
  const assinatura = [s.marca.nome, s.marca.contato]
    .filter(Boolean)
    .join(' · ');
  if (assinatura) linhas.push('', assinatura);
  return linhas.join('\n');
}
