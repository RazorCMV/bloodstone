// node bench.mjs [RUNS]: the whole command, start to exit, in turns; medians in ms. Source env.sh first.
import { spawnSync } from 'node:child_process'; import { mkdirSync, writeFileSync } from 'node:fs';
mkdirSync("test-results-bench", { recursive: true });
const runs = Number(process.argv[2] ?? 7);
const kinds = {
  bloodwright: ['node_modules/.bin/bloodwright', 'test'],
  'stock playwright': ['node_modules/.bin/playwright', 'test'],
  'blood browser, launched': ['node_modules/.bin/playwright', 'test', '-c', 'bb.config.ts'],
};
const names = Object.keys(kinds).filter(k => !process.env.ONLY || process.env.ONLY.split(',').includes(k));
const out = Object.fromEntries(names.map(k => [k, { ms: [], failed: 0 }]));
for (let i = 0; i < runs; i++) for (const k of i % 2 ? [...names].reverse() : names) {
  const t = performance.now(), [cmd, ...args] = kinds[k];
  const r = spawnSync(cmd, [...args, ...(process.env.ARGS?.split(" ") ?? [])], { encoding: 'utf8' });
  out[k].ms.push(Math.round(performance.now() - t));
  if (r.status || !/^ *\d+ passed(?!, [1-9])/m.test(r.stdout + r.stderr)) { out[k].failed++; writeFileSync(`test-results-bench/fail-${k.replace(/\W+/g, '-')}-${i}.log`, r.stdout + r.stderr); }
}
for (const k of names) { const s = [...out[k].ms].sort((a, b) => a - b); console.log(k, 'median', s[s.length >> 1], 'min', s[0], 'max', s.at(-1), 'failed runs', out[k].failed, JSON.stringify(out[k].ms)); }
