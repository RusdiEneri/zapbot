import webpmux from 'node-webpmux';
import { promises as fs } from 'fs';
import path from 'path';
import crypto from 'crypto';
import ffmpeg from 'fluent-ffmpeg';

/**
 * @type {import('#types').BotPlugin}
 */
export default {
   name: 'toimg',
   type: 'command',
   commands: ['toimg', 'toimage'],
   description: 'Convert a sticker into a standard image/photo or video if animated',

   /** @param {import('#types').BotContext} ctx */
   init(ctx) {
      ctx.logger.debug('toimg plugin initialized');
   },

   /** @param {import('#types').CommandContext} command */
   async execute(command) {
      const { ctx } = command;
      const target = command.quoted?.message ?? command.raw.message;
      const kind = ctx.utils.media.getMessageKind(target);

      if (kind !== 'sticker') {
         await command.reply('Reply to a sticker with .toimg to convert it.');
         return;
      }

      const tmpDir = path.join(process.cwd(), 'tmp');
      const hash = crypto.randomBytes(6).toString('hex');
      const inputPath = path.join(tmpDir, `stk_in_${hash}.webp`);
      const outputPath = path.join(tmpDir, `stk_out_${hash}.mp4`);

      try {
         const bytes = await ctx.client.message.downloadBytes(target);
         
         if (!bytes || (bytes.length === 0 && bytes.byteLength === 0)) {
            await command.reply('⚠️ Gagal mendownload stiker. Media kedaluwarsa.');
            return;
         }

         const pureBuffer = Buffer.from(bytes);

         // Cek apakah stiker memiliki animasi (stiker bergerak)
         const img = new webpmux.Image();
         await img.load(pureBuffer);

         if (img.hasAnim) {
            // PROSES STIKER BERGERAK -> VIDEO MP4 (Sesuai Standar WhatsApp)
            await fs.mkdir(tmpDir, { recursive: true });
            await fs.writeFile(inputPath, pureBuffer);

            await new Promise((resolve, reject) => {
               ffmpeg(inputPath)
                  .outputOptions([
                     '-vcodec libx264',
                     '-pix_fmt yuv420p',
                     '-crf 23',
                     '-preset fast',
                     '-movflags +faststart', // Memindahkan moov atom ke depan agar kompatibel dengan WA
                     '-vf scale=trunc(iw/2)*2:trunc(ih/2)*2', // Memastikan dimensi lebar x tinggi genap
                     '-an' // Hapus audio channel kosong
                  ])
                  .toFormat('mp4')
                  .save(outputPath)
                  .on('end', () => resolve())
                  .on('error', (err) => reject(err));
            });

            const videoBuffer = await fs.readFile(outputPath);
            await command.reply({ 
               type: 'video', 
               media: videoBuffer, 
               mimetype: 'video/mp4',
               gifPlayback: true // Memutar otomatis sebagai GIF loop di WhatsApp
            });

         } else {
            // PROSES STIKER STATIS -> FOTO JPEG
            const sharp = (await import('sharp')).default;
            const imgBuffer = await sharp(pureBuffer)
               .jpeg({ quality: 90 })
               .toBuffer();

            await command.reply({ 
               type: 'image', 
               media: imgBuffer, 
               mimetype: 'image/jpeg' 
            });
         }
         
      } catch (error) {
         ctx.logger.error('toimg command failed', {
            error: error instanceof Error ? error.message : String(error),
         });
         await command.reply('Failed to convert this sticker.');
      } finally {
         // Cleanup file temporer
         fs.unlink(inputPath).catch(() => {});
         fs.unlink(outputPath).catch(() => {});
      }
   },
};