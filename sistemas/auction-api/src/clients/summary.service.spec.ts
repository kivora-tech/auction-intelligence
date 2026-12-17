// Clientes, imóveis e textos fictícios (nomes de exemplo, CPF inventado).
import { montar } from '../testing/clientes-de-teste.js';

describe('resumo do dia', () => {
  it('às 07:00, uma vez por dia: novos desde ontem e lembrete D-3 da praça do funil', () => {
    const { store, funil, patricia, resumos, agendaResumo, acertarHora } =
      montar();
    const p = store.criar(patricia);
    funil.mover(p.id, { imovel_id: 1, etapa: 'ofertado' });
    funil.mover(p.id, { imovel_id: 1, etapa: 'lance', valor: 300_000 });
    // 06:59: ainda não
    expect(agendaResumo.conferir()).toBe(false);
    expect(resumos.deHoje()).toBeNull();
    // 07:01 do dia 2: a praça do imóvel 1 é dia 5 (D-3)
    acertarHora(new Date(2030, 0, 2, 7, 1, 0));
    expect(agendaResumo.conferir()).toBe(true);
    expect(agendaResumo.conferir()).toBe(false); // uma vez por dia
    const r = resumos.deHoje()!;
    expect(r.origem).toBe('agenda');
    expect(r.lembretes).toEqual([
      expect.objectContaining({
        dias: 3,
        imovel_id: 1,
        etapa: 'lance',
        valor: 300_000,
        cliente_nome: 'Patrícia',
      }),
    ]);
    const pat = r.clientes.find((c) => c.cliente_id === p.id)!;
    expect(pat.novos).toBe(1); // o 1 está no funil; sobra o 2
    expect(pat.itens[0].imovel_id).toBe(2);
    expect(pat.lembretes).toHaveLength(1);
    expect(r.texto).toContain('em 3 dias');
    expect(r.texto).toContain('lance R$ 300.000');
    // D-1 e o botão "gerar agora" (linha nova; a anterior fica)
    acertarHora(new Date(2030, 0, 4, 7, 30, 0));
    const r2 = resumos.gerar('manual');
    expect(r2.lembretes[0].dias).toBe(1);
    expect(r2.texto).toContain('amanhã');
    expect(resumos.deHoje()?.id).toBe(r2.id);
    expect(resumos.ultimaAutomatica()).toBe('2030-01-02T07:01:00');
  });

  it('relógio de mentira: 07:00 em ponto gera; API ligada depois das 07:00 gera na hora', () => {
    const { resumos, agendaResumo, acertarHora } = montar();
    expect(resumos.ultimaAutomatica()).toBeNull();
    acertarHora(new Date(2030, 0, 3, 6, 59, 59));
    expect(agendaResumo.conferir()).toBe(false);
    acertarHora(new Date(2030, 0, 3, 7, 0, 0));
    expect(agendaResumo.conferir()).toBe(true);
    expect(resumos.deHoje()?.origem).toBe('agenda');
    // o botão no mesmo dia não impede a agenda do dia seguinte
    resumos.gerar('manual');
    // dia seguinte: o computador só foi ligado às 09:15 → gera na primeira conferência
    acertarHora(new Date(2030, 0, 4, 9, 15, 0));
    expect(agendaResumo.conferir()).toBe(true);
    expect(agendaResumo.conferir()).toBe(false);
    expect(resumos.ultimaAutomatica()).toBe('2030-01-04T09:15:00');
  });
});
