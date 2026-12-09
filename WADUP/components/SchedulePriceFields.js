import {hasSchedulePrices} from '../lib/schedule-prices';

const inputs=[
  ['offer_price_cents','Offer price ($)'],
  ['regular_price_cents','Regular price ($)'],
  ['discount_cents','Amount off ($)'],
  ['discount_percent','Percent off'],
];

export default function SchedulePriceFields({item,update}) {
  if (!hasSchedulePrices(item.kind)) return null;
  const values=item.price_draft??Object.fromEntries(inputs.map(([field])=>[
    field,item[field]==null?'':String(item[field]/(field==='discount_percent'?1:100)),
  ]));
  return <fieldset>
    <legend>Price or discount (optional)</legend>
    {inputs.map(([field,label])=><label key={field}>{label}
      <input inputMode={field==='discount_percent'?'numeric':'decimal'} value={values[field]??''}
        onChange={event=>update({...values,[field]:event.target.value})}/>
    </label>)}
  </fieldset>;
}
