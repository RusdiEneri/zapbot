import path from 'node:path';
import fs from 'node:fs'; // Tambah core module fs untuk file watching
import { loadDefaultExports } from '#utils/loader.js';

/** @typedef {import('#types').BotPlugin} BotPlugin */
/** @typedef {import('#types').LoadedPlugin} LoadedPlugin */
/** @typedef {import('#types').BotContext} BotContext */

export class PluginManager {
   /**
    * @param {{ directory: string, commands: import('#core/CommandManager.js').CommandManager, logger: import('#core/Logger.js').Logger, buildContext: () => BotContext }} options
    */
   constructor({ directory, commands, logger, buildContext }) {
      this.directory = directory;
      this.commands = commands;
      this.logger = logger.child({ scope: 'PluginManager' });
      this.buildContext = buildContext;
      /** @type {Map<string, LoadedPlugin>} */
      this.loaded = new Map();
      this.isWatching = false;
   }

   async load() {
      const files = await loadDefaultExports(this.directory);
      for (const { filePath, module: plugin } of files) {
         await this.registerPlugin(plugin, filePath);
      }
      this.logger.success(`Loaded ${this.loaded.size} plugin(s) from ${this.directory}`);
      
      // Otomatis aktifkan watcher jika tidak dalam mode produksi
      if (process.env.NODE_ENV !== 'production') {
         this.watch();
      }
   }

   /**
    * Mengaktifkan Hot Reload Watcher secara rekursif pada direktori plugin
    */
   watch() {
      if (this.isWatching) return;
      this.isWatching = true;

      fs.watch(this.directory, { recursive: true }, async (eventType, filename) => {
         if (!filename || !filename.endsWith('.js')) return;

         const filePath = path.join(this.directory, filename);

         if (eventType === 'change' || eventType === 'rename') {
            try {
               if (fs.existsSync(filePath)) {
                  this.logger.info(`[🔌 HOT-RELOAD] Perubahan terdeteksi pada: ${filename}`);
                  
                  // Load ulang modul dengan ESM Cache-Busting
                  const fileUrl = `file://${filePath}?update=${Date.now()}`;
                  const pluginModule = await import(fileUrl);
                  const newPlugin = pluginModule.default;

                  if (newPlugin?.name) {
                     // Bersihkan registrasi plugin lama terlebih dahulu
                     this.unregisterPlugin(newPlugin.name);
                     // Daftarkan ulang plugin yang baru dimuat
                     await this.registerPlugin(newPlugin, filePath);
                  }
               } else {
                  // Jika berkas dihapus fisik dari disk
                  this.handleFileDeletion(filePath);
               }
            } catch (err) {
               this.logger.error(`[❌ HOT-RELOAD] Gagal memuat ulang berkas ${filename}`, {
                  error: err instanceof Error ? err.message : String(err),
               });
            }
         }
      });

      this.logger.success(`[🔌 HOT-RELOAD] Watcher aktif di ${this.directory}`);
   }

   /**
    * Menghapus instansiasi plugin lama dari CommandManager dan PluginManager cache
    * @param {string} pluginName 
    */
   unregisterPlugin(pluginName) {
      const existing = this.loaded.get(pluginName);
      if (!existing) return;

      // Unregister command lama dari CommandManager agar tidak duplikat/bentrok
      if (existing.plugin.type === 'command' && existing.plugin.commands) {
         if (typeof this.commands.unregister === 'function') {
            this.commands.unregister(existing.plugin);
         } else if (this.commands.commands instanceof Map) {
            // Fallback manual jika CommandManager kamu menggunakan Map bernama 'commands'
            for (const cmd of existing.plugin.commands) {
               this.commands.commands.delete(cmd);
            }
         }
      }

      this.loaded.delete(pluginName);
   }

   /**
    * Menangani pembersihan state jika berkas plugin dihapus dari disk
    * @param {string} filePath 
    */
   handleFileDeletion(filePath) {
      for (const [name, loadedPlugin] of this.loaded.entries()) {
         if (loadedPlugin.filePath === filePath) {
            this.unregisterPlugin(name);
            this.logger.warn(`[🔌 HOT-RELOAD] Plugin "${name}" dihapus karena berkas fisik dihilangkan.`);
            break;
         }
      }
   }

   /**
    * @param {BotPlugin} plugin
    * @param {string} filePath
    */
   async registerPlugin(plugin, filePath) {
      if (!plugin?.name || typeof plugin.init !== 'function') {
         this.logger.warn(
            `Skipping ${filePath} — does not default-export a valid BotPlugin (missing name/init).`,
         );
         return;
      }

      if (plugin.enabled === false) {
         this.logger.info(`Skipping disabled plugin "${plugin.name}"`);
         return;
      }

      if (
         plugin.type === 'command' &&
         (!plugin.commands?.length || typeof plugin.execute !== 'function')
      ) {
         this.logger.warn(
            `Plugin "${plugin.name}" is type "command" but is missing commands[] or execute() — skipped.`,
         );
         return;
      }

      const category =
         path.relative(this.directory, path.dirname(filePath)).split(path.sep).join('/') ||
         'general';
      const ctx = this.buildContext();

      try {
         await plugin.init(ctx);
      } catch (error) {
         this.logger.error(`Plugin "${plugin.name}" threw during init()`, {
            error: error instanceof Error ? error.message : String(error),
         });
         return;
      }

      if (plugin.type === 'command') {
         this.commands.register(plugin);
      }

      this.loaded.set(plugin.name, { plugin, category, filePath });
      this.logger.info(`Plugin loaded: ${plugin.name} (${plugin.type}) [${category}]`);
   }

   /** @returns {LoadedPlugin[]} */
   list() {
      return [...this.loaded.values()];
   }

   /** @param {string} name */
   get(name) {
      return this.loaded.get(name);
   }

   count() {
      return this.loaded.size;
   }
}

export default PluginManager;