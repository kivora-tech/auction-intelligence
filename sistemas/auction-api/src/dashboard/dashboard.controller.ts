import { Controller, Get } from '@nestjs/common';
import type { GetDashboardResponse } from '@auction/shared';
import { DashboardService } from './dashboard.service.js';

@Controller('dashboard')
export class DashboardController {
  constructor(private readonly painel: DashboardService) {}

  @Get()
  get(): GetDashboardResponse {
    return this.painel.painel();
  }
}
