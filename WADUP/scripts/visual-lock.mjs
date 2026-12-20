// Render approved and proposed code with the same local Chrome and fonts.
// Only synthetic events, no live Maps, credentials, third-party fonts or tiles.
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {strict as assert} from 'node:assert';
const approved=process.argv[2];
if(!approved)throw Error('Supply the approved WADUP directory');
const tmp=mkdtempSync(join(tmpdir(),'wadup-visual-'));
const url=path=>pathToFileURL(path).href;
async function fixture(dir,baseline=false){
 const read=p=>readFileSync(resolve(dir,p),'utf8');
 const {renderVenueBill}=await import(url(resolve(dir,'lib/event-popup.js')));
 let css=read('styles/globals.css').replace(/@import[^;]+;/g,'');
 // Keep the original checkpoint. Its phone controls are the approved reference
 // at all widths. Adapt only the reference media query, never the candidate.
 if(baseline){
  const oldDock='@media (max-width: 768px), (hover: none) and (pointer: coarse) and (max-height: 600px) {';
  assert.ok(css.includes(oldDock));
  css=css.replace(oldDock,'@media all {')+
    '\n@media (min-width: 769px) { .mobile-map-top .chips { justify-content: safe center; } }';
 }
 const index=read('pages/index.js');
 const title=index.match(/const mobileHappeningsTitle="([^"]+)"/)[1];
 const rank=index.match(/function getRankStyle\(rank\) \{[\s\S]*?\n\}/)[0];
 const day='2026-12-19';
 const rows=['Matinee','Evening show'].map((name,i)=>({pin:{icon:'🎭',event:{name,venueName:'Test Theatre',
   showings:(i?['18:30','20:00','21:15']:['13:00','15:00']).map(timeStr=>({dateStr:day,timeStr,
     officialUrl:'https://www.eventim.us/example/'+timeStr}))}}}));
 const popup=renderVenueBill(rows,day,'',new Date('2026-12-19T16:00:00Z'));
 assert.ok(popup.includes('21:15')||popup.includes('9:15'));
 const dates=['SAT','SUN','MON','TUE','WED','THU','FRI'].map((d,i)=>
  '<button class="day-btn '+(i?'':'active')+'"><span class="day-name">'+d+'</span><span class="day-num">'+(19+i)+'</span></button>').join('');
 return `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
 <style>${css}
 *{transition:none!important;animation:none!important} body{background:#dfebee}
 #bill{position:absolute;top:41%;left:50%;transform:translateX(-50%);background:white;border-radius:16px;width:240px;padding:10px}
 #pins{position:absolute;top:19%;left:50%;transform:translateX(-50%);display:flex;gap:8px}
 </style><div class="hud"><div class="mobile-map-top"><button class="mobile-wadup-header">WADUP</button>
 <div class="chips"><div class="chip mobile-category-chip active"><button>Restaurants ▾</button><button class="music-category-toggle" aria-pressed="true">⭐</button><button class="music-category-toggle" aria-pressed="false">🕒</button></div><button class="chip">Events ▾</button></div></div>
 <div class="mobile-map-bottom"><button class="chip mobile-happenings-toggle">${title} · 5 ▴</button><div class="day-strip">${dates}</div></div></div>
 <div id="pins"></div><div class="gm-style" id="bill">${popup}</div>
 <script>${rank}
 for(let i=1;i<=3;i++){
   const s=getRankStyle(i),pill=document.createElement('div');
   pill.className='wu-pill';Object.assign(pill.style,{background:s.bg,color:s.color,boxShadow:s.shadow});
   pill.textContent=s.prefix+' Show';document.getElementById('pins').appendChild(pill);
 }</script>`;
}
try{
 const pages=await Promise.all([fixture(approved,true),fixture(process.cwd())]);
 if(process.argv[3]==='--fixture-only'){assert.equal(pages[0].split('</style>')[1],pages[1].split('</style>')[1]);console.log('Fixture markup matched. Run the browser comparison to check CSS.');}
 else for(const size of ['390,844','768,900','769,900','1280,800']){
  const images=pages.map((html,i)=>{
   const path=join(tmp,'page.html'),png=join(tmp,i+'.png');
   writeFileSync(path,html);
   execFileSync(process.env.CHROME_BIN||'google-chrome',['--headless','--disable-gpu','--disable-background-networking',
     '--no-first-run','--hide-scrollbars','--user-data-dir='+join(tmp,'profile'+i),'--window-size='+size,
     '--force-device-scale-factor=1','--virtual-time-budget=1200','--screenshot='+png,url(path)],{timeout:30000,stdio:'pipe'});
   const image=readFileSync(png);
   assert.ok(image.length>4500,'Empty visual fixture');
   return image;
  });
  assert.ok(images[0].equals(images[1]),'WADUP visual change at '+size+'. Review owner approval.');
  console.log('Matched approved screenshot at '+size);
 }
}finally{rmSync(tmp,{force:true,recursive:true});}
