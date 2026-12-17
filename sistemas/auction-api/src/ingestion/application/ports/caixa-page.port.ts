/**
 * Portas da página do imóvel na Caixa, lida sob demanda (um imóvel por clique):
 * - CaixaPageReader: baixa e interpreta a página (adapters/sources/caixa-page.reader.ts);
 * - CaixaPageRepository: guarda cada leitura e a cópia das formas de pagamento
 *   (adapters/persistence/sqlite-caixa-page.repository.ts).
 */
import type { CaixaPageReading } from '@auction/shared';

/** O que a página diz (sem os dados da leitura: quando, quem, erro). */
export interface CaixaPageContent {
  situacao_site: string;
  ocupacao: 'ocupado' | 'desocupado' | 'nao_informado';
  ocupacao_trecho: string | null;
  datas: { rotulo: string; data: string }[];
  valor_avaliacao: number | null;
  valores: { rotulo: string; valor: number }[];
  modalidade: string | null;
  edital: string | null;
  formas: string[];
  despesas: string[];
}

export interface CaixaPageReader {
  /** Endereço da página pelo número do imóvel na Caixa (null: sem número). */
  url(idFonte: string): string | null;
  /** Baixa (sem cópia local; robots.txt e intervalo valem) e interpreta. Falha: SourceError. */
  ler(url: string): Promise<CaixaPageContent>;
}

export interface NewCaixaPageReading {
  imovelId: number;
  url: string;
  quando: string;
  lida: CaixaPageContent | null;
  erro: string | null;
  usuario: string | null;
}

export interface CaixaPageRepository {
  imovel(id: number): { fonte: string; id_fonte: string } | null;
  /** Leitura mais recente, com ou sem erro. */
  ultima(id: number): CaixaPageReading | null;
  /** Leitura mais recente que trouxe dados. */
  ultimaBoa(id: number): CaixaPageReading | null;
  /** Leituras feitas no dia (AAAA-MM-DD), somando todos os imóveis. */
  lidasNoDia(dia: string): number;
  /**
   * Grava a leitura (linha nova, nada é apagado) e, se trouxe dados, a cópia das formas de
   * pagamento em `paginas_caixa`; leitura com erro não apaga a cópia boa anterior.
   */
  gravar(l: NewCaixaPageReading): void;
}

export const CAIXA_PAGE_READER = Symbol('CAIXA_PAGE_READER');
export const CAIXA_PAGE_REPOSITORY = Symbol('CAIXA_PAGE_REPOSITORY');
