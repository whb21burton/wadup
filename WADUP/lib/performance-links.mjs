// Never infer a sale destination from adjacent markup or an unrelated event.
// Survey only rows from one venue in one scan, including all of its pages.
const clean = value => String(value ?? '').normalize('NFKD').replace(/&amp;/gi,'&')
  .replace(/[^a-z0-9]/gi,'').toLowerCase();

export function httpsOnly(raw) {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' && !u.username && !u.password && !u.port &&
      !/[\\\u0000-\u001f]/.test(raw) ? u : null;
  } catch { return null; }
}

export function songbirdsDestination(name, day, raw, detail) {
  const u = httpsOnly(raw);
  if (!u || u.hash || u.search) return false;
  const local = u.hostname === 'venue.songbirds.org';
  if (local && detail && u.href !== detail) return false;
  const pattern = local ? /^\/event\/([\w-]+)\/?$/ :
    u.hostname === 'eventrise.com' ? /^\/songbirds\/([\w-]+)\/?$/ :
    /^(www\.)?eventim\.us$/.test(u.hostname) ? /^\/([\w-]+)\/?$/ : null;
  const slug = pattern?.exec(u.pathname)?.[1];
  if (!slug || /^(?:tickets?|redirect|checkout|events?)$/i.test(slug)) return false;
  // An explicit year suffix must agree. A URL alone is never performer evidence.
  const year = slug.match(/(?:^|[a-z_-])((?:20)?\d{2})$/i)?.[1];
  if (year && !day.slice(0,4).endsWith(year)) return false;
  const stem = clean(year ? slug.slice(0,-year.length) : slug).replace(/^the/,'');
  const words = String(name).normalize('NFKD').replace(/[\u0300-\u036f'’]/g,'')
    .replace(/&amp;|\band\b/gi,' ').toLowerCase().match(/[a-z0-9]+/g)||[];
  if(stem.length<3||words.length>100)return false;
  // The performer must match whole words, not a substring in another name.
  const title=words.join('').replace(/^the/,'');
  if(title.length>=4 && stem===title+clean(slug.match(/[-_](\d)$/)?.[1]||''))return true;
  for(let i=0;i<words.length;i++){
    let phrase='';
    for(let j=i;j<words.length&&phrase.length<stem.length;j++){
      phrase+=words[j];
      if(phrase===stem)return true;
    }
  }
  return false;
}

export function displayDestination(id,name,day,url) {
  return id !== 'chattanooga-songbirds' || songbirdsDestination(name,day,url) ? url : null;
}

export function resolveSlots(rows) {
  const slots = new Map(), conflicts = new Set(), targets = new Map();
  const key = r => JSON.stringify([r.venueId,r.name.normalize('NFKC').trim().toLowerCase()
    .replace(/&amp;/g,'&'),r.dateStr,r.timeStr]);
  for (const row of rows) {
    const k = key(row);
    if (row.ticketHold || (slots.has(k) && slots.get(k).officialUrl !== row.officialUrl)) conflicts.add(k);
    slots.set(k,row);
    const u = httpsOnly(row.officialUrl);
    if (!u || !/^(?:(?:www\.)?eventim\.us|eventrise\.com|www\.axs\.com|www\.ticketmaster\.com)$/.test(u.hostname)) continue;
    const target = u.origin + u.pathname.replace(/\/$/,'');
    if (targets.has(target) && targets.get(target) !== k) {
      conflicts.add(targets.get(target));
      conflicts.add(k);
    }
    targets.set(target,k);
  }
  return [...slots.entries()].map(([k,row]) => conflicts.has(k) ?
    {...row,officialUrl:null,ticketHold:'ticket_identity_conflict'} : row);
}
