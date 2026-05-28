import { Body, Controller, Get, Param, Patch, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { CurrentUser, JwtUser } from '@/common/decorators/current-user.decorator';
import { PipelineService } from './pipeline.service';
import { UpdateStatusDto } from './dto/pipeline.dto';

@Controller('pipeline')
@UseGuards(JwtAuthGuard)
export class PipelineController {
  constructor(private readonly pipelineService: PipelineService) {}

  @Patch('status')
  updateStatus(@CurrentUser() user: JwtUser, @Body() dto: UpdateStatusDto) {
    return this.pipelineService.updateStatusByUser(user.userId, dto.leadId, dto.status, dto.notes);
  }

  @Get('kanban')
  getKanban(@CurrentUser() user: JwtUser) {
    return this.pipelineService.getKanban(user.userId);
  }

  @Get(':leadId/timeline')
  getTimeline(@CurrentUser() user: JwtUser, @Param('leadId') leadId: string) {
    return this.pipelineService.getTimeline(user.userId, leadId);
  }
}
