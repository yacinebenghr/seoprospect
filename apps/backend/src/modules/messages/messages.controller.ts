import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { CurrentUser, JwtUser } from '@/common/decorators/current-user.decorator';
import { MessagesService } from './messages.service';
import { GenerateMessageDto } from './dto/message.dto';

@Controller('messages')
@UseGuards(JwtAuthGuard)
export class MessagesController {
  constructor(private readonly messagesService: MessagesService) {}

  @Post('generate')
  generate(@CurrentUser() user: JwtUser, @Body() dto: GenerateMessageDto) {
    return this.messagesService.generateMessage(user.userId, dto);
  }

  @Get()
  getMessagesForLead(@CurrentUser() user: JwtUser, @Query('leadId') leadId: string) {
    return this.messagesService.getMessagesForLead(user.userId, leadId);
  }

  @Get(':id')
  getOne(@CurrentUser() user: JwtUser, @Param('id') id: string) {
    return this.messagesService.getMessageById(user.userId, id);
  }
}
