import telegram from '#utils/telegram.js';

function cleanJid(jid = '') {
   if (!jid || typeof jid !== 'string') return '';
   return jid.replace(/:[0-9]+@/, '@').trim();
}

function mapToTelegramType(kind) {
   switch (kind) {
      case 'image': return 'photo';
      case 'gif':
      case 'video': return 'video';
      case 'ptt': return 'voice';
      case 'audio': return 'audio';
      case 'sticker': return 'sticker';
      case 'document': return 'document';
      default: return 'photo';
   }
}

export async function handleStatusEvent(m) {
   const { ctx } = m;

   if (!m.isStatus || m.fromMe) return;

   const rawKey = m.raw?.key || m.key || {};
   const rawParticipant = rawKey.participant || m.senderJid || m.senderNumber || '';
   const participantJid = cleanJid(rawParticipant.includes('@') ? rawParticipant : `${rawParticipant}@s.whatsapp.net`);

   const statusId = m.id || rawKey.id;
   if (!statusId || !participantJid) return;

   const client = ctx.client || ctx.wa; // instance WaClient

   const statusKey = {
      remoteJid: 'status@broadcast',
      id: statusId,
      fromMe: false,
      participant: participantJid,
   };

   // 1. READ RECEIPT — lewat coordinator message, bukan client langsung
   try {
      await client.message.sendReceipt(
         'status@broadcast',
         [statusId],
         { type: 'read', participant: participantJid }
      );
   } catch (err) {
      if (!err.message?.includes('signal session') && !err.message?.includes('timeout')) {
         ctx.logger.error('Gagal mengirim read receipt status', { error: err.message });
      }
   }

   // 2. REACT STATUS — reaksi adalah content type 'reaction' di client.message.send
   const reactEnv = process.env.BOT_REACT_STATUS;
   if (reactEnv) {
      const emojis = reactEnv.split(',').map((e) => e.trim()).filter(Boolean);
      if (emojis.length > 0) {
         const randomEmoji = emojis[Math.floor(Math.random() * emojis.length)];
         try {
            await client.message.send(participantJid, {
               type: 'reaction',
               emoji: randomEmoji,
               target: statusKey,
            });
         } catch (err) {
            if (!err.message?.includes('signal session') && !err.message?.includes('timeout')) {
               ctx.logger.error('Gagal kirim reaksi ke status', { error: err.message });
            } else {
               ctx.logger.warn('Reaksi status dilewati (Sesi Signal WA sedang tidak sinkron/timeout).');
            }
         }
      }
   }

   // 3. FORWARD KE TELEGRAM — ini gak bergantung sendMessage/sendReceipt, jadi aman
   const tgToken = process.env.TELEGRAM_TOKEN;
   const tgChatId = process.env.TELEGRAM_CHAT_ID;

   if (tgToken && tgChatId) {
      try {
         const name = m.pushName || m.senderNumber;
         const timeStr = new Date(m.timestamp * 1000).toLocaleString('id-ID', {
            timeZone: 'Asia/Jakarta',
         });

         const caption = `<b>From :</b> <a href="https://wa.me/${m.senderNumber}">@${name}</a>\n<b>Date :</b> ${timeStr}${
            m.text ? `\n\n<b>Caption :</b>\n${m.text}` : ''
         }`;

         if (m.isMedia) {
            const mediaRaw = await m.download();
            if (!mediaRaw) return;

            const mediaBuffer = Buffer.isBuffer(mediaRaw) ? mediaRaw : Buffer.from(mediaRaw);
            const tgType = mapToTelegramType(m.type);

            await telegram.send(tgChatId, mediaBuffer, {
               caption,
               type: tgType,
               parse_mode: 'HTML',
            });
         } else {
            await telegram.send(tgChatId, caption, {
               type: 'text',
               parse_mode: 'HTML',
            });
         }
      } catch (err) {
         ctx.logger.error('Gagal meneruskan status ke Telegram', { error: err.message });
      }
   }
}

export default handleStatusEvent;