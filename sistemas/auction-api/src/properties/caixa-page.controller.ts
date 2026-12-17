/**
 * Página do imóvel na Caixa: a leitura mais recente e "ler agora" (um imóvel por clique).
 * A leitura é da coleta (ingestion/application/caixa-page.use-case.ts, dona de `leituras_caixa`
 * e `paginas_caixa`); esta rota só diz quem pediu e traduz os erros para HTTP.
 */
import {
  BadRequestException,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import { UsuarioLogado } from '../auth/auth.decorators.js';
import type {
  AppUser,
  GetCaixaPageResponse,
  ReadCaixaPageResponse,
} from '@auction/shared';
import {
  CaixaPageUseCase,
  ImovelNaoEncontrado,
  LeituraEmAndamento,
  LeituraRecusada,
} from '../ingestion/application/caixa-page.use-case.js';

/** Os erros da leitura viram as respostas HTTP de sempre (404, 400, 409). */
function emHttp(e: unknown): never {
  if (e instanceof ImovelNaoEncontrado) throw new NotFoundException(e.message);
  if (e instanceof LeituraRecusada) throw new BadRequestException(e.message);
  if (e instanceof LeituraEmAndamento) throw new ConflictException(e.message);
  throw e;
}

@Controller('properties')
export class CaixaPageController {
  constructor(private readonly paginas: CaixaPageUseCase) {}

  @Get(':id/caixa-page')
  estado(@Param('id', ParseIntPipe) id: number): GetCaixaPageResponse {
    try {
      return this.paginas.estado(id);
    } catch (e) {
      return emHttp(e);
    }
  }

  @Post(':id/caixa-page')
  @HttpCode(200)
  ler(
    @Param('id', ParseIntPipe) id: number,
    @UsuarioLogado() quem: AppUser | null,
  ): Promise<ReadCaixaPageResponse> {
    return this.paginas.ler(id, quem?.nome ?? null).catch(emHttp);
  }
}
