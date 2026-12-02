import { Module } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { ModulosAdminController, ModulosEntriesController, ModulosPublicController } from './modulos.controller';
import { ModulosService } from './modulos.service';

@Module({ controllers: [ModulosPublicController, ModulosAdminController, ModulosEntriesController], providers: [ModulosService, JwtAuthGuard, RolesGuard], exports: [ModulosService] })
export class ModulosModule {}
