import { isGroupJid } from 'zapo-js';

import {
   extractText,
   getMessageKind,
   hasMedia,
   getMediaMimetype,
   getMediaDurationSeconds,
   getQuotedMessage,
   getMentionedJids,
} from '#utils/media.js';

/**
 * @param {import('zapo-js').WaIncomingMessageEvent} event
 * @param {import('#types').BotContext} ctx
 * @returns {import('#types').MessageContext}
 */
export function parseMessage(event, ctx) {
   const message = event.message;
   const chatJid = event.key.remoteJidAlt ?? event.key.remoteJid ?? '';
   const senderJid = event.key.participantAlt ?? event.key.participant ?? chatJid;
   const type = getMessageKind(message);
   const quotedMessage = getQuotedMessage(message);

   // Ekstraksi pesan internal untuk penanganan ephemeral / viewOnce
   const messageContent = message?.ephemeralMessage?.message ?? message?.viewOnceMessage?.message ?? message;
   const mediaKey = type ? messageContent?.[`${type}Message`] : null;

   // Ambil contextInfo dari payload pesan (tempat tersimpannya data quoted)
   const contextInfo = mediaKey?.contextInfo ?? messageContent?.extendedTextMessage?.contextInfo ?? messageContent?.contextInfo;

   // -------------------------------------------------------------
   // PARSING DETIL QUOTED MESSAGE (PIRANTI LENGKAP ID & KEY)
   // -------------------------------------------------------------
   let parsedQuoted = undefined;
   if (quotedMessage && contextInfo) {
      const quotedType = getMessageKind(quotedMessage);
      const quotedContent = quotedMessage?.ephemeralMessage?.message ?? quotedMessage?.viewOnceMessage?.message ?? quotedMessage;
      const quotedMediaKey = quotedType ? quotedContent?.[`${quotedType}Message`] : null;

      // Ekstraksi ID & Sender khusus untuk Quoted
      const quotedId = contextInfo.stanzaId ?? '';
      const quotedSenderJid = contextInfo.participantAlt ?? contextInfo.participant ?? (isGroupJid(chatJid) ? '' : chatJid);
      
      // Deteksi ID bot untuk flag fromMe pada quoted
      const botJid = ctx.client?.user?.id || ctx.wa?.user?.id || '';
      const isQuotedFromMe = quotedSenderJid ? quotedSenderJid.split('@')[0] === botJid.split('@')[0] : false;

      // Konstruksi WAKey lengkap untuk quoted message
      const quotedKey = {
         remoteJid: chatJid,
         fromMe: isQuotedFromMe,
         id: quotedId,
         participant: isGroupJid(chatJid) ? quotedSenderJid : undefined
      };

      parsedQuoted = {
         id: quotedId,
         key: quotedKey,
         chatJid,
         senderJid: quotedSenderJid,
         senderNumber: quotedSenderJid ? quotedSenderJid.split('@')[0] : '',
         fromMe: isQuotedFromMe,
         
         // Konten Quoted
         message: quotedMessage,
         type: quotedType,
         text: extractText(quotedMessage),
         isMedia: hasMedia(quotedMessage),
         mimetype: getMediaMimetype(quotedMessage),
         seconds: getMediaDurationSeconds(quotedMessage),
         mentions: getMentionedJids(quotedMessage),

         // Detail Metadata Media Quoted
         mediaDetails: hasMedia(quotedMessage) ? {
            fileLength: quotedMediaKey?.fileLength ? Number(quotedMediaKey.fileLength) : undefined,
            fileName: quotedMediaKey?.fileName ?? undefined,
            caption: quotedMediaKey?.caption ?? undefined,
         } : undefined,

         // SHORTCUT HELPER KHUSUS QUOTED
         delete: () => ctx.wa.sendMessage(chatJid, { delete: quotedKey }),
         react: (text) => ctx.wa.sendMessage(chatJid, { react: { text, key: quotedKey } }),
         download: async () => {
            if (!hasMedia(quotedMessage)) throw new Error('Quoted message contains no media.');
            return await ctx.client.message.downloadBytes(quotedMessage);
         }
      };
   }

   // -------------------------------------------------------------
   // RETURN MAIN MESSAGE CONTEXT
   // -------------------------------------------------------------
   return {
      // 1. DATA KLASIK & INSTANCE MENTAH
      raw: event,
      ctx,
      key: event.key,
      id: event.key.id ?? '',
      timestamp: event.messageTimestamp ? Number(event.messageTimestamp) : Math.floor(Date.now() / 1000),

      // 2. KELOLA JID DAN RELASI CHAT
      chatJid,
      senderJid,
      senderNumber: senderJid.split('@')[0],
      chatNumber: chatJid.split('@')[0],
      isGroup: isGroupJid(chatJid),
      fromMe: Boolean(event.key.fromMe),
      pushName: event.pushName ?? undefined,

      // 3. KONTEN PESAN & QUOTED
      text: extractText(message),
      type,
      isType: (kind) => type === kind,
      mentions: getMentionedJids(message),
      quoted: parsedQuoted, // Menggunakan struktur objek quoted baru

      // 4. STRUKTUR DETAIL MEDIA MAIN MESSAGE
      isMedia: hasMedia(message),
      mimetype: getMediaMimetype(message),
      seconds: getMediaDurationSeconds(message),
      mediaDetails: hasMedia(message) ? {
         fileLength: mediaKey?.fileLength ? Number(mediaKey.fileLength) : undefined,
         fileName: mediaKey?.fileName ?? undefined,
         caption: mediaKey?.caption ?? undefined,
         height: mediaKey?.height ?? undefined,
         width: mediaKey?.width ?? undefined
      } : undefined,

      // 5. PENANDA VALIDASI STATE (SECURITY & BEHAVIOR)
      isViewOnce: Boolean(message?.viewOnceMessage || message?.viewOnceMessageV2),
      isEphemeral: Boolean(message?.ephemeralMessage),
      isStatus: chatJid === 'status@broadcast',
      isEdit: Boolean(message?.editedMessage || type === 'protocolMessage'),

      // 6. DETEKSI REAKSI
      isReaction: type === 'reactionMessage',
      reaction: type === 'reactionMessage' ? {
         text: message?.reactionMessage?.text,
         targetKey: message?.reactionMessage?.key
      } : undefined,

      // 7. SHORTCUT METHOD INTERAKSI MAIN MESSAGE
      send: (content, options) => ctx.wa.sendMessage(chatJid, content, options),
      reply: (content, options) => ctx.wa.reply(event, content, options),
      react: (text) => ctx.wa.sendMessage(chatJid, { react: { text, key: event.key } }),
      delete: () => ctx.wa.sendMessage(chatJid, { delete: event.key }),
      download: async () => {
         if (!hasMedia(message)) throw new Error('No media found in message.');
         return await ctx.client.message.downloadBytes(message);
      }
   };
}

export default parseMessage;