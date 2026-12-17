/**
 * Caso de uso: coletar um recorte de uma fonte e atualizar a base. Igual para toda fonte.
 */
import { classificar } from '../domain/classify.js';
import { SourceError } from '../domain/errors.js';
import type { Clock } from '../../common/clock.js';
import { isoLocal } from '../../common/clock.js';
import type {
  CollectionWriteResult,
  IngestionRepository,
  UniqueCount,
} from './ports/ingestion-repository.port.js';
import type {
  CollectOptions,
  PropertySource,
} from './ports/property-source.port.js';
import type {
  RefreshIdentityUseCase,
  RefreshPaymentUseCase,
} from './refresh-derived.use-case.js';

export interface CollectScopeResult extends CollectionWriteResult {
  recorte: string;
  completa: boolean;
  lista_avisos: string[];
  editais_ligados: number;
  pagamento_atualizados: number;
  unicos: UniqueCount;
}

export class CollectScopeUseCase {
  constructor(
    private readonly repo: IngestionRepository,
    private readonly pagamento: RefreshPaymentUseCase,
    private readonly identidade: RefreshIdentityUseCase,
    private readonly relogio: Clock,
  ) {}

  /** Confere se o recorte existe na fonte (antes de abrir uma execução). */
  static validarRecorte(fonte: PropertySource, recorte: string): string {
    const r = (recorte ?? '').trim();
    const validos = fonte.recortes();
    if (validos.length && !validos.includes(r)) {
      throw new SourceError(
        `recorte '${r}' não existe na fonte ${fonte.nome}: use ${validos.join(', ')}`,
      );
    }
    if (!validos.length && r)
      throw new SourceError(`a fonte ${fonte.nome} não se divide em recortes`);
    return r;
  }

  async executar(
    fonte: PropertySource,
    recorte: string,
    opcoes: CollectOptions = {},
  ): Promise<CollectScopeResult> {
    const r = CollectScopeUseCase.validarRecorte(fonte, recorte);
    const c = await fonte.coletar(r, opcoes);
    const outros = [...new Set(c.imoveis.map((im) => im.fonte))].filter(
      (f) => f !== fonte.nome,
    );
    if (outros.length) {
      // proteção do contrato: uma fonte não grava imóveis em nome de outra
      throw new SourceError(
        `a fonte ${fonte.nome} devolveu imóveis marcados como ${outros.sort().join(', ')}`,
      );
    }
    const avisos = [...c.avisos, ...classificar(c.imoveis)];
    const completa = c.completa && !opcoes.limite;
    const agora = isoLocal(this.relogio.now());
    const gravado = this.repo.gravarColeta(
      fonte.nome,
      c.recorte,
      c.origem,
      c.imoveis,
      avisos.length,
      {
        agora,
        marcarSaidos: completa,
      },
    );
    // imóvel da Caixa leiloado por quem coletamos: o edital vem de lá
    const editais = this.repo.ligarEditaisDeLeiloeiros();
    // condições de pagamento do anúncio: regra fixa, sem rede
    const pagamento = this.pagamento.atualizarVarios(
      this.repo.idsDaFonte(fonte.nome),
      agora,
    );
    // mesmo imóvel em outro portal
    const unicos = this.identidade.atualizar(agora);
    return {
      ...gravado,
      recorte: c.recorte,
      completa,
      lista_avisos: avisos,
      editais_ligados: editais,
      pagamento_atualizados: pagamento,
      unicos,
    };
  }
}
