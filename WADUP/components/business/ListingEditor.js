import {useState} from 'react';
import {businessAmenities,businessLinks,businessMediaSlots,businessMediaUrl} from '../../lib/business-listing';

const weekdays=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const categories={
  restaurant:'Restaurants',nightlife:'Bars & Nightlife',events:'Events',
  sports:'Sports',activities:'Activities',
};

export function DetailsForm({listing,submit,busy}) {
  const content=listing.content;
  const [holidays,setHolidays]=useState(content.holidays ?? []);
  const [closed,setClosed]=useState(Boolean(content.closure));
  return <form className="auth-form profile-edit-form" onSubmit={event=>{
    event.preventDefault();
    const form=new FormData(event.currentTarget);
    const fields=Object.fromEntries(['description','phone',...Object.keys(businessLinks)].map(field=>[field,form.get(field)]));
    submit('publish',{revision:listing.revision,content:{
      ...fields,hours:weekdays.map((_,index)=>form.get(`day-${index}`)),holidays,
      amenities:form.getAll('amenities'),
      closure:closed ? {start:form.get('closed-start'),end:form.get('closed-end'),note:form.get('closed-note')} : null,
    }});
  }}>
    <h2>Public business information</h2>
    <p>WADUP displays these verified details over imported information. Leave an optional field blank to clear it.</p>
    <label>Description<textarea name="description" maxLength={2500} defaultValue={content.description ?? ''}/></label>
    <label>Business phone<input name="phone" type="tel" maxLength={35} defaultValue={content.phone ?? ''}/></label>
    {Object.entries(businessLinks).map(([field,label])=><label key={field}>{label}
      <input type="url" name={field} maxLength={400} placeholder="https://" defaultValue={content[field] ?? ''}/>
    </label>)}
    <fieldset>
      <legend>Regular hours</legend>
      {weekdays.map((day,index)=><label key={day}>{day}
        <input name={`day-${index}`} maxLength={200} placeholder="e.g. 9 AM–5 PM or Closed" defaultValue={content.hours?.[index] ?? ''}/>
      </label>)}
    </fieldset>
    <fieldset>
      <legend>Holiday hours</legend>
      {holidays.map((holiday,index)=><div key={index}>
        <label>Holiday date<input type="date" required value={holiday.date} onChange={event=>{
          const date=event.target.value;
          setHolidays(rows=>rows.map((row,i)=>i===index?{...row,date}:row));
        }}/></label>
        <label>Holiday opening hours<input required maxLength={200} value={holiday.hours} onChange={event=>{
          const hours=event.target.value;
          setHolidays(rows=>rows.map((row,i)=>i===index?{...row,hours}:row));
        }}/></label>
        <button type="button" className="auth-link" onClick={()=>setHolidays(rows=>rows.filter((_,i)=>i!==index))}>Remove holiday</button>
      </div>)}
      <button type="button" className="auth-link" disabled={holidays.length>=20}
        onClick={()=>setHolidays(rows=>[...rows,{date:'',hours:''}])}>Add holiday</button>
    </fieldset>
    <fieldset>
      <legend>Temporary closure</legend>
      <label><input type="checkbox" checked={closed} onChange={event=>setClosed(event.target.checked)}/> Temporarily close this location</label>
      {closed && <>
        <label>First closed day<input type="date" name="closed-start" required defaultValue={content.closure?.start}/></label>
        <label>Last closed day<input type="date" name="closed-end" required defaultValue={content.closure?.end}/></label>
        <label>Closure notice<input name="closed-note" maxLength={200} defaultValue={content.closure?.note}/></label>
      </>}
    </fieldset>
    <fieldset>
      <legend>Amenities</legend>
      {Object.entries(businessAmenities).map(([id,label])=><label key={id}>
        <input type="checkbox" name="amenities" value={id} defaultChecked={content.amenities?.includes(id)}/> {label}
      </label>)}
    </fieldset>
    <button disabled={busy} className="auth-submit">Publish listing details</button>
  </form>;
}

function IdentityForm({listing,submit,busy}) {
  const value=listing.identity;
  const pending=listing.requests.some(row=>row.status==='pending');
  return <form className="auth-form profile-edit-form" onSubmit={event=>{
    event.preventDefault();
    const form=new FormData(event.currentTarget);
    submit('request_identity',{changes:{
      name:form.get('name'),address:form.get('address'),lat:Number(form.get('lat')),lng:Number(form.get('lng')),
      categories:[...new Set([...['primary','second','third'].map(key=>form.get(key)).filter(Boolean),
        ...(value.categories?.includes('must-see')?['must-see']:[])])],
    }});
  }}>
    <h2>Request a listing identity change</h2>
    <p>Name, address, coordinates and category changes need independent WADUP approval.</p>
    <label>Business name<input name="name" required maxLength={140} defaultValue={value.name ?? ''}/></label>
    <label>Address<input name="address" required maxLength={220} defaultValue={value.address ?? ''}/></label>
    <label>Latitude<input name="lat" required type="number" min={-90} max={90} step="any" defaultValue={value.lat ?? ''}/></label>
    <label>Longitude<input name="lng" required type="number" min={-180} max={180} step="any" defaultValue={value.lng ?? ''}/></label>
    {['primary','second','third'].map((key,index)=><label key={key}>
      {['Primary category','Second category','Third category'][index]}
      <select name={key} required={index===0} defaultValue={value.categories?.[index] ?? ''}>
        <option value="">Choose a category</option>
        {value.categories?.[index]==='must-see'&&<option value="must-see">Must-See (curated)</option>}
        {Object.entries(categories).map(([id,label])=><option key={id} value={id}>{label}</option>)}
      </select>
    </label>)}
    <button disabled={busy||pending} className="auth-submit">Submit identity change for review</button>
    {pending && <p role="status">An identity change is awaiting review.</p>}
    {listing.requests.filter(row=>row.status!=='pending').map(row=><p key={row.id}>{row.status} · {row.reason}</p>)}
  </form>;
}

export function ListingMedia({listing,submit,busy,slots=Object.keys(businessMediaSlots)}) {
  return <section aria-label="Official business images">
      <h2>Official business images</h2>
      {Object.entries(businessMediaSlots).filter(([slot])=>slots.includes(slot)).map(([slot,label])=><div key={slot}>
        <label>{label} <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={event=>{
          const file=event.target.files?.[0];
          event.target.value='';
          if (file) submit('upload',{revision:listing.revision,slot,file});
        }}/></label>
        {(slot==='gallery' ? listing.content.gallery ?? [] : [listing.content[slot]]).map(path=>{
          const url=businessMediaUrl(path);
          return url && <div key={path}>
            <img src={url} width="100" alt={label} loading="lazy"/>
            <button className="auth-link" disabled={busy} onClick={()=>submit('remove_media',{revision:listing.revision,slot,path})}>
              Remove {label.toLowerCase()}
            </button>
          </div>;
        })}
      </div>)}
    </section>;
}

export function ListingEditor({listing,submit,busy}) {
  return <>
    <DetailsForm listing={listing} submit={submit} busy={busy}/>
    <ListingMedia listing={listing} submit={submit} busy={busy}/>
    <IdentityForm listing={listing} submit={submit} busy={busy}/>
  </>;
}
