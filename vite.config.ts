import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, '.', '');
    return {
      server: {
        port: 1151,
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
        },
      },
      plugins: [react()],
      define: {
        'process.env.API_KEY': JSON.stringify(env.GEMINI_API_KEY),
        'process.env.GEMINI_API_KEY': JSON.stringify(env.GEMINI_API_KEY)
      },
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
        }
      }
    };
});
