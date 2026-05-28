import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { CurrentUser, JwtUser } from '@/common/decorators/current-user.decorator';
import { LeadsService } from './leads.service';
import { CreateLeadDto, UpdateLeadDto, LeadFilterDto } from './dto/lead.dto';

@Controller('leads')
@UseGuards(JwtAuthGuard)
export class LeadsController {
  constructor(private readonly leadsService: LeadsService) {}

  @Post()
  create(@CurrentUser() user: JwtUser, @Body() dto: CreateLeadDto) {
    return this.leadsService.createLead(user.userId, dto);
  }

  @Get()
  findAll(@CurrentUser() user: JwtUser, @Query() filter: LeadFilterDto) {
    return this.leadsService.getLeads(user.userId, filter);
  }

  @Get(':id')
  findOne(@CurrentUser() user: JwtUser, @Param('id') id: string) {
    return this.leadsService.getLeadById(user.userId, id);
  }

  @Patch(':id')
  update(@CurrentUser() user: JwtUser, @Param('id') id: string, @Body() dto: UpdateLeadDto) {
    return this.leadsService.updateLead(user.userId, id, dto);
  }

  @Delete(':id')
  remove(@CurrentUser() user: JwtUser, @Param('id') id: string) {
    return this.leadsService.deleteLead(user.userId, id);
  }

  @Post('import')
  @UseInterceptors(FileInterceptor('file'))
  importCsv(
    @CurrentUser() user: JwtUser,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    if (!file) {
      throw new BadRequestException('No file uploaded');
    }
    return this.leadsService.importFromCsv(user.userId, file.buffer);
  }
}
