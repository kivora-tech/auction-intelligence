// Clientes, imóveis e textos fictícios (nomes de exemplo, CPF inventado).
import { montar } from '../testing/clientes-de-teste.js';

describe('cadastro de clientes', () => {
  it('limpa o cadastro, mascara CPF na observação e nunca apaga (arquiva)', () => {
    const { db, store, patricia } = montar();
    const c = store.criar(patricia);
    expect(c.nome).toBe('Patrícia');
    expect(c.cidades).toEqual(['Santo André']);
    expect(c.observacao).toBe(
      'Prefere andar baixo. CPF dela [CPF] (não guardar).',
    );
    expect(c.aceita_judicial).toBe(false);
    const editado = store.atualizar(c.id, {
      ...patricia,
      orcamento_max: 360_000,
    });
    expect(editado.orcamento_max).toBe(360_000);
    store.arquivar(c.id, true);
    expect(store.listar()).toEqual([]);
    expect(store.listar(true)).toHaveLength(1);
    expect(() => store.arquivar(c.id, true)).toThrow('já está arquivado');
    expect(store.arquivar(c.id, false).arquivado).toBe(false);
    // a versão anterior de cada mudança fica guardada
    const antes = db
      .prepare('SELECT acao, antes FROM clientes_alteracoes ORDER BY id')
      .all() as { acao: string; antes: string }[];
    expect(antes.map((a) => a.acao)).toEqual([
      'editado',
      'arquivado',
      'reativado',
    ]);
    expect(JSON.parse(antes[0].antes)).toMatchObject({
      orcamento_max: 350_000,
    });
  });

  it('recusa nome vazio e área mínima maior que a máxima', () => {
    const { store } = montar();
    expect(() => store.criar({ nome: '   ', perfil: 'outro' })).toThrow('nome');
    expect(() =>
      store.criar({
        nome: 'Diego',
        perfil: 'revenda',
        area_min: 90,
        area_max: 40,
      }),
    ).toThrow('área');
  });
});
