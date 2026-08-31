import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { CurrentUser, JwtUser } from '@/common/decorators/current-user.decorator';
import { FollowupsService } from './followups.service';
import { FilterFollowUpsDto, RescheduleFollowUpDto } from './dto/followup.dto';

@Controller('followups')
@UseGuards(JwtAuthGuard)
export class FollowupsController {
  constructor(private readonly followupsService: FollowupsService) {}

  @Get()
  findAll(@CurrentUser() user: JwtUser, @Query() filter: FilterFollowUpsDto) {
    return this.followupsService.getFollowUps(
      user.userId,
      filter.status,
      filter.leadId,
      filter.due,
      filter.history,
    );
  }

  @Patch(':id/reschedule')
  reschedule(
    @CurrentUser() user: JwtUser,
    @Param('id') id: string,
    @Body() dto: RescheduleFollowUpDto,
  ) {
    return this.followupsService.reschedule(user.userId, id, dto.days);
  }

  @Patch(':id/cancel')
  cancel(@CurrentUser() user: JwtUser, @Param('id') id: string) {
    return this.followupsService.cancel(user.userId, id);
  }

  @Post(':id/send-now')
  sendNow(@CurrentUser() user: JwtUser, @Param('id') id: string) {
    return this.followupsService.sendNow(user.userId, id);
  }
}
