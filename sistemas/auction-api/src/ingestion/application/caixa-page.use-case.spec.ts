// Página da Caixa lida sob demanda: página sintética (valores e textos de exemplo), sem rede.
import type { FetchOptions, WebFetcher } from './ports/web-fetcher.port.js';
import { SqliteCaixaPageRepository } from '../adapters/persistence/sqlite-caixa-page.repository.js';
import { SqliteIngestionRepository } from '../adapters/persistence/sqlite-ingestion.repository.js';
import { CaixaPageWebReader } from '../adapters/sources/caixa-page.reader.js';
import { interpretarDetalheCompleto } from '../adapters/sources/caixa.source.js';
import { RefreshPaymentUseCase } from './refresh-derived.use-case.js';
import { despesasDaPagina, LIMITE_POR_DIA } from '../domain/caixa-page.js';
import { SourceError } from '../domain/errors.js';
import { bancoDeTeste } from '../../testing/test-database.js';
import {
  CaixaPageUseCase,
  ImovelNaoEncontrado,
  LeituraRecusada,
} from './caixa-page.use-case.js';

const PAGINA = `<html><body><div class="content">
<h5>CIDADE EXEMPLO - JARDIM EXEMPLO <span id='disputa' style='color:#fff'>Imóvel em disputa</span></h5>
<p style='font-size:14pt'>Valor de avaliação: R$ 200.000,00<br />
<b>Valor mínimo de venda 1º Leilão: R$ 210.000,00</b><br />
<b>Valor mínimo de venda 2º Leilão: R$ 120.500,50</b></p>
<div><span>Tipo de imóvel: Apartamento</span><br>
<span>Leilão SFI</span><br>
<span>Edital: 0001/0001 - EXEMPLO</span><br>
<span>Data do 1º Leilão - 07/01/2030 - 10h00</span><br>
<span>Data do 2º Leilão - 11/01/2030 - 10h00</span></div>
<p><strong>Endereço:</strong><br>RUA EXEMPLO, N. 10, JARDIM EXEMPLO - CIDADE EXEMPLO</p>
<p><strong>Descrição:</strong><br>Imóvel ocupado. 2 quartos, sala, cozinha.</p>
<p>FORMAS DE PAGAMENTO ACEITAS:<br />Recursos próprios.<br />Permite financiamento - SBPE. Consulte condições.<br /><br />
REGRAS PARA PAGAMENTO DAS DESPESAS (caso existam):<br />Condomínio: Sob responsabilidade do comprador.<br /><br />
<span>Corretores credenciados</span></p>
</div></body></html>`;

class WebFalso implements WebFetcher {
  pedidos: { url: string; opcoes?: FetchOptions }[] = [];
  resposta: Buffer | Error = Buffer.from(PAGINA, 'utf8');
  async baixar(url: string, opcoes?: FetchOptions): Promise<Buffer> {
    this.pedidos.push({ url, opcoes });
    if (this.resposta instanceof Error) throw this.resposta;
    return this.resposta;
  }
}

function montar() {
  const banco = bancoDeTeste();
  const db = banco.db;
  for (const [id, fonte] of [
    [1, 'caixa'],
    [2, 'zuk'],
  ] as const)
    db.prepare(
      `INSERT INTO imoveis (id, fonte, id_fonte, uf, cidade, preco, situacao, estagio, primeira_vez, ultima_vez)
       VALUES (?, ?, '1234567890123', 'SP', 'CIDADE EXEMPLO', 120000, 'ativo', 'identificado',
               '2029-12-01T00:00:00', '2029-12-31T00:00:00')`,
    ).run(id, fonte);
  let agora = new Date(2030, 0, 2, 9, 0, 0);
  const web = new WebFalso();
  const svc = new CaixaPageUseCase(
    new SqliteCaixaPageRepository(banco),
    new CaixaPageWebReader(web),
    new RefreshPaymentUseCase(new SqliteIngestionRepository(banco)),
    { now: () => agora },
  );
  return { db, web, svc, mudarHora: (d: Date) => (agora = d) };
}

describe('página da Caixa sob demanda', () => {
  it('lê ocupação, datas, valores e formas de pagamento', () => {
    const p = interpretarDetalheCompleto(PAGINA);
    expect(p).toMatchObject({
      situacao_site: 'Imóvel em disputa',
      ocupacao: 'ocupado',
      ocupacao_trecho: 'Imóvel ocupado.',
      valor_avaliacao: 200_000,
      modalidade: 'Leilão SFI',
      edital: '0001/0001 - EXEMPLO',
      datas: [
        { rotulo: '1º Leilão', data: '2030-01-07T10:00' },
        { rotulo: '2º Leilão', data: '2030-01-11T10:00' },
      ],
      valores: [
        { rotulo: 'Valor mínimo de venda 1º Leilão', valor: 210_000 },
        { rotulo: 'Valor mínimo de venda 2º Leilão', valor: 120_500.5 },
      ],
    });
    expect(p.formas).toEqual([
      'Recursos próprios.',
      'Permite financiamento - SBPE. Consulte condições.',
    ]);
  });

  it('um imóvel por clique, respeitando robots.txt; no máximo 1x por dia por imóvel', async () => {
    const { db, web, svc, mudarHora } = montar();
    expect(svc.estado(1)).toMatchObject({ leitura: null, pode_ler: true });
    const r = await svc.ler(1);
    expect(web.pedidos).toHaveLength(1);
    expect(web.pedidos[0].url).toBe(
      'https://venda-imoveis.caixa.gov.br/sistema/detalhe-imovel.asp?hdnimovel=1234567890123',
    );
    // nada de pular o robots.txt nem usar cópia velha
    expect(web.pedidos[0].opcoes).toEqual({ usarCache: false });
    expect(r.leitura).toMatchObject({
      quando: '2030-01-02T09:00:00',
      ocupacao: 'ocupado',
      erro: null,
    });
    // a forma de pagamento da página vira condição do imóvel
    const fin = db
      .prepare(`SELECT financiamento FROM pagamento_imovel WHERE imovel_id = 1`)
      .get() as { financiamento: string } | undefined;
    expect(fin?.financiamento).toBe('permitido');
    // de novo no mesmo dia: recusa, sem pedir à rede
    expect(r.pode_ler).toBe(false);
    await expect(svc.ler(1)).rejects.toThrow('menos de 24 h');
    expect(web.pedidos).toHaveLength(1);
    // 24 h depois, pode
    mudarHora(new Date(2030, 0, 3, 9, 30, 0));
    expect(svc.estado(1).pode_ler).toBe(true);
  });

  it('erro fica registrado; outra fonte e o limite do dia recusam', async () => {
    const { db, web, svc } = montar();
    await expect(svc.ler(2)).rejects.toThrow('Só imóveis da Caixa');
    web.resposta = new SourceError(
      'o robots.txt de venda-imoveis.caixa.gov.br não permite acessar /sistema/detalhe-imovel.asp',
    );
    const r = await svc.ler(1);
    expect(r.leitura?.erro).toContain('robots.txt');
    expect(r.pode_ler).toBe(true); // erro não conta como leitura válida
    // a cópia usada para o pagamento não é apagada por uma leitura com erro
    expect(db.prepare('SELECT COUNT(*) AS n FROM paginas_caixa').get()).toEqual(
      { n: 0 },
    );
    const ins = db.prepare(
      `INSERT INTO leituras_caixa (imovel_id, url, quando, erro) VALUES (1, 'x', '2030-01-02T08:00:00', 'teste')`,
    );
    for (let i = 0; i < LIMITE_POR_DIA; i++) ins.run();
    expect(svc.estado(1)).toMatchObject({
      pode_ler: false,
      motivo: expect.stringContaining('nunca em massa'),
    });
  });

  it('imóvel que não existe e erros de leitura têm classe própria (a rota traduz para HTTP)', async () => {
    const { svc } = montar();
    expect(() => svc.estado(99)).toThrow(ImovelNaoEncontrado);
    await expect(svc.ler(2)).rejects.toBeInstanceOf(LeituraRecusada);
  });

  it('teto de cada despesa pela porcentagem da avaliação', () => {
    expect(
      despesasDaPagina(
        [
          'Condomínio: Sob responsabilidade do comprador, até o limite de 10% em relação ao valor de avaliação do imóvel.',
          'IPTU: por conta do comprador.',
        ],
        200_000,
      ),
    ).toEqual([
      {
        rotulo: 'Condomínio',
        texto:
          'Condomínio: Sob responsabilidade do comprador, até o limite de 10% em relação ao valor de avaliação do imóvel.',
        teto: 20_000,
      },
      { rotulo: 'IPTU', texto: 'IPTU: por conta do comprador.', teto: null },
    ]);
  });
});
