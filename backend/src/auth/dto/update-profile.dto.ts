import { IsEmail, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
export class UpdateProfileDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(100) fullName?: string;
  @IsOptional() @IsString() @MaxLength(25) phone?: string;
  /** Foto de perfil: ruta de una imagen subida al sitio ('' = quitarla). */
  @IsOptional() @IsString() @MaxLength(500) photoUrl?: string;
}
