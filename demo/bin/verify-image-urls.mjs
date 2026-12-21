#!/usr/bin/env node
/* Verifies every entry in seed/catalog/image-urls.json returns HTTP 200 with an image content type. */
import { readFileSync } from 'node:fs';

const file = new URL('../seed/catalog/image-urls.json', import.meta.url);
const entries = Object.entries(JSON.parse(readFileSync(file, 'utf8')));
let failed = 0;

for (const [name, url] of entries) {
  // eslint-disable-next-line no-await-in-loop
  const res = await fetch(`${url}/as/${name}`, { method: 'GET' });
  const type = res.headers.get('content-type') || '';
  const ok = res.status === 200 && type.startsWith('image/');
  if (!ok) failed += 1;
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${res.status} ${type} ${name}`);
}

console.log(`${entries.length - failed}/${entries.length} OK`);
process.exit(failed ? 1 : 0);
