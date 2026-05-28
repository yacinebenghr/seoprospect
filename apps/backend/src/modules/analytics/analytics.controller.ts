import { Controller, Get, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { CurrentUser, JwtUser } from '@/common/decorators/current-user.decorator';
import { AnalyticsService } from './analytics.service';

@Controller('analytics')
@UseGuards(JwtAuthGuard)
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('dashboard')
  getDashboard(@CurrentUser() user: JwtUser) {
    return this.analyticsService.getDashboardMetrics(user.userId);
  }

  @Get('funnel')
  getFunnel(@CurrentUser() user: JwtUser) {
    return this.analyticsService.getPipelineFunnel(user.userId);
  }
}
