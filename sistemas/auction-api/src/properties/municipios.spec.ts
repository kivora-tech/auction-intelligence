import { nomeDaCidade } from './municipios.js';

describe('nome da cidade para a tela', () => {
  it('volta o nome oficial do IBGE, com acento', () => {
    expect(nomeDaCidade('SAO PAULO', 'SP')).toBe('São Paulo');
    expect(nomeDaCidade('SANTO ANDRE', 'SP')).toBe('Santo André');
    expect(nomeDaCidade('sao jose dos campos', 'sp')).toBe(
      'São José dos Campos',
    );
    expect(nomeDaCidade('JUNDIAI', null)).toBe('Jundiaí');
    expect(nomeDaCidade("SANTA BARBARA D'OESTE", 'SP')).toBe(
      "Santa Bárbara d'Oeste",
    );
  });
  it('fora da lista: só ajusta as maiúsculas; vazio fica como está', () => {
    expect(nomeDaCidade('VILA INVENTADA DO SUL', 'SP')).toBe(
      'Vila Inventada do Sul',
    );
    expect(nomeDaCidade('Lugar Qualquer', 'SP')).toBe('Lugar Qualquer');
    expect(nomeDaCidade('', 'SP')).toBe('');
    expect(nomeDaCidade(null)).toBeNull();
  });
});
