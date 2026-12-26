// thumbs.mjs [ids…]: photographs every board in the real renderer → plates/<id>/thumb.jpg (needs the dev server and playwright-core)
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
const { chromium } = createRequire((process.env.GAME_TOOLS || fileURLToPath(new URL('../../game-tools', import.meta.url))) + '/playwright/')('playwright-core')
const ids = process.argv.length > 2 ? process.argv.slice(2) : JSON.parse(readFileSync('levels/index.json'))
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 640, height: 400 }, deviceScaleFactor: 1 })
for (const i of ids) { await p.goto(`http://127.0.0.1:8123/src/render/dev.html?plate=${i}&level=${i}&t=5`); const ok = await p.waitForFunction(() => document.title === 'ready', null, { timeout: 30000 }).catch(() => 0); if (!ok) { console.log('skip', i); continue } writeFileSync(`plates/${i}/thumb.jpg`, await p.screenshot({ type: 'jpeg', quality: 82 })) }
await b.close()
