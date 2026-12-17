/**
 * Regras de arquitetura, conferidas no código (sem rodar a API):
 * - cada tabela tem um dono, escrito em banco/estrutura.sql; só o dono grava nela, e só o dono
 *   e quem aparece em "lê:" a leem direto. Os outros pedem ao dono.
 * - os módulos ficam em camadas e cada um só depende das de baixo (sem dependência circular);
 * - common/ e database/ ficam na base: não dependem de nenhum módulo.
 * Os testes (*.spec.ts) ficam de fora: eles montam o banco à mão.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';

const SRC = import.meta.dirname;
const ESTRUTURA = readFileSync(join(SRC, '../banco/estrutura.sql'), 'utf8');

interface Dono {
  donos: string[];
  /** Módulo que grava só uma coluna (ex.: properties grava imoveis.estagio). */
  colunas: Map<string, string>;
  leitores: string[];
}

/** Lista "tabela  dono[, módulo:coluna]  [lê: a, b]" do topo do estrutura.sql. */
function lerDonos(): Map<string, Dono> {
  const donos = new Map<string, Dono>();
  const linhas = ESTRUTURA.split('\n');
  const inicio = linhas.findIndex((l) => /^--\s+tabela\s+dono\b/.test(l));
  for (const linha of linhas.slice(inicio + 1)) {
    const m = /^--\s+(\w+)\s+(.+?)\s*$/.exec(linha);
    if (!m) break;
    const [quem, le = ''] = m[2].split(/\s+lê:\s*/);
    const d: Dono = { donos: [], colunas: new Map(), leitores: [] };
    for (const parte of quem.split(/,\s*/)) {
      if (parte === '-') continue;
      const [modulo, coluna] = parte.split(':');
      if (coluna) d.colunas.set(modulo, coluna);
      else d.donos.push(modulo);
    }
    d.leitores = le ? le.split(/,\s*/) : [];
    donos.set(m[1], d);
  }
  return donos;
}

const TABELAS = [
  ...ESTRUTURA.matchAll(/^CREATE TABLE IF NOT EXISTS (\w+)/gm),
].map((m) => m[1]);
const DONOS = lerDonos();

interface Arquivo {
  caminho: string;
  modulo: string;
  texto: string;
}

function arquivosDoCodigo(): Arquivo[] {
  const lista: Arquivo[] = [];
  const andar = (pasta: string) => {
    for (const e of readdirSync(pasta, { withFileTypes: true })) {
      const p = join(pasta, e.name);
      if (e.isDirectory()) andar(p);
      else if (e.name.endsWith('.ts') && !e.name.endsWith('.spec.ts')) {
        const rel = relative(SRC, p);
        if (rel.includes(sep))
          lista.push({
            caminho: rel,
            modulo: rel.split(sep)[0],
            texto: readFileSync(p, 'utf8'),
          });
      }
    }
  };
  andar(SRC);
  return lista;
}

const ARQUIVOS = arquivosDoCodigo();
/**
 * Código que roda na API. `testing/` é apoio dos testes (só os *.spec.ts o usam) e monta dados de
 * exemplo direto no banco de teste: fica de fora das regras de dono, mas não das camadas.
 */
const DA_API = ARQUIVOS.filter((a) => a.modulo !== 'testing');

/** Tabelas gravadas e lidas por um trecho de código, com o comando de cada gravação. */
function usoDasTabelas(texto: string) {
  const gravadas: { tabela: string; comando: string }[] = [];
  const lidas = new Set<string>();
  const nomes = TABELAS.join('|');
  const gravacao = new RegExp(
    String.raw`(?:INSERT(?:\s+OR\s+\w+)?\s+INTO|REPLACE\s+INTO|DELETE\s+FROM)\s+(${nomes})\b|UPDATE\s+(${nomes})\s+SET\s+([\s\S]*?)(?:\bWHERE\b|\`|'|$)`,
    'gi',
  );
  for (const m of texto.matchAll(gravacao))
    gravadas.push({ tabela: (m[1] ?? m[2]).toLowerCase(), comando: m[0] });
  const leitura = new RegExp(
    String.raw`(?<!DELETE\s{1,9})\b(?:FROM|JOIN)\s+(${nomes})\b`,
    'gi',
  );
  for (const m of texto.matchAll(leitura)) lidas.add(m[1].toLowerCase());
  return { gravadas, lidas };
}

/** Colunas de um UPDATE ... SET a=?, b=? */
function colunasDoUpdate(comando: string): string[] {
  const set = /\bSET\s+([\s\S]*)$/i.exec(comando)?.[1] ?? '';
  return [...set.matchAll(/(\w+)\s*=/g)].map((m) => m[1]);
}

describe('dono de cada tabela (banco/estrutura.sql)', () => {
  it('toda tabela tem um dono escrito, e toda linha da lista é uma tabela', () => {
    expect([...DONOS.keys()].sort()).toEqual([...TABELAS].sort());
  });

  it('só o dono grava na tabela', () => {
    const erros: string[] = [];
    for (const a of DA_API) {
      for (const g of usoDasTabelas(a.texto).gravadas) {
        const d = DONOS.get(g.tabela)!;
        if (d.donos.includes(a.modulo)) continue;
        const coluna = d.colunas.get(a.modulo);
        const colunas = colunasDoUpdate(g.comando);
        if (
          coluna &&
          /^UPDATE/i.test(g.comando) &&
          colunas.length &&
          colunas.every((c) => c === coluna)
        )
          continue;
        erros.push(
          `${a.caminho} grava em ${g.tabela}, que é de ${d.donos.join(', ') || 'ninguém ainda'}`,
        );
      }
    }
    expect(erros).toEqual([]);
  });

  it('só o dono e quem está em "lê:" leem a tabela direto; os outros pedem ao dono', () => {
    const erros: string[] = [];
    for (const a of DA_API) {
      for (const tabela of usoDasTabelas(a.texto).lidas) {
        const d = DONOS.get(tabela)!;
        const pode = [...d.donos, ...d.colunas.keys(), ...d.leitores];
        if (!pode.includes(a.modulo))
          erros.push(
            `${a.caminho} lê ${tabela} direto; peça a ${[...d.donos, ...d.leitores].join(' ou ') || 'quem for o dono'}`,
          );
      }
    }
    expect(erros).toEqual([]);
  });
});

/**
 * Camadas, de baixo para cima. Um módulo só depende de módulos de camadas abaixo da sua:
 * assim não existe dependência circular, e quem está embaixo não sabe quem o usa.
 */
const CAMADAS = [
  ['database', 'common'],
  ['auth', 'ingestion'],
  ['properties'],
  ['simulations'],
  ['clients', 'dashboard', 'health'],
  ['testing'], // apoio aos testes: só os *.spec.ts usam
];
const camada = (m: string) => CAMADAS.findIndex((c) => c.includes(m));

/** Módulo → módulos de que ele depende, com o arquivo de cada dependência. */
function dependencias(): { de: string; para: string; arquivo: string }[] {
  const deps: { de: string; para: string; arquivo: string }[] = [];
  for (const a of ARQUIVOS) {
    for (const m of a.texto.matchAll(
      /(?:\bfrom|\bimport)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g,
    )) {
      const alvo = relative(SRC, resolve(SRC, dirname(a.caminho), m[1]));
      const modulo = alvo.split(sep)[0];
      if (alvo.includes(sep) && modulo !== a.modulo && !modulo.startsWith('..'))
        deps.push({ de: a.modulo, para: modulo, arquivo: a.caminho });
    }
  }
  return deps;
}

describe('dependências entre módulos', () => {
  const deps = dependencias();

  it('todo módulo está numa camada', () => {
    const modulos = new Set(ARQUIVOS.map((a) => a.modulo));
    expect([...modulos].filter((m) => camada(m) < 0)).toEqual([]);
  });

  it('cada módulo só depende de camadas abaixo (sem dependência circular)', () => {
    const erros = deps
      .filter((d) => camada(d.para) >= camada(d.de))
      .map(
        (d) => `${d.arquivo} usa ${d.para}/, que não está abaixo de ${d.de}/`,
      );
    expect([...new Set(erros)]).toEqual([]);
  });
});
