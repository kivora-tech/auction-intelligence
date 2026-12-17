/**
 * Equipe com login local: usuários, sessões e o registro de atividade.
 *
 * Regras:
 * - todo pedido pede login (menos saúde da API, estado do login e entrar);
 * - o primeiro dono é criado no terminal do computador onde a API roda
 *   (`npm run equipe -- criar-dono`); os outros usuários, pelo dono, na tela Equipe;
 * - quem perdeu a senha recebe uma nova no terminal (`npm run equipe -- nova-senha <usuário>`);
 * - 5 senhas erradas seguidas para o mesmo usuário travam o login dele por 15 minutos;
 * - entrada, senha errada, trava e troca de senha vão para o registro (nunca a senha);
 * - nada é apagado: usuário é desativado, sessão é encerrada.
 */
import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type Database from 'better-sqlite3';
import type {
  ActivityEntry,
  AppUser,
  CreateUserRequest,
  LoginResponse,
  UserRole,
} from '@auction/shared';
import { DatabaseService } from '../database/database.service.js';
import { CLOCK, isoLocal, type Clock } from '../common/clock.js';
import {
  conferirSenha,
  gerarHashDeSenha,
  HASH_FALSO,
  hashDoToken,
  novoToken,
} from './senha.js';

/** Dias até a sessão vencer (o celular do escritório não precisa entrar todo dia). */
export const DIAS_DE_SESSAO = 14;
export const TENTATIVAS = 5;
const TRAVA_MINUTOS = 15;

interface LinhaUsuario {
  id: number;
  nome: string;
  login: string;
  papel: UserRole;
  senha: string;
  ativo: number;
  criado_em: string;
}

const publico = (u: LinhaUsuario): AppUser => ({
  id: u.id,
  nome: u.nome,
  login: u.login,
  papel: u.papel,
  ativo: u.ativo === 1,
  criado_em: u.criado_em,
});

@Injectable()
export class AuthService {
  private readonly db: Database.Database;
  /** Senhas erradas por usuário (em memória; reinicia com a API). */
  private readonly falhas = new Map<string, { n: number; desde: number }>();

  constructor(
    database: DatabaseService,
    @Inject(CLOCK) private readonly relogio: Clock,
  ) {
    this.db = database.db;
  }

  private agora(): string {
    return isoLocal(this.relogio.now());
  }

  temUsuarios(): boolean {
    return (
      this.db
        .prepare('SELECT 1 FROM usuarios WHERE ativo = 1 LIMIT 1')
        .get() !== undefined
    );
  }

  /** O dono da sessão (null = token desconhecido, encerrado, vencido ou usuário desativado). */
  sessao(token: string): AppUser | null {
    const u = this.db
      .prepare(
        `SELECT u.* FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id
         WHERE s.token_hash = ? AND s.encerrada_em IS NULL AND s.expira_em > ? AND u.ativo = 1`,
      )
      .get(hashDoToken(token), this.agora()) as LinhaUsuario | undefined;
    return u ? publico(u) : null;
  }

  private abrirSessao(u: LinhaUsuario): LoginResponse {
    const token = novoToken();
    const agora = this.relogio.now();
    const expira = isoLocal(
      new Date(agora.getTime() + DIAS_DE_SESSAO * 86_400_000),
    );
    this.db
      .prepare(
        'INSERT INTO sessoes (token_hash, usuario_id, criada_em, expira_em) VALUES (?, ?, ?, ?)',
      )
      .run(hashDoToken(token), u.id, isoLocal(agora), expira);
    return { token, usuario: publico(u), expira_em: expira };
  }

  private inserir(dados: CreateUserRequest, hash: string): LinhaUsuario {
    const login = dados.login.trim();
    const existe = this.db
      .prepare('SELECT 1 FROM usuarios WHERE login = ?')
      .get(login);
    if (existe)
      throw new ConflictException(
        `Já existe o usuário "${login}". Escolha outro.`,
      );
    const r = this.db
      .prepare(
        'INSERT INTO usuarios (nome, login, papel, senha, criado_em) VALUES (?, ?, ?, ?, ?)',
      )
      .run(dados.nome.trim(), login, dados.papel, hash, this.agora());
    return this.db
      .prepare('SELECT * FROM usuarios WHERE id = ?')
      .get(r.lastInsertRowid) as LinhaUsuario;
  }

  /**
   * Cria um dono pelo terminal (`npm run equipe -- criar-dono`): é assim que nasce o primeiro
   * usuário. Só o computador onde a API roda tem esse terminal.
   */
  async criarDono(dados: {
    nome: string;
    login: string;
    senha: string;
  }): Promise<AppUser> {
    const u = this.inserir(
      { ...dados, papel: 'dono' },
      await gerarHashDeSenha(dados.senha),
    );
    this.registrar(null, 'Criou um dono pelo terminal', 'terminal', u.nome);
    return publico(u);
  }

  /**
   * Senha nova pelo terminal (`npm run equipe -- nova-senha <usuário>`), para quem perdeu a
   * dele. As sessões abertas do usuário acabam.
   */
  async novaSenha(login: string, senha: string): Promise<AppUser> {
    const u = this.db
      .prepare('SELECT * FROM usuarios WHERE login = ? AND ativo = 1')
      .get(login.trim()) as LinhaUsuario | undefined;
    if (!u)
      throw new NotFoundException(`não há usuário ativo "${login.trim()}"`);
    const hash = await gerarHashDeSenha(senha);
    const agora = this.agora();
    this.db.transaction(() => {
      this.db
        .prepare('UPDATE usuarios SET senha = ? WHERE id = ?')
        .run(hash, u.id);
      this.db
        .prepare(
          'UPDATE sessoes SET encerrada_em = ? WHERE usuario_id = ? AND encerrada_em IS NULL',
        )
        .run(agora, u.id);
    })();
    this.registrar(null, 'Trocou a senha pelo terminal', 'terminal', u.nome);
    return publico(u);
  }

  async entrar(login: string, senha: string): Promise<LoginResponse> {
    const chave = login.trim().toLowerCase();
    const f = this.falhas.get(chave);
    const agora = this.relogio.now().getTime();
    const u = this.db
      .prepare('SELECT * FROM usuarios WHERE login = ? AND ativo = 1')
      .get(login.trim()) as LinhaUsuario | undefined;
    // no registro, o login digitado só aparece se for de um usuário (quem erra o campo e
    // digita a senha no lugar do usuário não deixa a senha no registro)
    const quemTentou = u ? `usuário "${u.login}"` : 'usuário que não existe';
    if (f && f.n >= TENTATIVAS && agora - f.desde < TRAVA_MINUTOS * 60_000) {
      this.registrar(
        null,
        'Login travado',
        '/auth/login',
        `${quemTentou}: ${f.n} senhas erradas; trava de ${TRAVA_MINUTOS} min`,
      );
      throw new HttpException(
        `Muitas senhas erradas para este usuário. Tente de novo em ${TRAVA_MINUTOS} minutos.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    // sem usuário, confere contra um hash falso: a resposta leva o mesmo tempo
    const ok = await conferirSenha(senha, u?.senha ?? HASH_FALSO);
    if (!u || !ok) {
      const novo =
        f && agora - f.desde < TRAVA_MINUTOS * 60_000
          ? { n: f.n + 1, desde: f.desde }
          : { n: 1, desde: agora };
      this.falhas.set(chave, novo);
      this.registrar(
        null,
        'Login recusado',
        '/auth/login',
        `${quemTentou}: ${u ? 'senha errada' : 'login não confere'} (${novo.n}ª tentativa seguida)`,
      );
      throw new UnauthorizedException('Usuário ou senha não conferem.');
    }
    this.falhas.delete(chave);
    this.registrar(publico(u), 'Entrou', '/auth/login', null);
    return this.abrirSessao(u);
  }

  /** Troca a própria senha (pede a atual). As outras sessões do usuário acabam; esta continua. */
  async trocarSenha(
    quem: AppUser,
    atual: string,
    nova: string,
    tokenAtual: string | null,
  ): Promise<void> {
    const u = this.db
      .prepare('SELECT * FROM usuarios WHERE id = ? AND ativo = 1')
      .get(quem.id) as LinhaUsuario | undefined;
    if (!u) throw new UnauthorizedException('Entre de novo.');
    if (!(await conferirSenha(atual, u.senha))) {
      this.registrar(
        quem,
        'Troca de senha recusada',
        '/auth/password',
        'senha atual errada',
      );
      throw new BadRequestException('A senha atual não confere.');
    }
    if (atual === nova)
      throw new BadRequestException(
        'A senha nova precisa ser diferente da atual.',
      );
    const hash = await gerarHashDeSenha(nova);
    const agora = this.agora();
    this.db.transaction(() => {
      this.db
        .prepare('UPDATE usuarios SET senha = ? WHERE id = ?')
        .run(hash, u.id);
      this.db
        .prepare(
          'UPDATE sessoes SET encerrada_em = ? WHERE usuario_id = ? AND encerrada_em IS NULL AND token_hash <> ?',
        )
        .run(agora, u.id, tokenAtual ? hashDoToken(tokenAtual) : '');
    })();
    this.registrar(
      quem,
      'Trocou a própria senha',
      '/auth/password',
      'as outras sessões dele foram encerradas',
    );
  }

  sair(token: string): void {
    this.db
      .prepare(
        'UPDATE sessoes SET encerrada_em = ? WHERE token_hash = ? AND encerrada_em IS NULL',
      )
      .run(this.agora(), hashDoToken(token));
  }

  listar(): AppUser[] {
    return (
      this.db
        .prepare('SELECT * FROM usuarios ORDER BY ativo DESC, papel DESC, nome')
        .all() as LinhaUsuario[]
    ).map(publico);
  }

  async criar(dados: CreateUserRequest): Promise<AppUser> {
    return publico(this.inserir(dados, await gerarHashDeSenha(dados.senha)));
  }

  /** Desativa (não apaga): não entra mais e as sessões abertas dele acabam. */
  desativar(id: number, quem: AppUser | null): AppUser {
    const u = this.db.prepare('SELECT * FROM usuarios WHERE id = ?').get(id) as
      LinhaUsuario | undefined;
    if (!u) throw new NotFoundException(`usuário ${id} não encontrado`);
    if (quem?.id === id)
      throw new BadRequestException(
        'Você não pode desativar o seu próprio usuário.',
      );
    const agora = this.agora();
    this.db.transaction(() => {
      this.db.prepare('UPDATE usuarios SET ativo = 0 WHERE id = ?').run(id);
      this.db
        .prepare(
          'UPDATE sessoes SET encerrada_em = ? WHERE usuario_id = ? AND encerrada_em IS NULL',
        )
        .run(agora, id);
    })();
    return { ...publico(u), ativo: false };
  }

  registrar(
    quem: AppUser | null,
    acao: string,
    caminho: string,
    detalhe: string | null,
  ): void {
    this.db
      .prepare(
        'INSERT INTO atividade (quando, usuario_id, usuario, acao, caminho, detalhe) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .run(
        this.agora(),
        quem?.id ?? null,
        quem?.nome ?? null,
        acao,
        caminho,
        detalhe,
      );
  }

  atividade(limite = 200): ActivityEntry[] {
    return this.db
      .prepare(
        'SELECT id, quando, usuario, acao, detalhe FROM atividade ORDER BY id DESC LIMIT ?',
      )
      .all(Math.min(Math.max(limite, 1), 1000)) as ActivityEntry[];
  }
}
