import { rename, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

const PRESETS_PATH = fileURLToPath(new URL('../src/features/visual/postprocessing/dither/presets/ditherPresets.json', import.meta.url));
const MAX_BODY_BYTES = 1_000_000;

// 调试预设的唯一持久化出口：写入项目内的 JSON，所有客户端读取同一份数据。
export function ditherPresets(): Plugin {
  return {
    name: 'dither-presets',
    configureServer(server) {
      server.middlewares.use('/__dither-presets', (request, response) => {
        if (request.method !== 'POST') {
          response.statusCode = 405;
          response.end();
          return;
        }

        let body = '';
        let tooLarge = false;
        request.on('data', (chunk: Buffer) => {
          body += chunk;
          if (body.length > MAX_BODY_BYTES) {
            tooLarge = true;
            request.destroy();
          }
        });
        request.on('end', () => {
          if (tooLarge) return;
          void (async () => {
            try {
              const presets: unknown = JSON.parse(body);
              if (!Array.isArray(presets) || presets.some((preset) => typeof preset !== 'object' || preset === null)) {
                throw new Error('Presets must be an array of objects.');
              }
              const temporaryPath = `${PRESETS_PATH}.tmp`;
              await writeFile(temporaryPath, `${JSON.stringify(presets, null, 2)}\n`, 'utf8');
              await rename(temporaryPath, PRESETS_PATH);
              response.statusCode = 204;
              response.end();
            } catch (error) {
              response.statusCode = 400;
              response.end(error instanceof Error ? error.message : 'Invalid presets.');
            }
          })();
        });
      });
    },
  };
}
