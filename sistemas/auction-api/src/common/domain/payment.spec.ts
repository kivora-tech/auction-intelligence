/** Condições de pagamento: só o que está escrito, com o trecho que prova. Frases reais das fontes. */
import type { PaymentOrigin } from '@auction/shared';
import * as P from './payment.js';

function valores(
  texto: string,
  origem: PaymentOrigin = 'anuncio',
  opcoes: P.OpcoesExtracao = {},
) {
  const c = P.consolidar(P.extrair(texto, origem, null, opcoes));
  return Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v.valor]));
}

const EDITAL = { paragrafos: true, estrito: true };

describe('extrair', () => {
  it('somente à vista', () => {
    const v = valores(
      'Desocupação por conta do adquirente, nos termos do art. 30 da lei 9.514/97. Pagamento somente à vista.',
    );
    expect(v).toEqual({
      financiamento: 'nao_permitido',
      fgts: 'nao_informado',
      parcelamento: 'nao_permitido',
      a_vista: 'permitido',
    });
  });

  it('somente à vista, vedado FGTS', () => {
    const v = valores(
      'Casa, 122,5 m2 de área privativa. SOMENTE À VISTA, VEDADA A UTILIZAÇÃO DE FGTS. IPTU: 04317700409',
    );
    expect(v.fgts).toBe('nao_permitido');
    expect(v.financiamento).toBe('nao_permitido');
  });

  it('exclusivamente recursos próprios', () => {
    const v = valores('Exclusivamente à vista (somente recursos próprios).');
    expect(v.fgts).toBe('nao_permitido');
    expect(v.a_vista).toBe('permitido');
  });

  it('Zuk: crédito imobiliário e parcelas', () => {
    const ev = P.extrair(
      'Condições de pagamento | À vista ou Crédito Imobiliário (sujeito à análise) | ' +
        'Sinal de 20% e o saldo em 420 parcelas mensais - válido apenas para arrematação com valor acima de ' +
        'R$ 90.000,00',
      'anuncio',
    );
    const c = P.consolidar(ev);
    expect(c.financiamento.valor).toBe('permitido');
    expect(c.parcelamento.valor).toBe('permitido');
    expect(c.financiamento.evidencias[0].trecho).toContain(
      'Crédito Imobiliário',
    );
    expect(
      ev.some(
        (e) => e.condicao === 'restricao' && e.trecho.includes('sujeito'),
      ),
    ).toBe(true);
  });

  it('frase condicional não vira permitido', () => {
    const ev = P.extrair(
      'Financiamento imobiliário: entrada mínima de 40% com recursos próprios, paga diretamente ao VENDEDOR, ' +
        'e saldo de até 60% financiado por instituição financeira, somente para os lotes que permitirem essa ' +
        'modalidade.',
      'anuncio',
    );
    expect(P.consolidar(ev).financiamento.valor).toBe('nao_informado');
    expect(ev.some((e) => e.condicao === 'restricao')).toBe(true);
  });

  it('exceção e menção não afirmam', () => {
    const v = valores(
      'Prazo: Estimativa de 120 dias, após a aprovação da venda e compra pelo Vendedor ' +
        '(exceto financiamento imobiliário ou uso de FGTS).',
    );
    expect(v.financiamento).toBe('nao_informado');
    expect(v.fgts).toBe('nao_informado');
  });

  it.each([
    'Lotes 17 e 18 da Quadra J, do loteamento Parque Bela Vista, matrícula 92.072.',
    'cedeu o crédito para a sociedade Travessia Securitizadora de Créditos Financeiros X S.A.',
    'R.5 - alienação fiduciária em garantia de financiamento ao Banco X.',
    'Loteamento aprovado nos termos da lei de parcelamento do solo (6.766/79).',
    'Débitos de IPTU parcelados junto à Prefeitura.',
  ])('falso positivo: %s', (t) => {
    expect(new Set(Object.values(valores(t)))).toEqual(
      new Set(['nao_informado']),
    );
  });

  it('condição do lote vale mais que a geral', () => {
    const v = valores(
      'À vista ou Financiamento em até 420 meses | *Imóveis a partir de R$ 90.000,00 com financiamento ' +
        'de R$ 60.000,00. | Ocupado. Pagamento somente à vista.',
    );
    expect(v.financiamento).toBe('nao_permitido');
  });

  it('conflito no mesmo nível', () => {
    expect(
      valores('Aceita financiamento. | Não aceita financiamento.')
        .financiamento,
    ).toBe('conflito');
  });

  it('lista fechada da página da Caixa', () => {
    let v = valores(
      'Recursos próprios.\nPermite utilização de FGTS. Consulte condições e enquadramento.',
      'pagina_fonte',
      { listaFechada: true },
    );
    expect(v).toEqual({
      financiamento: 'nao_permitido',
      fgts: 'permitido',
      parcelamento: 'nao_permitido',
      a_vista: 'permitido',
    });
    v = valores(
      'Recursos próprios.\nPermite utilização de FGTS.\nPermite financiamento - SBPE. Consulte condições.',
      'pagina_fonte',
      { listaFechada: true },
    );
    expect(v.financiamento).toBe('permitido');
  });

  it('origem mais específica vence e a divergência aparece', () => {
    const ev = [
      ...P.extrair('Pagamento somente à vista.', 'anuncio'),
      ...P.extrair('Permite financiamento - SBPE.', 'pagina_fonte', null, {
        listaFechada: true,
      }),
    ];
    const c = P.consolidar(ev);
    expect(c.financiamento.valor).toBe('permitido');
    expect(c.financiamento.origem).toBe('pagina_fonte');
    expect(c.financiamento.divergencias![0].origem).toBe('anuncio');
  });

  it('somente à vista derivado', () => {
    expect(
      P.somenteAVista(
        P.consolidar(P.extrair('Pagamento somente à vista.', 'anuncio')),
      ),
    ).toBe(true);
    expect(
      P.somenteAVista(
        P.consolidar(
          P.extrair('À vista ou parcelado em 30 parcelas.', 'anuncio'),
        ),
      ),
    ).toBe(false);
    // página da Caixa: "Recursos próprios" e "Permite FGTS" = à vista ou FGTS, não "só à vista"
    const caixa = P.consolidar(
      P.extrair(
        'Recursos próprios.\nPermite utilização de FGTS. Consulte condições e enquadramento.',
        'pagina_fonte',
        null,
        { listaFechada: true },
      ),
    );
    expect(caixa.financiamento.valor).toBe('nao_permitido');
    expect(caixa.fgts.valor).toBe('permitido');
    expect(P.somenteAVista(caixa)).toBe(false);
  });

  it('edital estrito ignora menções', () => {
    const texto =
      'Todas as eventuais taxas ou tarifas exigidas para uso do FGTS deverão ser pagas pelo COMPRADOR.\n' +
      'responsabilizar-se pela emissão do contrato de crédito imobiliário.\n' +
      'Obter a Certidão de Matrícula (venda à vista com ou sem FGTS ou financiamento).';
    const v = valores(texto, 'edital', EDITAL);
    const semPermitido = new Set(Object.values(v));
    semPermitido.delete('permitido');
    expect(semPermitido).toEqual(new Set(['nao_informado']));
    expect(v.fgts).toBe('nao_informado');
  });

  it('edital: permissão expressa com restrição', () => {
    const ev = P.extrair(
      'Será permitido o pagamento através de financiamento imobiliário com outra instituição\n' +
        'financeira, desde que o imóvel esteja desocupado.',
      'edital',
      null,
      EDITAL,
    );
    expect(P.consolidar(ev).financiamento.valor).toBe('permitido');
    expect(ev.some((e) => e.condicao === 'restricao')).toBe(true);
  });

  it('edital: negação', () => {
    const v = valores(
      'Não é permitida a utilização do FGTS, nem de cartas de crédito para adquirir imóveis no leilão.',
      'edital',
      EDITAL,
    );
    expect(v.fgts).toBe('nao_permitido');
  });

  it('título sozinho não afirma', () => {
    expect(valores('PARCELAMENTO:').parcelamento).toBe('nao_informado');
  });
});

describe('forma das evidências', () => {
  it('guarda origem, referência e geral; corta o trecho longo', () => {
    const [e] = P.extrair(
      'Pagamento somente à vista.',
      'anuncio',
      'https://exemplo/1',
    );
    expect(e).toEqual({
      condicao: 'a_vista',
      valor: 'permitido',
      trecho: 'Pagamento somente à vista.',
      origem: 'anuncio',
      referencia: 'https://exemplo/1',
      geral: false,
    });
    expect(
      P.extrair('Pagamento somente à vista.', 'anuncio')[0].referencia,
    ).toBeNull();
    const longo = 'Pagamento somente à vista ' + 'x'.repeat(400);
    const t = P.extrair(longo, 'anuncio')[0].trecho;
    expect(Array.from(t)).toHaveLength(P.TRECHO_MAX);
    expect(t.endsWith('…')).toBe(true);
  });

  it('condição geral do leilão fica marcada e perde para a do lote', () => {
    const ev = P.extrair(
      'Imóveis a partir de R$ 90.000,00 com financiamento em até 420 meses.',
      'anuncio',
    );
    expect(ev.find((e) => e.condicao === 'financiamento')?.geral).toBe(true);
  });

  it('sem nada escrito: as 4 condições não informadas, sem divergências', () => {
    const c = P.consolidar([]);
    expect(Object.keys(c)).toEqual([
      'financiamento',
      'fgts',
      'parcelamento',
      'a_vista',
    ]);
    expect(c.fgts).toEqual({
      valor: 'nao_informado',
      origem: null,
      evidencias: [],
    });
  });

  it('frase termina em letra acentuada: o ponto ainda separa as frases (\\w Unicode, como no Python)', () => {
    const ev = P.extrair(
      'Imóvel em Jundiaí. Pagamento somente à vista.',
      'anuncio',
    );
    expect(ev[0].trecho).toBe('Pagamento somente à vista.');
  });
});

// Partes puras dos testes do caso de uso (test_pagamento.CasoDeUso), sem o repositório SQLite.
describe('caso de uso (partes puras)', () => {
  it('descrições do anúncio: permitido, não permitido e não informado', () => {
    const resumo = (t: string) =>
      P.consolidar(P.extrair(t, 'anuncio')).financiamento.valor;
    expect(
      resumo(
        'Condições de pagamento | À vista ou Crédito Imobiliário (sujeito à análise)',
      ),
    ).toBe('permitido');
    expect(resumo('Ocupado. Pagamento somente à vista.')).toBe('nao_permitido');
    expect(resumo('Casa térrea, 2 dormitórios.')).toBe('nao_informado');
    const c = P.consolidar(
      P.extrair('Ocupado. Pagamento somente à vista.', 'anuncio'),
    );
    expect(P.somenteAVista(c)).toBe(true);
    expect(c.financiamento.evidencias[0].trecho).toBe(
      'Pagamento somente à vista.',
    );
  });

  it('edital do lote: permissão expressa vale', () => {
    const ev = P.extrair(
      'Será permitido o pagamento através de financiamento imobiliário.',
      'edital',
      'anexo:1:p1',
      EDITAL,
    );
    expect(P.consolidar(ev).financiamento.valor).toBe('permitido');
  });

  it('páginas de tabela de edital coletivo (índice a partir de 0)', () => {
    const paginas = [
      'Tabela: 8787715548453 casa | 8787717130294 apto',
      'SOMENTE À VISTA, VEDADA A UTILIZAÇÃO DE FGTS',
    ];
    expect(P.paginasDeTabela(paginas)).toEqual(new Set([0]));
    expect(
      P.paginasDeTabela(['imóvel 878771554845-3 e 8787715548453']),
    ).toEqual(new Set()); // o mesmo número
    expect(
      P.paginasDeTabela([
        'a',
        'nº 878771554845-3 e 8787717130294',
        '18787715548453 99787717130294',
      ]),
    ).toEqual(new Set([1]));
  });
});
