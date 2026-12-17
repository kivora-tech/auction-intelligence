/**
 * Equipe pelo terminal do computador onde a API roda. É assim que nasce o primeiro usuário (o
 * dono) e que quem perdeu a senha recebe uma nova. A senha é digitada aqui, sem aparecer na tela,
 * e nunca vai para argumento de comando nem para o registro.
 *
 *   npm run equipe -- criar-dono          cria um usuário dono (pergunta nome, usuário e senha)
 *   npm run equipe -- nova-senha <usuário> troca a senha de um usuário ativo (encerra as sessões dele)
 *   npm run equipe -- usuarios            lista os usuários
 *
 * Saída 0 = ok; 1 = erro ou pedido inválido.
 */
import 'reflect-metadata';
import { createInterface, type Interface } from 'node:readline';
import { HttpException, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CommonModule } from '../common/common.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { CreateUserDto } from './auth.dto.js';
import { AuthService } from './auth.service.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    DatabaseModule,
    CommonModule,
  ],
  providers: [AuthService],
})
class EquipeCliModule {}

const AJUDA = `Uso: npm run equipe -- <comando>
  criar-dono              cria um usuário dono (pergunta nome, usuário e senha)
  nova-senha <usuário>    troca a senha de um usuário ativo
  usuarios                lista os usuários`;

class PedidoInvalido extends Error {}

/**
 * Perguntas no terminal; com `oculto`, o que se digita não aparece (senha). As respostas também
 * podem vir por um pipe (uma por linha); se a entrada acabar antes, é erro, não silêncio.
 */
function terminal(): {
  perguntar: (texto: string, oculto?: boolean) => Promise<string>;
  fechar: () => void;
} {
  const interativo = process.stdin.isTTY ?? false;
  const rl: Interface = createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: interativo,
  });
  let ocultar = false;
  const saida = rl as unknown as { _writeToOutput: (s: string) => void };
  const escrever = saida._writeToOutput.bind(rl);
  saida._writeToOutput = (s: string) => {
    if (!ocultar) escrever(s);
  };
  // o iterador guarda as linhas que chegarem antes da pergunta
  const linhas = rl[Symbol.asyncIterator]();
  return {
    perguntar: async (texto, oculto = false) => {
      process.stdout.write(texto);
      ocultar = oculto;
      const r = await linhas.next();
      ocultar = false;
      if (oculto || !interativo) process.stdout.write('\n');
      if (r.done)
        throw new PedidoInvalido('a entrada terminou antes da resposta');
      return r.value;
    },
    fechar: () => rl.close(),
  };
}

/** As mesmas regras da tela Equipe (nome, usuário e senha), com as mesmas mensagens. */
function conferir(dados: { nome: string; login: string; senha: string }): void {
  const erros = validateSync(
    plainToInstance(CreateUserDto, { ...dados, papel: 'dono' }),
  ).flatMap((e) => Object.values(e.constraints ?? {}));
  if (erros.length) throw new PedidoInvalido(erros.join('\n'));
}

async function senhaNova(t: ReturnType<typeof terminal>): Promise<string> {
  const senha = await t.perguntar('Senha (pelo menos 8 caracteres): ', true);
  const repetida = await t.perguntar('Repita a senha: ', true);
  if (senha !== repetida)
    throw new PedidoInvalido('as duas senhas não são iguais');
  return senha;
}

async function principal(): Promise<number> {
  const [comando, ...args] = process.argv.slice(2);
  if (!['criar-dono', 'nova-senha', 'usuarios'].includes(comando ?? '')) {
    console.log(AJUDA);
    return comando && !['ajuda', '--help', '-h'].includes(comando) ? 1 : 0;
  }
  const app = await NestFactory.createApplicationContext(EquipeCliModule, {
    logger: ['warn', 'error'],
  });
  const t = terminal();
  try {
    const auth = app.get(AuthService);
    switch (comando) {
      case 'usuarios': {
        const lista = auth.listar();
        if (!lista.length)
          console.log(
            'Nenhum usuário. Crie o dono: npm run equipe -- criar-dono',
          );
        for (const u of lista)
          console.log(
            `${u.login.padEnd(20)} ${u.nome.padEnd(30)} ${u.papel.padEnd(10)} ${u.ativo ? 'ativo' : 'desativado'}`,
          );
        return 0;
      }
      case 'criar-dono': {
        const nome = (await t.perguntar('Nome: ')).trim();
        const login = (await t.perguntar('Usuário (para entrar): ')).trim();
        const senha = await senhaNova(t);
        conferir({ nome, login, senha });
        const u = await auth.criarDono({ nome, login, senha });
        console.log(
          `Dono criado: ${u.nome} (${u.login}). Entre na tela com esse usuário e essa senha.`,
        );
        return 0;
      }
      case 'nova-senha': {
        const login = (args[0] ?? '').trim();
        if (!login)
          throw new PedidoInvalido(
            'informe o usuário: npm run equipe -- nova-senha <usuário>',
          );
        const senha = await senhaNova(t);
        conferir({ nome: 'nome', login, senha });
        const u = await auth.novaSenha(login, senha);
        console.log(
          `Senha trocada para ${u.nome} (${u.login}). As sessões abertas dele foram encerradas.`,
        );
        return 0;
      }
    }
    return 1;
  } finally {
    t.fechar();
    await app.close();
  }
}

try {
  process.exitCode = await principal();
} catch (e) {
  const msg =
    e instanceof PedidoInvalido || e instanceof HttpException
      ? e.message
      : String(e);
  console.error(`✗ ${msg}`);
  process.exitCode = 1;
}
