const fields=['offer_price_cents','regular_price_cents','discount_cents','discount_percent'];

export const hasSchedulePrices = kind => ['happy_hour','food_special','promotion'].includes(kind);

export function readSchedulePrices(draft, kind) {
  if (!hasSchedulePrices(kind)) return Object.fromEntries(fields.map(field=>[field,null]));
  if (draft===undefined) return {};
  if (!draft || typeof draft!=='object' || Array.isArray(draft)) return null;
  const prices={};
  for (const field of fields) {
    const value=draft[field];
    const percent=field==='discount_percent';
    if (value==null || value==='') {prices[field]=null;continue;}
    if (typeof value!=='string' || !(percent?/^\d{1,3}$/:/^\d{1,5}(?:\.\d{1,2})?$/).test(value)) return null;
    const amount=Math.round(Number(value)*(percent?1:100));
    if (amount>(percent?100:1000000) || (amount===0&&field!=='offer_price_cents')) return null;
    prices[field]=amount;
  }
  const {offer_price_cents:offer,regular_price_cents:regular,discount_cents:discount,discount_percent:percent}=prices;
  if ([offer,discount,percent].filter(value=>value!=null).length>1 ||
      (regular!=null && (offer==null || regular<=offer))) return null;
  return prices;
}

const dollars=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:2});
export function formatSchedulePrice(item) {
  if (item.discount_percent!=null) return item.discount_percent+'% off';
  if (item.discount_cents!=null) return dollars.format(item.discount_cents/100)+' off';
  if (item.offer_price_cents==null) return null;
  const offer=dollars.format(item.offer_price_cents/100);
  return item.regular_price_cents==null?offer:offer+' (regularly '+dollars.format(item.regular_price_cents/100)+')';
}
