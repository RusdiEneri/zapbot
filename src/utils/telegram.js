import { toCapitalize } from './helper.js';

/**
 * @param {string} chatId
 * @param {Buffer | Uint8Array | string} media
 * @param {Object} options
 * @param {string} options.parse_mode
 * @param {string} options.caption
 * @param {'text' | 'photo' | 'video' | 'audio' | 'document' | 'sticker' | 'voice'} options.type
 * @returns {Promise<Response>}
 */
export async function send(chatId, media = '', options = {}) {
   const type = options.type.replace('image', 'photo').replace('audio', 'voice');

   const DEFAULT_EXTENSIONS = {
      audio: ['audio/mp3', 'mp3'],
      photo: ['image/jpeg', 'jpg'],
      sticker: ['image/webp', 'webp'],
      video: ['video/mp4', 'mp4'],
      document: ['application/pdf', 'pdf'],
      voice: ['audio/ogg', 'ogg'],
      text: ['text/plain', 'txt'],
   };

   const url = `https://api.telegram.org/bot${process.env.TELEGRAM_TOKEN}/send${
      type === 'text' ? 'Message' : toCapitalize(type)
   }`;
   const form = new FormData();

   form.append('chat_id', chatId);
   if (options.parse_mode) form.append('parse_mode', options.parse_mode);
   
   if (type === 'text') {
      form.append(type, media || options.caption);
   } else {
      // P0 FIX: Konversi Uint8Array/ArrayBuffer ke Node.js Buffer murni
      const pureBuffer = media ? (Buffer.isBuffer(media) ? media : Buffer.from(media)) : null;

      if (pureBuffer && pureBuffer.length > 0) {
         const mimeInfo = DEFAULT_EXTENSIONS[type] || ['application/octet-stream', 'bin'];
         form.append(type, new Blob([pureBuffer], { type: mimeInfo[0] }), `file.${mimeInfo[1]}`);
      } else {
         throw new Error('Invalid media input: Buffer is empty or invalid format');
      }

      if (options.caption) form.append('caption', options.caption);
   }

   const res = await fetch(url, {
      method: 'POST',
      body: form,
      headers: {
         Accept: 'application/json',
      },
      signal: AbortSignal.timeout(30000),
   });

   if (!res.ok) {
      const errorText = await res.text();
      throw new Error(`Telegram API error: ${res.status} - ${errorText}`);
   }

   const data = await res.json();
   return data;
}

export default { send };