// Offline rendering only. No live authentication, uploads or network.
const {chromium}=require('playwright-core'),fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
 const src=fs.readFileSync('components/business/CommunityPhotos.js','utf8');
 const {code}=await require('next/dist/build/swc').transform(src,{jsc:{parser:{syntax:'ecmascript',jsx:true},target:'es2020',transform:{react:{runtime:'classic'}}},module:{type:'commonjs'}});
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{for(const width of [390,1360]){
 const p=await browser.newPage({viewport:{width,height:830}});await p.route('**/*',r=>r.abort());
 await p.setContent('<main></main>');
 for(const file of ['react/umd/react.development.js','react-dom/umd/react-dom.development.js'])await p.addScriptTag({path:'node_modules/'+file});
 await p.addScriptTag({content:'var exports={},require=()=>React;'+code});
 await p.evaluate(()=>{
 window.calls=[];window.fetch=async(_,opt)=>{const {action}=JSON.parse(opt.body);calls.push(action);return {ok:true,json:()=>({items:[],moderator:false})}};
 ReactDOM.createRoot(document.querySelector('main')).render(React.createElement(exports.default,{venue:'test',session:{access_token:'local-simulation'},name:'Fixture Venue'}));
 });
 await p.locator('summary').click({timeout:3000});
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await p.locator('[type=file]').setInputFiles({name:'test.png',mimeType:'image/png',buffer:Buffer.from([1,2,3])});
 await p.locator('button').click();assert.deepEqual(await p.evaluate(()=>calls),['list']);
 await p.locator('[type=checkbox]').check();await p.locator('button').click();
 await p.getByText(/Submitted for/).waitFor({timeout:2000});
 assert.deepEqual(await p.evaluate(()=>calls),['list','submit','list']);
 await p.evaluate(()=>{
   const c={title:'Storefront',author:'Fixture Artist',license:'CC BY 4.0',source:'https://example.org/photo',changes:'Resized'};
   const host=document.createElement('aside');document.body.append(host);
   ReactDOM.createRoot(host).render(React.createElement('div',null,
     React.createElement(exports.Credit,{credit:c}),
     React.createElement(exports.Credit,{credit:{...c,license:'CC BY-SA 3.0'}}),
     React.createElement(exports.Credit,{credit:{...c,source:'javascript:alert(1)'}})));
 });
 await p.locator('aside a').first().waitFor({timeout:2000});
 assert.equal(await p.locator('aside a').count(),4);
 assert.equal(await p.locator('aside a').nth(1).getAttribute('href'),'https://creativecommons.org/licenses/by/4.0/');
 assert.equal(await p.locator('aside a').last().getAttribute('href'),'https://creativecommons.org/licenses/by-sa/3.0/');
 assert.match(await p.locator('aside').innerText(),/same CC BY-SA 3.0 license/);
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 console.log(width,'offline layout, attribution and consent passed');await p.close();
 }}finally{await browser.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1});
