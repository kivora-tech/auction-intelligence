/**
 * Caso de uso: ler uma oferta pelo link, na fonte que reconhece o endereço, e gravar como anúncio.
 */
import { classificar } from '../domain/classify.js';
import { InvalidInputError, SourceError } from '../domain/errors.js';
import type { Clock } from '../../common/clock.js';
import { isoLocal } from '../../common/clock.js';
import type { IngestionRepository } from './ports/ingestion-repository.port.js';
import {
  isLinkImporter,
  type PropertySource,
} from './ports/property-source.port.js';
import type {
  RefreshIdentityUseCase,
  RefreshPaymentUseCase,
} from './refresh-derived.use-case.js';

export interface ImportLinkResult {
  id: number;
  fonte: string;
  id_fonte: string;
  avisos: string[];
}

export class ImportLinkUseCase {
  constructor(
    private readonly fontes: PropertySource[],
    private readonly repo: IngestionRepository,
    private readonly pagamento: RefreshPaymentUseCase,
    private readonly identidade: RefreshIdentityUseCase,
    private readonly relogio: Clock,
  ) {}

  async executar(url: unknown): Promise<ImportLinkResult> {
    if (
      typeof url !== 'string' ||
      !url.trim().startsWith('https://') ||
      url.length > 1000
    ) {
      throw new InvalidInputError(
        'envie o link completo da oferta, começando com https://',
      );
    }
    const endereco = url.trim();
    const capazes = this.fontes.filter(isLinkImporter);
    const fonte = capazes.find((f) => f.aceitaUrl(endereco));
    if (!fonte) {
      const nomes =
        capazes
          .map((f) => f.rotulo)
          .sort()
          .join(', ') || 'nenhum';
      throw new InvalidInputError(
        `este site ainda não é suportado. Hoje: ${nomes}.`,
      );
    }
    const im = await fonte.importarUrl(endereco);
    if (im.fonte !== fonte.nome) {
      throw new SourceError(
        `a fonte ${fonte.nome} devolveu um imóvel marcado como ${im.fonte}`,
      );
    }
    const avisos = classificar([im]);
    const agora = isoLocal(this.relogio.now());
    const id = this.repo.gravarAvulso(im, endereco, agora);
    this.pagamento.atualizar(id, agora);
    this.identidade.atualizar(agora);
    return { id, fonte: fonte.nome, id_fonte: im.id_fonte, avisos };
  }
}
