import { capturedProperty } from './captured-property.js';
import { alertas } from './classify.js';

describe('alerta de área suspeita', () => {
  const im = (dados: Parameters<typeof capturedProperty>[0]) =>
    capturedProperty(dados);
  it('marca área construída abaixo de 10 m², menos vaga de garagem', () => {
    expect(
      alertas(
        im({
          fonte: 'f',
          id_fonte: '1',
          tipo: 'comercial',
          area_total: 1.07,
          preco: 1,
        }),
      ),
    ).toBe('area_suspeita');
    expect(
      alertas(
        im({
          fonte: 'f',
          id_fonte: '2',
          tipo: 'vaga de garagem',
          area_privativa: 9,
          preco: 1,
        }),
      ),
    ).toBe('');
    expect(
      alertas(
        im({
          fonte: 'f',
          id_fonte: '3',
          tipo: 'casa',
          area_privativa: 70,
          preco: 1,
        }),
      ),
    ).toBe('');
    // terreno de 1 m² já tem o alerta próprio
    expect(
      alertas(
        im({
          fonte: 'f',
          id_fonte: '4',
          tipo: 'casa',
          area_privativa: 70,
          area_terreno: 1,
          preco: 1,
        }),
      ),
    ).toBe('area_terreno_suspeita');
  });
});
