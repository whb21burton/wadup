// Collect from a permitted live or detached document. This function makes no requests.
export function captureWebsiteEvidence(root, sourceUrl) {
  const source = new URL(sourceUrl);
  if (source.protocol !== 'https:' || source.username || source.password) throw Error('Expected an approved HTTPS source');
  const text = value => String(value ?? '').replace(/\s+/g, ' ').trim();
  const selector = 'h1,h2,h3,h4,h5,h6,p,li,tr,dt,dd,time,a[href],address,div,span';
  const semantic = 'p,li,tr,dt,dd,h1,h2,h3,h4,h5,h6,address';
  const hidden = 'script,style,noscript,template,nav,[hidden],[aria-hidden="true"]';
  const blocks = [];
  const headings = [];
  let total = 0;
  let truncated = false;
  for (const element of root.querySelectorAll(selector)) {
    if (element.closest(hidden)) continue;
    const view = element.ownerDocument?.defaultView;
    if (view && (!element.getClientRects().length || view.getComputedStyle(element).visibility !== 'visible')) continue;
    const tag = element.tagName.toLowerCase();
    if (tag !== 'tr' && element.closest('tr')) continue;
    if (tag !== 'li' && element.closest('li')) continue;
    if ((tag === 'time' || tag === 'a') && element.closest('p,dt,dd,h1,h2,h3,h4,h5,h6')) continue;
    if ((tag === 'div' || tag === 'span') && (element.closest(semantic) || Array.from(element.childNodes??[]).some(child=>child.nodeType===1))) continue;
    const cells = tag === 'tr' ? [...element.querySelectorAll('th,td')].map(cell => text(cell.textContent)) : null;
    const value = cells ? cells.join(' | ') : text(element.textContent);
    if (!value) continue;
    const level = /^h[1-6]$/.test(tag) ? Number(tag[1]) : null;
    if (level) {
      while (headings.at(-1)?.level >= level) headings.pop();
      headings.push({level,text:value.slice(0,180)});
    }
    const links = (tag === 'a' ? [element] : [...element.querySelectorAll('a[href]')]).slice(0,8).flatMap(link => {
      try {
        const url = new URL(link.getAttribute('href'),source);
        if (url.protocol !== 'https:' || url.username || url.password) return [];
        return [{text:text(link.textContent).slice(0,180),url:url.href}];
      } catch { return []; }
    });
    const times = (tag === 'time' ? [element] : [...element.querySelectorAll('time[datetime]')]).slice(0,8)
      .map(time => ({text:text(time.textContent).slice(0,180),datetime:time.getAttribute('datetime')}));
    if (value.length > 1600) truncated = true;
    const block = {id:'b'+(blocks.length+1),kind:tag,text:value.slice(0,1600),
      headings:headings.map(heading=>heading.text),...(cells?{cells:cells.map(cell=>cell.slice(0,500))}:{}),
      ...(links.length?{links}:{}),...(times.length?{times}:{})};
    total += JSON.stringify(block).length;
    if (blocks.length >= 400 || total > 90_000) { truncated = true; break; }
    blocks.push(block);
  }
  return {url:source.href,blocks,truncated};
}
