import path from 'path';
import fs from 'fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import babel, { defineRolldownBabelPreset } from '@rolldown/plugin-babel';
import tailwindcss from '@tailwindcss/vite';
import { compression } from 'vite-plugin-compression2';

const reactCompilerRolldownPreset = defineRolldownBabelPreset({
  preset: () => ({
    plugins: ['babel-plugin-react-compiler'],
  }),
  rolldown: {
    filter: {
      code: /forwardRef|memo|\b(?:[A-Z]|use[A-Z0-9])/,
    },
    applyToEnvironmentHook: (env) => env.config.consumer === 'client',
    optimizeDeps: {
      include: ['react/compiler-runtime'],
    },
  },
});

/**
 * Automatically stamps dist/version.json, dist/index.html, and dist/service-worker.js
 * with a unique build version on every `npm run build`, ensuring existing users receive
 * updates seamlessly without losing offline Quran texts or Mushaf caches.
 */
function autoVersionStampPlugin(): Plugin {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const buildId = `1.2.${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}.${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}`;

  return {
    name: 'auto-version-stamp',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace(
        /const APP_BUILD_VER = ['"][^'"]+['"];/,
        `const APP_BUILD_VER = '${buildId}';`
      );
    },
    closeBundle() {
      try {
        const distDir = path.resolve(import.meta.dirname, 'dist');
        if (!fs.existsSync(distDir)) return;

        // 1. Write fresh dist/version.json
        const versionFile = path.join(distDir, 'version.json');
        fs.writeFileSync(
          versionFile,
          JSON.stringify({ v: buildId, builtAt: now.toISOString() }) + '\n',
          'utf-8'
        );

        // 2. Stamp dist/service-worker.js with matching STATIC_CACHE_NAME and the files it must save for offline use
        const offlineAssets = fs
          .readdirSync(path.join(distDir, 'assets'))
          .filter(f => /\.(js|css)$/.test(f))
          .map(f => `./assets/${f}`);
        const swFile = path.join(distDir, 'service-worker.js');
        if (fs.existsSync(swFile)) {
          let swContent = fs.readFileSync(swFile, 'utf-8');
          swContent = swContent.replace(
            /const STATIC_CACHE_NAME = ['"][^'"]+['"];/,
            `const STATIC_CACHE_NAME = 'qran-top-static-${buildId}';`
          );
          swContent = swContent.replace('const BUILD_ASSETS = [];', `const BUILD_ASSETS = ${JSON.stringify(offlineAssets)};`);
          fs.writeFileSync(swFile, swContent, 'utf-8');
        }

        console.log(`[auto-version-stamp] Stamped build version: ${buildId} (${offlineAssets.length} files saved for offline)`);
      } catch (err) {
        console.warn('[auto-version-stamp] Failed to stamp build version:', err);
      }
    }
  };
}

export default defineConfig(() => {
  return {
    server: {
      port: 3000,
      host: '0.0.0.0',
      allowedHosts: true,
      hmr: false,
      ws: false,
    },
    plugins: [
      react(),
      babel({
        presets: [reactCompilerRolldownPreset],
        exclude: [
          /node_modules/,
          /\/(data|services|workers|server)\//,
          /\/quran(Index|Partitions)\.ts$/,
          /\/utils\/(?!(?:jummalLoader|lazyRetry)\.ts$).*\.ts$/,
        ],
      }),
      tailwindcss(),
      autoVersionStampPlugin(),
      compression({
        algorithms: ['gzip', 'brotliCompress'],
        exclude: [/version\.json$/, /service-worker\.js$/, /(^|\/)data\/.*\.json$/],
        skipIfLargerOrEqual: true,
        logLevel: 'silent',
      }),
    ],
    define: {},
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      }
    },
    build: {
      chunkSizeWarningLimit: 600,
      rolldownOptions: {
        treeshake: {
          manualPureFunctions: ['console.log', 'console.debug'],
        },
        output: {
          manualChunks(id) {
            if (id.includes('node_modules')) {
              if (id.includes('react') || id.includes('react-dom')) {
                return 'vendor-react';
              }
              return 'vendor';
            }
          }
        }
      }
    }
  };
});
