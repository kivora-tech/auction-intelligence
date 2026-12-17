import { comoItem, exibir, ressalvaDe, vazioComoNulo } from './item.js';

describe('ressalva do pagamento', () => {
  const ev = (trecho: string) => ({
    condicao: 'financiamento' as const,
    valor: 'permitido',
    trecho,
    origem: 'anuncio' as const,
    referencia: null,
    geral: false,
  });
  it('acha as ressalvas comuns, sem acento e sem maiúscula', () => {
    expect(
      ressalvaDe([
        ev(
          'Crédito Imobiliário (sujeito à análise) ou parcelamento (SOB CONSULTA)',
        ),
      ]),
    ).toBe('sujeito à análise · sob consulta');
    expect(ressalvaDe([ev('Aceita financiamento, a critério do banco.')])).toBe(
      'a critério',
    );
    expect(ressalvaDe([ev('Aceita financiamento habitacional.')])).toBeNull();
  });
});

describe('linha do banco → item da lista', () => {
  const linha = (extra: Record<string, unknown> = {}) => ({
    id: 7,
    fonte: 'zuk',
    uf: 'SP',
    cidade: 'SAO JOSE DOS CAMPOS',
    bairro: '  ',
    endereco: 'Rua Exemplo, 10 — CPF 123.456.789-09',
    preco: 100000,
    categoria: 'apartamento',
    area_privativa: 0,
    area_total: 55,
    area_terreno: null,
    ocupacao: 'Imóvel ocupado',
    nota: '',
    alertas: 'preco_suspeito,sem_foto',
    leilao_encerrado: 0,
    proxima_praca: '2099-01-10T10:00',
    outros_anuncios: 'caixa|12|https://exemplo.invalid/12\nmega||',
    _descricao: 'Apartamento com 2 quartos e 1 vaga de garagem.',
    _caixa_quando: null,
    _caixa_erro: null,
    _sem_praca_fonte: 0,
    ...extra,
  });

  it('texto em branco vira null; CPF mascarado; alertas e outros anúncios em lista', () => {
    const i = comoItem(linha());
    expect(i).toMatchObject({
      bairro: null,
      nota: null,
      endereco: 'Rua Exemplo, 10 — CPF [CPF]',
      alertas: ['preco_suspeito', 'sem_foto'],
      leilao_encerrado: false,
      situacao_ocupacao: 'ocupado',
      quartos: 2,
      vagas: 1,
      pagina_caixa: null,
    });
    expect(i.outros_anuncios).toEqual([
      { fonte: 'caixa', id: 12, link: 'https://exemplo.invalid/12' },
      { fonte: 'mega', id: null, link: '' },
    ]);
    // colunas de apoio (começam com _) não vão para a tela
    expect(Object.keys(i).some((k) => k.startsWith('_'))).toBe(false);
  });

  it('página da Caixa: data da praça só vem da página quando a fonte não tem praça futura', () => {
    expect(
      comoItem(
        linha({
          _caixa_quando: '2026-12-12T09:00:00',
          _sem_praca_fonte: 1,
        }),
      ).pagina_caixa,
    ).toEqual({
      quando: '2026-12-12T09:00:00',
      erro: null,
      praca_da_pagina: true,
    });
    expect(
      comoItem(
        linha({
          _caixa_quando: '2026-12-12T09:00:00',
          _caixa_erro: 'site fora do ar',
          _sem_praca_fonte: 0,
        }),
      ).pagina_caixa,
    ).toEqual({
      quando: '2026-12-12T09:00:00',
      erro: 'site fora do ar',
      praca_da_pagina: false,
    });
  });

  it('cidade com o nome oficial do município', () => {
    expect(exibir(comoItem(linha())).cidade).toBe('São José dos Campos');
  });

  it('vazioComoNulo só mexe nos campos pedidos', () => {
    expect(vazioComoNulo({ a: ' ', b: '', c: 'x' }, ['a'])).toEqual({
      a: null,
      b: '',
      c: 'x',
    });
    expect(vazioComoNulo({ a: ' ', b: 1 })).toEqual({ a: null, b: 1 });
  });
});
