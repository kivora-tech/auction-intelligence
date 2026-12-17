import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import type {
  GetPropertiesQuery,
  PropertyOrder,
  ScreenPropertyRequest,
  Stage,
} from '@auction/shared';

export const ESTAGIOS: Stage[] = [
  'identificado',
  'analisar',
  'depois',
  'descartado',
];
const ORDENACOES: PropertyOrder[] = [
  'desconto',
  'preco',
  'area_terreno',
  'recente',
  'leilao',
  'entrada',
];

/** Número da query string; aceita vírgula decimal ("12,5"). */
function Numero(): PropertyDecorator {
  return (alvo, prop) => {
    Transform(({ value }: { value: unknown }) =>
      typeof value === 'string' && value.trim() !== ''
        ? Number(value.replace(',', '.'))
        : value,
    )(alvo, prop);
    IsOptional()(alvo, prop);
    IsNumber(
      { allowNaN: false, allowInfinity: false },
      { message: `${String(prop)}: deve ser um número` },
    )(alvo, prop);
    Min(0, { message: `${String(prop)}: fora do intervalo aceito` })(
      alvo,
      prop,
    );
    Max(1e10, { message: `${String(prop)}: fora do intervalo aceito` })(
      alvo,
      prop,
    );
  };
}

/** 0/1 na query string. */
export function Flag(): PropertyDecorator {
  return (alvo, prop) => {
    IsOptional()(alvo, prop);
    Type(() => Number)(alvo, prop);
    IsIn([0, 1], { message: `${String(prop)}: deve ser 1 ou 0` })(alvo, prop);
  };
}

export class GetPropertiesQueryDto implements GetPropertiesQuery {
  @IsOptional()
  @IsIn(ESTAGIOS, { message: `estagio: use ${ESTAGIOS.join(', ')}` })
  estagio?: Stage;

  @IsOptional() @IsString() @MaxLength(400) fontes?: string;
  @IsOptional() @IsString() @MaxLength(2) uf?: string;
  @IsOptional()
  @IsString()
  @MaxLength(120)
  ufs?: string;
  @IsOptional() @IsString() @MaxLength(2000) modalidades?: string;
  @IsOptional() @IsString() @MaxLength(400) categorias?: string;
  @IsOptional() @IsString() @MaxLength(2400) cidades?: string;
  @IsOptional() @IsString() @MaxLength(80) tipo?: string;

  @Numero() preco_min?: number;
  @Numero() preco_max?: number;
  @Numero() desconto_min?: number;
  @Numero() area_terreno_min?: number;
  @Numero() area_min?: number;
  @Numero() area_max?: number;

  @Flag() sem_alertas?: 0 | 1;
  @Flag() mostrar_leiloes_encerrados?: 0 | 1;
  @Flag() financiamento?: 0 | 1;
  @Flag() fgts?: 0 | 1;
  @Flag() parcelamento?: 0 | 1;
  @Flag() pagamento_a_confirmar?: 0 | 1;
  @IsOptional() @IsString() @MaxLength(60) ocupacao?: string;
  @Flag() mostrar_repetidos?: 0 | 1;

  @IsOptional()
  @IsString()
  @MaxLength(80, { message: 'busca: muito longa (máximo 80 caracteres)' })
  busca?: string;

  @IsOptional()
  @IsIn(ORDENACOES, { message: `ordem: use ${ORDENACOES.join(', ')}` })
  ordem?: PropertyOrder;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limite?: number;
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10_000_000)
  deslocamento?: number;
}

export class ScreenPropertyDto implements ScreenPropertyRequest {
  @IsIn(ESTAGIOS, { message: `para: use ${ESTAGIOS.join(', ')}` })
  para: Stage;

  @IsOptional()
  @IsString()
  @MaxLength(1000, { message: 'nota: muito longa (máximo 1000 caracteres)' })
  nota?: string | null;
}
