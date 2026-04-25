import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(() => {
    return {
      build: {
        emptyOutDir: true,
        rollupOptions: {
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
                id.includes('vfile') ||
                id.includes('prism-react-renderer')
              ) {
                return 'markdown-vendor';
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
        port: 3000,
        host: '0.0.0.0',
        proxy: {
          // B站 API 代理 - 解决 CORS 和 Referer 问题
          '/api/bilibili': {
            target: 'https://api.bilibili.com',
            changeOrigin: true,
            rewrite: (path: string) => path.replace(/^\/api\/bilibili/, ''),
            headers: {
              'Referer': 'https://www.bilibili.com',
              'Origin': 'https://www.bilibili.com',
            },
          },
          // LLM API 代理 - 转发到 AI Provider（OpenAI/DeepSeek/自定义）
          '/api/llm': {
            target: 'https://api.openai.com', // 默认目标（会被动态覆盖）
            changeOrigin: true,
            rewrite: (path: string) => path.replace(/^\/api\/llm/, ''),
            configure: (proxy: any) => {
              proxy.on('proxyReq', (proxyReq: any, req: any) => {
                // 从自定义 header 读取真实目标 baseUrl，动态修改 host
                const targetBase = req.headers['x-target-base'];
                if (targetBase) {
                  try {
                    const url = new URL(targetBase);
                    proxyReq.setHeader('host', url.host);
                    // 移除自定义 header，不发送给上游
                    proxyReq.removeHeader('x-target-base');
                  } catch { /* ignore */ }
                }
              });
              // 动态路由：根据 X-Target-Base 修改 proxy 目标
              proxy.on('start', (req: any, _res: any, target: any) => {
                const targetBase = req.headers?.['x-target-base'];
                if (targetBase) {
                  try {
                    const url = new URL(targetBase);
                    target.protocol = url.protocol;
                    target.host = url.host;
                    target.hostname = url.hostname;
                    target.port = url.port;
                  } catch { /* ignore */ }
                }
              });
            },
          },
        },
      },
      plugins: [react()],
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
        }
      }
    };
});
