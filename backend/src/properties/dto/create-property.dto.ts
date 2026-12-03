import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsNumber, IsObject, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';
import { DEMO_PATH_RE, MEDIA_PATH_RE } from '../../uploads/media';

/** Foto: enlace http(s), foto subida o foto de ejemplo del sitio. */
export const IMAGE_REF = new RegExp(`^(https?://\\S{3,2040}|${MEDIA_PATH_RE.source.slice(1, -1)}|${DEMO_PATH_RE.source.slice(1, -1)})$`);
export const OPERATIONS = ['RENT', 'SALE', 'BOTH'] as const;
export const CATEGORIES = ['Residencial', 'Comercial', 'Industrial', 'Terreno', 'Vacacional'] as const;

export class CreatePropertyDto {
  @IsString() @MinLength(8) @MaxLength(180) title!: string;
  @IsString() @MinLength(30) description!: string;
  /** RENT = renta, SALE = venta, BOTH = venta y renta. */
  @IsIn(OPERATIONS) operation!: 'RENT' | 'SALE' | 'BOTH';
  /** Precio de venta (SALE/BOTH) o renta mensual (RENT). */
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) price?: number;
  /** SHOW = se muestra, FROM = "Desde $…", HIDE = "Precio a consultar" (el precio es opcional y no se publica). */
  @IsOptional() @IsIn(['SHOW', 'FROM', 'HIDE']) priceMode?: 'SHOW' | 'FROM' | 'HIDE';
  /** Etiqueta después del precio ("/ mensual", "moneda nacional"…). null = automática ("/ mes" o "MXN"); "" = sin etiqueta. */
  @IsOptional() @IsString() @MaxLength(40) priceSuffix?: string | null;
  /** Video de la propiedad: enlace de YouTube/Vimeo o un video subido al sitio. null = sin video. */
  @IsOptional() @IsString() @MaxLength(500) videoUrl?: string | null;
  /** Renta mensual cuando la operación es BOTH. */
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) rentPrice?: number | null;
  @IsOptional() @IsIn(CATEGORIES) category?: string;
  @IsString() @MinLength(2) municipality!: string;
  @IsOptional() @IsString() neighborhood?: string;
  @IsString() @MinLength(2) propertyType!: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(30) bedrooms?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(30) bathrooms?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) landArea?: number | null;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) builtArea?: number | null;
  @IsOptional() @IsDateString() availableFrom?: string;
  /** Ubicación en el mapa (OpenStreetMap). Sin ShowExactLocation se muestra aproximada (~1 km). */
  @IsOptional() @Type(() => Number) @IsNumber() @Min(-90) @Max(90) latitude?: number | null;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(-180) @Max(180) longitude?: number | null;
  @IsOptional() @IsBoolean() showExactLocation?: boolean;
  @IsOptional() @IsArray() @ArrayMaxSize(20) @Matches(IMAGE_REF, { each: true, message: 'Cada foto debe ser un enlace http(s) o una foto subida.' }) images?: string[];
  /** Etiqueta de cada foto, en el mismo orden que images (Fachada, Sala, Plano…). */
  @IsOptional() @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) @MaxLength(40, { each: true }) imageLabels?: string[];
  /** Campos personalizados: { claveDelCampo: valor }. */
  /** Solo administrador: cuenta (agente, agencia o desarrolladora) a cuyo nombre queda la propiedad. */
  @IsOptional() @IsUUID() ownerId?: string;
  @IsOptional() @IsObject() custom?: Record<string, string | number | boolean | null>;
}
