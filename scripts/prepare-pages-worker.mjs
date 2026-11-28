import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const esbuild = require('esbuild');

const NODE_BUILTINS = [
  'fs',
  'path',
  'crypto',
  'stream',
  'util',
  'buffer',
  'events',
  'http',
  'https',
  'url',
  'zlib',
  'os',
  'net',
  'tls',
  'assert',
  'async_hooks',
  'string_decoder',
  'querystring',
  'dns',
  'module',
  'diagnostics_channel',
  'process',
  'tty',
];

const WORKERD_SUPPORTED = [
  'fs',
  'path',
  'crypto',
  'stream',
  'util',
  'buffer',
  'events',
  'http',
  'https',
  'url',
  'zlib',
  'os',
  'net',
  'tls',
  'assert',
  'async_hooks',
  'string_decoder',
  'querystring',
  'dns',
  'module',
  'diagnostics_channel',
  'process',
  'tty',
];

const imports = WORKERD_SUPPORTED.map((m) => `import * as __n_${m} from 'node:${m}';`).join('\n');
const mapEntries = WORKERD_SUPPORTED.map((m) => `'${m}':__n_${m},'node:${m}':__n_${m}`).join(',');
const banner = `${imports}
const __NB={${mapEntries}};
const require=Object.assign((id)=>{if(__NB[id])return __NB[id];if(id==='fs/promises'||id==='node:fs/promises')return __n_fs.promises||{};if(id==='stream/web'||id==='node:stream/web')return __n_stream;return {};},{resolve:(id)=>id,cache:{}});
require.main={require};
globalThis.require=require;
try{if(!__n_process.mainModule)Object.defineProperty(__n_process,'mainModule',{value:{require},configurable:true});}catch{}
try{if(globalThis.process&&!globalThis.process.mainModule)Object.defineProperty(globalThis.process,'mainModule',{value:{require},configurable:true});}catch{}`;

const aliases = Object.fromEntries(
  [...NODE_BUILTINS, 'child_process', 'vm', 'perf_hooks', 'worker_threads'].map((m) => [m, `node:${m}`])
);

fs.rmSync('.open-next/assets/_worker.js', { recursive: true, force: true });

esbuild.buildSync({
  entryPoints: ['.open-next/worker.js'],
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  mainFields: ['module', 'main'],
  conditions: ['workerd', 'worker', 'module', 'import'],
  banner: { js: banner },
  alias: aliases,
  external: ['node:*', 'cloudflare:*'],
  outfile: '.open-next/assets/_worker.js',
  minify: true,
});

const sizeMb = (fs.statSync('.open-next/assets/_worker.js').size / (1024 * 1024)).toFixed(2);
console.log(`Bundled .open-next/assets/_worker.js (${sizeMb} MB)`);
