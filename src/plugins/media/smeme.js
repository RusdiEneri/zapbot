function escapeXml(unsafe) {
   return unsafe.replace(/[<>&'"]/g, (c) => {
      switch (c) {
         case '<': return '&lt;';
         case '>': return '&gt;';
         case '&': return '&amp;';
         case '\'': return '&apos;';
         case '"': return '&quot;';
         default: return c;
      }
   });
}

// Generate SVG overlay bergaya meme (Impact Font) secara lokal
function createMemeSvg(width, height, topText = '', bottomText = '') {
   const top = escapeXml(topText.toUpperCase().trim());
   const bottom = escapeXml(bottomText.toUpperCase().trim());
   const fontSize = Math.floor(height / 9);
   const strokeWidth = Math.max(2, Math.floor(fontSize / 8));

   return `
   <svg width="${width}" height="${height}">
      <style>
         .meme-text {
            font-family: Impact, "Arial Black", sans-serif;
            font-size: ${fontSize}px;
            fill: white;
            stroke: black;
            stroke-width: ${strokeWidth}px;
            font-weight: bold;
            text-anchor: middle;
            paint-order: stroke fill;
         }
      </style>
      ${top ? `<text x="50%" y="${fontSize + 10}" class="meme-text">${top}</text>` : ''}
      ${bottom ? `<text x="50%" y="${height - 20}" class="meme-text">${bottom}</text>` : ''}
   </svg>`;
}

/**
 * @type {import('#types').BotPlugin}
 */
export default {
   name: 'smeme',
   type: 'command',
   commands: ['smeme', 'swm', 'wm', 'stickermeme', 'stikermeme'],
   description: 'Convert an image, GIF, video, or sticker into a meme sticker with custom text / packname',

   /** @param {import('#types').BotContext} ctx */
   init(ctx) {
      ctx.logger.debug('smeme plugin initialized');
   },

   /** @param {import('#types').CommandContext} command */
   async execute(command) {
      const { ctx } = command;
      const target = command.quoted?.message ?? command.raw.message;
      const kind = ctx.utils.media.getMessageKind(target);

      // P0 VALIDATION: Izinkan tipe media image, video, gif, dan sticker
      if (!['image', 'video', 'gif', 'sticker'].includes(kind)) {
         await command.reply('Send or reply to an image, GIF, video, or sticker with .smeme top|bottom or .swm pack|author');
         return;
      }

      try {
         const bytes = await ctx.client.message.downloadBytes(target);
         
         if (!bytes || (bytes.length === 0 && bytes.byteLength === 0)) {
            await command.reply('⚠️ Gagal mendownload media. Media mungkin sudah kedaluwarsa (expired).');
            return;
         }

         let pureBuffer = Buffer.from(bytes);

         // Ambil teks parameter dari query/args
         const query = (command.query || (Array.isArray(command.args) ? command.args.join(' ') : '')).trim();

         // Konfigurasi default packname & author
         let pack = ctx.config.get('autoSticker.packname', 'Bot Sticker');
         let author = ctx.config.get('autoSticker.author', 'Developer');
         let topText = '';
         let bottomText = '';

         // Deteksi akurat apakah perintah yang dipanggil adalah .swm / .wm
         const rawText = command.text || command.raw?.text || '';
         const isWm = /^[.#!/>]?(swm|wm)\b/i.test(rawText) || ['swm', 'wm'].includes(command.command);

         if (isWm) {
            // Format .swm / .wm -> Packname | Author
            console.log(query)
            if (query) {
               const parts = query.split('|').map((s) => s.trim());
               if (parts[0]) pack = parts[0];
               if (parts[1]) author = parts[1];
            }
         } else {
            // Format .smeme -> Top | Bottom  atau  Top | Bottom | Packname | Author
            if (query) {
               const parts = query.split('|').map((s) => s.trim());
               if (parts.length === 1) {
                  bottomText = parts[0];
               } else if (parts.length >= 2) {
                  topText = parts[0];
                  bottomText = parts[1];
                  if (parts[2]) pack = parts[2];
                  if (parts[3]) author = parts[3];
               }
            }
         }

         // Render teks meme menggunakan sharp jika terdapat topText atau bottomText
         if (topText || bottomText) {
            const sharp = (await import('sharp')).default;
            const isAnimatedMedia = ['gif', 'video', 'sticker'].includes(kind);
            
            const metadata = await sharp(pureBuffer, isAnimatedMedia ? { animated: true } : {}).metadata();
            const width = metadata.width || 512;
            const height = metadata.pageHeight || metadata.height || 512;
            const isAnimated = Boolean(metadata.pages && metadata.pages > 1);

            const svgOverlay = Buffer.from(createMemeSvg(width, height, topText, bottomText));

            pureBuffer = await sharp(pureBuffer, { animated: isAnimated })
               .composite([{ input: svgOverlay, top: 0, left: 0 }])
               .toBuffer();
         }

         // Buat stiker akhir dengan menyuntikkan pack & author ke metadata EXIF
         const finalStickerBuffer = await ctx.utils.sticker.createSticker(pureBuffer, {
            pack,
            author,
         });

         await command.reply({ type: 'sticker', media: finalStickerBuffer, mimetype: 'image/webp' });
      } catch (error) {
         ctx.logger.error('smeme command failed', {
            error: error instanceof Error ? error.message : String(error),
         });
         await command.reply('Failed to process sticker/meme from that media.');
      }
   },
};