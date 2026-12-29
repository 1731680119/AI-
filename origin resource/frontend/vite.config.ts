import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// KaTeX 的 CSS 对每款字体都给出 woff2/woff/ttf 三种 src，但 Electron 的 Chromium
// 一定支持 woff2，会优先用它、根本不去请求 woff/ttf。把这两套从产物里剔掉，
// 安装包能小约 2MB，运行时不受影响（CSS 里的回退 url 留着也无妨）。
function trimKatexLegacyFonts() {
  return {
    name: 'trim-katex-legacy-fonts',
    generateBundle(_options: unknown, bundle: Record<string, { type: string }>) {
      for (const [name, asset] of Object.entries(bundle)) {
        if (asset.type === 'asset' && /KaTeX_.*\.(woff|ttf)$/.test(name)) {
          delete bundle[name]
        }
      }
    },
  }
}

export default defineConfig({
  plugins: [react(), trimKatexLegacyFonts()],
  base: './',
  build: {
    // 首屏之外的大块（图片页/设置/Artifact）已由 React.lazy 自动拆成异步 chunk；
    // 这里再把 react 运行时和 KaTeX 单独成块，便于浏览器并行加载与长期缓存。
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        manualChunks: {
          'react-vendor': ['react', 'react-dom'],
          katex: ['katex', 'rehype-katex'],
        },
      },
    },
  },
  server: {
    port: 5180,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8010',
        changeOrigin: true,
      },
    },
  },
})
