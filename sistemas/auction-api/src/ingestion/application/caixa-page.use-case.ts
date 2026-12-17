/**
 * Caso de uso: página do imóvel na Caixa, lida sob demanda pela tela — um imóvel por clique,
 * no máximo uma vez por dia por imóvel e um limite por dia no total (nunca em massa). Usa o mesmo
 * acesso educado à web das coletas (robots.txt, intervalo entre pedidos, nome genérico do projeto).
 *
 * Cada leitura é uma linha nova em `leituras_caixa` (nada é apagado). As formas de pagamento
 * também vão para `paginas_caixa`, a cópia de onde o sistema tira financiamento e FGTS (como no
 * Python), e as condições de pagamento do imóvel são refeitas na hora.
 *
 * Erros (a rota HTTP traduz): ImovelNaoEncontrado; LeituraRecusada (outra fonte, lida há menos
 * de 24 h, limite do dia, sem número); LeituraEmAndamento (outra página sendo lida agora).
 */
import type { CaixaPageReading, GetCaixaPageResponse } from '@auction/shared';
import { isoLocal, type Clock } from '../../common/clock.js';
import { impedimentoDeLeitura } from '../domain/caixa-page.js';
import { SourceError } from '../domain/errors.js';
import type {
  CaixaPageContent,
  CaixaPageReader,
  CaixaPageRepository,
} from './ports/caixa-page.port.js';
import type { RefreshPaymentUseCase } from './refresh-derived.use-case.js';

export class ImovelNaoEncontrado extends Error {}
export class LeituraRecusada extends Error {}
export class LeituraEmAndamento extends Error {}

export class CaixaPageUseCase {
  /** Uma leitura por vez (o botão não vira varredura). */
  private lendo = false;

  constructor(
    private readonly repo: CaixaPageRepository,
    private readonly leitor: CaixaPageReader,
    private readonly pagamento: RefreshPaymentUseCase,
    private readonly relogio: Clock,
  ) {}

  private imovel(id: number): { fonte: string; id_fonte: string } {
    const im = this.repo.imovel(id);
    if (!im) throw new ImovelNaoEncontrado(`imóvel ${id} não encontrado`);
    return im;
  }

  /** Última leitura que trouxe dados (a que vale para datas, despesas e pagamento). */
  ultimaBoa(id: number): CaixaPageReading | null {
    return this.repo.ultimaBoa(id);
  }

  /** Última leitura (com ou sem erro), para avisar quando a mais recente falhou. */
  ultimaLeitura(id: number): CaixaPageReading | null {
    return this.repo.ultima(id);
  }

  private impedimento(
    fonte: string,
    ultima: CaixaPageReading | null,
  ): string | null {
    const agora = this.relogio.now();
    return impedimentoDeLeitura(
      fonte,
      ultima,
      agora,
      fonte === 'caixa'
        ? this.repo.lidasNoDia(isoLocal(agora).slice(0, 10))
        : 0,
    );
  }

  estado(id: number): GetCaixaPageResponse {
    const im = this.imovel(id);
    const leitura = this.repo.ultima(id);
    const motivo = this.impedimento(im.fonte, leitura);
    return { leitura, pode_ler: motivo === null, motivo };
  }

  async ler(
    id: number,
    usuario: string | null = null,
  ): Promise<GetCaixaPageResponse> {
    const im = this.imovel(id);
    const motivo = this.impedimento(im.fonte, this.repo.ultima(id));
    if (motivo) throw new LeituraRecusada(motivo);
    const url = this.leitor.url(im.id_fonte);
    if (!url) throw new LeituraRecusada('imóvel sem número na Caixa');
    if (this.lendo)
      throw new LeituraEmAndamento(
        'Outra página está sendo lida agora. Tente de novo em alguns segundos.',
      );
    this.lendo = true;
    const quando = isoLocal(this.relogio.now());
    try {
      let lida: CaixaPageContent | null = null;
      let erro: string | null = null;
      try {
        lida = await this.leitor.ler(url);
      } catch (e) {
        if (!(e instanceof SourceError)) throw e;
        erro = e.message;
      }
      this.repo.gravar({ imovelId: id, url, quando, lida, erro, usuario });
      if (lida) this.pagamento.atualizar(id, quando);
    } finally {
      this.lendo = false;
    }
    return this.estado(id);
  }
}
