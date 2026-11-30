import { IsEmail, IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
export class RegisterDto {
  @IsString() @MinLength(2) @MaxLength(100) fullName!: string;
  @IsEmail() @MaxLength(190) email!: string;
  @IsString() @MinLength(10) @MaxLength(72) password!: string;
  /** Compradores entran al confirmar su correo; agentes, agencias y desarrolladoras además esperan la aprobación del administrador. */
  @IsOptional() @IsIn(['BUYER', 'AGENT', 'AGENCY', 'DEVELOPER'], { message: 'Elige un tipo de cuenta válido.' }) role?: 'BUYER' | 'AGENT' | 'AGENCY' | 'DEVELOPER';
  /** Obligatorio para anunciantes: el administrador lo usa para confirmar quién es. */
  @IsOptional() @IsString() @Matches(/^[0-9+()\s-]{10,20}$/, { message: 'Escribe un teléfono válido de 10 dígitos.' }) phone?: string;
  @IsOptional() @IsString() @MaxLength(120) agencyName?: string;
}
