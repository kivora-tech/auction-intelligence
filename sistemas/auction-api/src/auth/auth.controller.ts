/** Login local, equipe (só dono) e registro de atividade (só dono). */
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import type {
  AppUser,
  CreateUserResponse,
  DeactivateUserResponse,
  GetActivityResponse,
  GetAuthStateResponse,
  GetUsersResponse,
  LoginResponse,
} from '@auction/shared';
import {
  Publica,
  SoDono,
  tokenDoPedido,
  UsuarioLogado,
  type PedidoComUsuario,
} from './auth.decorators.js';
import {
  ChangePasswordDto,
  CreateUserDto,
  GetActivityQueryDto,
  LoginDto,
} from './auth.dto.js';
import { AuthService } from './auth.service.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Publica()
  @Get('state')
  estado(@Req() req: PedidoComUsuario): GetAuthStateResponse {
    return {
      usuarios_cadastrados: this.auth.temUsuarios(),
      usuario: req.usuario ?? null,
    };
  }

  @Publica()
  @Post('login')
  @HttpCode(200)
  entrar(@Body() body: LoginDto): Promise<LoginResponse> {
    return this.auth.entrar(body.login, body.senha);
  }

  /** Qualquer usuário logado troca a própria senha. */
  @Post('password')
  @HttpCode(204)
  async trocarSenha(
    @Body() body: ChangePasswordDto,
    @UsuarioLogado() quem: AppUser | null,
    @Req() req: PedidoComUsuario,
  ): Promise<void> {
    if (!quem)
      throw new UnauthorizedException('Entre com seu usuário e senha.');
    await this.auth.trocarSenha(
      quem,
      body.senha_atual,
      body.senha_nova,
      tokenDoPedido(req),
    );
  }

  @Publica()
  @Post('logout')
  @HttpCode(204)
  sair(@Req() req: PedidoComUsuario): void {
    const token = tokenDoPedido(req);
    if (token) this.auth.sair(token);
  }
}

@Controller()
export class TeamController {
  constructor(private readonly auth: AuthService) {}

  @SoDono()
  @Get('users')
  listar(): GetUsersResponse {
    return { itens: this.auth.listar() };
  }

  @SoDono()
  @Post('users')
  criar(@Body() body: CreateUserDto): Promise<CreateUserResponse> {
    return this.auth.criar(body);
  }

  @SoDono()
  @Post('users/:id/deactivate')
  @HttpCode(200)
  desativar(
    @Param('id', ParseIntPipe) id: number,
    @UsuarioLogado() quem: AppUser | null,
  ): DeactivateUserResponse {
    return this.auth.desativar(id, quem);
  }

  @SoDono()
  @Get('activity')
  atividade(@Query() q: GetActivityQueryDto): GetActivityResponse {
    return { itens: this.auth.atividade(q.limite ?? 200) };
  }
}
