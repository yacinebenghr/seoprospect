import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { IsOptional, IsString } from 'class-validator';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { CurrentUser, JwtUser } from '@/common/decorators/current-user.decorator';
import { MessagesService } from './messages.service';
import { GenerateMessageDto, SaveTemplateDto } from './dto/message.dto';

class UpdateMessageDto {
  @IsOptional() @IsString() subject?: string;
  @IsOptional() @IsString() firstMessage?: string;
  @IsOptional() @IsString() followUp1?: string;
  @IsOptional() @IsString() followUp2?: string;
  @IsOptional() @IsString() finalFollowUp?: string;
}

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

  @Patch(':id')
  update(@CurrentUser() user: JwtUser, @Param('id') id: string, @Body() dto: UpdateMessageDto) {
    return this.messagesService.updateMessage(user.userId, id, dto);
  }

  // --- Template routes ---

  @Post('templates')
  saveTemplate(@CurrentUser() user: JwtUser, @Body() dto: SaveTemplateDto) {
    return this.messagesService.saveTemplate(user.userId, dto);
  }

  @Get('templates/list')
  getTemplates(@CurrentUser() user: JwtUser) {
    return this.messagesService.getTemplates(user.userId);
  }

  @Delete('templates/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteTemplate(@CurrentUser() user: JwtUser, @Param('id') id: string) {
    return this.messagesService.deleteTemplate(user.userId, id);
  }
}
