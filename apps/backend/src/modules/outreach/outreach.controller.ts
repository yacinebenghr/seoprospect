import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { CurrentUser, JwtUser } from '@/common/decorators/current-user.decorator';
import { OutreachService } from './outreach.service';
import { SendEmailDto } from './dto/outreach.dto';

@Controller('outreach')
@UseGuards(JwtAuthGuard)
export class OutreachController {
  constructor(private readonly outreachService: OutreachService) {}

  @Post('send')
  send(@CurrentUser() user: JwtUser, @Body() dto: SendEmailDto) {
    return this.outreachService.sendEmail(user.userId, dto.leadId, dto.messageId);
  }

  @Get()
  getByLead(@CurrentUser() user: JwtUser, @Query('leadId') leadId: string) {
    return this.outreachService.getEmailsForLead(user.userId, leadId);
  }
}
