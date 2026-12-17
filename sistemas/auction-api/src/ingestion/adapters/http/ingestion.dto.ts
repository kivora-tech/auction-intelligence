import { Type } from 'class-transformer';
import {
  IsBase64,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Max,
  Min,
} from 'class-validator';
import type {
  CreateJobScheduleRequest,
  GetCollectionsQuery,
  GetJobRunsQuery,
  ImportLinkRequest,
  JobRunStatus,
  StartJobRunRequest,
  UpdateJobScheduleRequest,
} from '@auction/shared';

const HORARIO = /^([01]\d|2[0-3]):([0-5]\d)$/;

export class StartJobRunDto implements StartJobRunRequest {
  @IsString()
  @MaxLength(60)
  fonte: string;

  @IsString()
  @MaxLength(200)
  escopo: string;

  /** Até ~40 MB de arquivo. */
  @IsOptional()
  @IsBase64()
  @MaxLength(56_000_000)
  arquivo_base64?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  nome_arquivo?: string;
}

export class GetJobRunsQueryDto implements GetJobRunsQuery {
  @IsOptional()
  @IsString()
  fonte?: string;

  @IsOptional()
  @IsIn(['rodando', 'ok', 'erro', 'parada'], {
    message: 'status: use rodando, ok, erro ou parada',
  })
  status?: JobRunStatus;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  limite?: number;
}

export class GetCollectionsQueryDto implements GetCollectionsQuery {
  @IsOptional()
  @IsString()
  fonte?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  limite?: number;
}

export class CreateJobScheduleDto implements CreateJobScheduleRequest {
  @IsString()
  @MaxLength(60)
  fonte: string;

  @IsString()
  @MaxLength(200)
  escopo: string;

  @Matches(HORARIO, { message: 'horario: use HH:MM (00:00 a 23:59)' })
  horario: string;
}

export class UpdateJobScheduleDto implements UpdateJobScheduleRequest {
  @IsOptional()
  @Matches(HORARIO, { message: 'horario: use HH:MM (00:00 a 23:59)' })
  horario?: string;

  @IsOptional()
  @IsIn([0, 1], { message: 'ativo: deve ser 0 (desligada) ou 1 (ligada)' })
  ativo?: 0 | 1;
}

export class ImportLinkDto implements ImportLinkRequest {
  @IsString()
  @MaxLength(1000)
  url: string;
}
