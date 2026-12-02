import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { ModulosService } from './modulos.service';

/** Público: lo que se muestra en el sitio. */
@Controller('modules')
export class ModulosPublicController {
  constructor(private readonly svc: ModulosService) {}
  @Get('nav') nav() { return this.svc.nav(); }
  @Get('blocks') blocks(@Query('place') place: string) { return this.svc.blocks(String(place || '')); }
  @Get('public/:slug') one(@Param('slug') slug: string) { return this.svc.publicModule(slug); }
}

/** Administrador: crear, editar, activar y aprobar. */
@Controller('admin/modules')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
export class ModulosAdminController {
  constructor(private readonly svc: ModulosService) {}
  @Get() list() { return this.svc.adminList(); }
  @Get('pending') async pending() { return { count: await this.svc.pendingCount() }; }
  @Get(':id') get(@Param('id', ParseUUIDPipe) id: string) { return this.svc.adminGet(id); }
  @Post() create(@Body() d: any) { return this.svc.create(d); }
  @Patch(':id') update(@Param('id', ParseUUIDPipe) id: string, @Body() d: any) { return this.svc.update(id, d); }
  @Delete(':id') remove(@Param('id', ParseUUIDPipe) id: string) { return this.svc.remove(id); }
  @Patch(':id/entries/:eid/review') review(@Param('id', ParseUUIDPipe) id: string, @Param('eid', ParseUUIDPipe) eid: string, @Body() d: any) { return this.svc.review(id, eid, d || {}); }
}

/** Registros: el administrador y los anunciantes que el módulo permita. */
@Controller('panel/modules')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN', 'AGENT', 'AGENCY', 'DEVELOPER')
export class ModulosEntriesController {
  constructor(private readonly svc: ModulosService) {}
  @Get() mine(@Req() r: any) { return this.svc.mine(r.user.sub, r.user.role); }
  @Get(':id/entries') entries(@Req() r: any, @Param('id', ParseUUIDPipe) id: string) { return this.svc.entries(r.user.sub, r.user.role, id); }
  @Post(':id/entries') create(@Req() r: any, @Param('id', ParseUUIDPipe) id: string, @Body() d: any) { return this.svc.createEntry(r.user.sub, r.user.role, id, d); }
  @Patch(':id/entries/:eid') update(@Req() r: any, @Param('id', ParseUUIDPipe) id: string, @Param('eid', ParseUUIDPipe) eid: string, @Body() d: any) { return this.svc.updateEntry(r.user.sub, r.user.role, id, eid, d); }
  @Delete(':id/entries/:eid') remove(@Req() r: any, @Param('id', ParseUUIDPipe) id: string, @Param('eid', ParseUUIDPipe) eid: string) { return this.svc.deleteEntry(r.user.sub, r.user.role, id, eid); }
}
