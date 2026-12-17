import { areaBr, ehUf, numeroBr } from './normalize.js';

describe('área no formato brasileiro', () => {
  it('ponto seguido de 3 dígitos é milhar', () => {
    expect(areaBr('1.068')).toBe(1068);
    expect(areaBr('20.000')).toBe(20000);
    expect(areaBr('40.750,0')).toBe(40750);
    expect(areaBr('1.234.567')).toBe(1234567);
    expect(areaBr('45,50')).toBe(45.5);
    expect(areaBr('45.5')).toBe(45.5);
    expect(areaBr('')).toBeNull();
    // numeroBr segue como o Python (preço, porcentagem)
    expect(numeroBr('1.068')).toBe(1.068);
  });
});

describe('sigla de estado', () => {
  it('só as 27 siglas, em maiúsculas', () => {
    expect(ehUf('SP')).toBe(true);
    expect(ehUf('DF')).toBe(true);
    expect(ehUf('sp')).toBe(false);
    expect(ehUf('XX')).toBe(false);
  });
});
