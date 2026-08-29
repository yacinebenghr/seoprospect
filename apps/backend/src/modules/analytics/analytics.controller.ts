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

  @Get('usage')
  getDailyUsage(@CurrentUser() user: JwtUser) {
    return this.analyticsService.getDailyUsage(user.userId);
  }

  @Get('trends')
  getTrends(@CurrentUser() user: JwtUser) {
    return this.analyticsService.getWeeklyTrends(user.userId);
  }

  @Get('niches')
  getNiches(@CurrentUser() user: JwtUser) {
    return this.analyticsService.getNicheBreakdown(user.userId);
  }

  @Get('conversion')
  getConversion(@CurrentUser() user: JwtUser) {
    return this.analyticsService.getConversionRates(user.userId);
  }

  @Get('stale-breakdown')
  getStaleBreakdown(@CurrentUser() user: JwtUser) {
    return this.analyticsService.getStaleLeadsBreakdown(user.userId);
  }
}
