import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

/**
 * @type {import('#types').BotPlugin}
 */
export default {
   name: 'exec',
   type: 'command',
   commands: ['$', 'exec'],
   description: 'Execute terminal shell commands directly on the host OS',

   /** @param {import('#types').BotContext} ctx */
   init(ctx) {
      ctx.logger.debug('exec plugin initialized');
   },

   /** @param {import('#types').CommandContext} command */
   async execute(command) {
      const { ctx } = command;

      // P0 SECURITY Note: Fitur ini sangat krusial, pastikan kembalikan filter owner 
      // jika testing selesai agar server aman dari pihak luar.

      // Prioritaskan query/args untuk mendapatkan perintah shell murni
      let shellCommand = command.query || (Array.isArray(command.args) ? command.args.join(' ') : '');

      // Fallback bersihkan prefix/nama command jika command.text terbawa
      if (!shellCommand && command.text) {
         shellCommand = command.text.replace(/^[.#!/>]?(\$|exec)\s*/i, '');
      }

      shellCommand = shellCommand.trim();

      if (!shellCommand) {
         await command.reply('Masukkan perintah shell/terminal yang ingin dijalankan (contoh: $ git status).');
         return;
      }

      try {
         // Eksekusi perintah di CLI sistem operasi secara asynchronous
         const { stdout, stderr } = await execAsync(shellCommand);
         
         // Gabungkan luaran standar dan standar error jika ada
         let output = '';
         if (stdout) output += stdout;
         if (stderr) output += `\n[⚠️ STDERR]\n${stderr}`;

         output = output.trim() || 'Command executed successfully with no output.';

         // P1 PERFORMANCE: Potong teks jika melebihi payload limit pesan WhatsApp
         if (output.length > 4000) {
            await command.reply(output.substring(0, 4000) + '\n\n... (Output truncated)');
         } else {
            await command.reply(output);
         }
      } catch (error) {
         // Tangkap jika terminal mengembalikan exit code error (misal command not found)
         let errOutput = error instanceof Error ? error.message : String(error);
         
         if (errOutput.length > 4000) {
            await command.reply(errOutput.substring(0, 4000) + '\n\n... (Error truncated)');
         } else {
            await command.reply(errOutput);
         }
      }
   },
};