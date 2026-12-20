// Always check the files before starting Next. No automatic baseline updates.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const cwd=fileURLToPath(new URL('../',import.meta.url));
const read=path=>readFileSync(cwd+path,'utf8').replace(/\r\n/g,'\n');
const lock=JSON.parse(read('docs/feature-lock.json'));
const paths=Object.keys(lock.files);
const changed=paths.filter(path=>{
  try{return createHash('sha256').update(read(path)).digest('hex')!==lock.files[path];}
  catch{return true;}
});
if(!paths.includes('pages/index.js')||!paths.includes('styles/globals.css')||
   !paths.includes('scripts/feature-lock.mjs')||changed.length){
  console.error('WADUP feature lock failed. Restore unintended edits. Changes to protected behavior require explicit owner approval. See docs/feature-lock.md.',changed);
  process.exit(1);
}
const tests=paths.filter(p=>p.startsWith('tests/')&&p.endsWith('.test.mjs'));
if(!tests.length)throw Error('Missing required feature tests');
console.log('WADUP feature lock passed for '+paths.length+' files. Running '+tests.length+' test suites.');
// These fixtures do not need application credentials or the live database.
execFileSync(process.execPath,['--test','--test-concurrency=2',...tests],{
  cwd,stdio:'inherit',env:{PATH:process.env.PATH,TZ:'UTC',NODE_NO_WARNINGS:'1',
    ...(process.platform==='win32'?{SystemRoot:process.env.SystemRoot}:{})}
});
