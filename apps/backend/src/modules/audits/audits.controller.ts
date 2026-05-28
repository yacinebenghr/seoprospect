import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { CurrentUser, JwtUser } from '@/common/decorators/current-user.decorator';
import { AuditsService } from './audits.service';
import { RunAuditDto } from './dto/audit.dto';

@Controller('audits')
@UseGuards(JwtAuthGuard)
export class AuditsController {
  constructor(private readonly auditsService: AuditsService) {}

  @Post('run')
  runAudit(@CurrentUser() user: JwtUser, @Body() dto: RunAuditDto) {
    return this.auditsService.runAudit(user.userId, dto.leadId);
  }

  @Get()
  getAuditsForLead(@CurrentUser() user: JwtUser, @Query('leadId') leadId: string) {
    return this.auditsService.getAuditsForLead(user.userId, leadId);
  }

  @Get(':id')
  getAudit(@CurrentUser() user: JwtUser, @Param('id') id: string) {
    return this.auditsService.getAuditById(user.userId, id);
  }
}
