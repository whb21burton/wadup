// Run with a separately installed playwright-core. Default mode blocks Google
// and all writes. Live Maps and disposable local Auth tests opt in separately.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdir,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {randomBytes,randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {createClient} from '@supabase/supabase-js';
import sharp from 'sharp';

const base = new URL(process.env.WADUP_BROWSER_URL);
const localhost = url => ['127.0.0.1','localhost'].includes(url.hostname);
const preview = base.origin === 'https://dev.wadup.app' || (base.protocol === 'https:' && /^[a-z0-9-]+-whb21burtons-projects\.vercel\.app$/.test(base.hostname));
if (!localhost(base) && !preview) throw Error('Use a WADUP preview or loopback URL');
const mode=process.argv[2] || 'preview-shell';
if (!['preview-shell','live-map','local-auth','compatibility','compatibility-enabled'].includes(mode)) throw Error('Unknown browser test mode');
const staging=process.env.WADUP_TEST_SUPABASE_URL ? new URL(process.env.WADUP_TEST_SUPABASE_URL) : null;
if (['local-auth','compatibility','compatibility-enabled'].includes(mode) && (!localhost(base)||!staging||!localhost(staging)||process.env.WADUP_LOCAL_AUTH_ISOLATED!=='true')) throw Error('Auth and compatibility tests require a disposable loopback app and Supabase stack');
if (mode==='live-map' && process.env.WADUP_MAP_TEST_APPROVED!=='true') throw Error('Live Maps tests require explicit verified budget approval');
const fixtures=mode==='preview-shell' ? {} : JSON.parse(await readFile(process.env.WADUP_BROWSER_FIXTURES,'utf8'));
const {chromium}=await import(pathToFileURL(process.env.WADUP_PLAYWRIGHT_ENTRY).href);
const browser=await chromium.launch({channel:process.platform==='win32'?'msedge':undefined,headless:true,args:['--disable-background-networking']});
const token=process.env.VERCEL_OIDC_TOKEN;

async function openPage(viewport, state, timezoneId) {
  const page=await browser.newPage({viewport,timezoneId,serviceWorkers:'block'});
  await page.route('**/*',route=>{
    const request=route.request();
    const url=new URL(request.url());
    if (url.origin===base.origin) {
      if (request.method()!=='GET' && request.method()!=='HEAD' && mode!=='local-auth') return route.abort();
      if (/\/api\/(?:cron|places|geocode)\//.test(url.pathname)||url.pathname==='/api/geocode') return route.abort();
      return route.continue({headers:{...request.headers(),...(!localhost(base)&&token?{'x-vercel-trusted-oidc-idp-token':token}:{})}});
    }
    if (staging&&url.origin===staging.origin&&(['GET','HEAD'].includes(request.method())||mode==='local-auth')) return route.continue();
    if (mode==='live-map'&&['maps.googleapis.com','maps.gstatic.com'].includes(url.hostname)&&!url.pathname.includes('geocode')) return route.continue();
    return route.abort();
  });
  if (state) await page.addInitScript(value=>sessionStorage.setItem('wadup_map_state',JSON.stringify(value)),state);
  const faults=[];
  page.on('pageerror',error=>faults.push(error.message));
  const response=await page.goto(new URL('/?perf=1',base).href,{waitUntil:'domcontentloaded'});
  assert.equal(response.status(),200);
  assert.match(await page.title(),/WadUp/i,'Check preview authentication');
  return {page,faults};
}

async function shell(viewport, timezoneId) {
  const {page,faults}=await openPage(viewport,{lat:35.0456,lng:-85.3096,zoom:13},timezoneId);
  const controls=page.locator(viewport.width>600?'.sidebar-categories':'.chips').first();
  for (const text of ['Restaurants','Bars & Nightlife','Events','Activities','Must-See']) {
    assert.equal(await controls.getByRole('button',{name:new RegExp(text)}).first().isVisible(),true);
  }
  assert.equal(await controls.getByRole('button',{name:/Outdoors/}).count(),0);
  const activities=controls.getByRole('button',{name:viewport.width>600?/Activities.*select category/:/Activities subcategories/i}).first();
  await activities.click();
  if(viewport.width>600)await controls.getByRole('button',{name:/Activities.*expand subcategories/}).click();
  const dropdown=viewport.width>600?controls:page.locator('#mobile-subcategories');
  for(const label of ['Indoor Activities','Outdoor Activities','Games & Experiences','Whitewater Rafting','Scenic Spots']){
    assert.equal(await dropdown.getByText(label,{exact:false}).last().isVisible(),true);
  }
  assert.equal(await dropdown.getByRole('button',{name:/Golf/}).count(),0);
  await dropdown.getByRole('button',{name:'Indoor Activities',exact:true}).click();
  assert.equal(await dropdown.getByRole('button',{name:/Bowling/}).getAttribute('aria-pressed'),'true');
  assert.equal(await dropdown.getByRole('button',{name:/Museums/}).getAttribute('aria-pressed'),'true');
  assert.equal(await dropdown.getByRole('button',{name:/Hiking/}).getAttribute('aria-pressed'),'false');
  await dropdown.getByRole('button',{name:'Outdoor Activities',exact:true}).click();
  assert.equal(await dropdown.getByRole('button',{name:/Hiking/}).getAttribute('aria-pressed'),'true');
  assert.equal(await dropdown.getByRole('button',{name:/Scenic Spots/}).getAttribute('aria-pressed'),'true');
  assert.equal(await dropdown.getByRole('button',{name:/Bowling/}).getAttribute('aria-pressed'),'false');
  await dropdown.getByRole('button',{name:/Bowling/}).click();
  const music=controls.getByRole('button',{name:/Restaurants live music/});
  await music.click();
  assert.equal(await music.getAttribute('aria-pressed'),'true');
  await music.click();
  assert.equal(await music.getAttribute('aria-pressed'),'false');
  assert.equal(await controls.getByRole('button',{name:/Must-See/}).count(),1);
  const calendar=page.locator(viewport.width>600?'.sidebar-days':'.day-strip').first();
  await calendar.locator('.day-btn.active').waitFor({state:'attached'});
  assert.equal(await calendar.locator('.day-btn').count(),7);
  assert.equal(await calendar.locator('.day-btn.active .day-num').textContent(),await page.evaluate(()=>String(new Date().getDate())));
  if (viewport.width>600) {
    const sidebar=page.locator('aside.sidebar');
    const wadup=sidebar.getByRole('button',{name:'WADUP happenings',exact:true});
    const feed=sidebar.getByText('HAPPENING TODAY',{exact:true});
    await wadup.click();
    await feed.waitFor({state:'visible'});
    await wadup.click();
    await feed.waitFor({state:'hidden'});
    await wadup.click();
    await feed.waitFor({state:'visible'});
    const events=controls.getByRole('button',{name:/Events/}).first();
    await events.click();
    assert.equal(await events.getAttribute('aria-pressed'),'true');
    await events.click();
    assert.equal(await events.getAttribute('aria-expanded'),'true');
    await events.click();
    assert.equal(await events.getAttribute('aria-expanded'),'false');
  }
  await page.getByRole('button',{name:'Account',exact:true}).click();
  await page.locator('.right-sidebar.open').getByRole('button',{name:'Log In',exact:true}).first().waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  assert.deepEqual(faults,[]);
  await page.close();
}

async function venueMarkerHitAreas(viewport) {
  const mobile=viewport.width<600;
  const page=await browser.newPage({viewport,hasTouch:mobile});
  try {
    await page.route('**/*',route=>route.abort());
    await page.setContent(`<div class="wu-pin-wrapper" style="left:100px;top:100px">
      <div class="wu-hover-visual" style="display:flex;flex-direction:column;align-items:center">
        <div class="wu-pin"><div class="wu-pill"><span class="wu-name">Test venue</span></div><div class="wu-tail"></div></div>
        <div class="wu-ranked-attached-emoji">🍕</div>
      </div>
      <span class="wu-friend-presence" style="position:absolute;bottom:100%;left:50%;transform:translateX(-50%);display:flex;pointer-events:none;gap:4px">
        <span style="width:22px;height:22px;border-radius:50%;background:white">A</span>
        <span style="width:22px;height:22px;border-radius:50%;background:white">B</span>
      </span>
    </div>`);
    const styles=await readFile(new URL('../styles/globals.css',import.meta.url),'utf8');
    await page.addStyleTag({content:styles.replace(/^@import[^\n]*\n/m,'')});
    const pin=page.locator('.wu-pin-wrapper');
    await pin.evaluate(node=>node.addEventListener('click',event=>{node.dataset.hit=event.target.className || event.target.textContent;}));
    for (const [selector,expected] of [['.wu-name','wu-name'],['.wu-tail','wu-tail'],['.wu-ranked-attached-emoji','wu-ranked-attached-emoji'],['.wu-friend-presence > span:first-child','A']]) {
      const target=pin.locator(selector);
      if (mobile) await target.tap();
      else await target.click();
      assert.equal(await pin.getAttribute('data-hit'),expected);
    }
    assert.deepEqual(await pin.evaluate(node=>{
      const arrow=node.querySelector('.wu-tail').getBoundingClientRect();
      const firstFace=node.querySelector('.wu-friend-presence > span').getBoundingClientRect();
      return [
        document.elementFromPoint(arrow.left+1,arrow.bottom-1)?.closest('.wu-pin-wrapper')===node,
        document.elementFromPoint(firstFace.right+2,firstFace.top+firstFace.height/2)?.closest('.wu-pin-wrapper')===node,
      ];
    }),[false,false],'Transparent arrow corners and the gap between avatars must leave other pins reachable');
  } finally {
    await page.close();
  }
}

async function compatibility(viewport) {
  await shell(viewport,'America/New_York');
  const {page,faults}=await openPage(viewport,null,'America/New_York');
  try {
    const response=await page.goto(new URL('/venue/'+fixtures.venueId,base).href);
    assert.equal(response.status(),200);
    await page.getByRole('heading',{name:fixtures.venueName,exact:true}).waitFor();
    await page.getByRole('button',{name:'Write a Review',exact:true}).waitFor();
    await page.getByRole('link',{name:/7035 Fixture Drive/}).first().waitFor();
    const cover=page.locator(viewport.width<600 ? '.wu-cover-mobile' : '.wu-cover-desktop');
    await cover.waitFor({state:'visible'});
    await cover.evaluate(image=>image.decode());
    assert.equal(await page.getByText('Rate a specific dish',{exact:true}).count(),0);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    assert.deepEqual(faults,[]);
    if (process.env.WADUP_TEST_SCREENSHOTS) {
      await mkdir(process.env.WADUP_TEST_SCREENSHOTS,{recursive:true});
      const label=mode==='compatibility-enabled' ? 'enabled-guest' :
        process.env.WADUP_COMPATIBILITY_LABEL==='baseline' ? 'baseline' : 'rollback';
      await page.screenshot({path:join(process.env.WADUP_TEST_SCREENSHOTS,`${label}-venue-${viewport.width}.png`),animations:'disabled'});
    }
    assert.equal((await page.goto(new URL('/business',base).href)).status(),mode==='compatibility-enabled' ? 200 : 404);
  } finally {
    await page.close();
  }
}

async function mapScenario(viewport, city) {
  const {page,faults}=await openPage(viewport,{lat:city.lat,lng:city.lng,zoom:city.zoom||17,date:city.date,chip:'events'});
  const diagnostics=[];
  page.on('console',async msg=>{
    if(msg.text().includes('[WADUP performance]')&&msg.args()[1]) diagnostics.push(await msg.args()[1].jsonValue());
  });
  const marker=page.locator('.wu-pin-wrapper').filter({has:page.locator('.wu-pill-tm')}).filter({hasText:city.event}).first();
  await marker.waitFor({state:'visible'});
  const neighbor=city.overlappingEvent ? page.locator('.wu-pin-wrapper').filter({has:page.locator('.wu-pill-tm')}).filter({hasText:city.overlappingEvent}).first() : null;
  if (neighbor) {
    await neighbor.waitFor({state:'visible'});
    const translations=await Promise.all([marker,neighbor].map(pin=>pin.evaluate(el=>el.style.translate)));
    if ((city.zoom||17)<17) assert.ok(translations.every(value=>!value||value==='none'));
    else assert.notEqual(translations[0],translations[1],'Overlapping neighborhood pins should stagger together');
  }
  await marker.hover();
  assert.equal(await marker.locator('.wu-tm-attached-emoji').count(),1);
  if (city.emoji) assert.equal(await marker.locator('.wu-tm-attached-emoji').textContent(),city.emoji);
  assert.match(await marker.locator('.wu-pin').evaluate(el=>el.style.transform),/1\.12/);
  await marker.click();
  assert.equal(await marker.evaluate(el=>Number(el.style.zIndex)),2147483000);
  if (neighbor) assert.ok(await neighbor.evaluate(el=>Number(el.style.zIndex))<2147483000);
  const popup=page.locator('.gm-iw').filter({hasText:city.event}).last();
  await popup.waitFor({state:'visible'});
  for(const time of city.showtimes)assert.ok((await popup.textContent()).includes(time));
  if (city.otherDayNumber) {
    const date = page.locator((viewport.width>600?'.sidebar-days':'.hud')+' .day-btn:visible')
      .filter({has:page.locator('.day-num').getByText(String(city.otherDayNumber),{exact:true})}).first();
    await date.click();
    await page.waitForFunction(() => !document.querySelector('.tm-showtimes')?.getClientRects().length);
  }
  await page.mouse.move(viewport.width*0.7,viewport.height*0.58);
  for (const delta of [-250,120,-200,300]) await page.mouse.wheel(0,delta);
  await page.mouse.down();
  await page.mouse.move(viewport.width*0.55,viewport.height*0.46,{steps:8});
  await page.mouse.up();
  await page.waitForTimeout(950);
  assert.ok(diagnostics.length,'No map idle diagnostics were captured');
  if (city.maxP95FrameMs) assert.ok(diagnostics.at(-1).p95FrameMs<=city.maxP95FrameMs);
  assert.deepEqual(faults,[]);
  console.log(city.name,viewport.width,diagnostics.at(-1));
  await page.close();
  if (city.rankNames?.length) {
    const {page:restaurants}=await openPage(viewport,{lat:city.lat,lng:city.lng,zoom:17,date:city.date,chip:'restaurant'});
    const colors=['rgb(255, 215, 0)','rgb(192, 192, 192)','rgb(205, 127, 50)'];
    for (const [index,name] of city.rankNames.entries()) {
      const ranked=restaurants.locator('#map .wu-pill').filter({hasText:name}).first();
      await ranked.waitFor({state:'visible'});
      assert.match(await ranked.textContent(),new RegExp(`#${index+1}\\b`));
      assert.equal(await ranked.evaluate(el=>getComputedStyle(el).backgroundColor),colors[index]);
    }
    await restaurants.close();
  }
}

async function localAuth(viewport, expectedCount) {
  const {page,faults}=await openPage(viewport,{lat:35.0456,lng:-85.3096,zoom:13});
  const username=`fixture_${randomUUID().slice(0,8)}`;
  const email=`${username}@example.test`;
  const password=`Test!${randomUUID()}`;
  await page.getByRole('button',{name:'Account',exact:true}).click();
  await page.getByRole('button',{name:'Create Account',exact:true}).click();
  const form=page.locator('.auth-form');
  await form.locator('input[type=text]').first().fill(username);
  await form.locator('input[type=email]').fill(email);
  await form.locator('input[type=password]').nth(0).fill(password);
  await form.locator('input[type=password]').nth(1).fill(password);
  await form.getByLabel('Display name (optional)').fill('Fixture Food Fan');
  await form.getByLabel('Public hometown (optional)').fill('Chattanooga');
  await form.getByRole('button',{name:'Create Account',exact:true}).click();
  await page.getByText(/check your email to confirm/i).waitFor();
  const mailpit = new URL(process.env.WADUP_TEST_MAILPIT_URL);
  if (mailpit.hostname !== staging.hostname || !localhost(mailpit)) throw Error('Use local Mailpit');
  let verification;
  for (let attempt=0;attempt<20&&!verification;attempt++) {
    const list=await (await fetch(new URL('/api/v1/messages',mailpit))).json();
    const mail=list.messages?.find(message=>message.To.some(recipient=>recipient.Address===email));
    if (mail) {
      const body=await (await fetch(new URL('/api/v1/message/'+mail.ID,mailpit))).json();
      const href=body.HTML?.match(/href="([^"]+\/auth\/v1\/verify\?[^"]+)"/)?.[1];
      if (href) verification=new URL(href.replaceAll('&amp;','&'));
    }
    if (!verification) await page.waitForTimeout(350);
  }
  assert.equal(verification?.origin,staging.origin,'Expected a confirmation link from the disposable stack');
  await page.goto(verification.href);
  await page.getByRole('button',{name:'Account',exact:true}).click();
  await page.getByRole('button',{name:'Log Out',exact:true}).click();
  await page.locator('.auth-tabs').getByRole('button',{name:'Log In',exact:true}).click();
  await form.locator('input[type=email]').fill(email);
  await form.locator('input[type=password]').fill(password);
  await form.getByRole('button',{name:'Log In',exact:true}).click();
  await page.getByRole('button',{name:'Log Out',exact:true}).waitFor();
  await page.goto(new URL(`/profile/${username}?tab=settings`,base).href);
  await page.getByText('Fixture Food Fan',{exact:true}).waitFor();
  await page.getByRole('heading',{name:'Private home settings'}).waitFor();
  await page.getByRole('button',{name:'Validate and save home'}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  const activeTabBounds=await page.locator('.profile-tabs .active').boundingBox();
  assert.ok(activeTabBounds.x+activeTabBounds.width<=viewport.width+1,'Active profile tab must fit inside the viewport');
  await page.getByLabel('Display name',{exact:true}).fill('Fixture Local Diner');
  await page.getByLabel('Biography',{exact:true}).fill('Testing the private development environment.');
  await page.getByRole('button',{name:'Save profile',exact:true}).click();
  await page.getByText('Profile saved.',{exact:true}).waitFor();
  await page.getByText('Fixture Local Diner',{exact:true}).waitFor();
  const photo=await sharp({create:{width:32,height:32,channels:3,background:'#FF4500'}})
    .jpeg().withExif({IFD0:{Artist:'Fictional image metadata'},IFD3:{GPSLatitudeRef:'N'}}).toBuffer();
  await page.getByLabel('Profile picture',{exact:true}).setInputFiles({name:'fixture.jpg',mimeType:'image/jpeg',buffer:photo});
  await page.getByText('Profile picture updated.',{exact:true}).waitFor();
  const avatarSrc=await page.locator('.profile-hero-avatar img').getAttribute('src');
  const avatar=await fetch(avatarSrc);
  assert.equal(avatar.status,200);
  const avatarMetadata=await sharp(Buffer.from(await avatar.arrayBuffer())).metadata();
  assert.equal(avatarMetadata.format,'webp');
  assert.equal(avatarMetadata.exif,undefined);
  if (process.env.WADUP_TEST_SCREENSHOTS) {
    await mkdir(process.env.WADUP_TEST_SCREENSHOTS,{recursive:true});
    await page.screenshot({path:join(process.env.WADUP_TEST_SCREENSHOTS,`profile-${viewport.width}.png`),fullPage:true});
  }
  await page.getByRole('button',{name:'Remove profile picture',exact:true}).click();
  await page.getByText('Profile picture removed.',{exact:true}).waitFor();
  assert.equal(await page.locator('.profile-hero-avatar img').count(),0);
  assert.match(fixtures.venueId,/^[a-z0-9-]+$/i);
  await page.goto(new URL(`/venue/${fixtures.venueId}`,base).href);
  await page.getByRole('heading',{name:fixtures.venueName,exact:true}).waitFor();
  await page.getByRole('link',{name:/7035 Fixture Drive/}).first().waitFor();
  const venueCover=page.locator(viewport.width<600 ? '.wu-cover-mobile' : '.wu-cover-desktop');
  await venueCover.waitFor({state:'visible'});
  await venueCover.evaluate(image=>image.decode());
  if (process.env.WADUP_TEST_SCREENSHOTS) {
    await mkdir(process.env.WADUP_TEST_SCREENSHOTS,{recursive:true});
    await page.screenshot({path:join(process.env.WADUP_TEST_SCREENSHOTS,`integrated-venue-${viewport.width}.png`),animations:'disabled'});
  }
  await page.getByRole('button',{name:'Write a Review',exact:true}).click();
  const review=`Fixture review ${username}`;
  await page.getByPlaceholder('What was it like?').fill(review);
  const posted=page.waitForResponse(r=>r.url().endsWith('/api/reviews/submit')&&r.request().method()==='POST');
  await page.getByRole('button',{name:'Submit Rating',exact:true}).click();
  const saved=await posted;
  assert.equal(saved.ok(),true);
  const payload=await saved.json();
  assert.equal(payload.venue.weighted_rating_count,expectedCount);
  assert.equal(Number(payload.venue.weighted_rating),8);
  await page.reload();
  await page.getByText(review,{exact:true}).waitFor();
  await page.getByRole('button',{name:'Write a Review',exact:true}).click();
  await page.getByRole('checkbox',{name:'Rate overall'}).uncheck();
  await page.getByLabel('Pizza rating',{exact:true}).fill('9');
  await page.getByPlaceholder('What was it like?').fill('The pizza had a crisp crust.');
  const corrected=page.waitForResponse(r=>r.url().endsWith('/api/reviews/submit')&&r.request().method()==='POST');
  await page.getByRole('button',{name:'Submit Rating',exact:true}).click();
  const correctedPayload=await (await corrected).json();
  assert.equal(Number(correctedPayload.venue.weighted_rating),8);
  assert.equal(Number(correctedPayload.venue.subcategory_weighted_ratings.Pizza),9);
  assert.equal(correctedPayload.venue.food_rater_counts.Pizza,expectedCount);
  await page.goto(new URL(`/profile/${username}`,base).href);
  const foodPhoto=await sharp(randomBytes(32*32*3),{raw:{width:32,height:32,channels:3}}).png().toBuffer();
  const photoInput=page.getByLabel('Add original pizza photo',{exact:true});
  await photoInput.setInputFiles({name:'food.png',mimeType:'image/png',buffer:foodPhoto});
  await page.getByAltText('pizza from this visit').waitFor();
  await page.getByLabel('Replace original pizza photo',{exact:true})
    .setInputFiles({name:'food-copy.png',mimeType:'image/png',buffer:foodPhoto});
  await page.getByText('A matching food photo has already been submitted',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Food Expertise',exact:true}).click();
  await page.getByText('1 of 100 qualifying food ratings',{exact:true}).waitFor();
  if (process.env.WADUP_TEST_SCREENSHOTS) {
    await page.screenshot({path:join(process.env.WADUP_TEST_SCREENSHOTS,`food-expertise-${viewport.width}.png`),fullPage:true});
  }
  await page.getByRole('button',{name:'Top 10',exact:true}).click();
  await page.getByRole('heading',{name:'Personal Top 10',exact:true}).waitFor();
  await page.getByRole('link',{name:fixtures.venueName,exact:true}).waitFor();
  assert.deepEqual(faults,[]);
  console.log(`Isolated signup, sign-out, sign-in, profile and rating passed at ${viewport.width}px`);
  await page.close();
  return {username,email,password};
}

async function profilePrivacy(first, second) {
  const anonKey=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const options={auth:{persistSession:false,autoRefreshToken:false}};
  const guest=createClient(staging.href,anonKey,options);
  const member=createClient(staging.href,anonKey,options);
  const signIn=await member.auth.signInWithPassword({email:first.email,password:first.password});
  assert.ifError(signIn.error);
  for (const client of [guest,member]) {
    const {data,error}=await client.from('profiles')
      .select('id,username,city,is_local').eq('username',second.username).single();
    assert.ifError(error);
    assert.equal(data.username,second.username);
    for (const column of ['email','phone']) {
      const direct=await client.from('profiles').select(column).eq('id',data.id);
      assert.equal(direct.error?.code,'42501');
      const filter=await client.from('profiles').select('id').not(column,'is',null);
      assert.equal(filter.error?.code,'42501');
    }
  }
  const contacts = (token, action, query) => fetch(new URL('/api/admin/ambassador-contacts',base),{
    method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},
    body:JSON.stringify({action,query})});
  assert.equal((await contacts(null,'list')).status,403);
  assert.equal((await contacts(signIn.data.session.access_token,'search',second.email)).status,403);
  const profileReports = (method,body) => fetch(new URL('/api/admin/profile-reports',base),{
    method,headers:{Authorization:'Bearer '+signIn.data.session.access_token,'Content-Type':'application/json'},
    body:body && JSON.stringify(body),
  });
  assert.equal((await profileReports('GET')).status,403);

  const service=createClient(staging.href,process.env.SUPABASE_SERVICE_ROLE_KEY,options);
  const {data: target,error: lookupError} = await service.from('profiles')
    .select('id,email,phone').eq('username',second.username).single();
  assert.ifError(lookupError);
  assert.equal(target.email,second.email);
  assert.equal(target.phone,null);
  const token=signIn.data.session.access_token;
  const settings=(body,bearer) => fetch(new URL('/api/profile/settings',base),{
    method:'PATCH',headers:{'Content-Type':'application/json',...(bearer?{Authorization:'Bearer '+bearer}:{})},
    body:JSON.stringify(body),
  });
  assert.equal((await settings({display_name:'Anonymous'},null)).status,401);
  assert.equal((await settings({display_name:'Anonymous',id:target.id,is_local:true},token)).status,400);
  const privileges=await member.from('profiles').update({is_local:true,is_suspended:false,account_type:'admin'}).eq('id',signIn.data.user.id);
  assert.equal(privileges.error?.code,'42501');
  const sampleEvent={event_key:'fixture-show-1',event_name:'Fixture Matinee',event_date:'2030-12-01',event_time:'14:00',lat:35.04,lng:-85.3};
  const victim=createClient(staging.href,anonKey,options);
  assert.ifError((await victim.auth.signInWithPassword({email:second.email,password:second.password})).error);
  assert.ifError((await victim.from('saved_events').insert(sampleEvent)).error);
  const privateEvents=await member.from('saved_events').select('event_name').eq('user_id',target.id);
  assert.ifError(privateEvents.error);
  assert.deepEqual(privateEvents.data,[]);
  assert.equal((await member.from('saved_events').insert({...sampleEvent,user_id:target.id})).error?.code,'42501');
  assert.equal((await guest.from('saved_events').select('event_name')).error?.code,'42501');
  const {error: grantError} = await service.from('admin_roles').insert([
    {user_id:signIn.data.user.id,role:'super_admin'},
    {user_id:target.id,role:'ambassador',assigned_cities:['Chattanooga']}
  ]);
  assert.ifError(grantError);
  const reportList=await profileReports('GET');
  assert.equal(reportList.status,200);
  const {reports}=await reportList.json();
  assert.equal(reports.length,1);
  assert.equal(reports[0].target,target.id);
  assert.equal((await profileReports('PATCH',{target:target.id,reporter:signIn.data.user.id})).status,200);
  assert.deepEqual((await (await profileReports('GET')).json()).reports,[]);
  const result=await contacts(signIn.data.session.access_token,'search',second.email);
  assert.equal(result.status,200);
  assert.equal(result.headers.get('cache-control'),'no-store');
  const {users}=await result.json();
  assert.deepEqual(users.map(user=>user.email),[second.email]);
  assert.equal('phone' in users[0],false);
  const roster=await contacts(signIn.data.session.access_token,'list');
  assert.equal(roster.status,200);
  assert.deepEqual((await roster.json()).users.map(user=>user.profiles.email),[second.email]);
  console.log('Profile contact privacy passed for guest, ordinary user and authorized super admin');
}

async function signedIn(account,viewport) {
    const {page,faults}=await openPage(viewport,{lat:35.0456,lng:-85.3096,zoom:13});
    await page.getByRole('button',{name:'Account',exact:true}).click();
    const form=page.locator('.auth-form');
    await form.locator('input[type=email]').fill(account.email);
    await form.locator('input[type=password]').fill(account.password);
    await form.getByRole('button',{name:'Log In',exact:true}).click();
    await page.getByRole('button',{name:'Log Out',exact:true}).waitFor();
    await page.context().grantPermissions(['geolocation'],{origin:base.origin});
    await page.context().setGeolocation({latitude:35.0456,longitude:-85.3096,accuracy:8});
    return {page,faults};
}

async function localSocial(first,second) {
  const [a,b]=await Promise.all([
    signedIn(first,{width:1440,height:900}),
    signedIn(second,{width:390,height:844}),
  ]);
  const profile = username=>new URL('/profile/'+username,base).href;
  const venueUrl = new URL('/venue/'+fixtures.venueId,base).href;
  try {
    await a.page.goto(profile(second.username));
    await a.page.getByRole('button',{name:'Follow',exact:true}).click();
    await a.page.getByRole('button',{name:'Unfollow',exact:true}).waitFor();
    assert.equal(await a.page.getByText('WADUP friend',{exact:false}).count(),0);
    await b.page.goto(profile(first.username));
    await b.page.getByRole('button',{name:'Follow',exact:true}).click();
    await b.page.getByText('WADUP friend',{exact:false}).waitFor();
    await b.page.getByRole('button',{name:'Unfollow',exact:true}).click();
    await b.page.getByText('WADUP friend',{exact:false}).waitFor({state:'hidden'});
    await b.page.getByRole('button',{name:'Follow',exact:true}).click();
    await b.page.getByText('WADUP friend',{exact:false}).waitFor();

    await a.page.goto(venueUrl+'?tab=reviews');
    await a.page.getByRole('button',{name:'Write a Review',exact:true}).waitFor();
    await a.page.getByText('Following',{exact:true}).waitFor();
    assert.match(await a.page.locator('.reviews-list .review-card').first().textContent(),new RegExp(second.username));
    await b.page.goto(venueUrl);
    const checkin=b.page.getByRole('region',{name:'Verified check-ins'});
    assert.equal(await checkin.getByRole('combobox').inputValue(),'none');
    await checkin.getByRole('combobox').selectOption('selected');
    await checkin.getByRole('checkbox',{name:'Fixture Local Diner',exact:true}).check();
    await checkin.getByRole('button',{name:'Verify my device location once',exact:true}).click();
    await checkin.getByRole('button',{name:'End check-in now',exact:true}).waitFor();
    await a.page.getByRole('region',{name:'Verified check-ins'}).getByText(/last verified at/i).waitFor({timeout:25000});
    if (process.env.WADUP_TEST_SCREENSHOTS) {
      await b.page.screenshot({path:join(process.env.WADUP_TEST_SCREENSHOTS,'check-in-mobile.png'),fullPage:true});
    }
    await checkin.getByRole('button',{name:'End check-in now',exact:true}).click();
    await checkin.getByRole('button',{name:'End check-in now',exact:true}).waitFor({state:'hidden'});
    await a.page.getByRole('region',{name:'Verified check-ins'}).getByText(/last verified at/i).waitFor({state:'hidden',timeout:25000});

    const viewers=[a,b];
    const checkins=viewers.map(({page})=>page.getByRole('region',{name:'Verified check-ins'}));
    await Promise.all(checkins.map(async region=>{
      await region.getByRole('combobox').selectOption('all');
      await region.getByRole('button',{name:'Verify my device location once',exact:true}).click();
    }));
    const friendPresence=checkins.map((region,index)=>region.locator(`a[href="/profile/${[second,first][index].username}"]`));
    await Promise.all(friendPresence.map(friend=>friend.waitFor({timeout:25000})));
    const database=new URL(process.env.WADUP_TEST_DATABASE_URL);
    assert.ok(localhost(database) && database.protocol==='postgresql:');
    assert.ok([first,second].every(({username})=>/^fixture_[a-f0-9]{8}$/.test(username)));
    const expiry=spawnSync('psql',['-XqAt','--dbname='+database.href,'-v','ON_ERROR_STOP=1','-v','first='+first.username,
      '-v','second='+second.username,'-v','venue='+fixtures.venueId],{
      input:`with shortened as (
        update wadup_private.member_presence p set expires_at=clock_timestamp()+interval '2 seconds'
        from public.profiles u
        where u.id=p.member and u.username in (:'first',:'second') and p.venue_id=:'venue'::uuid
          and p.expires_at>statement_timestamp()
        returning p.member
      )
      select (select count(*) from shortened),extract(epoch from freshness)::integer
      from wadup_private.presence_policy where singleton;`,
      encoding:'utf8',timeout:8000,
    });
    assert.equal(expiry.status,0,'Could not shorten the two disposable presence fixtures: '+
      (expiry.error?.code || expiry.stderr).replaceAll(database.href,'[loopback database]').trim());
    assert.equal(expiry.stdout.trim(),'2|3600','Both test rows changed while the regular lifetime stayed one hour');
    await Promise.all(friendPresence.map(friend=>friend.waitFor({state:'hidden',timeout:27000})));
    console.log('Short-lived friend presence automatically disappeared on desktop and mobile.');

    const member=createClient(staging.href,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,{
      auth:{persistSession:false,autoRefreshToken:false},
    });
    assert.ifError((await member.auth.signInWithPassword({email:second.email,password:second.password})).error);
    const performance='attendance-'+randomUUID();
    assert.ifError((await member.from('saved_events').insert({
      event_key:performance,event_name:'Fixture Matinee',event_date:'2030-12-01',event_time:'14:00',
      lat:35.0456,lng:-85.3096,venue_id:fixtures.venueId,
    })).error);
    await b.page.goto(profile(second.username)+'?tab=events');
    const event=b.page.locator('.browse-card').filter({hasText:'Fixture Matinee'});
    const attendance=event.getByRole('combobox',{name:'Attendance'});
    const share=event.getByRole('checkbox',{name:'Share with mutual friends'});
    const saved=()=>b.page.waitForResponse(response=>
      new URL(response.url()).origin===staging.origin && new URL(response.url()).pathname==='/rest/v1/saved_events'
      && response.request().method()==='PATCH');
    const going=saved();
    await attendance.selectOption('going');
    assert.ok((await going).ok());
    await attendance.locator('option:checked').filter({hasText:'Going'}).waitFor({state:'attached'});
    assert.equal(await share.isChecked(),false);
    const shared=saved();
    await share.click();
    assert.ok((await shared).ok());
    await event.locator('input[type=checkbox]:checked').waitFor({state:'attached'});
    const {data: savedAttendance,error: attendanceError}=await member.from('saved_events')
      .select('attendance,share_with_friends').eq('event_key',performance).single();
    assert.ifError(attendanceError);
    assert.deepEqual(savedAttendance,{attendance:'going',share_with_friends:true});
    const revoked=saved();
    await share.click();
    assert.ok((await revoked).ok());
    await event.locator('input[type=checkbox]:not(:checked)').waitFor({state:'attached'});
    await a.page.goto(profile(second.username));
    await a.page.getByRole('button',{name:'Report profile',exact:true}).click();
    await a.page.getByLabel('Reason for reporting').fill('Fictional profile report test');
    await a.page.getByRole('button',{name:'Submit report',exact:true}).click();
    await a.page.getByText('Report submitted.',{exact:true}).waitFor();
    await a.page.getByRole('button',{name:'Block',exact:true}).click();
    await a.page.getByRole('button',{name:'Unblock',exact:true}).waitFor();
    await b.page.goto(profile(first.username));
    await b.page.getByRole('button',{name:'Report profile',exact:true}).waitFor();
    assert.equal(await b.page.getByRole('button',{name:'Follow',exact:true}).count(),0);
    assert.deepEqual([...a.faults,...b.faults],[]);
    console.log('Two-account follow, prioritized reviews, selected check-in, end sharing, reporting and blocking passed.');
  } finally {await Promise.all([a.page.close(),b.page.close()]);}
}

async function localBusinessClaims(reviewer,applicant) {
  const [admin,owner]=await Promise.all([
    signedIn(reviewer,{width:1440,height:900}),
    signedIn(applicant,{width:390,height:844}),
  ]);
  const claimPage=owner.page;
  const queue=admin.page;
  try {
    const unauthenticated=await fetch(new URL('/api/business/access',base),{
      method:'POST',headers:{'Content-Type':'application/json'},body:'{"action":"mine"}',
    });
    assert.equal(unauthenticated.status,401);
    await claimPage.getByRole('link',{name:'Claim a Business',exact:true}).click();
    await claimPage.getByRole('link',{name:new RegExp(fixtures.venueName)}).click();
    await claimPage.getByLabel('Your name').fill('Fictional Business Applicant');
    await claimPage.getByRole('textbox',{name:'Business email',exact:true}).fill(applicant.email);
    const evidence='Fixture evidence for independent manual review.';
    await claimPage.getByLabel('Supporting evidence').fill(evidence);
    await claimPage.getByRole('button',{name:'Submit claim'}).click();
    await claimPage.getByRole('status').filter({hasText:'Pending verification'}).waitFor();
    assert.equal(await claimPage.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);

    await queue.goto(new URL('/admin/business-claims',base).href);
    await queue.getByText(evidence,{exact:true}).waitFor();
    await queue.getByLabel('Decision and reason').fill('Verified scope and ownership in isolated fixture.');
    await queue.getByRole('button',{name:'Approve claim'}).click();
    await queue.getByText('No claims with this status.',{exact:true}).waitFor();
    await claimPage.getByRole('link',{name:'My Businesses',exact:true}).click();
    const dashboard=claimPage.getByRole('region',{name:'Location dashboard'});
    await dashboard.getByRole('heading',{name:fixtures.venueName,exact:true}).waitFor();
    assert.equal(await dashboard.getByLabel('Business location').inputValue(),fixtures.venueId);
    await dashboard.getByText('Profile views',{exact:true}).waitFor();
    await dashboard.getByRole('heading',{name:'Business calendar',exact:true}).waitFor();
    assert.equal(await claimPage.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    const secondLocation=randomUUID();
    const setup=spawnSync('psql',['-Xq','--dbname='+process.env.WADUP_TEST_DATABASE_URL,'-v','ON_ERROR_STOP=1',
      '-v','second='+secondLocation,'-v','owner='+applicant.username],{encoding:'utf8',input:`
        insert into public.venues(id,name,city,state,lat,lng)
          values (:'second','Fixture Second Location','Atlanta','GA',33.749,-84.388);
        insert into wadup_private.business_members(venue_id,member,role,status,last_changed_by,affiliated_since)
          select :'second',id,'manager','active',id,now() from public.profiles where username=:'owner';
        insert into public.venue_schedule_items(venue_id,title,kind,recurrence,weekdays,start_time)
          values (:'second','Fixture weekly schedule','trivia','weekly','{0,1,2,3,4,5,6}','18:00');
      `});
    assert.equal(setup.status,0,setup.stderr);
    await claimPage.reload();
    await dashboard.getByLabel('Business location').selectOption(secondLocation);
    await dashboard.getByRole('heading',{name:'Fixture Second Location',exact:true}).waitFor();
    await dashboard.getByRole('heading',{name:'Today’s activities and promotions',exact:true})
      .locator('..').getByRole('listitem').filter({hasText:/18:00 · Fixture weekly schedule/}).waitFor();
    await dashboard.getByLabel('Business location').selectOption(fixtures.venueId);
    await dashboard.getByRole('heading',{name:fixtures.venueName,exact:true}).waitFor();
    await dashboard.getByRole('link',{name:'Manage listing and reviews'}).click();
    await claimPage.getByLabel('Description',{exact:true}).fill('Fixture owner listing description.');
    await claimPage.getByLabel('Dog friendly',{exact:true}).check();
    await claimPage.getByRole('button',{name:'Publish listing details'}).click();
    await claimPage.getByRole('status').filter({hasText:'Business listing updated.'}).waitFor();
    await claimPage.getByLabel('Address',{exact:true}).fill('123 Fictional QA Way');
    await claimPage.getByRole('button',{name:'Submit identity change for review'}).click();
    await claimPage.getByRole('status').filter({hasText:'Identity change submitted for review.'}).waitFor();
    const fixtureLogo=await sharp(randomBytes(32*32*3),{raw:{width:32,height:32,channels:3}}).png().toBuffer();
    await claimPage.getByLabel('Logo',{exact:true}).setInputFiles({name:'fixture-logo.png',mimeType:'image/png',buffer:fixtureLogo});
    await claimPage.getByRole('button',{name:'Remove logo',exact:true}).waitFor();
    const reviewCard=claimPage.getByRole('heading',{name:'Customer reviews',exact:true}).locator('..').locator('article').first();
    await reviewCard.getByLabel('Verified business response').fill('Thank you for the fixture review.');
    await reviewCard.getByRole('button',{name:'Publish response'}).click();
    await claimPage.getByRole('status').filter({hasText:'Business listing updated.'}).waitFor();
    assert.equal(await claimPage.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    await claimPage.getByRole('link',{name:'Preview public listing'}).click();
    await claimPage.getByText('Fixture owner listing description.',{exact:true}).waitFor();
    await claimPage.getByRole('img',{name:fixtures.venueName+' logo'}).waitFor();
    await claimPage.getByText('Dog friendly',{exact:true}).waitFor();
    await claimPage.getByText('Thank you for the fixture review.',{exact:true}).waitFor();
    await queue.goto(new URL(`/business/listing?venue=${fixtures.venueId}`,base).href);
    await queue.getByRole('heading',{name:'Pending listing change'}).waitFor();
    await queue.getByLabel('Decision reason').fill('Approved the fixture venue address.');
    await queue.getByRole('button',{name:'Approve identity change'}).click();
    await queue.getByRole('heading',{name:'Pending listing change'}).waitFor({state:'hidden'});
    await claimPage.goto(new URL('/business',base).href);
    await dashboard.getByRole('link',{name:'Manage permanent menu'}).click();
    await claimPage.getByLabel('Dish name',{exact:true}).fill('Fixture House Burger');
    await claimPage.getByRole('combobox',{name:'Food category',exact:true}).selectOption('burgers');
    await claimPage.getByRole('button',{name:'Publish dish',exact:true}).click();
    await claimPage.getByRole('status').filter({hasText:'Menu updated.'}).waitFor();
    if (process.env.WADUP_TEST_SCREENSHOTS) {
      await claimPage.screenshot({path:join(process.env.WADUP_TEST_SCREENSHOTS,'integrated-business-menu-mobile.png'),animations:'disabled'});
    }
    await queue.goto(new URL(`/venue/${fixtures.venueId}`,base).href);
    await queue.getByRole('heading',{name:'Fixture House Burger',exact:true}).waitFor();
    await queue.getByRole('button',{name:'Write a Review',exact:true}).click();
    await queue.getByRole('button',{name:'Rate a specific dish',exact:true}).click();
    await queue.getByRole('combobox',{name:'Food category',exact:true}).selectOption('burgers');
    await queue.getByRole('combobox',{name:'Dish',exact:true}).selectOption({label:'Fixture House Burger'});
    await queue.getByLabel('Dish rating',{exact:true}).fill('8');
    await queue.getByLabel('Written review (optional)',{exact:true}).fill('Fixture listed burger review.');
    await queue.getByRole('button',{name:'Submit dish rating',exact:true}).click();
    const dishReview=queue.getByText('Customer dish reviews',{exact:true});
    await dishReview.click();
    await queue.getByText('Fixture listed burger review.',{exact:true}).waitFor();
    await queue.getByRole('button',{name:'Write a Review',exact:true}).click();
    await queue.getByRole('button',{name:'Rate a specific dish',exact:true}).click();
    await queue.getByRole('combobox',{name:'Food category',exact:true}).selectOption('burgers');
    await queue.getByLabel('Unlisted dish name (optional)',{exact:true}).fill('Fixture Hidden Burger');
    await queue.getByLabel('Dish rating',{exact:true}).fill('6');
    await queue.getByLabel('Written review (optional)',{exact:true}).fill('Fixture unlisted burger review.');
    await queue.getByRole('button',{name:'Submit dish rating',exact:true}).click();
    await queue.getByText('Unlisted dish reviews',{exact:true}).click();
    await queue.getByText('Fixture unlisted burger review.',{exact:true}).waitFor();
    await claimPage.reload();
    const suggestion=claimPage.locator('article').filter({has:claimPage.getByRole('heading',{name:'Fixture Hidden Burger',exact:true})});
    await suggestion.getByRole('combobox',{name:'Match existing dish',exact:true}).selectOption({label:'Fixture House Burger'});
    await suggestion.getByRole('button',{name:'Match suggestion',exact:true}).click();
    await suggestion.waitFor({state:'hidden'});
    assert.equal(await claimPage.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    await claimPage.goto(new URL('/business',base).href);
    await claimPage.getByRole('button',{name:'Manage location team'}).click();
    await claimPage.getByLabel('WADUP username').fill(reviewer.username);
    await claimPage.getByLabel('Location role').selectOption('manager');
    await claimPage.getByRole('button',{name:'Invite to this location'}).click();
    await claimPage.getByText(new RegExp(reviewer.username+' · manager · invited')).waitFor();
    await queue.goto(new URL('/business',base).href);
    await queue.getByRole('button',{name:'Accept location invitation'}).click();
    await queue.getByText('Verified location',{exact:true}).waitFor();
    await queue.getByRole('region',{name:'Location dashboard'}).getByRole('heading',{name:fixtures.venueName,exact:true}).waitFor();
    assert.equal(await queue.getByRole('button',{name:'Manage location team'}).count(),0);
    await claimPage.getByRole('button',{name:'Remove access for '+reviewer.username}).click();
    await claimPage.getByRole('button',{name:'Remove access for '+reviewer.username}).waitFor({state:'hidden'});

    await queue.goto(new URL('/admin/business-claims',base).href);
    await queue.getByLabel('Claim status').selectOption('verified');
    await queue.getByLabel('Decision and reason').fill('Revoked test access.');
    await queue.getByRole('button',{name:'Revoke claim'}).click();
    await queue.getByText('No claims with this status.',{exact:true}).waitFor();
    await claimPage.reload();
    await claimPage.getByText(fixtures.venueName+' · Revoked',{exact:true}).waitFor();
    await dashboard.getByRole('heading',{name:'Fixture Second Location',exact:true}).waitFor();
    assert.equal(await dashboard.getByLabel('Business location').locator(`option[value="${fixtures.venueId}"]`).count(),0);
    assert.equal(await claimPage.getByRole('button',{name:'Manage location team'}).count(),0);
    assert.deepEqual([...admin.faults,...owner.faults],[]);
    console.log('Business claim, super-admin approval and revocation, and location team grant and removal passed on desktop and mobile.');
  } finally {await Promise.all([queue.close(),claimPage.close()]);}
}

try {
  const sizes=[{width:1440,height:900},{width:390,height:844}];
  if(mode==='local-auth') {
    const accounts=[];
    for (const [index,viewport] of sizes.entries()) accounts.push(await localAuth(viewport,index+1));
    await localSocial(...accounts);
    await profilePrivacy(...accounts);
    await localBusinessClaims(...accounts);
  }
  else if (mode==='compatibility'||mode==='compatibility-enabled') {
    for (const viewport of sizes) await compatibility(viewport);
  } else for (const viewport of sizes) {
    if(mode==='preview-shell') {
      await venueMarkerHitAreas(viewport);
      for (const zone of ['America/New_York','Pacific/Kiritimati']) await shell(viewport,zone);
    }
    else for(const city of fixtures.cities) await mapScenario(viewport,city);
  }
  console.log(`${mode} browser checks passed`);
} finally { await browser.close(); }
