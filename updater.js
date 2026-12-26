'use strict';
// Sprawdzanie, czy na GitHubie jest nowsze wydanie Radio Wilma Creator.
// Tylko jedno zapytanie GET o najnowsze wydanie; nic o użytkowniku nie jest wysyłane.
const https = require('https');

const REPO = 'sirwilliams77/Radio-Wilma-Creator';
const API = `https://api.github.com/repos/${REPO}/releases/latest`;
const PAGE_PREFIX = `https://github.com/${REPO}/releases`;

// "v0.6.4" / "0.6.4" -> [0, 6, 4]; inne napisy -> null
function parseVersion(v) {
  const m = /^v?(\d{1,4})\.(\d{1,4})\.(\d{1,4})(?:$|[-+])/.exec(String(v == null ? '' : v).trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

// true tylko, gdy `latest` jest wyraźnie nowsza niż `current`
function isNewer(latest, current) {
  const a = parseVersion(latest), b = parseVersion(current);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}

function defaultGet(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers: { 'User-Agent': 'RadioWilmaCreator', Accept: 'application/vnd.github+json' }, timeout: 6000 }, res => {
      let n = 0; const chunks = [];
      res.on('data', c => { n += c.length; if (n > 1048576) { req.destroy(new Error('too_big')); return; } chunks.push(c); });
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString('utf8') }));
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
  });
}

// Zwraca { ok:false } przy każdym problemie (brak sieci, limit GitHuba, zły format); nigdy nie rzuca.
async function checkLatest(current, get = defaultGet) {
  try {
    const r = await get(API);
    if (!r || r.status !== 200) return { ok: false };
    const j = JSON.parse(r.body);
    const tag = j && j.tag_name;
    if (!parseVersion(tag)) return { ok: false };
    const url = (typeof j.html_url === 'string' && j.html_url.startsWith(PAGE_PREFIX + '/')) ? j.html_url : PAGE_PREFIX + '/latest';
    return { ok: true, latest: String(tag).replace(/^v/, ''), url, newer: isNewer(tag, current) };
  } catch (e) {
    return { ok: false };
  }
}

module.exports = { REPO, API, PAGE_PREFIX, parseVersion, isNewer, checkLatest };
