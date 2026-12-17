import { BadRequestException, ValidationPipe } from '@nestjs/common';
import type { ValidationError } from 'class-validator';

// Pipe global com mensagens em português (mesmo padrão do Sistema JBC).

const MENSAGENS: Record<string, (campo: string) => string> = {
  isNotEmpty: (c) => `${c}: obrigatório`,
  isDefined: (c) => `${c}: obrigatório`,
  isString: (c) => `${c}: deve ser texto`,
  isInt: (c) => `${c}: deve ser um número inteiro`,
  isNumber: (c) => `${c}: deve ser um número`,
  isBase64: (c) => `${c}: conteúdo inválido (base64)`,
  isIn: (c) => `${c}: valor não permitido`,
  isObject: (c) => `${c}: deve ser um objeto`,
  whitelistValidation: (c) => `${c}: campo não permitido`,
  maxLength: (c) => `${c}: texto muito longo`,
  min: (c) => `${c}: valor abaixo do mínimo`,
  max: (c) => `${c}: valor acima do máximo`,
};

function traduzir(erros: ValidationError[], prefixo = ''): string[] {
  return erros.flatMap((erro) => {
    const campo = prefixo + erro.property;
    const regras = erro.constraints ?? {};
    const naoNumero = 'isNumber' in regras || 'isInt' in regras;
    const proprias = Object.entries(regras)
      .filter(([regra]) => !(naoNumero && (regra === 'min' || regra === 'max')))
      .map(([regra, msg]) => {
        // Mensagens padrão (em inglês) começam com o nome do campo e um espaço;
        // as escritas nos DTOs já estão em português ("campo: ...").
        const padrao = msg.startsWith(`${erro.property} `);
        return padrao ? (MENSAGENS[regra]?.(campo) ?? msg) : msg;
      });
    return [...proprias, ...traduzir(erro.children ?? [], `${campo}.`)];
  });
}

export function createValidationPipe() {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    exceptionFactory: (erros) => new BadRequestException(traduzir(erros)),
  });
}

/** Lista separada por vírgula na query string ("caixa,zuk") → ["caixa", "zuk"]. */
export function lista(valor: unknown): string[] {
  if (Array.isArray(valor)) return valor.flatMap(lista);
  if (typeof valor !== 'string') return [];
  return valor
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
}
