// Login local, papéis e registro de atividade. Nomes e senhas fictícios.
import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AppUser } from '@auction/shared';
import { bancoDeTeste } from '../testing/test-database.js';
import { DescricoesDeAtividade } from './atividade.js';
import { ROTA_PUBLICA, SO_DONO } from './auth.decorators.js';
import { AuthGuard } from './auth.guard.js';
import { AuthService, DIAS_DE_SESSAO, TENTATIVAS } from './auth.service.js';
import { conferirSenha, gerarHashDeSenha } from './senha.js';

function montar() {
  const banco = bancoDeTeste();
  let agora = new Date(2030, 0, 1, 10, 0, 0);
  const auth = new AuthService(banco, { now: () => agora });
  return {
    banco,
    db: banco.db,
    auth,
    passar: (ms: number) => (agora = new Date(agora.getTime() + ms)),
  };
}

/** Contexto HTTP de mentira para o porteiro. */
function contexto(opcoes: {
  ip?: string;
  token?: string;
  publica?: boolean;
  soDono?: boolean;
}) {
  const req = {
    headers: opcoes.token ? { authorization: `Bearer ${opcoes.token}` } : {},
    socket: { remoteAddress: opcoes.ip ?? '127.0.0.1' },
    usuario: undefined as AppUser | null | undefined,
  };
  const handler = () => undefined;
  const reflector = new Reflector();
  if (opcoes.publica) Reflect.defineMetadata(ROTA_PUBLICA, true, handler);
  if (opcoes.soDono) Reflect.defineMetadata(SO_DONO, true, handler);
  const ctx = {
    getType: () => 'http',
    getHandler: () => handler,
    getClass: () => class {},
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
  return { ctx, req, reflector };
}

describe('senha', () => {
  it('scrypt com sal: confere a certa, recusa a errada, nunca guarda a senha', async () => {
    const h1 = await gerarHashDeSenha('senha-de-teste-1');
    const h2 = await gerarHashDeSenha('senha-de-teste-1');
    expect(h1).toMatch(/^scrypt\$16384\$8\$1\$/);
    expect(h1).not.toBe(h2);
    expect(h1).not.toContain('senha-de-teste-1');
    expect(await conferirSenha('senha-de-teste-1', h1)).toBe(true);
    expect(await conferirSenha('senha-de-teste-2', h1)).toBe(false);
    expect(await conferirSenha('x', 'lixo')).toBe(false);
  });
});

describe('equipe com login obrigatório', () => {
  it('o dono nasce no terminal; depois, login com sessão que vence', async () => {
    const { db, auth, passar } = montar();
    expect(auth.temUsuarios()).toBe(false);
    const dados = {
      nome: 'Dono Exemplo',
      login: 'dono',
      senha: 'senha-longa-1',
    };
    expect(await auth.criarDono(dados)).toMatchObject({
      papel: 'dono',
      ativo: true,
    });
    expect(auth.temUsuarios()).toBe(true);
    const r = await auth.entrar('dono', 'senha-longa-1');
    expect(auth.sessao(r.token)?.login).toBe('dono');
    // no banco só o hash do token e o da senha
    const s = db.prepare('SELECT token_hash FROM sessoes').get() as {
      token_hash: string;
    };
    expect(s.token_hash).not.toBe(r.token);
    expect(
      JSON.stringify(db.prepare('SELECT senha FROM usuarios').all()),
    ).not.toContain('senha-longa-1');
    await expect(auth.criarDono(dados)).rejects.toThrow('Já existe o usuário');
    expect(auth.atividade().map((a) => [a.acao, a.detalhe])).toEqual([
      ['Entrou', null],
      ['Criou um dono pelo terminal', 'Dono Exemplo'],
    ]);
    passar(DIAS_DE_SESSAO * 86_400_000 + 1000);
    expect(auth.sessao(r.token)).toBeNull();
  });

  it('senha nova pelo terminal: troca, encerra as sessões e fica no registro', async () => {
    const { auth } = montar();
    await auth.criarDono({
      nome: 'Dono Exemplo',
      login: 'dono',
      senha: 'senha-longa-1',
    });
    const aberta = await auth.entrar('dono', 'senha-longa-1');
    await auth.novaSenha('dono', 'senha-nova-456');
    expect(auth.sessao(aberta.token)).toBeNull();
    await expect(auth.entrar('dono', 'senha-longa-1')).rejects.toThrow(
      'não conferem',
    );
    expect((await auth.entrar('dono', 'senha-nova-456')).usuario.login).toBe(
      'dono',
    );
    await expect(auth.novaSenha('ninguem', 'senha-nova-456')).rejects.toThrow(
      'não há usuário ativo',
    );
    expect(auth.atividade().map((a) => a.acao)).toContain(
      'Trocou a senha pelo terminal',
    );
    expect(JSON.stringify(auth.atividade())).not.toContain('senha-nova-456');
  });

  it('senha errada trava depois de 5 tentativas; sair encerra; desativar tira o acesso', async () => {
    const { auth, passar } = montar();
    await auth.criarDono({
      nome: 'Dono Exemplo',
      login: 'dono',
      senha: 'senha-longa-1',
    });
    const assistente = await auth.criar({
      nome: 'Assistente Exemplo',
      login: 'assistente',
      senha: 'senha-longa-2',
      papel: 'assistente',
    });
    await expect(
      auth.criar({
        ...assistente,
        login: 'ASSISTENTE',
        senha: 'senha-longa-3',
      }),
    ).rejects.toThrow('Já existe');
    await expect(auth.entrar('ninguem', 'qualquer-coisa')).rejects.toThrow(
      'não conferem',
    );
    for (let i = 0; i < TENTATIVAS; i++)
      await expect(auth.entrar('assistente', 'chute-123')).rejects.toThrow(
        'não conferem',
      );
    await expect(auth.entrar('assistente', 'senha-longa-2')).rejects.toThrow(
      'Muitas senhas erradas',
    );
    passar(16 * 60_000);
    const sessao = await auth.entrar('assistente', 'senha-longa-2');
    expect(auth.sessao(sessao.token)?.papel).toBe('assistente');
    auth.sair(sessao.token);
    expect(auth.sessao(sessao.token)).toBeNull();

    const outra = await auth.entrar('assistente', 'senha-longa-2');
    const dono = auth.listar().find((u) => u.papel === 'dono')!;
    expect(() => auth.desativar(dono.id, dono)).toThrow('próprio usuário');
    auth.desativar(assistente.id, dono);
    expect(auth.sessao(outra.token)).toBeNull();
    await expect(auth.entrar('assistente', 'senha-longa-2')).rejects.toThrow(
      'não conferem',
    );
    // nada apagado
    expect(auth.listar().map((u) => [u.login, u.ativo])).toEqual([
      ['dono', true],
      ['assistente', false],
    ]);
    // senha errada, trava e entrada ficam no registro; a senha digitada nunca
    const registro = auth.atividade();
    const recusados = registro.filter((a) => a.acao === 'Login recusado');
    expect(recusados.length).toBeGreaterThanOrEqual(TENTATIVAS + 1);
    expect(
      recusados.some((a) => a.detalhe?.includes('usuário que não existe')),
    ).toBe(true);
    expect(
      recusados.some((a) =>
        a.detalhe?.includes('"assistente": senha errada (5ª'),
      ),
    ).toBe(true);
    expect(registro.some((a) => a.acao === 'Login travado')).toBe(true);
    expect(
      registro.some(
        (a) => a.acao === 'Entrou' && a.usuario === 'Assistente Exemplo',
      ),
    ).toBe(true);
    const tudo = JSON.stringify(registro);
    expect(tudo).not.toContain('chute-123');
    expect(tudo).not.toContain('qualquer-coisa');
    expect(tudo).not.toContain('ninguem');
  });

  it('troca da própria senha: pede a atual, encerra as outras sessões e fica no registro', async () => {
    const { auth } = montar();
    await auth.criarDono({
      nome: 'Dono Exemplo',
      login: 'dono',
      senha: 'senha-longa-1',
    });
    const primeira = await auth.entrar('dono', 'senha-longa-1');
    const celular = await auth.entrar('dono', 'senha-longa-1');
    const dono = primeira.usuario;
    await expect(
      auth.trocarSenha(dono, 'nao-e-esta', 'senha-nova-123', primeira.token),
    ).rejects.toThrow('atual não confere');
    await expect(
      auth.trocarSenha(dono, 'senha-longa-1', 'senha-longa-1', primeira.token),
    ).rejects.toThrow('diferente');
    await auth.trocarSenha(
      dono,
      'senha-longa-1',
      'senha-nova-123',
      primeira.token,
    );
    // esta sessão continua; a do celular acabou
    expect(auth.sessao(primeira.token)?.login).toBe('dono');
    expect(auth.sessao(celular.token)).toBeNull();
    await expect(auth.entrar('dono', 'senha-longa-1')).rejects.toThrow(
      'não conferem',
    );
    expect((await auth.entrar('dono', 'senha-nova-123')).usuario.login).toBe(
      'dono',
    );
    const acoes = auth.atividade().map((a) => a.acao);
    expect(acoes).toContain('Trocou a própria senha');
    expect(acoes).toContain('Troca de senha recusada');
    expect(JSON.stringify(auth.atividade())).not.toContain('senha-nova-123');
  });

  it('porteiro: todo pedido pede login (deste computador também); papel decide o resto', async () => {
    const { auth } = montar();
    const passa = (o: Parameters<typeof contexto>[0]) => {
      const { ctx, reflector } = contexto(o);
      return new AuthGuard(auth, reflector).canActivate(ctx);
    };
    // sem usuários: ninguém entra; a mensagem diz como criar o dono
    expect(() => passa({ ip: '127.0.0.1' })).toThrow(
      'npm run equipe -- criar-dono',
    );
    expect(passa({ ip: '192.168.0.20', publica: true })).toBe(true);

    await auth.criarDono({
      nome: 'Dono Exemplo',
      login: 'dono',
      senha: 'senha-longa-1',
    });
    const dono = await auth.entrar('dono', 'senha-longa-1');
    await auth.criar({
      nome: 'Assistente Exemplo',
      login: 'assistente',
      senha: 'senha-longa-2',
      papel: 'assistente',
    });
    const assistente = await auth.entrar('assistente', 'senha-longa-2');
    expect(() => passa({ ip: '127.0.0.1' })).toThrow('Entre com seu usuário');
    expect(() =>
      passa({ ip: '127.0.0.1', token: 'token-invalido-com-mais-de-20' }),
    ).toThrow('Entre com seu usuário');
    expect(passa({ ip: '192.168.0.20', token: assistente.token })).toBe(true);
    expect(() =>
      passa({ ip: '192.168.0.20', token: assistente.token, soDono: true }),
    ).toThrow('Só o dono');
    expect(passa({ ip: '192.168.0.20', token: dono.token, soDono: true })).toBe(
      true,
    );
    const { ctx, req, reflector } = contexto({ token: assistente.token });
    new AuthGuard(auth, reflector).canActivate(ctx);
    expect(req.usuario?.nome).toBe('Assistente Exemplo');
  });

  it('registro de atividade: quem mudou o quê', async () => {
    const { banco, auth } = montar();
    const descricoes = new DescricoesDeAtividade(banco);
    // cada módulo inscreve a descrição das suas rotas ao subir; aqui, uma de exemplo
    descricoes.adicionar(({ rota, corpo }) =>
      rota === '/clients/7/funnel'
        ? { acao: 'Funil: Lance', detalhe: `lance de ${String(corpo.valor)}` }
        : null,
    );
    const lance = descricoes.descrever('POST', '/clients/7/funnel/?x=1', {
      valor: 275000,
    });
    expect(lance).toEqual({ acao: 'Funil: Lance', detalhe: 'lance de 275000' });
    expect(descricoes.descrever('GET', '/clients/7', undefined)).toBeNull();
    expect(
      descricoes.descrever('POST', '/simulations/preview', { lance: 1 }),
    ).toBeNull();
    expect(
      descricoes.descrever('POST', '/users', {
        nome: 'Assistente Exemplo',
        papel: 'assistente',
        senha: 'segredo-123',
      })?.detalhe,
    ).toBe('Assistente Exemplo (assistente)');
    await auth.criarDono({
      nome: 'Dono Exemplo',
      login: 'dono',
      senha: 'senha-longa-1',
    });
    const quem = await auth.criar({
      nome: 'Assistente Exemplo',
      login: 'assistente',
      senha: 'senha-longa-2',
      papel: 'assistente',
    });
    expect(
      descricoes.descrever('POST', `/users/${quem.id}/deactivate`, undefined),
    ).toEqual({
      acao: 'Desativou pessoa da equipe',
      detalhe: 'Assistente Exemplo',
    });
    auth.registrar(quem, lance!.acao, '/clients/7/funnel', lance!.detalhe);
    expect(auth.atividade()[0]).toEqual(
      expect.objectContaining({
        usuario: 'Assistente Exemplo',
        acao: 'Funil: Lance',
        quando: '2030-01-01T10:00:00',
      }),
    );
    expect(auth.atividade()[1].acao).toBe('Criou um dono pelo terminal');
  });
});
