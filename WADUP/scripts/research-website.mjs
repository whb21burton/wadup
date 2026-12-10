import {readFileSync} from 'node:fs';
import {researchWebsite} from '../lib/website-research.js';

const [inputPath]=process.argv.slice(2);
if(!inputPath){
  console.error('Usage: node scripts/research-website.mjs <verified-evidence.json>');
  process.exitCode=2;
}else{
  const input=JSON.parse(readFileSync(inputPath,'utf8'));
  const findings=researchWebsite(input);
  process.stdout.write(JSON.stringify(findings,null,2)+'\n');
}
