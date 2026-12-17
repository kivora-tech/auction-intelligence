import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import type {
  ClientProfile,
  FunnelStage,
  GetClientMatchesQuery,
  GetClientSheetQuery,
  GetClientsQuery,
  GetFunnelQuery,
  MatchGroup,
  MatchOrder,
  MatchWindow,
  MoveFunnelRequest,
  PropertyCategory,
  SaveClientRequest,
  UndoFunnelRequest,
  UpdateSettingsRequest,
} from '@auction/shared';
import { Flag } from '../properties/properties.dto.js';
import { ETAPAS_FUNIL } from './funnel.service.js';

const PERFIS: ClientProfile[] = [
  'familia',
  'renda',
  'revenda',
  'comercial',
  'outro',
];
const CATEGORIAS: PropertyCategory[] = [
  'apartamento',
  'casa',
  'terreno',
  'comercial',
  'rural',
  'outros',
];
const JANELAS: MatchWindow[] = ['ontem', '7d', 'tudo'];
const ORDENS: MatchOrder[] = ['praca', 'aderencia', 'desconto', 'novos'];
const GRUPOS: MatchGroup[] = ['principal', 'confere', 'desconto_a_confirmar'];

/** Valor em reais (ou null para apagar o campo). */
function Reais(): PropertyDecorator {
  return (alvo, prop) => {
    IsOptional()(alvo, prop);
    IsNumber(
      { allowNaN: false, allowInfinity: false },
      { message: `${String(prop)}: deve ser um número` },
    )(alvo, prop);
    Min(0, { message: `${String(prop)}: não pode ser negativo` })(alvo, prop);
    Max(1e10, { message: `${String(prop)}: fora do intervalo aceito` })(
      alvo,
      prop,
    );
  };
}

function Porcentagem(): PropertyDecorator {
  return (alvo, prop) => {
    IsOptional()(alvo, prop);
    IsNumber(
      { allowNaN: false, allowInfinity: false },
      { message: `${String(prop)}: deve ser um número` },
    )(alvo, prop);
    Min(0, { message: `${String(prop)}: use de 0 a 100` })(alvo, prop);
    Max(100, { message: `${String(prop)}: use de 0 a 100` })(alvo, prop);
  };
}

function Contagem(): PropertyDecorator {
  return (alvo, prop) => {
    IsOptional()(alvo, prop);
    IsInt({ message: `${String(prop)}: deve ser um número inteiro` })(
      alvo,
      prop,
    );
    Min(0, { message: `${String(prop)}: use de 0 a 20` })(alvo, prop);
    Max(20, { message: `${String(prop)}: use de 0 a 20` })(alvo, prop);
  };
}

function Textos(max: number): PropertyDecorator {
  return (alvo, prop) => {
    IsOptional()(alvo, prop);
    IsArray({ message: `${String(prop)}: deve ser uma lista` })(alvo, prop);
    ArrayMaxSize(30, { message: `${String(prop)}: no máximo 30 itens` })(
      alvo,
      prop,
    );
    IsString({ each: true, message: `${String(prop)}: só texto` })(alvo, prop);
    MaxLength(max, {
      each: true,
      message: `${String(prop)}: item longo demais (máximo ${max} caracteres)`,
    })(alvo, prop);
  };
}

export class GetClientsQueryDto implements GetClientsQuery {
  @Flag() arquivados?: 0 | 1;
}

export class SaveClientDto implements SaveClientRequest {
  @IsString({ message: 'nome: obrigatório' })
  @MaxLength(60, { message: 'nome: no máximo 60 caracteres' })
  nome: string;

  @IsOptional()
  @IsString()
  @MaxLength(30, { message: 'telefone: no máximo 30 caracteres' })
  telefone?: string | null;

  @IsIn(PERFIS, { message: `perfil: use ${PERFIS.join(', ')}` })
  perfil: ClientProfile;

  @Reais() orcamento_max?: number | null;
  @Reais() desembolso_max?: number | null;
  @Textos(80) cidades?: string[];
  @Textos(80) bairros?: string[];
  @Textos(80) bairros_excluidos?: string[];

  @IsOptional()
  @IsArray()
  @IsIn(CATEGORIAS, {
    each: true,
    message: `categorias: use ${CATEGORIAS.join(', ')}`,
  })
  categorias?: PropertyCategory[];

  @Reais() area_min?: number | null;
  @Reais() area_max?: number | null;
  @Contagem() quartos_min?: number | null;
  @Contagem() vagas_min?: number | null;
  @IsOptional() @IsBoolean() precisa_financiamento?: boolean;
  @IsOptional() @IsBoolean() usa_fgts?: boolean;
  @IsOptional() @IsBoolean() aceita_parcelado?: boolean;
  @IsOptional() @IsBoolean() aceita_ocupado?: boolean;
  @IsOptional() @IsBoolean() aceita_judicial?: boolean;
  @Porcentagem() desconto_min?: number | null;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'prazo: use AAAA-MM-DD' })
  prazo?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(1000, { message: 'observacao: no máximo 1000 caracteres' })
  observacao?: string | null;

  @Porcentagem() honorario_pct?: number | null;
}

export class GetClientMatchesQueryDto implements GetClientMatchesQuery {
  @IsOptional()
  @IsIn(JANELAS, { message: `desde: use ${JANELAS.join(', ')}` })
  desde?: MatchWindow;

  @IsOptional()
  @IsIn(GRUPOS, { message: `grupo: use ${GRUPOS.join(', ')}` })
  grupo?: MatchGroup;

  @Flag() so_mudancas?: 0 | 1;

  @IsOptional()
  @IsIn(ORDENS, { message: `ordem: use ${ORDENS.join(', ')}` })
  ordem?: MatchOrder;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limite?: number;
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100_000)
  deslocamento?: number;
}

export class MoveFunnelDto implements MoveFunnelRequest {
  @IsInt({ message: 'imovel_id: obrigatório' }) imovel_id: number;

  @IsIn(ETAPAS_FUNIL, { message: `etapa: use ${ETAPAS_FUNIL.join(', ')}` })
  etapa: FunnelStage;

  @Reais() valor?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(200, { message: 'motivo: no máximo 200 caracteres' })
  motivo?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(1000, { message: 'nota: no máximo 1000 caracteres' })
  nota?: string | null;
}

export class UndoFunnelDto implements UndoFunnelRequest {
  @IsInt({ message: 'imovel_id: obrigatório' }) imovel_id: number;
}

export class GetFunnelQueryDto implements GetFunnelQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) cliente?: number;
}

export class UpdateSettingsDto implements UpdateSettingsRequest {
  @IsOptional()
  @IsString()
  @MaxLength(80, { message: 'marca_nome: no máximo 80 caracteres' })
  marca_nome?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(120, { message: 'marca_contato: no máximo 120 caracteres' })
  marca_contato?: string | null;

  @IsOptional()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0, { message: 'honorario_pct_padrao: use de 0 a 100' })
  @Max(100, { message: 'honorario_pct_padrao: use de 0 a 100' })
  honorario_pct_padrao?: number;
}

export class GetClientSheetQueryDto implements GetClientSheetQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) cliente?: number;
  @Flag() sem_link?: 0 | 1;
}
