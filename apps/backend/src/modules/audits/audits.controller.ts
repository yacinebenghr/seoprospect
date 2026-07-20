import { Body, Controller, Delete, Get, Param, Post, Query, UseGuards, HttpCode, HttpStatus } from '@nestjs/common';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { CurrentUser, JwtUser } from '@/common/decorators/current-user.decorator';
import { AuditsService } from './audits.service';
import { RunAuditDto } from './dto/audit.dto';

@Controller('audits')
export class AuditsController {
  constructor(private readonly auditsService: AuditsService) {}

  @Post('run')
  @UseGuards(JwtAuthGuard)
  runAudit(@CurrentUser() user: JwtUser, @Body() dto: RunAuditDto) {
    return this.auditsService.runAudit(user.userId, dto.leadId);
  }

  @Get()
  @UseGuards(JwtAuthGuard)
  getAuditsForLead(@CurrentUser() user: JwtUser, @Query('leadId') leadId: string) {
    return this.auditsService.getAuditsForLead(user.userId, leadId);
  }

  /** Public endpoint — no auth required — for shareable report links */
  @Get('public/:token')
  getPublicAudit(@Param('token') token: string) {
    return this.auditsService.getPublicAuditByToken(token);
  }

  @Post(':id/share')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  generateShareToken(@CurrentUser() user: JwtUser, @Param('id') id: string) {
    return this.auditsService.generateShareToken(user.userId, id);
  }

  /** Révoque le lien de partage — le rapport public devient inaccessible. */
  @Delete(':id/share')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  revokeShareToken(@CurrentUser() user: JwtUser, @Param('id') id: string) {
    return this.auditsService.revokeShareToken(user.userId, id);
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard)
  getAudit(@CurrentUser() user: JwtUser, @Param('id') id: string) {
    return this.auditsService.getAuditById(user.userId, id);
  }
}
