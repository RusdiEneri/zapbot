import { matchPrefix, parseCommand } from '#utils/helper.js';
import { handleStatusEvent } from './status.js';

/**
 * @type {import('#types').BotEventModule}
 */
export default {
   name: 'message',

   /** @param {import('#types').BotContext} ctx */
   register(ctx) {
      ctx.events.on(
         'raw_message',
         async (/** @type {import('zapo-js').WaIncomingMessageEvent} */ event) => {
            const messageContext = ctx.utils.parseMessage(event, ctx);

            try {
               await ctx.middleware.execute(messageContext);
            } catch (error) {
               ctx.events.emit('error', error);
               return;
            }

            ctx.events.emit('messageCreate', messageContext);
            ctx.events.emit('message', messageContext);

            // 1. CEGAT STATUS WHATSAPP (Auto Read, React, Forward Telegram)
            if (messageContext.isStatus) {
               ctx.events.emit('status', messageContext);
               await handleStatusEvent(messageContext);
               return; // Hentikan alur agar status tidak diproses sebagai command
            }

            // 2. FILTER PESAN CHAT BIASA
            if (messageContext.fromMe || !messageContext.text) return;

            const prefixes = ctx.config.getPrefixes();
            const prefix = matchPrefix(messageContext.text, prefixes);
            if (!prefix) return;

            const { command, args } = parseCommand(messageContext.text, prefix);
            if (!command || !ctx.commands.has(command)) return;

            // 3. KONSTRUKSI COMMAND CONTEXT DENGAN QUERY STRING
            const query = args.join(' ');
            const commandContext = { ...messageContext, prefix, command, args, query };

            ctx.events.emit('command', commandContext);

            try {
               await ctx.commands.dispatch(commandContext);
            } catch (cmdError) {
               ctx.logger.error(`Command "${command}" failed during execution`, {
                  error: cmdError instanceof Error ? cmdError.message : String(cmdError),
               });
            }
         },
      );
   },
};