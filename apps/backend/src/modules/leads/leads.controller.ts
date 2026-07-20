import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
  BadRequestException,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import type { Response } from 'express';
import { FileInterceptor } from '@nestjs/platform-express';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { CurrentUser, JwtUser } from '@/common/decorators/current-user.decorator';
import { LeadsService } from './leads.service';
import { CreateLeadDto, UpdateLeadDto, LeadFilterDto, CreateActivityLogDto, DiscoverPlacesDto } from './dto/lead.dto';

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

  @Get('export')
  async exportCsv(@CurrentUser() user: JwtUser, @Query() filter: LeadFilterDto, @Res() res: Response) {
    const csv = await this.leadsService.exportToCsv(user.userId, filter);
    const date = new Date().toISOString().split('T')[0];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="leads-${date}.csv"`);
    res.send('﻿' + csv); // BOM for Excel UTF-8 compat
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
  // Memory cap: the file is buffered in RAM (memory storage). 10 MB hard multer
  // limit as a safety net; the 5 MB check below gives users a French message.
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024 } }))
  importCsv(
    @CurrentUser() user: JwtUser,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    if (!file) {
      throw new BadRequestException('Aucun fichier CSV reçu.');
    }
    if (file.size > 5 * 1024 * 1024) {
      throw new BadRequestException(
        'Fichier trop volumineux (5 Mo maximum). Divisez votre CSV en plusieurs fichiers.',
      );
    }
    return this.leadsService.importFromCsv(user.userId, file.buffer);
  }

  @Post('discover')
  @HttpCode(HttpStatus.OK)
  discover(
    @CurrentUser() user: JwtUser,
    @Body() dto: { niche: string; location?: string; limit?: number },
  ) {
    return this.leadsService.discoverProspects(user.userId, dto);
  }

  @Post('discover-places')
  @HttpCode(HttpStatus.OK)
  discoverPlaces(
    @CurrentUser() user: JwtUser,
    @Body() dto: DiscoverPlacesDto,
  ) {
    return this.leadsService.discoverWithPlaces(user.userId, dto);
  }

  @Post('scan-urls')
  @HttpCode(HttpStatus.OK)
  scanUrls(
    @CurrentUser() user: JwtUser,
    @Body() dto: { urls: string[]; niche?: string },
  ) {
    return this.leadsService.scanUrls(user.userId, dto);
  }

  @Post('bulk-audit')
  @HttpCode(HttpStatus.OK)
  async bulkAudit(
    @CurrentUser() user: JwtUser,
    @Body() dto: { leadIds: string[] },
  ) {
    const owned = await this.leadsService.validateLeadOwnership(user.userId, dto.leadIds);
    return { validated: owned.length, leadIds: owned };
  }

  // ─── Activity Log ────────────────────────────────────────────────────────────

  @Post(':id/activity')
  addActivity(
    @CurrentUser() user: JwtUser,
    @Param('id') id: string,
    @Body() dto: CreateActivityLogDto,
  ) {
    return this.leadsService.addActivityLog(user.userId, id, dto);
  }

  @Get(':id/activity')
  getActivity(@CurrentUser() user: JwtUser, @Param('id') id: string) {
    return this.leadsService.getActivityLogs(user.userId, id);
  }

  @Delete(':id/activity/:logId')
  deleteActivity(
    @CurrentUser() user: JwtUser,
    @Param('logId') logId: string,
  ) {
    return this.leadsService.deleteActivityLog(user.userId, logId);
  }

  // ─── Tags ────────────────────────────────────────────────────────────────────

  @Post(':id/tags')
  addTag(
    @CurrentUser() user: JwtUser,
    @Param('id') id: string,
    @Body() dto: { name: string; color?: string },
  ) {
    return this.leadsService.addTag(user.userId, id, dto);
  }

  @Get(':id/tags')
  getTags(@CurrentUser() user: JwtUser, @Param('id') id: string) {
    return this.leadsService.getTags(user.userId, id);
  }

  @Delete(':id/tags/:tagId')
  deleteTag(
    @CurrentUser() user: JwtUser,
    @Param('tagId') tagId: string,
  ) {
    return this.leadsService.deleteTag(user.userId, tagId);
  }

  @Get('tags/list')
  getUserTags(@CurrentUser() user: JwtUser) {
    return this.leadsService.getUserTags(user.userId);
  }
}
