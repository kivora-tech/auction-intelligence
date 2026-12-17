// Clientes, imóveis e textos fictícios (nomes de exemplo, CPF inventado).
import { csvFunil } from './exportacao.js';
import { ids, montar } from '../testing/clientes-de-teste.js';

describe('funil por cliente', () => {
  it('ofertar ou descartar para um cliente não tira o imóvel dos outros', () => {
    const { store, match, funil, patricia, sergio } = montar();
    const p = store.criar(patricia);
    const s = store.criar(sergio);
    funil.mover(p.id, { imovel_id: 1, etapa: 'ofertado' });
    funil.mover(p.id, {
      imovel_id: 2,
      etapa: 'descartado',
      motivo: 'longe da escola',
    });
    expect(ids(match.listar(p.id, {}))).toEqual([]);
    expect(match.listar(p.id, {}).fora).toEqual(
      expect.arrayContaining([
        { motivo: 'Já no funil deste cliente', n: 1 },
        { motivo: 'Descartado para este cliente', n: 1 },
      ]),
    );
    expect(ids(match.listar(s.id, { ordem: 'desconto' }))).toContain(2);
    // reabrir devolve às sugestões
    funil.mover(p.id, { imovel_id: 2, etapa: 'reaberto' });
    expect(ids(match.listar(p.id, {}))).toEqual([2]);
  });

  it('honorário: 10% do lance informado, ou estimado pelo preço; desfazer é linha nova', () => {
    const { db, store, funil, ajustes, patricia } = montar();
    const p = store.criar(patricia);
    let e = funil.mover(p.id, { imovel_id: 1, etapa: 'ofertado' });
    expect(e).toMatchObject({
      honorario: 30_000,
      base_estimada: true,
      honorario_pct: 10,
    });
    e = funil.mover(p.id, { imovel_id: 1, etapa: 'lance', valor: 310_000 });
    expect(e).toMatchObject({
      honorario: 31_000,
      base_estimada: false,
      valor: 310_000,
    });
    ajustes.atualizar({ honorario_pct_padrao: 8 });
    expect(funil.entrada(p.id, 1).honorario).toBe(24_800);
    store.atualizar(p.id, { ...patricia, honorario_pct: 5 });
    expect(funil.entrada(p.id, 1).honorario).toBe(15_500);
    expect(() => funil.mover(p.id, { imovel_id: 1, etapa: 'lance' })).toThrow(
      'já está em',
    );
    e = funil.desfazer(p.id, 1);
    expect(e.etapa).toBe('ofertado');
    expect(e.historico.map((h) => h.etapa)).toEqual([
      'ofertado',
      'lance',
      'ofertado',
    ]);
    expect(e.historico[2].nota).toBe(
      'Desfeito: voltou de Lance para Ofertado; lance de R$ 310.000 cancelado',
    );
    expect(e.historico[2].texto).toBe(e.historico[2].nota);
    // o lance desfeito não vale mais: volta a estimativa pelo preço
    expect(e).toMatchObject({
      valor: null,
      base_estimada: true,
      honorario: 15_000,
      honorario_texto: '5% de R$ 300.000 (preço da fonte, estimativa)',
    });
    expect(
      (
        db.prepare('SELECT COUNT(*) AS n FROM funil_eventos').get() as {
          n: number;
        }
      ).n,
    ).toBe(3);
    // desfazer de novo volta mais uma etapa (não volta para o lance)
    e = funil.desfazer(p.id, 1);
    expect(e.etapa).toBe('reaberto');
    expect(e.historico.at(-1)?.texto).toBe(
      'Desfeito: voltou de Ofertado para as sugestões',
    );
    expect(() => funil.desfazer(p.id, 1)).toThrow('não há etapa');
  });

  it('desfazer devolve o valor anterior; oferta nova não herda lance antigo', () => {
    const { store, funil, patricia } = montar();
    const p = store.criar(patricia);
    funil.mover(p.id, { imovel_id: 1, etapa: 'ofertado' });
    funil.mover(p.id, { imovel_id: 1, etapa: 'lance', valor: 290_000 });
    let e = funil.mover(p.id, { imovel_id: 1, etapa: 'lance', valor: 300_000 });
    expect(e.honorario).toBe(30_000);
    e = funil.desfazer(p.id, 1);
    expect(e).toMatchObject({
      etapa: 'lance',
      valor: 290_000,
      honorario: 29_000,
    });
    expect(e.historico.at(-1)?.texto).toBe(
      'Desfeito: lance de R$ 300.000 cancelado; volta a valer R$ 290.000',
    );
    expect(e.honorario_texto).toBe('10% de R$ 290.000 (lance informado)');
    // nota sem mudar de etapa: fica no histórico e não mexe no valor nem no desfazer
    e = funil.mover(p.id, {
      imovel_id: 1,
      etapa: 'lance',
      nota: 'cliente pediu para esperar a 2ª praça',
    });
    expect(e).toMatchObject({ etapa: 'lance', valor: 290_000 });
    expect(e.historico.at(-1)?.texto).toBe(
      'Nota: cliente pediu para esperar a 2ª praça',
    );
    // não serve → de volta às sugestões → ofertado de novo: começa do zero
    funil.mover(p.id, { imovel_id: 1, etapa: 'descartado', motivo: 'longe' });
    expect(funil.entrada(p.id, 1)).toMatchObject({ valor: null });
    funil.mover(p.id, { imovel_id: 1, etapa: 'reaberto' });
    e = funil.mover(p.id, { imovel_id: 1, etapa: 'ofertado' });
    expect(e).toMatchObject({
      etapa: 'ofertado',
      valor: null,
      base_estimada: true,
      honorario: 30_000,
    });
    expect(
      e.historico.map((h) => h.texto).filter((t) => t.startsWith('Não serve')),
    ).toEqual(['Não serve: longe']);
  });

  it('veio do match: guardado quando a oferta começa', () => {
    const { store, funil, patricia } = montar();
    const p = store.criar(patricia);
    expect(
      funil.mover(p.id, { imovel_id: 1, etapa: 'ofertado' }).veio_do_match,
    ).toBe(true);
    // São Paulo: fora das cidades da Patrícia
    expect(
      funil.mover(p.id, { imovel_id: 5, etapa: 'ofertado' }).veio_do_match,
    ).toBe(false);
    // andar no funil não muda a origem (o imóvel já saiu das sugestões)
    // andar no funil com login: o nome de quem mudou fica no histórico
    const r = funil.mover(
      p.id,
      { imovel_id: 1, etapa: 'interessado' },
      { nome: 'Assistente Exemplo' },
    );
    expect(r.veio_do_match).toBe(true);
    expect(r.historico.at(-1)?.usuario).toBe('Assistente Exemplo');
    expect(
      funil.desfazer(p.id, 1, { nome: 'Dono Exemplo' }).historico.at(-1)
        ?.usuario,
    ).toBe('Dono Exemplo');
  });

  it('painel: totais por etapa, em jogo, arrematado e praças da semana', () => {
    const { store, funil, patricia, sergio } = montar();
    const p = store.criar(patricia);
    const s = store.criar(sergio);
    funil.mover(p.id, { imovel_id: 1, etapa: 'interessado' });
    funil.mover(s.id, { imovel_id: 3, etapa: 'arrematado', valor: 280_000 });
    funil.mover(s.id, { imovel_id: 6, etapa: 'descartado' });
    const r = funil.painel();
    expect(r.em_jogo).toEqual({
      n: 1,
      ofertas: 1,
      honorario: 30_000,
      estimados: 1,
    });
    expect(r.arrematado).toEqual({ n: 1, honorario: 28_000 });
    expect(r.etapas.find((x) => x.etapa === 'interessado')?.n).toBe(1);
    expect(r.itens.map((x) => x.imovel.id)).toEqual([1, 3]);
    expect(r.pracas_7d.map((x) => x.imovel.id)).toEqual([1]);
    expect(funil.painel(s.id).descartados.map((x) => x.imovel.id)).toEqual([6]);
    expect(funil.resumo(p)).toEqual({ abertos: 1, honorario_em_jogo: 30_000 });
  });
});

describe('funil: lance novo, em jogo e arrematação', () => {
  it('lance novo estando em Lance; arrematado sem valor vale o último lance; "cancelada"', () => {
    const { store, funil, patricia } = montar();
    const p = store.criar(patricia);
    funil.mover(p.id, { imovel_id: 1, etapa: 'ofertado' });
    funil.mover(p.id, { imovel_id: 1, etapa: 'lance', valor: 275_000 });
    // o cliente subiu o lance: linha nova, o anterior fica no histórico
    let e = funil.mover(p.id, { imovel_id: 1, etapa: 'lance', valor: 285_000 });
    expect(e.valor).toBe(285_000);
    expect(e.historico.at(-1)?.texto).toBe(
      'Lance novo: R$ 285.000 (antes R$ 275.000)',
    );
    // arrematado sem valor: vale o último lance, não o preço da fonte
    e = funil.mover(p.id, { imovel_id: 1, etapa: 'arrematado' });
    expect(e).toMatchObject({ valor: 285_000, base_estimada: false });
    expect(e.honorario_texto).toBe(
      '10% de R$ 285.000 (último lance informado)',
    );
    funil.desfazer(p.id, 1);
    e = funil.mover(p.id, {
      imovel_id: 1,
      etapa: 'arrematado',
      valor: 290_000,
    });
    expect(e.honorario_texto).toBe('10% de R$ 290.000 (arrematação informada)');
    e = funil.desfazer(p.id, 1);
    expect(e.historico.at(-1)?.texto).toBe(
      'Desfeito: voltou de Arrematado para Lance; arrematação de R$ 290.000 cancelada',
    );
    expect(e.valor).toBe(285_000);
  });

  it('em jogo: o mesmo imóvel ofertado a dois clientes conta uma vez, pelo maior honorário', () => {
    const { store, funil, sergio, diego } = montar();
    const s = store.criar({ ...sergio, honorario_pct: 5 });
    const d = store.criar(diego);
    funil.mover(s.id, { imovel_id: 2, etapa: 'ofertado' });
    funil.mover(d.id, { imovel_id: 2, etapa: 'interessado' });
    funil.mover(d.id, { imovel_id: 3, etapa: 'ofertado' });
    const r = funil.painel();
    // 2: R$ 320 mil × 10% (Diego) = R$ 32.000, não + R$ 16.000 do Sérgio; 3: R$ 30.000
    expect(r.em_jogo).toEqual({
      n: 2,
      ofertas: 3,
      honorario: 62_000,
      estimados: 2,
    });
    // a lista continua mostrando as três ofertas
    expect(r.itens).toHaveLength(3);
  });

  it('planilha: a oferta desfeita continua "não" em "veio do match"', () => {
    const { store, funil, patricia } = montar();
    const p = store.criar(patricia);
    // 5 (São Paulo) não casa com a Patrícia: fora do match
    funil.mover(p.id, { imovel_id: 5, etapa: 'ofertado' });
    funil.desfazer(p.id, 5);
    const linhas = csvFunil(funil.exportar()).trim().split('\r\n').slice(1);
    const do5 = linhas.filter((l) => l.includes(';5;caixa;'));
    expect(do5).toHaveLength(2);
    for (const l of do5) expect(l).toContain(';não;');
    expect(do5.join('\n')).not.toContain('sem registro');
  });
});
