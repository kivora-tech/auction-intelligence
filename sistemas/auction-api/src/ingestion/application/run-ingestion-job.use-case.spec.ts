import type { DatabaseService } from '../../database/database.service.js';
import { bancoDeTeste } from '../../testing/test-database.js';
import { SqliteIngestionRepository } from '../adapters/persistence/sqlite-ingestion.repository.js';
import { SqliteJobRunRepository } from '../adapters/persistence/sqlite-job-run.repository.js';
import {
  capturedProperty,
  type CapturedProperty,
  type Collection,
} from '../domain/captured-property.js';
import { InvalidInputError, SourceError } from '../domain/errors.js';
import { CollectScopeUseCase } from './collect-scope.use-case.js';
import { InProcessExecutor } from './in-process-executor.js';
import { JobRunner } from './job-runner.js';
import { isoLocal, type Clock } from '../../common/clock.js';
import type { ProcessRegistry } from './ports/job-executor.port.js';
import type {
  CollectOptions,
  PropertySource,
} from './ports/property-source.port.js';
import {
  RefreshIdentityUseCase,
  RefreshPaymentUseCase,
} from './refresh-derived.use-case.js';
import { RunIngestionJobUseCase } from './run-ingestion-job.use-case.js';

/** Registro de processos de mentira: o teste diz quais execuções têm processo vivo. */
class ProcessosFalsos implements ProcessRegistry {
  readonly vivos = new Set<number>();
  readonly pedidosDeParada: number[] = [];
  registrar(execucao: number): void {
    this.vivos.add(execucao);
  }
  esquecer(execucao: number): void {
    this.vivos.delete(execucao);
  }
  vivo(execucao: number): boolean {
    return this.vivos.has(execucao);
  }
  pedirParada(execucao: number): boolean {
    this.pedidosDeParada.push(execucao);
    return this.vivos.has(execucao);
  }
}

/** Fonte de mentira: devolve o que o teste mandar, por recorte. */
class FonteFalsa implements PropertySource {
  readonly nome = 'falsa';
  readonly rotulo = 'Falsa';
  readonly descricao = 'fonte de teste';
  respostas: Record<string, CapturedProperty[] | Error> = {};
  completa = true;
  /** Segura a coleta até o sinal de parada chegar (todas, ou só a deste recorte). */
  esperarParada = false;
  segurarRecorte = '';

  recortes(): string[] {
    return ['RJ', 'SP'];
  }

  async coletar(
    recorte: string,
    opcoes: CollectOptions = {},
  ): Promise<Collection> {
    if (this.esperarParada || recorte === this.segurarRecorte) {
      opcoes.progresso?.(324, 483);
      opcoes.progresso?.(325, 483); // o segundo cai no intervalo de 1 s, mas a parada grava o último
      await new Promise((_, falhar) =>
        opcoes.sinal?.addEventListener(
          'abort',
          () => falhar(opcoes.sinal?.reason as Error),
          { once: true },
        ),
      );
    }
    const r = this.respostas[recorte] ?? [];
    if (r instanceof Error) throw r;
    return {
      imoveis: r.map((i) => ({ ...i })),
      recorte,
      origem: `teste:${recorte}`,
      avisos: [],
      completa: this.completa,
    };
  }

  descreverModalidade(): string | null {
    return null;
  }
}

const imovel = (id: string, preco: number, uf = 'SP'): CapturedProperty =>
  capturedProperty({
    fonte: 'falsa',
    id_fonte: id,
    uf,
    cidade: 'São Paulo',
    endereco: `Rua ${id}, 10`,
    preco,
    valor_avaliacao: 300000,
    desconto_pct: Math.round((1 - preco / 300000) * 1000) / 10,
    modalidade: 'Venda Online',
    tipo: 'Casa',
    area_privativa: 80,
    descricao: 'Casa. Aceita financiamento habitacional.',
  });

function montar() {
  const banco: DatabaseService = bancoDeTeste();
  let agora = new Date(2026, 11, 12, 6, 0, 0);
  const relogio: Clock = { now: () => agora };
  const repo = new SqliteIngestionRepository(banco);
  const execucoes = new SqliteJobRunRepository(banco);
  const coletar = new CollectScopeUseCase(
    repo,
    new RefreshPaymentUseCase(repo),
    new RefreshIdentityUseCase(repo),
    relogio,
  );
  const job = new RunIngestionJobUseCase(coletar, execucoes, relogio);
  const fonte = new FonteFalsa();
  const processos = new ProcessosFalsos();
  const runner = new JobRunner({
    fontes: [fonte],
    job,
    execucoes,
    executor: new InProcessExecutor(job, processos),
    processos,
    relogio,
  });
  return {
    db: banco.db,
    fonte,
    job,
    runner,
    execucoes,
    processos,
    relogio,
    avancar: (horas: number) =>
      (agora = new Date(agora.getTime() + horas * 3600_000)),
  };
}

describe('job de coleta', () => {
  it('grava imóveis novos, a coleta, o histórico e a execução', async () => {
    const t = montar();
    t.fonte.respostas.SP = [imovel('1', 150000), imovel('2', 200000)];
    const r = await t.job.executar(t.fonte, 'SP', 'tela');
    expect(r).toMatchObject({
      status: 'ok',
      total: 2,
      novos: 2,
      alterados: 0,
      saidos: 0,
    });
    const run = t.execucoes.buscar(r.execucao)!;
    expect(run).toMatchObject({
      status: 'ok',
      fonte: 'falsa',
      escopo: 'SP',
      origem: 'tela',
      recortes_feitos: 1,
      recortes_total: 1,
    });
    expect(run.recortes).toEqual([
      expect.objectContaining({
        recorte: 'SP',
        status: 'ok',
        total: 2,
        novos: 2,
      }),
    ]);
    expect(run.registro.map((l) => l.mensagem).join('\n')).toContain(
      'Concluída: 2 imóveis, 2 novos',
    );
    expect(t.db.prepare('SELECT COUNT(*) AS n FROM coletas').get()).toEqual({
      n: 1,
    });
    expect(
      t.db
        .prepare("SELECT COUNT(*) AS n FROM historico WHERE evento='novo'")
        .get(),
    ).toEqual({ n: 2 });
    // condição de pagamento lida do anúncio, com o trecho
    expect(
      t.db.prepare('SELECT financiamento FROM pagamento_imovel LIMIT 1').get(),
    ).toEqual({ financiamento: 'permitido' });
  });

  it('registra mudança de preço e marca quem saiu só em coleta completa', async () => {
    const t = montar();
    t.fonte.respostas.SP = [imovel('1', 150000), imovel('2', 200000)];
    await t.job.executar(t.fonte, 'SP', 'agenda');
    t.avancar(24);

    // coleta incompleta: o 2 sumiu, mas ninguém é marcado como saído
    t.fonte.completa = false;
    t.fonte.respostas.SP = [imovel('1', 140000)];
    const parcial = await t.job.executar(t.fonte, 'SP', 'agenda');
    expect(parcial).toMatchObject({ alterados: 1, saidos: 0 });
    const preco = t.db
      .prepare(
        "SELECT valor_antigo, valor_novo FROM historico WHERE campo='preco'",
      )
      .get() as { valor_antigo: string; valor_novo: string };
    expect(preco).toEqual({ valor_antigo: '150000.0', valor_novo: '140000.0' }); // como o Python gravava

    t.avancar(24);
    t.fonte.completa = true;
    const completa = await t.job.executar(t.fonte, 'SP', 'agenda');
    expect(completa.saidos).toBe(1);
    expect(
      t.db.prepare("SELECT situacao FROM imoveis WHERE id_fonte='2'").get(),
    ).toEqual({ situacao: 'saiu_da_lista' });

    // voltou a ser anunciado
    t.fonte.respostas.SP = [imovel('1', 140000), imovel('2', 200000)];
    await t.job.executar(t.fonte, 'SP', 'agenda');
    expect(
      t.db
        .prepare("SELECT COUNT(*) AS n FROM historico WHERE evento='voltou'")
        .get(),
    ).toEqual({ n: 1 });
  });

  it('"todos": erro num recorte não derruba os outros', async () => {
    const t = montar();
    t.fonte.respostas.RJ = new SourceError('o site respondeu 503');
    t.fonte.respostas.SP = [imovel('1', 150000)];
    const r = await t.job.executar(t.fonte, 'todos', 'cli');
    expect(r.status).toBe('ok');
    const run = t.execucoes.buscar(r.execucao)!;
    expect(run.erro).toBe('RJ: o site respondeu 503');
    expect(run.recortes.map((x) => [x.recorte, x.status])).toEqual([
      ['RJ', 'erro'],
      ['SP', 'ok'],
    ]);
  });

  it('falha total só quando nenhum recorte deu certo (recorte vazio que deu certo conta)', async () => {
    const t = montar();
    t.fonte.respostas.RJ = new SourceError('fora do ar');
    t.fonte.respostas.SP = [];
    expect((await t.job.executar(t.fonte, 'todos', 'cli')).status).toBe('ok');
    t.fonte.respostas.SP = new SourceError('fora do ar');
    const r = await t.job.executar(t.fonte, 'todos', 'cli');
    expect(r.status).toBe('erro');
    expect(t.execucoes.buscar(r.execucao)).toMatchObject({
      status: 'erro',
      erro: 'RJ: fora do ar; SP: fora do ar',
    });
  });

  it('para a pedido e fecha a auditoria', async () => {
    const t = montar();
    t.fonte.esperarParada = true;
    const run = t.runner.iniciar({
      fonte: 'falsa',
      escopo: 'SP',
      origem: 'tela',
    });
    expect(t.runner.emExecucao('falsa')).toBe(true);
    // a parada chega com o recorte já lendo os lotes
    await vi.waitFor(() =>
      expect(t.execucoes.buscar(run.id)!.recortes[0].status).toBe('rodando'),
    );
    expect(t.runner.parar(run.id)).toBe(true);
    const r = await t.runner.aguardar(run.id);
    expect(r).toMatchObject({ status: 'parada', interrompida: true });
    const d = t.execucoes.buscar(run.id)!;
    expect(d).toMatchObject({
      status: 'parada',
      erro: 'execução interrompida a pedido (nada foi gravado: o recorte em andamento foi descartado)',
    });
    // a parada não é erro; o recorte mostra até onde leu
    expect(d.recortes).toMatchObject([
      { recorte: 'SP', status: 'parado', lotes_lidos: 325, lotes_total: 483 },
    ]);
    expect(
      d.registro.filter((l) => l.mensagem.startsWith('Parada:')),
    ).toHaveLength(1);
    expect(d.registro.some((l) => l.nivel === 'erro')).toBe(false);
    expect(t.runner.emExecucao('falsa')).toBe(false);
  });

  it('parada pedida logo depois de começar: nenhum recorte começa', async () => {
    const t = montar();
    t.fonte.respostas.SP = [imovel('1', 150000)];
    const run = t.runner.iniciar({
      fonte: 'falsa',
      escopo: 'SP',
      origem: 'tela',
    });
    expect(t.runner.parar(run.id)).toBe(true);
    expect(await t.runner.aguardar(run.id)).toMatchObject({
      status: 'parada',
      total: 0,
    });
    expect(t.execucoes.buscar(run.id)!.recortes).toMatchObject([
      { recorte: 'SP', status: 'pendente' },
    ]);
  });

  it('interrompida no meio: guarda os totais dos recortes que terminaram', async () => {
    const t = montar();
    t.fonte.respostas.RJ = [imovel('9', 100000, 'RJ')];
    t.fonte.segurarRecorte = 'SP';
    const run = t.runner.iniciar({
      fonte: 'falsa',
      escopo: 'todos',
      origem: 'tela',
    });
    await vi.waitFor(() =>
      expect(t.execucoes.buscar(run.id)!.recortes_feitos).toBe(1),
    );
    t.runner.parar(run.id);
    await t.runner.aguardar(run.id);
    const d = t.execucoes.buscar(run.id)!;
    expect(d).toMatchObject({ status: 'parada', total: 1, novos: 1 });
    expect(d.erro).toContain(
      '1 imóveis do recorte concluído foram gravados; o recorte em andamento foi descartado',
    );
    expect(d.recortes.map((r) => [r.recorte, r.status])).toEqual([
      ['RJ', 'ok'],
      ['SP', 'parado'],
    ]);
  });

  it('processo que morreu: a execução fecha com erro e linha no registro', () => {
    const t = montar();
    const agora = isoLocal(t.relogio.now());
    const morta = t.execucoes.iniciar('falsa', 'SP', 'tela', ['SP'], agora);
    const viva = t.execucoes.iniciar('falsa', 'RJ', 'cli', ['RJ'], agora);
    t.processos.vivos.add(viva);
    // no primeiro minuto, o processo pode estar subindo: ainda não é órfã
    expect(t.runner.fecharOrfas()).toBe(0);
    expect(t.runner.emExecucao('falsa')).toBe(true);
    t.avancar(2 / 60);
    expect(t.runner.fecharOrfas()).toBe(1);
    const d = t.execucoes.buscar(morta)!;
    expect(d.status).toBe('erro');
    expect(d.registro.at(-1)).toMatchObject({
      nivel: 'erro',
      mensagem: 'Interrompida: o processo da coleta parou durante a execução.',
    });
    // a de processo vivo fica, até passar de 12 h aberta
    expect(t.execucoes.buscar(viva)!.status).toBe('rodando');
    t.avancar(13);
    expect(t.runner.fecharOrfas()).toBe(1);
    expect(t.execucoes.buscar(viva)!.status).toBe('erro');
  });

  it('uma coleta por fonte de cada vez, também entre processos', async () => {
    const t = montar();
    t.fonte.esperarParada = true;
    const run = t.runner.iniciar({
      fonte: 'falsa',
      escopo: 'SP',
      origem: 'tela',
    });
    expect(() =>
      t.runner.iniciar({ fonte: 'falsa', escopo: 'RJ', origem: 'tela' }),
    ).toThrow(InvalidInputError);
    t.runner.parar(run.id);
    await t.runner.aguardar(run.id);

    // outro processo (linha de comando, ou a coleta aberta pela API) com a fonte aberta
    const agora = isoLocal(t.relogio.now());
    const deFora = t.execucoes.iniciar('falsa', 'SP', 'cli', ['SP'], agora);
    t.processos.vivos.add(deFora);
    expect(t.runner.emExecucao('falsa')).toBe(true);
    expect(() =>
      t.runner.iniciar({ fonte: 'falsa', escopo: 'SP', origem: 'tela' }),
    ).toThrow(/execução \d+, origem cli/);
    // a parada vai para o processo que roda a execução
    expect(t.runner.parar(deFora)).toBe(true);
    expect(t.processos.pedidosDeParada).toEqual([deFora]);
    // o processo morreu sem fechar (passado o minuto de subir): a fonte é liberada e a execução
    // fecha como erro
    t.processos.vivos.delete(deFora);
    t.avancar(2 / 60);
    expect(t.runner.emExecucao('falsa')).toBe(false);
    t.fonte.esperarParada = false;
    t.fonte.respostas.SP = [];
    const nova = t.runner.iniciar({
      fonte: 'falsa',
      escopo: 'SP',
      origem: 'tela',
    });
    expect(t.execucoes.buscar(deFora)!.status).toBe('erro');
    await t.runner.aguardar(nova.id);
    expect(t.execucoes.buscar(nova.id)!.status).toBe('ok');
    expect(t.processos.vivos.size).toBe(0);
  });

  it('roda a execução que outro processo abriu (linha de comando "continuar")', async () => {
    const t = montar();
    t.fonte.respostas.SP = [imovel('1', 150000)];
    const id = t.job.abrir(t.fonte, 'SP', 'tela');
    t.runner.continuar(id);
    const r = await t.runner.aguardar(id);
    expect(r).toMatchObject({ execucao: id, status: 'ok', total: 1 });
    expect(t.execucoes.buscar(id)).toMatchObject({
      origem: 'tela',
      status: 'ok',
    });
    expect(() => t.runner.continuar(id)).toThrow(/já terminou \(ok\)/);
    expect(() => t.runner.continuar(9999)).toThrow(/não encontrada/);
  });

  it('recusa pedido inválido antes de abrir execução', () => {
    const t = montar();
    expect(() =>
      t.runner.iniciar({ fonte: 'nenhuma', escopo: 'SP', origem: 'tela' }),
    ).toThrow(/fonte desconhecida/);
    expect(() =>
      t.runner.iniciar({ fonte: 'falsa', escopo: 'XX', origem: 'tela' }),
    ).toThrow(InvalidInputError);
    expect(() =>
      t.runner.iniciar({
        fonte: 'falsa',
        escopo: 'SP',
        origem: 'tela',
        arquivo: Buffer.from('x'),
      }),
    ).toThrow(/não lê arquivo/);
    expect(t.execucoes.listar({ limite: 10 })).toEqual([]);
  });
});
