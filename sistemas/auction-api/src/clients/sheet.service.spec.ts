// Clientes, imóveis e textos fictícios (nomes de exemplo, CPF inventado).
import { montar } from '../testing/clientes-de-teste.js';

describe('ficha para o cliente', () => {
  it('sem nome de terceiros nem CPF; diz o que falta e por que não casa', () => {
    const { store, fichas, ajustes, patricia } = montar();
    ajustes.atualizar({
      marca_nome: 'Consultoria Exemplo',
      marca_contato: '(11) 0000-0000',
    });
    const p = store.criar(patricia);
    const f = fichas.ficha(8, p.id, true);
    const tudo = JSON.stringify(f);
    expect(tudo).not.toContain('FULANA');
    expect(tudo).not.toContain('123.456.789-09');
    expect(f.imovel.link).toBeNull();
    expect(f.riscos.map((r) => r.tipo)).toEqual(['debito_imovel', 'penhora']);
    expect(f.criterios).toBeNull();
    expect(f.avisos.join(' ')).toContain(
      'Fora do que Patrícia pediu: ocupado (o cliente não aceita)',
    );
    expect(f.avisos.join(' ')).toContain('Não é parecer jurídico');
    expect(f.custos?.itens[0]).toEqual({
      rotulo: 'Lance / preço de compra',
      valor: 133_137,
    });
    expect(f.whatsapp).toContain(
      '*Apartamento em Vila Exemplo, Santo André/SP*',
    );
    expect(f.whatsapp).toContain('Lance mínimo: R$ 133.137');
    expect(f.whatsapp).toContain('Ocupação: ocupado (segundo o anúncio)');
    expect(f.whatsapp).not.toContain('https://');
    expect(f.whatsapp.endsWith('Consultoria Exemplo · (11) 0000-0000')).toBe(
      true,
    );
    // com o cliente que casa, a ficha diz por quê
    const boa = fichas.ficha(1, p.id);
    expect(boa.criterios?.some((x) => x.criterio === 'financiamento')).toBe(
      true,
    );
    expect(boa.whatsapp).toContain('Anúncio: https://exemplo.test/imovel');
  });

  it('valor alvo e débitos com valor no WhatsApp; o custo parte do que o sistema leu', () => {
    const { store, fichas, diego } = montar();
    const d = store.criar(diego);
    const dez = fichas.ficha(10, d.id);
    expect(dez.whatsapp).toContain(
      'débitos de R$ 190.000 que ficam com o arrematante',
    );
    expect(dez.custos?.debitos_incluidos).toBe(190_000);
    expect(
      dez.custos?.itens.find(
        (x) => x.rotulo === 'Débitos que ficam com o comprador',
      )?.valor,
    ).toBe(190_000);
    expect(dez.whatsapp).toContain('+ R$ 190.000 de débitos');
    const nove = fichas.ficha(9);
    expect(nove.whatsapp).toContain('valor alvo do banco: R$ 380.000');
    expect(nove.custos?.no_valor_alvo?.valor_alvo).toBe(380_000);
    expect(nove.custos!.no_valor_alvo!.total).toBeGreaterThan(
      nove.custos!.total,
    );
    expect(nove.whatsapp).toContain(
      'Para arrematar pelo valor alvo do banco (R$ 380.000), cerca de',
    );
  });
});
