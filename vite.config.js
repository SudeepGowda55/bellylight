import { defineConfig } from 'vite'

// Link previews need full addresses. They are only written when the real one is known:
// SITE_URL=https://example.org npm run build, or automatically on Vercel.
const host = process.env.SITE_URL ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL && `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`)
const site = host?.replace(/\/$/, '')
const share = {
  name: 'share-tags',
  transformIndexHtml(html, { path }) {
    const get = (re) => html.match(re)[1], title = get(/<title>([^<]*)/), text = get(/name="description" content="([^"]*)"/)
    const tags = [['og:title', title], ['og:description', text], ['og:type', 'website']]
    if (site) tags.push(['og:url', `${site}${path.replace('index.html', '')}`], ['og:image', `${site}/og.png`], ['og:image:width', '1200'], ['og:image:height', '627'], ['og:image:alt', 'A glowing clay cat with a brass rod in its neck'])
    return html.replace('<!--share-->', tags.map(([p, c]) => `<meta property="${p}" content="${c}">`).join('\n')
      + (site ? `\n<meta name="twitter:card" content="summary_large_image">\n<meta name="twitter:image" content="${site}/og.png">\n<link rel="canonical" href="${site}${path.replace('index.html', '')}">` : ''))
  },
}

export default defineConfig({
  plugins: [share],
  build: { target: 'es2022', chunkSizeWarningLimit: 900, rolldownOptions: { input: ['index.html', 'how.html'] } },
})
