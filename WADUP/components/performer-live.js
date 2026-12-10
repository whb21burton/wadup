import {useEffect,useState} from 'react';
import {performersEnabled} from '../lib/performers';
import {liveOccurrenceKey} from '../lib/performer-live';

const empty={};
const statusChanged='wadup-performer-live-updated';

export async function changePerformerLive(session,body){
  const response=await fetch('/api/performer-live',{method:'POST',headers:{
    Authorization:'Bearer '+session.access_token,'Content-Type':'application/json',
  },body:JSON.stringify(body)});
  const data=await response.json();
  if(!response.ok)throw Error(data.error||'Could not update LIVE status.');
  if(body.action!=='challenge')window.dispatchEvent(new Event(statusChanged));
  return data;
}

export function getPerformerDeviceSample(){
  return new Promise((resolve,reject)=>{
    if(!navigator.geolocation){reject(Error('Device location is unavailable.'));return;}
    navigator.geolocation.getCurrentPosition(({coords,timestamp})=>resolve({
      lat:coords.latitude,lng:coords.longitude,accuracy:coords.accuracy,capturedAt:timestamp,
    }),()=>reject(Error('Could not get your location. Check location permissions and try again.')),
    {enableHighAccuracy:true,maximumAge:0,timeout:15000});
  });
}

export function usePerformerLive(enabled=true){
  const [rows,setRows]=useState(empty);
  useEffect(()=>{
    if(!performersEnabled||!enabled)return;
    let request;
    let expiry;
    function publish(feed){
      clearTimeout(expiry);
      const now=Date.now();
      const active=feed.filter(row=>Date.parse(row.expires_at)>now);
      const next=active.length?Object.fromEntries(active.map(row=>[liveOccurrenceKey(row.performance,row.original_date),row])):empty;
      setRows(previous=>Object.keys(previous).length===active.length && active.every(row=>{
        const old=previous[liveOccurrenceKey(row.performance,row.original_date)];
        return old?.state===row.state&&old.expires_at===row.expires_at;
      })?previous:next);
      if(active.length)expiry=setTimeout(()=>publish(active),Math.min(...active.map(row=>Date.parse(row.expires_at)-now)));
    }
    async function refresh(){
      if(document.hidden)return;
      request?.abort();
      const controller=new AbortController();
      request=controller;
      try{
        const response=await fetch('/api/performer-live',{signal:controller.signal,cache:'no-store'});
        if(!response.ok)throw Error();
        const {live}=await response.json();
        if(!controller.signal.aborted)publish(live);
      }catch{if(!controller.signal.aborted)publish([]);}
    }
    refresh();
    const poll=setInterval(refresh,15000);
    window.addEventListener(statusChanged,refresh);
    document.addEventListener('visibilitychange',refresh);
    return ()=>{
      request?.abort();clearInterval(poll);clearTimeout(expiry);
      window.removeEventListener(statusChanged,refresh);
      document.removeEventListener('visibilitychange',refresh);
    };
  },[enabled]);
  return enabled?rows:empty;
}
