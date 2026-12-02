import { Module, Controller, Get } from '@nestjs/common'; import { AuthModule } from './auth/auth.module'; import { AdminModule } from './admin/admin.module'; import { UsersModule } from './users/users.module'; import { EngagementModule } from './engagement/engagement.module'; import { ReservationsModule } from './reservations/reservations.module'; import { FanpagesModule } from './fanpages/fanpages.module'; import { PropertiesModule } from './properties/properties.module'; import { DatabaseModule } from './database/database.module'; import { DatabaseService } from './database/database.service'; import { UploadsModule } from './uploads/uploads.module'; import { MailModule } from './mail/mail.module'; import { MailService } from './mail/mail.service'; import { mediaRoot } from './uploads/media';
import { PanelModule } from './panel/panel.module';
import { WatchesModule } from './watches/watches.module';
import { SiteModule } from './site/site.module';
import { ModulosModule } from './modulos/modulos.module';
@Controller('health') class HealthController {
  constructor(private readonly db: DatabaseService, private readonly mail: MailService) {}
  @Get() check() { return { status: this.db.schema.ok ? 'ok' : 'degradado', service: 'agencia-eh-api', version: '0.19.0', database: 'mysql', tablas: this.db.schema, fotos: fotosStatus(), correo: this.mail.status }; }
}
@Module({imports:[DatabaseModule,MailModule,ModulosModule,WatchesModule,EngagementModule,ReservationsModule,FanpagesModule,SiteModule,PanelModule,AdminModule,UsersModule,AuthModule,PropertiesModule,UploadsModule],controllers:[HealthController]}) export class AppModule{}

function fotosStatus() { try { mediaRoot(); return { ok: true }; } catch (e: any) { return { ok: false, error: e?.message }; } }
