// Clientes, imóveis e textos fictícios (nomes de exemplo, CPF inventado).
import { csvClientes, csvFunil } from './exportacao.js';
import { montar } from '../testing/clientes-de-teste.js';

describe('planilhas', () => {
  it('CSV com BOM, ponto e vírgula, e fórmula vira texto', () => {
    const { store, funil, patricia } = montar();
    const p = store.criar({ ...patricia, observacao: '=1+1; teste' });
    funil.mover(p.id, { imovel_id: 1, etapa: 'ofertado' });
    const clientes = csvClientes(store.listar(true));
    expect(clientes.startsWith('﻿id;nome;telefone')).toBe(true);
    expect(clientes).toContain(`"'=1+1; teste"`);
    expect(clientes).toContain('350000');
    const linhasFunil = csvFunil(funil.exportar()).trim().split('\r\n');
    expect(linhasFunil).toHaveLength(2);
    expect(linhasFunil[1]).toContain('Patrícia;1;caixa;id-1');
    expect(linhasFunil[0]).toContain('veio do match');
  });

  it('CSV do funil: sem honorário para quem saiu do funil nem para lance desfeito', () => {
    const { store, funil, patricia } = montar();
    const p = store.criar(patricia);
    funil.mover(p.id, { imovel_id: 2, etapa: 'ofertado' });
    funil.mover(p.id, { imovel_id: 2, etapa: 'descartado', motivo: 'longe' });
    funil.mover(p.id, { imovel_id: 1, etapa: 'ofertado' });
    funil.mover(p.id, { imovel_id: 1, etapa: 'lance', valor: 265_000 });
    funil.desfazer(p.id, 1);
    const linhas = csvFunil(funil.exportar()).trim().split('\r\n').slice(1);
    const atual = (id: number) =>
      linhas.filter((l) => l.includes(`;${id};caixa;`)).at(-1)!;
    // descartado: fica no histórico, sem honorário
    expect(atual(2)).toContain('fora do funil: sem honorário');
    expect(atual(2)).not.toContain('32000');
    // lance desfeito: honorário pela estimativa, nunca pelos R$ 265.000
    expect(atual(1)).toContain(';30000;estimado pelo preço da fonte');
    expect(linhas.filter((l) => l.includes(';26500;'))).toEqual([]);
    expect(linhas.join('\n')).toContain('lance de R$ 265.000 cancelado');
  });
});
