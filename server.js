// Sert le site et garde les données à jour. Aucune dépendance.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { extname } from 'node:path';
import { update } from './update.js';

const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const FILES = new Set(['/index.html', '/style.css', '/app.js', '/stats.js', '/model.js', '/live.js', '/history.json', '/icon.svg', '/icon.png', '/data/season.json']);
const PORT = process.env.PORT || 3000;

createServer(async (req, res) => {
  const path = req.url.split('?')[0].replace(/^\/$/, '/index.html');
  if (!FILES.has(path)) return res.writeHead(404).end('Introuvable');
  try {
    const body = gzipSync(await readFile(new URL('./public' + path, import.meta.url)));
    res.writeHead(200, { 'content-type': TYPES[extname(path)] + '; charset=utf-8', 'content-encoding': 'gzip', 'cache-control': 'no-cache' }).end(body);
  } catch { res.writeHead(503).end('Données en cours de chargement'); }
}).listen(PORT, () => console.log(`http://localhost:${PORT}`));

let lastFull = 0;
async function loop() {
  const full = Date.now() - lastFull > 6 * 3600e3;
  try { await update({ full }); if (full) lastFull = Date.now(); }
  catch (e) { console.error('Mise à jour impossible :', e.message); }
  setTimeout(loop, 60e3);
}
loop();
