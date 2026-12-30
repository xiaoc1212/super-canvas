import path from 'path';
import { createRequire } from 'module';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const require = createRequire(import.meta.url);
const { fetchLinkMetadata } = require('./electron/linkMetadata.cjs');

function localLinkPreviewPlugin(): Plugin {
  return {
    name: 'super-canvas-link-preview',
    configureServer(server) {
      server.middlewares.use('/api/link-preview', async (req, res) => {
        try {
          const parsed = new URL(req.url || '/', 'http://127.0.0.1');
          const target = parsed.searchParams.get('url') || '';
          const result = await fetchLinkMetadata(target);
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify(result));
        } catch (err: any) {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ ok: false, blocked: false, error: err?.message || 'Fetch failed' }));
        }
      });
    },
  };
}

export default defineConfig(() => {
    return {
      base: process.env.VITE_BASE_URL || '/',
      build: {
        emptyOutDir: true,
        rollupOptions: {
          input: {
            main: path.resolve(__dirname, 'index.html'),
          },
          output: {
            manualChunks: (id: string) => {
              if (!id.includes('node_modules')) return;
              if (
                id.includes('react-markdown') ||
                id.includes('remark-gfm') ||
                id.includes('remark-') ||
                id.includes('rehype-') ||
                id.includes('micromark') ||
                id.includes('mdast') ||
                id.includes('hast') ||
                id.includes('unified') ||
                id.includes('vfile')
              ) {
                return 'markdown-vendor';
              }
              if (
                id.includes('tiptap') ||
                id.includes('prosemirror') ||
                id.includes('orderedmap') ||
                id.includes('w3c-keyname') ||
                id.includes('rope-sequence') ||
                id.includes('crelt') ||
                id.includes('markdown-it') ||
                id.includes('linkifyjs')
              ) {
                return 'editor-vendor';
              }
              if (
                id.includes('lowlight') ||
                id.includes('highlight.js')
              ) {
                return 'highlight-vendor';
              }
              if (
                id.includes('@radix-ui') ||
                id.includes('radix-ui') ||
                id.includes('@floating-ui')
              ) {
                return 'ui-vendor';
              }
              if (
                id.includes('node_modules/motion/') ||
                id.includes('node_modules/motion-dom/') ||
                id.includes('node_modules/motion-utils/')
              ) {
                return 'motion-vendor';
              }
              if (id.includes('node_modules/lucide-react/')) {
                return 'icons-vendor';
              }
              if (
                id.includes('node_modules/react/') ||
                id.includes('node_modules/react-dom/') ||
                id.includes('node_modules/scheduler/')
              ) {
                return 'react-vendor';
              }
              return 'vendor';
            },
          },
        },
      },
      server: {
        port: 3333,
        strictPort: true, // 强制只使用 3333，如果占用直接报错/退出，绝不顺延
        host: '127.0.0.1',
        proxy: {
          // B站图片代理 - 解决封面防盗链/Referer 导致的空白预览
          '/api/bilibili-image': {
            target: 'https://i0.hdslb.com',
            changeOrigin: true,
            rewrite: (requestPath: string) => requestPath.replace(/^\/api\/bilibili-image/, ''),
            headers: {
              'Referer': 'https://www.bilibili.com',
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',
            },
          },
          // B站 API 代理 - 解决 CORS 和 Referer 问题
          '/api/bilibili': {
            target: 'https://api.bilibili.com',
            changeOrigin: true,
            rewrite: (path: string) => path.replace(/^\/api\/bilibili/, ''),
            headers: {
              'Referer': 'https://www.bilibili.com',
              'Origin': 'https://www.bilibili.com',
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',
            },
          },
        },
      },
      plugins: [tailwindcss(), react(), localLinkPreviewPlugin()],
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
        }
      }
    };
});
