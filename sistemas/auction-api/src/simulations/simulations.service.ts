/**
 * Simulador de compra e venda: o cálculo fica no domínio (simulator.ts); aqui só ler e gravar.
 */
import { Inject, Injectable } from '@nestjs/common';
import type Database from 'better-sqlite3';
import type {
  GetPropertySimulationResponse,
  GetSimulationDefinitionsResponse,
  SavePropertySimulationResponse,
  SimulationAssumptions,
  SimulationResult,
} from '@auction/shared';
import { DatabaseService } from '../database/database.service.js';
import { CLOCK, isoLocal, type Clock } from '../common/clock.js';
import { PropertiesService } from '../properties/properties.service.js';
import { PropertyQueries } from '../properties/property-queries.js';
import {
  descricaoOpcoes,
  descricaoPremissas,
  padraoPara,
  simular,
} from './domain/simulator.js';

@Injectable()
export class SimulationsService {
  private readonly db: Database.Database;

  constructor(
    database: DatabaseService,
    private readonly imoveis: PropertiesService,
    private readonly consultas: PropertyQueries,
    @Inject(CLOCK) private readonly relogio: Clock,
  ) {
    this.db = database.db;
  }

  definicoes(): GetSimulationDefinitionsResponse {
    return { premissas: descricaoPremissas(), opcoes: descricaoOpcoes() };
  }

  calcular(premissas: SimulationAssumptions): SimulationResult {
    return simular(premissas);
  }

  doImovel(id: number): GetPropertySimulationResponse {
    const im = this.imoveis.item(id);
    const padrao = padraoPara({
      ...im,
      leilao: this.consultas.comissaoDoLeilao(id),
    });
    const r = this.db
      .prepare(
        'SELECT premissas, quando FROM simulacoes WHERE imovel_id=? ORDER BY id DESC LIMIT 1',
      )
      .get(id) as { premissas: string; quando: string } | undefined;
    const salva = r
      ? {
          premissas: JSON.parse(r.premissas) as SimulationAssumptions,
          quando: r.quando,
        }
      : null;
    let resultado: SimulationResult | null = null;
    try {
      resultado = simular(salva?.premissas ?? padrao);
    } catch {
      resultado = null; // sem lance (imóvel sem preço): a tela pede o valor
    }
    return { padrao, salva, resultado };
  }

  salvar(
    id: number,
    premissas: SimulationAssumptions,
  ): SavePropertySimulationResponse {
    this.imoveis.item(id);
    const resultado = simular(premissas);
    const quando = isoLocal(this.relogio.now());
    this.db
      .prepare(
        'INSERT INTO simulacoes (imovel_id, premissas, resultado, quando) VALUES (?,?,?,?)',
      )
      .run(
        id,
        JSON.stringify(resultado.premissas),
        JSON.stringify(resultado),
        quando,
      );
    return { resultado, quando };
  }
}
