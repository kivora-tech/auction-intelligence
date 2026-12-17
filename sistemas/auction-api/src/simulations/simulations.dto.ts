import { IsObject } from 'class-validator';
import type {
  PreviewSimulationRequest,
  SimulationAssumptions,
} from '@auction/shared';

/** As premissas são conferidas uma a uma pelo domínio (simulator.validar). */
export class SimulationDto implements PreviewSimulationRequest {
  @IsObject({ message: 'premissas: envie um objeto' })
  premissas: SimulationAssumptions;
}
