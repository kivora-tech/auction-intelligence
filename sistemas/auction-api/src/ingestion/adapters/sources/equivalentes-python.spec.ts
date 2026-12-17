import {
  aparar,
  arredondar,
  cortar,
  dataBr,
  escaparRe,
  fatia,
  inicioDoDia,
  inteiroPy,
  palavra,
  partirUrl,
  primeiroJson,
  realPy,
  strip,
  title,
  trecho,
  utf8,
} from './equivalentes-python.js';

describe('bytes e espaços', () => {
  it('utf8 mantém o BOM e troca byte inválido por �', () => {
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, 0x61, 0xff]);
    expect(utf8(bytes)).toBe('﻿a�');
  });

  it('strip usa os espaços do Python (U+001C e U+0085 sim, U+FEFF não)', () => {
    expect(strip('\x1c\x85\xa0 casa \t')).toBe('casa');
    expect(strip('﻿casa')).toBe('﻿casa');
  });

  it('aparar tira só os caracteres dados, das pontas', () => {
    expect(aparar('-.casa.-', '-.')).toBe('casa');
    expect(aparar('ca-sa', '-')).toBe('ca-sa');
  });

  it('title como o Python: maiúscula depois de caractere sem caixa', () => {
    expect(title('JOÃO DA SILVA')).toBe('João Da Silva');
    expect(title("d'agua")).toBe("D'Agua");
  });
});

describe('pedaços de texto contados como o Python', () => {
  it('fatia e cortar contam um emoji como um caractere', () => {
    expect(fatia('a😀bc', 1, 2)).toBe('😀b');
    expect(cortar('a😀b', 2)).toBe('a😀');
    expect(cortar('abc', 10)).toBe('abc');
  });

  it('trecho com fim -1 (find que não achou) vai até antes do último caractere', () => {
    expect(trecho('abcdef', 1, 3)).toBe('bc');
    expect(trecho('abc', 0, -1)).toBe('ab');
    expect(trecho('ab😀', 0, -1)).toBe('ab');
  });
});

describe('expressões regulares', () => {
  it('palavra usa o \\b Unicode do Python', () => {
    expect(palavra('OCUPADO').test('IMÓVEL OCUPADO.')).toBe(true);
    expect(palavra('OCUPADO').test('DESOCUPADO')).toBe(false);
    expect(palavra('OCUPADO').test('OCUPADOÁ')).toBe(false);
  });

  it('escaparRe trata o texto ao pé da letra', () => {
    expect(new RegExp(escaparRe('R$ 1.000')).test('R$ 1.000')).toBe(true);
    expect(new RegExp(escaparRe('1.000')).test('1x000')).toBe(false);
  });
});

describe('números e JSON', () => {
  it('arredondar dá o mesmo que o round do Python', () => {
    expect(arredondar(2.675, 2)).toBe(2.67); // o double de 2,675 fica abaixo de 2,675
    expect(arredondar(0.125, 2)).toBe(0.12); // empate exato: vai para o par
    expect(arredondar(0.375, 2)).toBe(0.38);
    expect(arredondar(2.5, 0)).toBe(2);
    expect(arredondar(3.5, 0)).toBe(4);
    expect(arredondar(-2.5, 0)).toBe(-2);
    expect(arredondar(1.005, 2)).toBe(1);
    expect(arredondar(Number.NaN, 2)).toBeNaN();
  });

  it('inteiroPy e realPy aceitam o que int() e float() aceitam', () => {
    expect(inteiroPy(' 1_000 ')).toBe(1000);
    expect(inteiroPy(3.9)).toBe(3);
    expect(inteiroPy(true)).toBe(1);
    expect(inteiroPy('1.5')).toBeNull();
    expect(inteiroPy(null)).toBeNull();
    expect(realPy('1_000.5')).toBe(1000.5);
    expect(realPy('-inf')).toBe(-Infinity);
    expect(realPy('abc')).toBeNull();
  });

  it('primeiroJson lê o primeiro valor e ignora o resto', () => {
    expect(primeiroJson('[1,"]",2] lixo')).toEqual([1, ']', 2]);
    expect(primeiroJson('{"a":{"b":1}}x')).toEqual({ a: { b: 1 } });
    expect(primeiroJson('12abc')).toBe(12);
    expect(() => primeiroJson('x')).toThrow(SyntaxError);
  });
});

describe('endereços', () => {
  it('partirUrl separa esquema, servidor e caminho sem normalizar', () => {
    expect(partirUrl(' HTTPS://www.site.com.br/a/b?x=1#y')).toEqual({
      esquema: 'https',
      host: 'www.site.com.br',
      caminho: '/a/b',
    });
    expect(partirUrl('https://site.com.br')).toEqual({
      esquema: 'https',
      host: 'site.com.br',
      caminho: '',
    });
    expect(partirUrl('lotes/1?x')).toEqual({
      esquema: '',
      host: '',
      caminho: 'lotes/1',
    });
  });
});

describe('datas', () => {
  it('dataBr no formato DD/MM/AAAA', () => {
    expect(dataBr(new Date(2026, 0, 5))).toBe('05/01/2026');
  });

  it('inicioDoDia aceita o que o strptime aceita e recusa data que não existe', () => {
    expect(inicioDoDia('5/1/2026')).toBe('2026-01-05T00:00');
    expect(inicioDoDia('29/02/2024')).toBe('2024-02-29T00:00');
    expect(() => inicioDoDia('29/02/2025')).toThrow(RangeError);
    expect(() => inicioDoDia('2026-01-05')).toThrow(RangeError);
  });
});
