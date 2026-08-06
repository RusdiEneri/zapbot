import { Sticker, StickerTypes } from 'wa-sticker-formatter';
import webpmux from 'node-webpmux';
import { promises as fs } from 'fs';
import path from 'path';
import crypto from 'crypto';
import ffmpeg from 'fluent-ffmpeg';

/** @typedef {import('#types').StickerOptions} StickerOptions */

const TYPE_MAP = {
   default: StickerTypes.DEFAULT,
   full: StickerTypes.FULL,
   crop: StickerTypes.CROPPED,
};

async function injectExif(webpBuffer, pack, author) {
   try {
      const img = new webpmux.Image();
      await img.load(webpBuffer);
      
      const json = {
         'sticker-pack-id': 'com.zapbot.sticker',
         'sticker-pack-name': pack,
         'sticker-pack-publisher': author,
         'emojis': ['🤖']
      };
      
      const jsonBuffer = Buffer.from(JSON.stringify(json), 'utf-8');
      const exifAttr = Buffer.concat([
         Buffer.from([
            0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57,
            0x07, 0x00, 0x00, 0x00, 0x00, 0x00, 0x16, 0x00, 0x00, 0x00,
         ]),
         jsonBuffer,
      ]);
      exifAttr.writeUIntLE(jsonBuffer.length, 14, 4);
      
      img.exif = exifAttr;
      return await img.save(null);
   } catch (err) {
      console.warn('[⚠️ EXIF] Gagal menyuntikkan EXIF:', err.message);
      return webpBuffer;
   }
}

// Konversi animasi/video ke WebP menggunakan encoder libwebp via FFmpeg CLI
function convertToWebpAsync(inputPath, outputPath, quality) {
   return new Promise((resolve, reject) => {
      ffmpeg(inputPath)
         .outputOptions([
            '-vcodec libwebp',
            `-q:v ${quality}`,
            '-vf scale=512:512:force_original_aspect_ratio=decrease,fps=15,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=black@0',
            '-loop 0',
            '-preset default',
            '-an'
         ])
         .toFormat('webp')
         .save(outputPath)
         .on('end', () => resolve())
         .on('error', (err) => reject(err));
   });
}

export async function createSticker(buffer, options = {}) {
   const pureBuffer = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
   const pack = options.pack ?? 'Bot Sticker';
   const author = options.author ?? 'Developer';
   const quality = options.quality ?? 50;

   try {
      // Jalur Utama (wa-sticker-formatter)
      const sticker = new Sticker(pureBuffer, {
         pack,
         author,
         type: TYPE_MAP[options.type ?? 'default'] ?? StickerTypes.DEFAULT,
         categories: options.categories ?? ['🤖'],
         quality,
      });
      return await sticker.toBuffer();
   } catch (error) {
      // console.warn('[⚠️ STICKER] wa-sticker-formatter crash. Menjalankan fallback FFmpeg libwebp...');
      
      const tmpDir = path.join(process.cwd(), 'tmp');
      const hash = crypto.randomBytes(6).toString('hex');
      const inputPath = path.join(tmpDir, `input_${hash}`);
      const outputPath = path.join(tmpDir, `output_${hash}.webp`);

      try {
         await fs.mkdir(tmpDir, { recursive: true });
         await fs.writeFile(inputPath, pureBuffer);

         // Konversi via FFmpeg libwebp
         await convertToWebpAsync(inputPath, outputPath, quality);

         const webpBuffer = await fs.readFile(outputPath);
         const finalBuffer = await injectExif(webpBuffer, pack, author);
         
         // console.log('[✅ STICKER] Fallback FFmpeg libwebp + EXIF Sukses!');
         return finalBuffer;
      } catch (fallbackError) {
         console.error('[❌ STICKER] Fallback FFmpeg libwebp Gagal:', fallbackError.message);
         throw error;
      } finally {
         fs.unlink(inputPath).catch(() => {});
         fs.unlink(outputPath).catch(() => {});
      }
   }
}

export default createSticker;