import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Put, Req, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import type { Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { PanelService } from './panel.service';

@Controller('panel')
@UseGuards(JwtAuthGuard, RolesGuard)
export class PanelController {
  constructor(private readonly svc: PanelService) {}
  @Get('pending') @Roles('AGENT', 'AGENCY', 'DEVELOPER') pending(@Req() r: any) { return this.svc.pending(r.user.sub, r.user.role); }
  @Get('payout') @Roles('AGENT', 'AGENCY', 'DEVELOPER', 'ADMIN') payout(@Req() r: any) { return this.svc.getPayout(r.user.sub); }
  @Put('payout') @Roles('AGENT', 'AGENCY', 'DEVELOPER', 'ADMIN') savePayout(@Req() r: any, @Body() d: any) { return this.svc.savePayout(r.user.sub, d); }
  @Get('membership') @Roles('AGENT', 'AGENCY', 'DEVELOPER') membership(@Req() r: any) { return this.svc.membership(r.user.sub); }
  @Post('membership/receipt') @Roles('AGENT', 'AGENCY', 'DEVELOPER')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 4 } }))
  receipt(@Req() r: any, @UploadedFile() file: Express.Multer.File, @Body() d: any) { return this.svc.uploadMembershipReceipt(r.user.sub, file, String(d?.plan || ''), String(d?.amount || '')); }
  @Get('team') @Roles('AGENCY', 'DEVELOPER') team(@Req() r: any) { return this.svc.team(r.user.sub); }
}

@Controller('admin/membership-payinfo')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
export class MembershipPayInfoController {
  constructor(private readonly svc: PanelService) {}
  @Get() get() { return this.svc.membershipPayInfo(); }
  @Put() save(@Body() d: any) { return this.svc.saveMembershipPayInfo(d); }
}

@Controller('admin/membership')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
export class MembershipAdminController {
  constructor(private readonly svc: PanelService) {}
  @Get('plans') plans() { return this.svc.membershipPlans(); }
  @Put('plans') savePlans(@Body() d: any) { return this.svc.saveMembershipPlans(d); }
  @Get('receipts') receipts() { return this.svc.membershipReceipts(); }
  @Get('receipts/:id/file') async file(@Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    const f = await this.svc.membershipReceiptFile(id);
    res.setHeader('Content-Type', f.mime); res.setHeader('Content-Disposition', `inline; filename="${f.name}"`); res.setHeader('X-Content-Type-Options', 'nosniff'); res.send(f.buffer);
  }
  @Patch('receipts/:id') review(@Req() r: any, @Param('id', ParseUUIDPipe) id: string, @Body() d: any) {
    if (!d || typeof d !== 'object') throw new BadRequestException('Datos no válidos.');
    return this.svc.reviewMembershipReceipt(r.user.sub, id, { action: d.action, reason: d.reason, amount: Number(d.amount) || undefined, plan: d.plan });
  }
}
