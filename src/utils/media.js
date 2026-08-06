/** @typedef {import('zapo-js').Proto.IMessage} IMessage */
/** @typedef {import('#types').MessageKind} MessageKind */

import { getContentType } from 'zapo-js';

/**
 * Helper internal untuk mengupas lapisan pembungkus pesan (View Once / Ephemeral)
 * @param {IMessage | null | undefined} message
 * @returns {IMessage | null | undefined}
 */
function unwrapMessage(message) {
   if (!message) return null;
   if (message.viewOnceMessage?.message) return unwrapMessage(message.viewOnceMessage.message);
   if (message.viewOnceMessageV2?.message) return unwrapMessage(message.viewOnceMessageV2.message);
   if (message.ephemeralMessage?.message) return unwrapMessage(message.ephemeralMessage.message);
   if (message.documentWithCaptionMessage?.message) return unwrapMessage(message.documentWithCaptionMessage.message);
   return message;
}

/**
 * Mengesktrak teks mentah dari berbagai tipe objek pesan
 * @param {IMessage | null | undefined} message
 * @returns {string}
 */
export function extractText(message) {
   const unwrapped = unwrapMessage(message);
   if (!unwrapped) return '';
   
   const contentType = getContentType(unwrapped);
   if (!contentType) return '';

   return (
      unwrapped.conversation ??
      unwrapped.extendedTextMessage?.text ??
      unwrapped[contentType]?.caption ??
      unwrapped[contentType]?.text ?? // Fallback untuk beberapa modul text berbasis objek lain
      ''
   ).trim();
}

/**
 * Menentukan jenis/klasifikasi jenis media dari payload pesan
 * @param {IMessage | null | undefined} message
 * @returns {MessageKind}
 */
export function getMessageKind(message) {
   const unwrapped = unwrapMessage(message);
   if (!unwrapped) return 'unknown';

   if (unwrapped.conversation || unwrapped.extendedTextMessage) return 'text';
   if (unwrapped.imageMessage) return 'image';
   if (unwrapped.videoMessage) return unwrapped.videoMessage.gifPlayback ? 'gif' : 'video';
   if (unwrapped.audioMessage) return unwrapped.audioMessage.ptt ? 'ptt' : 'audio';
   if (unwrapped.documentMessage) return 'document';
   if (unwrapped.stickerMessage) return 'sticker';
   if (unwrapped.pollCreationMessage || unwrapped.pollCreationMessageV2 || unwrapped.pollCreationMessageV3) return 'poll';
   if (unwrapped.locationMessage) return 'location';
   if (unwrapped.contactMessage || unwrapped.contactsArrayMessage) return 'contact';
   if (unwrapped.liveLocationMessage) return 'live_location';
   if (unwrapped.groupInviteMessage) return 'group_invite';
   if (unwrapped.stickerPackMessage) return 'sticker_pack';
   if (unwrapped.callLogMessage) return 'call_log';
   if (unwrapped.reactionMessage) return 'reaction';
   if (unwrapped.editedMessage || unwrapped.protocolMessage) return 'edited';
   if (unwrapped.albumMessage) return 'album';
   if (unwrapped.templateMessage || unwrapped.highlyStructuredMessage) return 'template';
   
   return 'unknown';
}

/**
 * Mengetahui apakah suatu pesan mengandung payload unduhan berkas biner/media
 * @param {IMessage | null | undefined} message
 * @returns {boolean}
 */
export function hasMedia(message) {
   return ['image', 'video', 'gif', 'audio', 'ptt', 'document', 'sticker'].includes(
      getMessageKind(message),
   );
}

/**
 * Mengambil durasi media video/audio
 * @param {IMessage | null | undefined} message
 * @returns {number | undefined}
 */
export function getMediaDurationSeconds(message) {
   const unwrapped = unwrapMessage(message);
   const seconds = unwrapped?.videoMessage?.seconds ?? unwrapped?.audioMessage?.seconds;
   return typeof seconds === 'number' ? seconds : undefined;
}

/**
 * Mengambil tipe Mime berkas media
 * @param {IMessage | null | undefined} message
 * @returns {string | undefined}
 */
export function getMediaMimetype(message) {
   const unwrapped = unwrapMessage(message);
   if (!unwrapped) return undefined;
   
   const contentType = getContentType(unwrapped);
   return unwrapped?.[contentType]?.mimetype ?? undefined;
}

/**
 * Memvalidasi stiker bergerak
 * @param {IMessage | null | undefined} message
 * @returns {boolean}
 */
export function isAnimatedSticker(message) {
   const unwrapped = unwrapMessage(message);
   return Boolean(unwrapped?.stickerMessage?.isAnimated);
}

/**
 * Mengambil contextInfo dari berbagai macam tipe payload sub-pesan
 * @param {IMessage | null | undefined} message
 * @returns {import('zapo-js').Proto.IContextInfo | undefined}
 */
export function getContextInfo(message) {
   const unwrapped = unwrapMessage(message);
   if (!unwrapped) return undefined;
   
   const contentType = getContentType(unwrapped);
   if (!contentType) return undefined;

   // Cek apakah data contextInfo berada di dalam objek modul spesifik atau di root kontainer pesan
   return unwrapped?.[contentType]?.contextInfo ?? unwrapped?.contextInfo ?? undefined;
}

/**
 * Mengambil objek pesan yang dikutip / di-reply
 * @param {IMessage | null | undefined} message
 * @returns {IMessage | undefined}
 */
export function getQuotedMessage(message) {
   return getContextInfo(message)?.quotedMessage ?? undefined;
}

/**
 * Mengambil array dari JID yang di-tag/disebut di dalam chat pesan
 * @param {IMessage | null | undefined} message
 * @returns {string[]}
 */
export function getMentionedJids(message) {
   return /** @type {string[]} */ (getContextInfo(message)?.mentionedJid ?? []);
}