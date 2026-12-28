import {useState,useEffect} from 'react';
const licenses={'CC BY 4.0':'https://creativecommons.org/licenses/by/4.0/','CC0 1.0':'https://creativecommons.org/publicdomain/zero/1.0/'};
for(const version of ['2.0','2.5','3.0','4.0']){
 licenses['CC BY '+version]='https://creativecommons.org/licenses/by/'+version+'/';
 licenses['CC BY-SA '+version]='https://creativecommons.org/licenses/by-sa/'+version+'/';
}
export function Credit({credit:c}){
 if(!c||!Object.hasOwn(licenses,c.license)||!c.author||!c.title||!c.changes)return null;
 let url;try{url=new URL(c.source)}catch{return null}
 if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash)return null;
 return <small style={{display:'block',overflowWrap:'anywhere'}}>
  <a href={url.href} rel="noreferrer nofollow">{c.title}</a> by {c.author}
  {' · '}<a href={licenses[c.license]} rel="noreferrer">{c.license}</a>
  {' · '}{c.changes}
  {c.license.startsWith('CC BY-SA ')&&<> · This image version is available under the same {c.license} license.</>}
 </small>;
}
export default function CommunityPhotos({venue,session,name,onCover}){
 const [list,setList]=useState([]),[admin,setAdmin]=useState(false),[reload,setReload]=useState(0);
 const [message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const token=session?.access_token;
 async function request(action,body={}){
  const r=await fetch('/api/community-photo',{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify({venue,action,credits:1,shareAlike:1,...body})});
  if(!r.ok)throw Error();
  return r.json();
 }
 useEffect(()=>{
  let active=true;
  setList([]);setAdmin(false);onCover?.(null);
  if(venue)request('list').then(r=>{if(active){
   setList(r.items);setAdmin(r.moderator);
   const photo=r.items.find(p=>p.state==='approved'&&p.cover===true&&p.src&&Credit({credit:p.credit}));
   if(photo)onCover?.({venue,photo});
  }}).catch(()=>{if(active)setMessage('Photo gallery unavailable.');});
  return ()=>{active=false;};
 },[venue,token,reload,onCover]);
 async function save(action,photo,form){
  if(busy)return;
  setBusy(true);
  try{
   const data={photo};
   if(form){
    const file=form.elements.image.files[0];
    if(!file||file.size>2800000||!form.elements.rights.checked)throw Error();
    data.image=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=reject;reader.readAsDataURL(file);});
    data.consent=true;
   }
   await request(action,data);
   form?.reset();setMessage(form?'Submitted for location, quality and rights review.':'Updated.');
   setReload(n=>n+1);
  }catch{setMessage('Could not save. Check sign-in, size and duplicate photos.');}finally{setBusy(false);}
 }
 return <section aria-label="Community photos">
 {list.map(p=><figure key={p.id} style={{margin:'8px 0'}}>
  <img style={{maxWidth:'100%',maxHeight:320}} alt={name+' community photo'} src={'data:image/webp;base64,'+p.src}/>
  <figcaption>{p.state!=='approved'&&p.state+' '}
   <Credit credit={p.credit}/>
   {token&&p.state==='approved'&&!p.mine&&<button disabled={busy} onClick={()=>save('report',p.id)}>Report photo</button>}
   {admin&&!p.mine&&p.state!=='approved'&&<button disabled={busy} onClick={()=>save('approve',p.id)}>Confirm rights, branch and quality and approve</button>}
   {(p.mine||admin)&&<button disabled={busy} onClick={()=>save('remove',p.id)}>Remove photo</button>}
  </figcaption>
 </figure>)}
 {token?<details><summary>Add a photo for free</summary>
 <form onSubmit={e=>{e.preventDefault();save('submit',null,e.currentTarget);}}>
 <label>JPEG, PNG or WebP up to 2.8 MB, minimum 320 px per side
 <input style={{maxWidth:'100%'}} required name="image" type="file" accept="image/jpeg,image/png,image/webp"/></label>
 <label><input required name="rights" type="checkbox"/> I took this photo at {name}, have permission from everyone shown and grant WADUP permission to resize and display it commercially without credit.</label>
 <button disabled={busy}>Submit for review</button></form></details>:<small>Sign in to contribute or report a photo.</small>}
 <div role="status">{message}</div></section>;
}
