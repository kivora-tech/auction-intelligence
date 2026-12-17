import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import type {
  ChangePasswordRequest,
  CreateUserRequest,
  GetActivityQuery,
  LoginRequest,
  UserRole,
} from '@auction/shared';

const PAPEIS: UserRole[] = ['dono', 'assistente'];

export class LoginDto implements LoginRequest {
  @IsString({ message: 'usuário: obrigatório' })
  @MaxLength(40, { message: 'usuário: no máximo 40 caracteres' })
  login: string;

  @IsString({ message: 'senha: obrigatória' })
  @MaxLength(200, { message: 'senha: no máximo 200 caracteres' })
  senha: string;
}

export class ChangePasswordDto implements ChangePasswordRequest {
  @IsString({ message: 'senha atual: obrigatória' })
  @MaxLength(200, { message: 'senha atual: no máximo 200 caracteres' })
  senha_atual: string;

  @IsString({ message: 'senha nova: obrigatória' })
  @MinLength(8, { message: 'senha nova: pelo menos 8 caracteres' })
  @MaxLength(200, { message: 'senha nova: no máximo 200 caracteres' })
  senha_nova: string;
}

export class CreateUserDto implements CreateUserRequest {
  @IsString({ message: 'nome: obrigatório' })
  @MinLength(2, { message: 'nome: pelo menos 2 letras' })
  @MaxLength(80, { message: 'nome: no máximo 80 caracteres' })
  nome: string;

  @IsString({ message: 'usuário: obrigatório' })
  @Matches(/^[a-zA-Z0-9._-]{3,40}$/, {
    message:
      'usuário: de 3 a 40 letras, números, ponto, hífen ou sublinhado (sem espaço)',
  })
  login: string;

  @IsString({ message: 'senha: obrigatória' })
  @MinLength(8, { message: 'senha: pelo menos 8 caracteres' })
  @MaxLength(200, { message: 'senha: no máximo 200 caracteres' })
  senha: string;

  @IsIn(PAPEIS, { message: 'papel: use dono ou assistente' })
  papel: UserRole;
}

export class GetActivityQueryDto implements GetActivityQuery {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  limite?: number;
}
