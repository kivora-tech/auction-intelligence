/**
 * Senhas e tokens com o que já vem no Node (node:crypto), sem dependência nova.
 *
 * Senha: scrypt com sal aleatório por usuário, guardada como "scrypt$N$r$p$sal$hash".
 * Token de sessão: 32 bytes aleatórios; no banco fica só o SHA-256 dele.
 */
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

const N = 16_384;
const R = 8;
const P = 1;
const TAMANHO = 64;

function derivar(
  senha: string,
  sal: Buffer,
  n: number,
  r: number,
  p: number,
): Promise<Buffer> {
  return new Promise((ok, falha) =>
    scrypt(
      senha.normalize('NFC'),
      sal,
      TAMANHO,
      { N: n, r, p, maxmem: 64 * 1024 * 1024 },
      (erro, chave) => (erro ? falha(erro) : ok(chave)),
    ),
  );
}

export async function gerarHashDeSenha(senha: string): Promise<string> {
  const sal = randomBytes(16);
  const chave = await derivar(senha, sal, N, R, P);
  return `scrypt$${N}$${R}$${P}$${sal.toString('base64')}$${chave.toString('base64')}`;
}

/** true = a senha confere com o hash guardado (comparação em tempo constante). */
export async function conferirSenha(
  senha: string,
  guardado: string,
): Promise<boolean> {
  const partes = guardado.split('$');
  if (partes.length !== 6 || partes[0] !== 'scrypt') return false;
  const [n, r, p] = partes.slice(1, 4).map(Number);
  const sal = Buffer.from(partes[4], 'base64');
  const esperado = Buffer.from(partes[5], 'base64');
  if (!n || !r || !p || esperado.length !== TAMANHO) return false;
  const chave = await derivar(senha, sal, n, r, p);
  return timingSafeEqual(chave, esperado);
}

/** Hash de mentira, para gastar o mesmo tempo quando o usuário não existe. */
export const HASH_FALSO = `scrypt$${N}$${R}$${P}$${Buffer.alloc(16).toString('base64')}$${Buffer.alloc(TAMANHO).toString('base64')}`;

export const novoToken = (): string => randomBytes(32).toString('base64url');

export const hashDoToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');
