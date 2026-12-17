import {
  estaNaHora,
  horarioValido,
  proximaExecucao,
} from './daily-schedule.js';

const dia = (h: number, m = 0) => new Date(2026, 11, 12, h, m, 0);

describe('agenda diária', () => {
  it('valida o horário HH:MM', () => {
    expect(horarioValido('06:00')).toBe(true);
    expect(horarioValido('23:59')).toBe(true);
    expect(horarioValido('24:00')).toBe(false);
    expect(horarioValido('6:00')).toBe(false);
  });

  it('dispara a partir do horário, uma vez por dia', () => {
    expect(estaNaHora('06:00', dia(5, 59), false)).toBe(false);
    expect(estaNaHora('06:00', dia(6, 0), false)).toBe(true);
    // máquina desligada às 6h: dispara quando voltar, no mesmo dia
    expect(estaNaHora('06:00', dia(14, 30), false)).toBe(true);
    expect(estaNaHora('06:00', dia(14, 30), true)).toBe(false);
  });

  it('prevê o próximo disparo', () => {
    expect(proximaExecucao('06:00', dia(5), false, true)).toEqual(dia(6));
    expect(proximaExecucao('06:00', dia(9), false, true)).toEqual(dia(9));
    expect(proximaExecucao('06:00', dia(9), true, true)).toEqual(
      new Date(2026, 11, 13, 6, 0, 0),
    );
    expect(proximaExecucao('06:00', dia(9), true, false)).toBeNull();
  });
});
