import { BadRequestException, ConflictException, ForbiddenException, Injectable, OnModuleInit, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomBytes, randomUUID, createHash } from 'crypto';
import * as bcrypt from 'bcryptjs';
import { DatabaseService } from '../database/database.service';
import { MailService } from '../mail/mail.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { checkEmailDomain } from './email-check';
import { MEDIA_PATH_RE, removeMedia } from '../uploads/media';
const hashToken=(v:string)=>createHash('sha256').update(v).digest('hex');
const safeUser=(u:any)=>({id:u.Id,fullName:u.FullName,email:u.Email,role:u.Role,phone:u.Phone??null,emailVerified:!!u.EmailVerifiedAt,approvalStatus:u.ApprovalStatus||'APPROVED',photoUrl:u.PhotoUrl||null});
/** Correos que deben ser administradores (variable ADMIN_EMAILS, separados por comas). */
const adminEmails=()=>(process.env.ADMIN_EMAILS||'').split(',').map(e=>e.trim().toLowerCase()).filter(Boolean);
/** Registro público (desde /acceso). Cerrado por defecto: las cuentas las crean admin, agencias y agentes. */
/** Registro público (RF-08). Abierto por defecto; PUBLIC_SIGNUP=false lo cierra. */
export const publicSignupOpen=()=>!['0','false','no'].includes(String(process.env.PUBLIC_SIGNUP||'').trim().toLowerCase());
const fmtDay=(d:any)=>new Date(String(d instanceof Date?d.toISOString():d).slice(0,10)+'T12:00:00Z').toLocaleDateString('es-MX',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
@Injectable() export class AuthService implements OnModuleInit {
 constructor(private readonly db:DatabaseService,private readonly jwt:JwtService,private readonly mail:MailService){}
 /** Al arrancar, convierte en ADMIN a los usuarios ya registrados con un correo de ADMIN_EMAILS. */
 async onModuleInit(){const list=adminEmails();if(!list.length)return;try{const r=await this.db.execute(`UPDATE Users SET Role='ADMIN',UpdatedAt=UTC_TIMESTAMP() WHERE Role<>'ADMIN' AND EmailVerifiedAt IS NOT NULL AND Email IN (${list.map(()=>'?').join(',')})`,list);if(r.affectedRows)console.error(`[Mi Casa] ${r.affectedRows} usuario(s) promovido(s) a ADMIN por ADMIN_EMAILS`);}catch(e:any){console.error('[Mi Casa] ADMIN_EMAILS:',e?.message);}}
 /**
  * Bloqueo por membresía: si el usuario (no admin) tiene pagos registrados y el
  * último periodo ya venció, no puede entrar. Sin pagos registrados no se bloquea.
  */
 private async assertMembership(u:any){if(u&&u.Role!=='ADMIN'&&!u.EmailVerifiedAt)throw new ForbiddenException({statusCode:403,code:'EMAIL_NOT_VERIFIED',message:`Primero confirma tu correo: te enviamos un enlace a ${u.Email}. Si no lo ves, revisa la carpeta de spam o pide uno nuevo.`});if(u?.ApprovalStatus==='PENDING')throw new ForbiddenException({statusCode:403,code:'ACCOUNT_PENDING',message:'Tu correo ya está confirmado y tu cuenta está en revisión. El administrador de Mi Casa la aprobará pronto y te avisaremos por correo.'});if(u?.ApprovalStatus==='REJECTED')throw new ForbiddenException('Tu solicitud de cuenta no fue aprobada. Si crees que es un error, contacta a Mi Casa.');}
 /** Aviso a los administradores: hay una cuenta profesional por aprobar. */
 private async notifyAdminsPending(name:string,role:string){try{const admins=await this.db.query<any>("SELECT Email FROM Users WHERE Role='ADMIN' AND IsActive=1");for(const a of admins)this.mail.sendApprovalNeeded(a.Email,name,role);}catch{}}
 /** Si el correo está en ADMIN_EMAILS y aún no es ADMIN, lo promueve. Solo con el correo verificado: así nadie
  *  puede volverse administrador registrándose con ese correo antes que su dueño. */
 private async ensureAdmin(u:any){if(u&&u.Role!=='ADMIN'&&u.EmailVerifiedAt&&adminEmails().includes(String(u.Email).toLowerCase())){await this.db.execute("UPDATE Users SET Role='ADMIN',UpdatedAt=UTC_TIMESTAMP() WHERE Id=?",[u.Id]);return {...u,Role:'ADMIN'};}return u;}
 private async issueTokens(user:any){
  const accessToken=await this.jwt.signAsync({sub:user.Id,role:user.Role,jti:randomUUID()},{secret:process.env.JWT_ACCESS_SECRET,expiresIn:'15m'});
  const refreshToken=await this.jwt.signAsync({sub:user.Id,type:'refresh',jti:randomUUID()},{secret:process.env.JWT_REFRESH_SECRET,expiresIn:'7d'});
  await this.db.execute('UPDATE Users SET RefreshTokenHash=?, UpdatedAt=UTC_TIMESTAMP() WHERE Id=?',[hashToken(refreshToken),user.Id]);
  return {accessToken,refreshToken,user:safeUser(user)};
 }
 async register(dto:RegisterDto){
  if(!publicSignupOpen())throw new ForbiddenException('El registro público está cerrado. Tu cuenta la crea el administrador de Mi Casa.');
  const role=dto.role||'BUYER', advertiser=role!=='BUYER';
  const email=dto.email.trim().toLowerCase(), fullName=dto.fullName.trim(), phone=dto.phone?.trim()||null;
  if(advertiser&&!phone)throw new BadRequestException('Escribe tu teléfono: el administrador lo usa para confirmar tu cuenta.');
  const bad=await checkEmailDomain(email); if(bad)throw new BadRequestException(bad);
  // Anunciantes: quedan en revisión hasta que el administrador los apruebe (y solo después de confirmar su correo).
  const approval=advertiser?'PENDING':'APPROVED';
  const raw=randomBytes(32).toString('hex'), expires=new Date(Date.now()+86400000), hash=await bcrypt.hash(dto.password,12);
  const [prev]=await this.db.query<any>('SELECT Id,EmailVerifiedAt,CreatedById FROM Users WHERE Email=? LIMIT 1',[email]);
  if(prev&&(prev.EmailVerifiedAt||prev.CreatedById))throw new ConflictException('Ya existe una cuenta con ese correo. Ingresa o usa "¿Olvidaste tu contraseña?".');
  try {
   // Un registro que nunca confirmó su correo se puede volver a hacer (quizá se equivocó de tipo de cuenta o no le llegó el correo).
   if(prev)await this.db.execute('UPDATE Users SET FullName=?,PasswordHash=?,Role=?,Phone=?,EmailVerificationTokenHash=?,EmailVerificationExpiresAt=?,ApprovalStatus=?,RefreshTokenHash=NULL,UpdatedAt=UTC_TIMESTAMP() WHERE Id=?',[fullName,hash,role,phone,hashToken(raw),expires,approval,prev.Id]);
   else await this.db.execute('INSERT INTO Users(Id,Email,FullName,Phone,PasswordHash,Role,EmailVerificationTokenHash,EmailVerificationExpiresAt,ApprovalStatus) VALUES(?,?,?,?,?,?,?,?,?)',[randomUUID(),email,fullName,phone,hash,role,hashToken(raw),expires,approval]);
  } catch(e:any){if(e?.errno===1062)throw new ConflictException('Ya existe una cuenta con ese correo.');throw e;}
  this.mail.sendEmailVerification(email,raw,advertiser);
  return {success:true,email,role,needsApproval:advertiser};
 }
 async login(dto:LoginDto){const [u]=await this.db.query('SELECT * FROM Users WHERE Email=? LIMIT 1',[dto.email.trim().toLowerCase()]);if(!u||!u.IsActive||!(await bcrypt.compare(dto.password,u.PasswordHash)))throw new UnauthorizedException('Correo o contraseña incorrectos.');const user=await this.ensureAdmin(u);await this.assertMembership(user);return this.issueTokens(user);}
 async refresh(token?:string){if(!token)throw new UnauthorizedException('No hay una sesión para renovar.');let p:any;try{p=await this.jwt.verifyAsync(token,{secret:process.env.JWT_REFRESH_SECRET});}catch{throw new UnauthorizedException('La sesión expiró. Inicia sesión nuevamente.');}if(p.type!=='refresh'||!p.sub)throw new UnauthorizedException('Token inválido.');const [u]=await this.db.query('SELECT * FROM Users WHERE Id=? LIMIT 1',[p.sub]);if(!u||!u.IsActive||!u.RefreshTokenHash||hashToken(token)!==u.RefreshTokenHash)throw new UnauthorizedException('La sesión ya no es válida.');const user=await this.ensureAdmin(u);await this.assertMembership(user);return this.issueTokens(user);}
 async logout(id:string){await this.db.execute('UPDATE Users SET RefreshTokenHash=NULL,UpdatedAt=UTC_TIMESTAMP() WHERE Id=?',[id]);return {success:true};}
 async me(id:string){const [u]=await this.db.query<any>('SELECT u.Id,u.FullName,u.Email,u.Role,u.Phone,u.EmailVerifiedAt,u.IsActive,u.CreatedAt,u.ApprovalStatus,COALESCE(u.PhotoUrl,ap.PhotoUrl) AS PhotoUrl FROM Users u LEFT JOIN AgentProfiles ap ON ap.UserId=u.Id WHERE u.Id=?',[id]);if(!u||!u.IsActive)throw new UnauthorizedException();await this.assertMembership(u);return {id:u.Id,fullName:u.FullName,email:u.Email,role:u.Role,phone:u.Phone??null,emailVerified:!!u.EmailVerifiedAt,approvalStatus:u.ApprovalStatus||'APPROVED',photoUrl:u.PhotoUrl||null,createdAt:u.CreatedAt};}
 async updateProfile(id:string,d:UpdateProfileDto){const sets:string[]=['UpdatedAt=UTC_TIMESTAMP()'];const params:any[]=[];if(d.fullName!==undefined){sets.push('FullName=?');params.push(d.fullName.trim());}if(d.phone!==undefined){sets.push('Phone=?');params.push(d.phone.trim()||null);}let oldPhoto:string|null=null;if(d.photoUrl!==undefined){const v=d.photoUrl.trim();if(v&&!MEDIA_PATH_RE.test(v))throw new BadRequestException('La foto no es válida. Súbela de nuevo.');const [cur]=await this.db.query<any>('SELECT PhotoUrl FROM Users WHERE Id=?',[id]);oldPhoto=cur?.PhotoUrl&&cur.PhotoUrl!==v?cur.PhotoUrl:null;sets.push('PhotoUrl=?');params.push(v||null);}params.push(id);await this.db.execute(`UPDATE Users SET ${sets.join(',')} WHERE Id=?`,params);if(oldPhoto){const [used]=await this.db.query<any>('SELECT COUNT(*) AS n FROM PropertyImages WHERE Url=?',[oldPhoto]).catch(()=>[{n:1}]);if(!Number(used?.n))removeMedia([oldPhoto]);}return this.me(id);}
 async verifyEmail(token:string){const [u]=await this.db.query<any>('SELECT Id,FullName,Role,ApprovalStatus,EmailVerifiedAt FROM Users WHERE EmailVerificationTokenHash=? AND EmailVerificationExpiresAt>UTC_TIMESTAMP() LIMIT 1',[hashToken(token)]);if(!u)throw new BadRequestException('El enlace no es válido o ya venció. Solicita uno nuevo.');await this.db.execute('UPDATE Users SET EmailVerifiedAt=UTC_TIMESTAMP(),EmailVerificationTokenHash=NULL,EmailVerificationExpiresAt=NULL,UpdatedAt=UTC_TIMESTAMP() WHERE Id=?',[u.Id]);
  // El administrador recibe el aviso hasta que el correo está confirmado: así solo revisa cuentas reales.
  const pending=u.ApprovalStatus==='PENDING';if(pending)this.notifyAdminsPending(u.FullName,u.Role);
  return {success:true,pending,message:pending?'¡Correo confirmado! Ahora el administrador de Mi Casa revisará tu cuenta. Te avisaremos por correo en cuanto esté aprobada.':'¡Correo confirmado! Ya puedes ingresar a tu cuenta.'};}
 async resendVerification(email:string){const [u]=await this.db.query('SELECT Id,Email,Role FROM Users WHERE Email=? AND EmailVerifiedAt IS NULL AND CreatedById IS NULL LIMIT 1',[email.trim().toLowerCase()]);if(u){const raw=randomBytes(32).toString('hex');await this.db.execute('UPDATE Users SET EmailVerificationTokenHash=?,EmailVerificationExpiresAt=DATE_ADD(UTC_TIMESTAMP(),INTERVAL 24 HOUR) WHERE Id=?',[hashToken(raw),u.Id]);this.mail.sendEmailVerification(u.Email,raw,u.Role!=='BUYER');}return {success:true,message:'Listo. Si hay una cuenta pendiente de confirmar con ese correo, te enviamos un enlace nuevo. Revisa también la carpeta de spam.'};}
 async requestPasswordReset(email:string){const [u]=await this.db.query('SELECT Id,Email FROM Users WHERE Email=? LIMIT 1',[email.trim().toLowerCase()]);if(u){const raw=randomBytes(32).toString('hex');await this.db.execute('UPDATE Users SET PasswordResetTokenHash=?,PasswordResetExpiresAt=DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 HOUR) WHERE Id=?',[hashToken(raw),u.Id]);this.mail.sendPasswordReset(u.Email,raw);}return {success:true,message:'Si el correo está registrado, recibirás instrucciones para restablecer tu contraseña.'};}
 async resetPassword(token:string,password:string){const [u]=await this.db.query('SELECT Id FROM Users WHERE PasswordResetTokenHash=? AND PasswordResetExpiresAt>UTC_TIMESTAMP() LIMIT 1',[hashToken(token)]);if(!u)throw new BadRequestException('El enlace no es válido o ya venció. Solicita uno nuevo.');const passwordHash=await bcrypt.hash(password,12);await this.db.execute('UPDATE Users SET PasswordHash=?,PasswordResetTokenHash=NULL,PasswordResetExpiresAt=NULL,RefreshTokenHash=NULL,EmailVerifiedAt=COALESCE(EmailVerifiedAt,UTC_TIMESTAMP()),UpdatedAt=UTC_TIMESTAMP() WHERE Id=?',[passwordHash,u.Id]);return {success:true,message:'Contraseña actualizada. Inicia sesión nuevamente.'};}
}
