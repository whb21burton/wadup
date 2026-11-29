import {useEffect,useState} from 'react';
import {supabase} from './supabase';

export function useFriendPresence(member,venueId) {
  const [presence,setPresence] = useState(null);
  useEffect(()=>{
    setPresence(null);
    if (!member) return;
    let active=true;
    let pending=false;
    let expiry;
    async function refresh() {
      if (pending || document.visibilityState==='hidden') return;
      pending=true;
      try {
        const {data,error}=await supabase.rpc('wadup_friend_presence',{at_venue:venueId || null});
        if (!active) return;
        setPresence({member,venueId,rows:error ? [] : data || []});
        clearTimeout(expiry);
        const soonest=Math.min(...(data || []).map(row=>Date.parse(row.expires_at)));
        if (Number.isFinite(soonest)) expiry=setTimeout(()=>{
          setPresence(previous=>previous && {...previous,rows:previous.rows.filter(row=>Date.parse(row.expires_at)>Date.now())});
          refresh();
        },Math.max(50,soonest-Date.now()));
      } finally {pending=false;}
    }
    refresh();
    const timer=setInterval(refresh,20000);
    document.addEventListener('visibilitychange',refresh);
    return ()=>{
      active=false;
      clearInterval(timer);
      clearTimeout(expiry);
      document.removeEventListener('visibilitychange',refresh);
    };
  },[member,venueId]);
  return presence && presence.member===member && presence.venueId===venueId ? presence.rows : null;
}

export function drawFriendPresence(marker,rows) {
  if (!marker) return;
  marker.querySelector(':scope > .wu-friend-presence')?.remove();
  if (!rows?.length) return;
  const faces=document.createElement('span');
  faces.className='wu-friend-presence';
  faces.style.cssText='position:absolute;bottom:100%;left:50%;transform:translateX(-50%);display:flex;pointer-events:none;gap:2px;';
  faces.setAttribute('aria-label',rows.map(row=>(row.display_name || row.username)+' recently verified here').join(', '));
  for (const row of rows.slice(0,4)) {
    if (row.avatar_path) {
      const img=document.createElement('img');
      img.src=supabase.storage.from('profile-avatars').getPublicUrl(row.avatar_path).data.publicUrl;
      img.alt='';
      img.style.cssText='width:22px;height:22px;border-radius:50%;border:1px solid white;object-fit:cover;';
      faces.appendChild(img);
    } else {
      const initial=document.createElement('span');
      initial.textContent=(row.display_name || row.username).slice(0,1).toUpperCase();
      initial.style.cssText='display:grid;place-items:center;width:22px;height:22px;border-radius:50%;background:#061420;color:#fff;border:1px solid white;';
      faces.appendChild(initial);
    }
  }
  marker.appendChild(faces);
}
