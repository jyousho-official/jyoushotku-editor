import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  plugins: [{
    name: 'local-dev-websocket',
    apply: 'serve',
    transformIndexHtml(html) {
      return html.replace("connect-src 'none'", "connect-src 'self' ws://localhost:* ws://127.0.0.1:*");
    },
  }],
});
