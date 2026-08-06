import util from 'util';

/**
 * @type {import('#types').BotPlugin}
 */
export default {
   name: 'eval',
   type: 'command',
   commands: ['ev', 'eval', '>', 'x'],
   description: 'Evaluate JavaScript code directly during runtime (Testing Mode)',

   /** @param {import('#types').BotContext} ctx */
   init(ctx) {
      ctx.logger.debug('eval plugin initialized');
   },

   /** @param {import('#types').CommandContext} command */
   async execute(command) {
      const { ctx } = command;

      // Prioritaskan query/args agar prefix (.eval, .ev, >) tidak terbawa ke parser JS
      let code = command.query || (Array.isArray(command.args) ? command.args.join(' ') : '');

      // Fallback bersihkan prefix/nama command jika command.text terpaksa terbaca
      if (!code && command.text) {
         code = command.text.replace(/^[.#!/>]?(eval|ev|x|>)\s*/i, '');
      }

      code = code.trim();

      if (!code) {
         await command.reply('Masukkan kode JavaScript yang ingin dievaluasi.');
         return;
      }

      let result;
      try {
         // Shortcut variabel lokal untuk mempermudah debugging
         const c = command;
         const bot = ctx;
         const client = ctx.client;

         // Otomatis tambahkan 'return' jika berupa single statement agar ada nilainya
         const formattedCode = /await|return|let|const|var|if|for|while/i.test(code)
            ? code
            : `return ${code}`;

         result = await eval(`(async () => { ${formattedCode} })()`);
      } catch (error) {
         // Fallback coba jalankan kode asli tanpa auto-return jika terjadi kesalahan sintaks
         try {
            result = await eval(`(async () => { ${code} })()`);
         } catch (retryError) {
            result = retryError instanceof Error ? retryError.stack : String(retryError);
         }
      }

      // Format output menggunakan util
      let output = typeof result === 'string' ? result : util.format(result);

      if (output.length > 4000) {
         await command.reply(output.substring(0, 4000) + '\n\n... (Output truncated)');
      } else {
         await command.reply(output);
      }
   },
};