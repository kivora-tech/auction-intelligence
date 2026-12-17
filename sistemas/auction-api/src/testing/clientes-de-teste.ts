/**
 * Montagem dos testes de clientes (clients/*.spec.ts): banco de teste com imóveis e clientes de
 * exemplo e os serviços de clientes ligados como na API. Clientes, imóveis e textos fictícios
 * (nomes de exemplo, CPF inventado).
 */
import { ClientsStore } from '../clients/clients.store.js';
import { FunnelService } from '../clients/funnel.service.js';
import { MatchingService } from '../clients/matching.service.js';
import { SettingsService } from '../clients/settings.service.js';
import { SheetService } from '../clients/sheet.service.js';
import { SummaryScheduler } from '../clients/summary.scheduler.js';
import { SummaryService } from '../clients/summary.service.js';
import { SqliteCaixaPageRepository } from '../ingestion/adapters/persistence/sqlite-caixa-page.repository.js';
import { SqliteIngestionRepository } from '../ingestion/adapters/persistence/sqlite-ingestion.repository.js';
import { SqliteJobRunRepository } from '../ingestion/adapters/persistence/sqlite-job-run.repository.js';
import { CaixaPageWebReader } from '../ingestion/adapters/sources/caixa-page.reader.js';
import { CaixaPageUseCase } from '../ingestion/application/caixa-page.use-case.js';
import type { PropertySource } from '../ingestion/application/ports/property-source.port.js';
import { RefreshPaymentUseCase } from '../ingestion/application/refresh-derived.use-case.js';
import { PropertiesService } from '../properties/properties.service.js';
import { PropertyListService } from '../properties/property-list.service.js';
import { PropertyQueries } from '../properties/property-queries.js';
import { SimulationsService } from '../simulations/simulations.service.js';
import type { DatabaseService } from '../database/database.service.js';
import { bancoDeTeste } from './test-database.js';
import type { SaveClientRequest } from '@auction/shared';
import type { ConfigService } from '@nestjs/config';

export const fonte: PropertySource = {
  nome: 'caixa',
  rotulo: 'Caixa',
  descricao: '',
  recortes: () => [],
  coletar: () => Promise.reject(new Error('não usado')),
  descreverModalidade: () => null,
};

// SQLite compara as praças com a hora real: datas bem no futuro; o relógio da API vai junto
const AGORA = new Date(2030, 0, 1, 10, 0, 0);

export interface Imovel {
  id: number;
  preco?: number | null;
  desconto?: number | null;
  area?: number | null;
  categoria?: string;
  cidade?: string;
  modalidade?: string;
  descricao?: string;
  primeira_vez?: string;
  ocupacao?: string;
  pagamento?: [string, string, number] | null; // financiamento, fgts, só à vista
  praca?: string | null;
}

/** O que `montar` devolve (nomeado: o build gera a declaração de tipos deste arquivo). */
export interface Montagem {
  db: DatabaseService['db'];
  pagamento: RefreshPaymentUseCase;
  store: ClientsStore;
  ajustes: SettingsService;
  match: MatchingService;
  funil: FunnelService;
  fichas: SheetService;
  patricia: SaveClientRequest;
  sergio: SaveClientRequest;
  diego: SaveClientRequest;
  resumos: SummaryService;
  agendaResumo: SummaryScheduler;
  acertarHora: (d: Date) => Date;
}

export function montar(): Montagem {
  const banco = bancoDeTeste();
  const db = banco.db;
  const relogio = { now: () => AGORA };
  const imoveis = new PropertiesService(banco, [fonte]);
  const consultas = new PropertyQueries(
    banco,
    imoveis,
    new PropertyListService(banco, imoveis),
  );
  const store = new ClientsStore(banco, relogio);
  const ajustes = new SettingsService(banco, relogio);
  const match = new MatchingService(banco, imoveis, consultas, store, relogio);
  const funil = new FunnelService(
    banco,
    imoveis,
    store,
    ajustes,
    match,
    relogio,
  );
  const sims = new SimulationsService(banco, imoveis, consultas, relogio);
  // a página da Caixa entra pelo banco (leituras gravadas); a rede nunca é usada aqui
  const pagamento = new RefreshPaymentUseCase(
    new SqliteIngestionRepository(banco),
  );
  const caixa = new CaixaPageUseCase(
    new SqliteCaixaPageRepository(banco),
    new CaixaPageWebReader({
      baixar: () => Promise.reject(new Error('sem rede nos testes')),
    }),
    pagamento,
    relogio,
  );
  const fichas = new SheetService(
    imoveis,
    sims,
    store,
    match,
    ajustes,
    caixa,
    relogio,
  );
  const inserir = (im: Imovel) => {
    db.prepare(
      `INSERT INTO imoveis (id, fonte, id_fonte, uf, cidade, bairro, endereco, preco, valor_avaliacao,
         desconto_pct, modalidade, tipo, categoria, area_privativa, descricao, link, situacao, estagio,
         primeira_vez, ultima_vez)
       VALUES (?, 'caixa', ?, 'SP', ?, 'Vila Exemplo', 'Rua Teste, 10', ?, ?, ?, ?, 'Apartamento', ?, ?, ?,
         'https://exemplo.test/imovel', 'ativo', 'identificado', ?, '2029-12-31T23:00:00')`,
    ).run(
      im.id,
      `id-${im.id}`,
      im.cidade ?? 'Santo André',
      im.preco === undefined ? 300_000 : im.preco,
      im.desconto ? 500_000 : null,
      im.desconto ?? null,
      im.modalidade ?? 'Venda Online',
      im.categoria ?? 'apartamento',
      im.area === undefined ? 60 : im.area,
      im.descricao ?? 'Apartamento.',
      im.primeira_vez ?? '2029-11-01T06:00:00',
    );
    if (im.ocupacao)
      db.prepare('INSERT INTO leiloes (imovel_id, ocupacao) VALUES (?, ?)').run(
        im.id,
        im.ocupacao,
      );
    if (im.pagamento)
      db.prepare(
        `INSERT INTO pagamento_imovel (imovel_id, financiamento, fgts, parcelamento, a_vista, somente_a_vista, quando)
         VALUES (?, ?, ?, 'nao_informado', 'permitido', ?, '2029-12-31T23:00:00')`,
      ).run(im.id, ...im.pagamento);
    if (im.praca !== null)
      db.prepare(
        'INSERT INTO pracas (imovel_id, numero, data, valor) VALUES (?, 1, ?, ?)',
      ).run(im.id, im.praca ?? '2030-03-01T10:00', im.preco ?? null);
  };
  // 1: casa com tudo (novo desde ontem); o valor alvo do banco cabe no orçamento
  inserir({
    id: 1,
    desconto: 40,
    descricao:
      'Apartamento, 60 de área privativa, 2 qto(s), 1 vaga(s) de garagem. | Status da Ocupação: Desocupado | Valor alvo do Banco para Venda: R$ 340.000,00.',
    ocupacao: 'Desocupado',
    pagamento: ['permitido', 'permitido', 0],
    primeira_vez: '2029-12-31T08:00:00',
    praca: '2030-01-05T10:00',
  });
  // 2: a fonte não diz quase nada (fica, com o que falta confirmar); preço caiu ontem
  inserir({
    id: 2,
    preco: 320_000,
    area: null,
    pagamento: null,
    praca: '2030-01-20T10:00',
  });
  db.prepare(
    `INSERT INTO historico (imovel_id, coleta_id, quando, evento, campo, valor_antigo, valor_novo)
     VALUES (2, 1, '2029-12-31T09:00:00', 'alterado', 'preco', '350000', '320000')`,
  ).run();
  inserir({
    id: 3,
    ocupacao: 'Ocupado',
    pagamento: ['permitido', 'permitido', 0],
  });
  inserir({ id: 4, preco: 400_000, pagamento: ['permitido', 'permitido', 0] });
  inserir({ id: 5, cidade: 'São Paulo' });
  inserir({ id: 6, pagamento: ['nao_informado', 'nao_informado', 1] });
  inserir({ id: 7, categoria: 'casa' });
  inserir({
    id: 8,
    modalidade: 'Judicial',
    preco: 133_137,
    desconto: 50,
    area: 57,
    pagamento: ['nao_informado', 'nao_informado', 0],
    descricao:
      'Apartamento 57 m². | Consta na Av.03 que nos autos da ação requerida por CONDOMÍNIO TESTE contra FULANA DE TAL SILVA, CPF 123.456.789-09, foi penhorado o imóvel. | Consta no site da Prefeitura débitos tributários no valor de R$ 69.512,05 (outubro/2029).',
    ocupacao: 'Ocupado',
  });
  // 9: o banco quer R$ 380 mil (acima do orçamento de R$ 350 mil), mesmo com lance de R$ 300 mil
  inserir({
    id: 9,
    desconto: 40,
    descricao:
      'Apartamento, 2 qto(s), 1 vaga(s) de garagem. | Status da Ocupação: Desocupado | Valor alvo do Banco para Venda: R$ 380.000,00.',
    ocupacao: 'Desocupado',
    pagamento: ['permitido', 'permitido', 0],
  });
  // 10: −65% no anúncio, mas R$ 190 mil de débitos ficam com o arrematante (desconto real 27%)
  inserir({
    id: 10,
    modalidade: 'Judicial',
    preco: 175_000,
    desconto: 65,
    descricao:
      'Apartamento 2 dormitórios. | Débitos de condomínio no valor de R$ 190.000,00, que ficam por conta do arrematante.',
    ocupacao: 'Ocupado',
    pagamento: ['nao_informado', 'nao_informado', 0],
  });
  // 11: só metade do imóvel
  inserir({
    id: 11,
    preco: 150_000,
    desconto: 30,
    descricao: 'Parte Ideal (50%) do apartamento, 2 qto(s), 1 vaga(s).',
    ocupacao: 'Desocupado',
    pagamento: ['permitido', 'permitido', 0],
  });
  const patricia: SaveClientRequest = {
    nome: '  Patrícia ',
    perfil: 'familia',
    orcamento_max: 350_000,
    cidades: ['Santo André', 'Santo André', ' '],
    categorias: ['apartamento'],
    quartos_min: 2,
    vagas_min: 1,
    precisa_financiamento: true,
    aceita_ocupado: false,
    aceita_judicial: false,
    observacao: 'Prefere andar baixo. CPF dela 123.456.789-09 (não guardar).',
  };
  const sergio: SaveClientRequest = {
    nome: 'Sérgio',
    perfil: 'renda',
    orcamento_max: 350_000,
    cidades: ['Santo André'],
    categorias: ['apartamento'],
    aceita_ocupado: true,
  };
  const diego: SaveClientRequest = {
    nome: 'Diego',
    perfil: 'revenda',
    orcamento_max: 400_000,
    desconto_min: 20,
    cidades: ['Santo André'],
    categorias: ['apartamento'],
    aceita_ocupado: true,
    aceita_judicial: true,
  };
  // o resumo do dia tem relógio próprio (para testar o horário da agenda)
  let horaResumo = new Date(2030, 0, 2, 6, 59, 0);
  const resumos = new SummaryService(
    banco,
    store,
    match,
    funil,
    new SqliteJobRunRepository(banco),
    {
      now: () => horaResumo,
    },
  );
  const agendaResumo = new SummaryScheduler(
    { get: () => undefined } as unknown as ConfigService,
    resumos,
    { now: () => horaResumo },
  );
  const acertarHora = (d: Date) => (horaResumo = d);
  return {
    db,
    pagamento,
    store,
    ajustes,
    match,
    funil,
    fichas,
    patricia,
    sergio,
    diego,
    resumos,
    agendaResumo,
    acertarHora,
  };
}

export const ids = (r: { itens: { imovel: { id: number } }[] }) =>
  r.itens.map((i) => i.imovel.id);
