import { BadRequestException, Body, Controller, Get, Patch, Post, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage, memoryStorage } from 'multer';
import { randomUUID } from 'crypto';
import { closeSync, readdirSync, statSync, mkdirSync, openSync, readSync, renameSync, unlinkSync, writeFileSync } from 'fs';
import { join } from 'path';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { MEDIA_PREFIX, VIDEO_PATH_RE, mediaRoot } from './media';
import { DatabaseService } from '../database/database.service';

const MAX_BYTES = 8 * 1024 * 1024;

/** Tipo real según los primeros bytes (no se confía en el nombre ni en el Content-Type). */
function detectImage(buf: Buffer): 'jpg' | 'png' | 'webp' | null {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}

/** Tope absoluto de un video (el administrador elige uno menor; por defecto 50 MB). */
const VIDEO_HARD_MAX_MB = 100;

/** Tipo real del video según sus primeros bytes. */
function detectVideo(head: Buffer): 'mp4' | 'mov' | 'webm' | null {
  if (head.length >= 12 && head.toString('ascii', 4, 8) === 'ftyp') return head.toString('ascii', 8, 12) === 'qt  ' ? 'mov' : 'mp4';
  if (head.length >= 4 && head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) return 'webm';
  return null;
}

const tmpDir = () => { const d = join(mediaRoot(), 'tmp'); mkdirSync(d, { recursive: true }); return d; };

@Controller('uploads')
export class UploadsController {
  constructor(private db: DatabaseService) {
    // Limpia subidas interrumpidas (más de 6 horas en tmp).
    const clean = () => { try { const d = tmpDir(); for (const f of readdirSync(d)) { const p = join(d, f); if (Date.now() - statSync(p).mtimeMs > 6 * 3600_000) unlinkSync(p); } } catch { /* sin carpeta */ } };
    setInterval(clean, 3600_000).unref?.();
    // Una vez al día borra los videos que se subieron pero nunca se guardaron (más de 24 h sin usarse en ninguna parte).
    const orphans = () => this.cleanOrphanVideos().catch(() => { /* reintenta mañana */ });
    setTimeout(orphans, 10 * 60_000).unref?.();
    setInterval(orphans, 24 * 3600_000).unref?.();
  }

  private async cleanOrphanVideos() {
    const root = join(mediaRoot(), 'videos');
    const files: { path: string; url: string }[] = [];
    const walk = (d: string, rel: string) => { for (const f of readdirSync(d, { withFileTypes: true })) { const p = join(d, f.name); if (f.isDirectory()) walk(p, `${rel}${f.name}/`); else if (Date.now() - statSync(p).mtimeMs > 24 * 3600_000) files.push({ path: p, url: `/api/v1/media/videos/${rel}${f.name}` }); } };
    try { walk(root, ''); } catch { return; }
    for (const f of files) {
      if (!VIDEO_PATH_RE.test(f.url)) continue;
      const like = `%${f.url.split('/').pop()}%`;
      const [used] = await this.db.query<{ n: number }>(
        `SELECT (SELECT COUNT(*) FROM Properties WHERE VideoUrl LIKE ?) + (SELECT COUNT(*) FROM Fanpages WHERE Blocks LIKE ? OR DraftBlocks LIKE ?) + (SELECT COUNT(*) FROM FanpageVersions WHERE Blocks LIKE ?) + (SELECT COUNT(*) FROM FanpageTemplates WHERE Blocks LIKE ?)
         + (SELECT COUNT(*) FROM SiteSettings WHERE V LIKE ?) + (SELECT COUNT(*) FROM SiteVersions WHERE Config LIKE ?) AS n`, Array(7).fill(like));
      if (used && Number(used.n) === 0) { try { unlinkSync(f.path); } catch { /* ya no está */ } }
    }
  }

  private async videoMaxMb() {
    const [r] = await this.db.query<any>("SELECT V FROM SiteSettings WHERE K='video.maxMb'");
    const n = Number(r?.V); return n >= 5 && n <= VIDEO_HARD_MAX_MB ? n : 50;
  }

  /** Tope para mostrarlo en los formularios. */
  @Get('video-limit') @UseGuards(JwtAuthGuard) async videoLimit() { return { maxMb: await this.videoMaxMb() }; }

  @Get('video-settings') @UseGuards(JwtAuthGuard, RolesGuard) @Roles('ADMIN') async getVideoSettings() { return { maxMb: await this.videoMaxMb(), hardMax: VIDEO_HARD_MAX_MB }; }
  @Patch('video-settings') @UseGuards(JwtAuthGuard, RolesGuard) @Roles('ADMIN') async setVideoSettings(@Body('maxMb') maxMb: number) {
    const n = Math.round(Number(maxMb));
    if (!(n >= 5 && n <= VIDEO_HARD_MAX_MB)) throw new BadRequestException(`El tamaño máximo debe estar entre 5 y ${VIDEO_HARD_MAX_MB} MB.`);
    await this.db.execute("INSERT INTO SiteSettings (K, V) VALUES ('video.maxMb', ?) ON DUPLICATE KEY UPDATE V=VALUES(V)", [String(n)]);
    return { maxMb: n, hardMax: VIDEO_HARD_MAX_MB };
  }

  /** Video corto (MP4, MOV o WebM). Se escribe en disco mientras llega (no se carga entero en memoria). */
  @Post('videos')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('AGENT', 'AGENCY', 'DEVELOPER', 'ADMIN')
  @UseInterceptors(FileInterceptor('file', { storage: diskStorage({ destination: (_r, _f, cb) => { try { cb(null, tmpDir()); } catch (e: any) { cb(e, ''); } }, filename: (_r, _f, cb) => cb(null, `${randomUUID()}.part`) }), limits: { fileSize: VIDEO_HARD_MAX_MB * 1024 * 1024, files: 1, fields: 0 } }))
  async uploadVideo(@UploadedFile() file?: Express.Multer.File) {
    if (!file?.path) throw new BadRequestException('Selecciona un video.');
    const drop = () => { try { unlinkSync(file.path); } catch { /* ya no existe */ } };
    const max = await this.videoMaxMb();
    if (file.size > max * 1024 * 1024) { drop(); throw new BadRequestException(`El video pesa ${Math.ceil(file.size / 1048576)} MB y el máximo es ${max} MB. Recórtalo o súbelo a YouTube y pega el enlace.`); }
    const head = Buffer.alloc(16); const fd = openSync(file.path, 'r'); readSync(fd, head, 0, 16, 0); closeSync(fd);
    const ext = detectVideo(head);
    if (!ext) { drop(); throw new BadRequestException('Formato no permitido. Usa un video MP4, MOV (iPhone) o WebM.'); }
    const now = new Date();
    const rel = join('videos', String(now.getUTCFullYear()), String(now.getUTCMonth() + 1).padStart(2, '0'));
    const dir = join(mediaRoot(), rel); mkdirSync(dir, { recursive: true });
    const name = `${randomUUID()}.${ext}`;
    renameSync(file.path, join(dir, name));
    return { url: `${MEDIA_PREFIX}${rel.split('\\').join('/')}/${name}`, bytes: file.size };
  }

  @Post('images')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('AGENT', 'AGENCY', 'DEVELOPER', 'ADMIN')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_BYTES, files: 1, fields: 0 } }))
  upload(@UploadedFile() file?: Express.Multer.File) {
    if (!file?.buffer?.length) throw new BadRequestException('Selecciona una imagen.');
    const ext = detectImage(file.buffer);
    if (!ext) throw new BadRequestException('Formato no permitido. Usa fotos JPG, PNG o WebP.');
    const now = new Date();
    const rel = join('properties', String(now.getUTCFullYear()), String(now.getUTCMonth() + 1).padStart(2, '0'));
    const dir = join(mediaRoot(), rel);
    mkdirSync(dir, { recursive: true });
    const name = `${randomUUID()}.${ext}`;
    writeFileSync(join(dir, name), file.buffer, { mode: 0o644 });
    return { url: `${MEDIA_PREFIX}${rel.split('\\').join('/')}/${name}`, bytes: file.size };
  }
}
