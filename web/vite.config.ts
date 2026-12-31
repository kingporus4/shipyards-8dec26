import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type ProxyOptions } from 'vite';

// The platform API (../platform) runs on :4100 in development; every /api call
// is proxied there so the browser sees one origin and no CORS setup is needed.
const API_TARGET = process.env.SHIPYARDS_API_URL ?? 'http://127.0.0.1:4100';

// An SSE response never ends on its own, and the dev proxy's pipe does not end
// the browser's response when the platform drops the upstream connection (e.g.
// a restart) — which would leave the console stuck on "Live". End it here so
// the browser's EventSource sees the drop and reconnects.
const endOnUpstreamClose: ProxyOptions['configure'] = (proxy) => {
  proxy.on('proxyRes', (proxyRes, _req, res) => {
    const end = () => {
      if (!res.writableEnded) res.end();
    };
    proxyRes.on('aborted', end);
    proxyRes.on('close', end);
  });
};

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: { '/api': { target: API_TARGET, changeOrigin: true, configure: endOnUpstreamClose } },
  },
  preview: {
    port: 4173,
    proxy: { '/api': { target: API_TARGET, changeOrigin: true, configure: endOnUpstreamClose } },
  },
});
