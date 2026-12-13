import AdminEditPanel from '../../components/AdminEditPanel';
import AdminProfileListing from '../../components/business/AdminProfileListing';
import SchedulePriceFields from '../../components/SchedulePriceFields';
import {formatSchedulePrice} from '../../lib/schedule-prices';
import ScheduleRepeatPattern,{scheduleRepeatLabel} from '../../components/ScheduleRepeatPattern';
import {PublicHotDeals} from '../../components/business/HotDeals';
import {calendarEvents,IMPORT_EVENT_TYPES} from '../../lib/imported-calendar';
import {businessVenueClock} from '../../lib/business-dashboard';
import {shiftScheduleDate} from '../../lib/schedule-publication';
import {buildVenueCalendar,buildUpcomingVenueAgenda,calendarActivityIcon,venueAddressLabel} from '../../lib/venue-calendar';
import {EVENT_VENUES,matchEventVenue} from '../../lib/event-venues';
import {usePerformerLive} from '../../components/performer-live';
import {performerLiveLabel} from '../../lib/performer-live';
import {VenuePerformerModeration} from '../../components/PerformerProfiles';
import {performersEnabled,matchesPerformerOccurrence} from '../../lib/performers';
import {hotDealsEnabled} from '../../lib/hot-deals';
import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { useRouter } from 'next/router';
import Head from 'next/head';
import Link from 'next/link';
import { supabase } from '../../lib/supabase';
import { publicWeekdayHours, researchedVenueHours } from '../../lib/public-venue-hours';
import { CATEGORY_LABELS, CATEGORY_CHIPS, venueCategories, formatTime, getEventIcon } from '../../lib/data';
import { getBestRated } from '../../lib/rankings';
import { experienceOptions } from '../../lib/experience-categories';
import AuthSidebar from '../../components/AuthSidebar';
import WriteReviewModal from '../../components/WriteReviewModal';
import {profileDevelopmentEnabled,socialDevelopmentEnabled} from '../../lib/social-development';
import {businessDevelopmentEnabled,businessListingEnabled,businessMenuEnabled} from '../../lib/business-development';
import {businessAmenities,businessMediaUrl} from '../../lib/business-listing';
import PublicMenu from '../../components/business/PublicMenu';
import {formatRatingVisits,ratingVisitFields} from '../../lib/rating-visits';
import VenuePresence from '../../components/VenuePresence';

function CalendarGlyph({entry}) {
  const icon=calendarActivityIcon(entry);
  return entry.exceptional
    ? <span className="wu-calendar-hot-clock" aria-hidden="true"><span>🔥</span><span>{icon}</span></span>
    : <span aria-hidden="true">{icon}</span>;
}

const calendarMoney=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
const calendarMonthKey = date => date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0');
const agendaDateLabel=new Intl.DateTimeFormat('en-US',{weekday:'long',month:'long',day:'numeric',timeZone:'UTC'});
const AGENDA_PAGE_DAYS=7;

function VenueAgendaEntry({entry}) {
  const label=entry.exceptional?'Exceptional happy hour':EVENT_TYPE_LABELS[entry.kind] || entry.kind?.replaceAll('_',' ');
  const time=entry.start ? [formatTime(entry.start),formatTime(entry.end)].filter(Boolean).join(' – ') : 'Time not listed';
  return <article className="venue-event-row wu-agenda-entry">
    <span className="venue-event-icon"><CalendarGlyph entry={entry}/></span>
    <div className="venue-event-info">
      <div className="venue-event-title">{entry.title || label || 'Event'}
        {(entry.live||entry.performerLive)&&<span className="live-now-badge">● {entry.performerLive?performerLiveLabel(entry.performerLive):'LIVE NOW'}</span>}
      </div>
      <div className="venue-event-meta">{[label,time,entry.isFree?'Free':null].filter(Boolean).join(' · ')}</div>
      {entry.performer&&<p className="venue-event-desc">Performer: {entry.performerUsername
        ? <Link href={'/profile/'+encodeURIComponent(entry.performerUsername)}>{entry.performer}</Link> : entry.performer}</p>}
      {entry.description&&<p className="venue-event-desc">{entry.description}</p>}
      {entry.price&&<p className="venue-event-desc">{entry.price}</p>}
      {entry.exceptional&&<p className="venue-event-desc">{calendarMoney.format(entry.offerCents/100)} · Regularly {calendarMoney.format(entry.regularCents/100)}</p>}
      {entry.restrictions&&<p className="venue-event-desc">{entry.restrictions}</p>}
      {/^(https?):\/\//i.test(entry.ticketUrl||'')&&<a className="venue-event-tickets" href={entry.ticketUrl} target="_blank" rel="noreferrer">Tickets →</a>}
    </div>
  </article>;
}

const MAP_EMOJI_OPTIONS = {
  restaurant: ['🍔','winged-burger','🍕','🍗','🍖','🥩','🌮','🌯','🍣','🥢','🍜','🍝','🍤','🦞','🦀','🥪','🥞','🍳','🥐','🥗','🥘','🍛','🍱','🥟','🍲','🍟','🥙','🍚','🧀','🍽️','☕'],
  nightlife: ['🍺','🍻','🍸','🍹','🥃','🍷','🍾','🍶','☕','🎤','🎱','🎯','🎶','💃','🪩','🍔','winged-burger'],
  activities: ['🎳','🎮','🕹️','🎯','🏓','🪓','🏌️','🎟️','🧩','🎨','🎤','🎱']
};
const mapEmojiLabel = emoji => emoji === 'winged-burger' ? '🍔🪽 Burger with wings' : emoji;

const categorySubs = (venue, cat) => (Array.isArray(venue.subcategories) && venue.subcategories.length ? venue.subcategories : [venue.subcategory].filter(Boolean)).filter(sub => CATEGORY_CHIPS.some(ch => ch.id === (cat === 'nightlife' ? 'bars' : cat) && ch.subcategories.some(x => x.id === sub)));
const foodEmoji = (venue) => {
  const subs = categorySubs(venue, 'restaurant');
  const main = subs.find(s => /^(Burgers|Wings|Pizza)$/i.test(s)) || subs[0] || '';
  const wings = subs.some(s => /^Wings$/i.test(s));
  if (/^Burgers$/i.test(main)) return wings ? 'winged-burger' : '🍔';
  if (/^Pizza$/i.test(main)) return wings ? 'winged-pizza' : '🍕';
  if (/^Wings$/i.test(main)) return '🍗';
  if (/Mexican/i.test(main)) return '🌮';
  if (/Steakhouse/i.test(main)) return '🥩';
  if (/Seafood/i.test(main)) return '🦞';
  if (/BBQ/i.test(main)) return '🍖';
  if (/Italian|Greek/i.test(main)) return '🍝';
  if (/Breakfast/i.test(main)) return '🍳';
  return '🍽️';
};
const foodDisplay = (venue) => {
  const icon = foodEmoji(venue);
  return icon === 'winged-burger' ? <img src="/icons/winged-burger.svg" alt="Winged burger" style={{height:27,width:32,objectFit:'contain',verticalAlign:'middle'}} /> : icon === 'winged-pizza' ? '🪽🍕🪽' : icon;
};

const nightlifeProfileEmoji = (venue) => {
  if (venue.custom_emoji && MAP_EMOJI_OPTIONS.nightlife.includes(venue.custom_emoji)) return venue.custom_emoji;
  const subs = categorySubs(venue, 'nightlife');
  const type = String(venue.category === 'nightlife' ? venue.subcategory || subs[0] : subs[0] || '').toLowerCase();
  const month = new Date().getMonth() + 1;
  if (/sports bar/.test(type)) return month >= 9 || month === 1 ? '🏈' : month <= 3 ? '🏀' : '⚾';
  if (/social bar/.test(type)) return '🎯';
  if (/speakeasy/.test(type)) return '🥃';
  if (/dance club/.test(type)) return '🪩';
  if (/brewery/.test(type)) return '🍺';
  if (/dive bar/.test(type)) return '🍻';
  if (/karaoke/.test(type)) return '🎤';
  if (/rooftop/.test(type)) return '🌃';
  if (/pool hall/.test(type)) return '🎱';
  return '🍺';
};
const profileCategoryEmoji = (venue, category) => {
  if (category === 'nightlife') return nightlifeProfileEmoji(venue);
  if (category === 'restaurant') return foodDisplay(venue);
  const defaults = {activities:'🎳',outdoors:'🌳',coffee:'☕',shopping:'🛍️',sports:'🏟️',events:'🎟️','must-see':'⭐'};
  return venue.custom_emoji || defaults[category] || '📍';
};

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const EVENT_TYPE_LABELS = {
  live_music: 'Live Music',
  trivia:     'Trivia',
  specials:   'Specials',
  happy_hour: 'Happy Hour',
  dj:         'DJ',
  comedy:     'Comedy',
  karaoke:    'Karaoke',
  other:      'Event',
};

function ensureUrl(url) {
  if (!url) return '';
  return /^https?:\/\//i.test(url) ? url : `https://${url}`;
}

// Postgres `timestamp without time zone` columns (venue_events.start_time/
// end_time, reviews.created_at) come back from PostgREST with no timezone
// suffix, e.g. "2026-08-28T15:58:28.88". JavaScript's Date parser treats a
// string like that as LOCAL time, not UTC — silently shifting every instant
// by the viewer's UTC offset (verified: a 4-hour shift on this machine,
// enough to make "Live Now" never trigger). Force UTC interpretation.
function parseUtcTimestamp(ts) {
  if (!ts) return null;
  const hasTz = /[Z]$|[+-]\d{2}:?\d{2}$/.test(ts);
  return new Date(hasTz ? ts : `${ts}Z`);
}

function formatReviewDate(iso) {
  return parseUtcTimestamp(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

const SORT_OPTIONS = [
  { id: 'recent',  label: 'Most Recent' },
  { id: 'helpful', label: 'Most Helpful' },
  { id: 'highest', label: 'Highest Rated' },
  { id: 'lowest',  label: 'Lowest Rated' },
];

const REPORT_REASON = 'inappropriate_or_spam';

export default function VenuePage() {
  const router = useRouter();
  const { id } = router.query;

  const [venue,     setVenue]     = useState(null);
  const [loading,   setLoading]   = useState(true);
  const [notFound,  setNotFound]  = useState(false);
  const [reviews,   setReviews]   = useState([]);
  const [events,    setEvents]    = useState([]);
  const [schedule,  setSchedule]  = useState([]);
  const [activitySchedule,setActivitySchedule]=useState([]);
  const [editingProfile,setEditingProfile]=useState(false);
  const [profileDraft,setProfileDraft]=useState({});
  const [coverSource,setCoverSource]=useState('');
  const [coverX,setCoverX]=useState(50);
  const [coverY,setCoverY]=useState(50);
  const [coverUploading,setCoverUploading]=useState(false);
  const [coverZoom,setCoverZoom]=useState(1);
  const coverDragRef=useRef(null);
  const [coverSettings,setCoverSettings]=useState({desktop:{x:50,y:50,zoom:1},mobile:{x:50,y:50,zoom:1}});
  const [coverSources,setCoverSources]=useState({desktop:'',mobile:''});
  const [coverEditorOpen,setCoverEditorOpen]=useState(false);
  const [coverPreviewMode,setCoverPreviewMode]=useState('desktop');
  const coverImageRef=useRef(null);
  const openCoverEditor=()=>{
    setCoverSource('');setCoverSources({desktop:'',mobile:''});setCoverSettings({desktop:{x:venue?.cover_position_x??50,y:venue?.cover_position_y??50,zoom:Number(venue?.cover_zoom)||1},mobile:{x:venue?.cover_mobile_position_x??50,y:venue?.cover_mobile_position_y??50,zoom:Number(venue?.cover_mobile_zoom)||1}});setCoverX(typeof window!=='undefined'&&window.innerWidth<=600?(venue?.cover_mobile_position_x??50):(venue?.cover_position_x??50));setCoverY(typeof window!=='undefined'&&window.innerWidth<=600?(venue?.cover_mobile_position_y??50):(venue?.cover_position_y??50));setCoverZoom(Number((typeof window!=='undefined'&&window.innerWidth<=600?venue?.cover_mobile_zoom:venue?.cover_zoom))||1);
    setCoverPreviewMode('desktop');setEditError('');setCoverEditorOpen(true);
  };
  const chooseCover=(event)=>{
    const file=event.target.files?.[0];
    if(!file)return;
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>15*1024*1024){setEditError('Choose a JPG, PNG or WebP image under 15 MB');return;}
    const reader=new FileReader();
    reader.onload=()=>{const src=String(reader.result);setCoverSource(src);setCoverSources(prev=>({...prev,[coverPreviewMode]:src}));setEditError('');};
    reader.readAsDataURL(file);
    event.target.value='';
  };
  const switchCoverDevice=(device)=>{
    if(device==='desktop'&&typeof window!=='undefined'&&window.innerWidth<=600)return;
    setCoverSettings(prev=>({...prev,[coverPreviewMode]:{x:coverX,y:coverY,zoom:coverZoom}}));
    const current=coverSettings[device];
    setCoverPreviewMode(device);setCoverX(current.x);setCoverY(current.y);setCoverZoom(current.zoom);
    setCoverSource(coverSources[device]||'');
  };
  const startCoverDrag=(event)=>{
    if(!coverEditorOpen)return;
    event.preventDefault();
    coverDragRef.current={x:event.clientX,y:event.clientY,positionX:coverX,positionY:coverY};
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const moveCoverDrag=(event)=>{
    if(!coverDragRef.current)return;
    const rect=event.currentTarget.getBoundingClientRect();
    const dx=(event.clientX-coverDragRef.current.x)/Math.max(1,rect.width)*100;
    const dy=(event.clientY-coverDragRef.current.y)/Math.max(1,rect.height)*100;
    setCoverX(Math.max(0,Math.min(100,Math.round(coverDragRef.current.positionX-dx))));
    setCoverY(Math.max(0,Math.min(100,Math.round(coverDragRef.current.positionY-dy))));
  };
  const endCoverDrag=()=>{coverDragRef.current=null;};
  const coverEditingThisDevice=coverEditorOpen&&(typeof window!=='undefined'?(window.innerWidth<=600?'mobile':'desktop')===coverPreviewMode:true);
  const activeCoverUrl=coverSource||(coverPreviewMode==='mobile'?(venue?.cover_photo_mobile_url||venue?.cover_photo_url):venue?.cover_photo_url);
  const coverImageStyle=(device)=>{
    const editing=coverEditorOpen&&coverPreviewMode===device;
    const hasMobile=Boolean(venue.cover_photo_mobile_url);
    const isMobile=device==='mobile'&&hasMobile;
    const x=editing?coverX:(isMobile?venue.cover_mobile_position_x:venue.cover_position_x)??50;
    const y=editing?coverY:(isMobile?venue.cover_mobile_position_y:venue.cover_position_y)??50;
    const zoom=editing?coverZoom:Number(isMobile?venue.cover_mobile_zoom:venue.cover_zoom)||1;
    return {objectPosition:'center center',transform:`translate(${(50-x)*4}px, ${(50-y)*3}px) scale(${zoom})`};
  };
  const saveCover=async()=>{
    setCoverUploading(true);setEditError('');
    try{
      const settings={...coverSettings,[coverPreviewMode]:{x:coverX,y:coverY,zoom:coverZoom}};
      let latest=venue;
      for(const device of ['mobile','desktop']){
        if(device==='desktop'&&typeof window!=='undefined'&&window.innerWidth<=600)continue;
        const source=coverSources[device];
        const {x,y,zoom}=settings[device];
        if(source){
          const image=new Image();
          image.src=source;
          await image.decode();
          const canvas=document.createElement('canvas');
          const scale=Math.min(1,2200/image.naturalWidth,2200/image.naturalHeight);
          canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));
          canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
          canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
          const data=canvas.toDataURL('image/jpeg',0.88);
          const result=await sendEdit('/api/admin/venue-cover-upload',{venueId:id,image:data,positionX:x,positionY:y,zoom,device});
          latest=result.venue;
        }else if(device==='desktop' ? latest.cover_photo_url : latest.cover_photo_mobile_url){
          const updates=device==='desktop'?{cover_position_x:x,cover_position_y:y,cover_zoom:zoom}:{cover_mobile_position_x:x,cover_mobile_position_y:y,cover_mobile_zoom:zoom};
          const result=await sendEdit('/api/admin/venue-profile',{venueId:id,updates});
          latest=result.venue;
        }
      }
      if(!latest.cover_photo_url&&!latest.cover_photo_mobile_url)throw new Error('Choose a photo first');
      setVenue(latest);setCoverEditorOpen(false);setCoverSource('');
    }catch(e){setEditError(e.message);}finally{setCoverUploading(false);}
  };
  const [editingActivity,setEditingActivity]=useState(null);
  const scheduleEditorRef=useRef(null);
  const editingSchedule=Boolean(editingActivity);
  useEffect(()=>{if(editingSchedule)scheduleEditorRef.current?.scrollIntoView({block:'nearest'});},[editingSchedule]);
  const [editError,setEditError]=useState('');
  const [editBusy,setEditBusy]=useState(false);
  const [canManage,setCanManage]=useState(false);
  const [editorAccess,setEditorAccess]=useState(null);
  const [adminEditorOpen,setAdminEditorOpen]=useState(false);
  const [canManageSchedule,setCanManageSchedule]=useState(false);
  const [canCorrectImportedEvent,setCanCorrectImportedEvent]=useState(false);
  const [managedSchedule,setManagedSchedule]=useState(null);
  const [editRequested,setEditRequested]=useState(false);
  const [editSection,setEditSection]=useState(null);
  const [classificationStep,setClassificationStep]=useState(1);
  const [scheduleLoading,setScheduleLoading]=useState(false);
  const scheduleDays=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  const activityTypes=[['trivia','Trivia night'],['game_night','Game / bingo night'],['karaoke','Karaoke'],['live_music','Live music'],['special_event','Special event'],['happy_hour','Happy hour'],['food_special','Food / drink special'],['promotion','Promotion'],['comedy','Comedy'],['watch_party','Watch party'],['themed_party','Themed party'],['other','Other']];
  const blankActivity=()=>({title:'',kind:'trivia',recurrence:'weekly',weekdays:[],event_date:'',start_time:'',end_time:'',description:'',source_url:'',verified:false,is_active:true});


  const [profileTab,setProfileTab]=useState('reviews');
  useEffect(()=>{if(router.isReady&&router.query.tab==='schedule')setProfileTab('schedule');},[router.isReady,router.query.tab]);
  const [businessListing,setBusinessListing]=useState(null);
  const [listingRevision,refreshListing]=useState(0);
  useEffect(()=>{
    if (!businessListingEnabled || typeof id!=='string') return;
    const request=new AbortController();
    fetch('/api/business/listing?venue='+encodeURIComponent(id),{signal:request.signal})
      .then(response=>response.ok?response.json():null)
      .then(data=>{if(!request.signal.aborted)setBusinessListing({id,...data?.result});})
      .catch(()=>{});
    return ()=>request.abort();
  },[id,listingRevision]);
  const businessDetails=businessListing?.id===id ? businessListing?.content : null;
  const businessResponses=businessListing?.id===id ? businessListing?.responses : null;
  const [businessMenuData,setBusinessMenuData]=useState(null);
  const [menuRefresh,refreshMenu]=useState(0);
  const restaurantMenuAvailable=businessMenuEnabled && venue?.id===id && venueCategories(venue ?? {}).includes('restaurant');
  useEffect(()=>{
    if (!restaurantMenuAvailable || typeof id!=='string') return;
    const controller=new AbortController();
    fetch('/api/business/menu?venue='+encodeURIComponent(id),{signal:controller.signal})
      .then(response=>response.ok?response.json():null)
      .then(data=>{if(!controller.signal.aborted)setBusinessMenuData({id,result:data?.result});})
      .catch(()=>{});
    return ()=>controller.abort();
  },[restaurantMenuAvailable,id,menuRefresh]);
  const [calendarMonth,setCalendarMonth]=useState(()=>{const d=new Date();return new Date(d.getFullYear(),d.getMonth(),1);});
  const [calendarDay,setCalendarDay]=useState(()=>new Date().getDate());
  const calendarCells=useMemo(()=>{
    const year=calendarMonth.getFullYear(),month=calendarMonth.getMonth();
    const offset=new Date(year,month,1).getDay();
    const days=new Date(year,month+1,0).getDate();
    return [...Array(offset).fill(null),...Array.from({length:days},(_,i)=>i+1)];
  },[calendarMonth]);
  function updateImportedField(field,value) {
    setEditingActivity(current=>({...current,patch:{...current.patch,[field]:value}}));
  }
  const monthKey=calendarMonthKey(calendarMonth);
  const officialVenue=venue?.id===id && (EVENT_VENUES.find(row=>row.legacyVenueId===id) ||
    matchEventVenue({venue_name:venue.name,city:venue.city,state:venue.state}));
  const liveRows=usePerformerLive(profileTab==='schedule');
  const [agendaDays,setAgendaDays]=useState(AGENDA_PAGE_DAYS);
  const [calendarNow,setCalendarNow]=useState(()=>Date.now());
  useEffect(()=>{setAgendaDays(AGENDA_PAGE_DAYS);},[id]);
  useEffect(()=>{
    if(profileTab!=='schedule')return;
    const update=()=>setCalendarNow(Date.now());
    update();
    const timer=setInterval(update,15000);
    document.addEventListener('visibilitychange',update);
    return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',update);};
  },[profileTab]);
  const agendaClock=useMemo(()=>{
    const now=new Date(calendarNow);
    return (venue&&businessVenueClock(venue,now)) || {
      date:calendarMonthKey(now)+'-'+String(now.getDate()).padStart(2,'0'),
      time:String(now.getHours()).padStart(2,'0')+':'+String(now.getMinutes()).padStart(2,'0'),
    };
  },[calendarNow,venue]);
  const agendaFrom=shiftScheduleDate(agendaClock.date,-1);
  const agendaLast=shiftScheduleDate(agendaClock.date,agendaDays-1);
  const agendaMonths=[];
  for(let month=agendaFrom.slice(0,7);month<=agendaLast.slice(0,7);month=shiftScheduleDate(month+'-01',32).slice(0,7))agendaMonths.push(month);
  const monthsKey=[...new Set([monthKey,...agendaMonths])].sort().join(',');
  const cache=useRef(null);
  const [calendarData,setCalendarData]=useState(null);
  const [calendarRevision,refreshCalendar]=useState(0);
  useEffect(()=>{
    if(profileTab!=='schedule' || typeof id!=='string')return;
    let active=true;
    const signature=[id,calendarRevision,Boolean(officialVenue)].join(':');
    if(cache.current?.signature!==signature)cache.current={signature,requests:new Map()};
    const requests=cache.current.requests;
    async function loadMonth(month){
      const first=month+'-01';
      const next=shiftScheduleDate(first,32).slice(0,7)+'-01';
      const [imported,offers,official,performers]=await Promise.allSettled([
        calendarEvents(supabase).select('*').eq('venue_id',id).gte('start_time',first+'T00:00:00')
          .lt('start_time',next+'T00:00:00').order('start_time').order('id'),
        hotDealsEnabled ? fetch('/api/business/hot-deals?venue='+encodeURIComponent(id)+'&month='+month,{cache:'no-store'})
          .then(async response=>{if(!response.ok)throw Error();return (await response.json()).offers;}) : [],
        officialVenue && businessDevelopmentEnabled ? fetch('/api/venue-performances?venue='+encodeURIComponent(id)+'&month='+month)
          .then(async response=>{if(!response.ok)throw Error();return (await response.json()).events;}) : [],
        performersEnabled ? fetch('/api/performers?'+new URLSearchParams({venue:id,from:first,to:shiftScheduleDate(next,-1)}))
          .then(async response=>{if(!response.ok)throw Error();return (await response.json()).events;}) : [],
      ]);
      const error=imported.status==='rejected'||!!imported.value?.error||offers.status==='rejected'||official.status==='rejected'||performers.status==='rejected';
      const importedItems=imported.value?.data ?? [];
      const events=[...importedItems,...(official.value||[]).filter(show=>!importedItems.some(event=>
        event.start_time?.slice(0,16).replace(' ','T')===show.start_time.slice(0,16) &&
        ((show.ticket_url && event.ticket_url===show.ticket_url) ||
          ((!event.ticket_url || !show.ticket_url) && event.title?.toLowerCase()===show.title.toLowerCase()))))];
      for(const show of performers.value||[]){
        const match=events.findIndex(event=>matchesPerformerOccurrence(show,event));
        if(match<0)events.push(show);
        else events[match]={...show,...events[match],performer:show.performer,username:show.username,
          ticket_url:events[match].ticket_url||show.ticket_url};
      }
      return {events,offers:offers.value||[],error};
    }
    for(const month of monthsKey.split(',')){
      if(!requests.has(month))requests.set(month,loadMonth(month).then(data=>{
        if(data.error)requests.delete(month);
        return data;
      }));
    }
    Promise.all(monthsKey.split(',').map(async month=>[month,await requests.get(month)]))
      .then(months=>{if(active)setCalendarData({signature,months:new Map(months)});});
    return ()=>{active=false;};
  },[id,monthsKey,profileTab,calendarRevision,officialVenue]);
  const publication=calendarData?.signature===[id,calendarRevision,Boolean(officialVenue)].join(':')?calendarData.months:null;
  const selectedMonth=publication?.get(monthKey);
  const calendarEntries=useMemo(()=>new Map(calendarCells.filter(Boolean).map(day=>{
    const date=monthKey+'-'+String(day).padStart(2,'0');
    return [day,buildVenueCalendar(date,activitySchedule,selectedMonth?.events??events,selectedMonth?.offers??[],liveRows)];
  })),[calendarCells,monthKey,activitySchedule,events,selectedMonth,liveRows]);
  const selectedEntries=calendarEntries.get(calendarDay)||[];
  const agendaSources=agendaMonths.map(month=>publication?.get(month));
  const agendaReady=!scheduleLoading && agendaSources.every(Boolean);
  const agenda=profileTab==='schedule' ? buildUpcomingVenueAgenda(agendaClock,agendaDays,activitySchedule,
    agendaSources.every(Boolean)?agendaSources.flatMap(source=>source.events):events,
    agendaSources.flatMap(source=>source?.offers??[]),liveRows) : [];

  const [sortMode,  setSortMode]  = useState('recent');
  const [rankings,  setRankings]  = useState({ trending: null, bestRated: null, localFavorite: false });

  const [session,  setSession]  = useState(null);
  const [followedReviewers,setFollowedReviewers] = useState(new Set());
  const [profile,  setProfile]  = useState(null);
  const [rightSidebarOpen, setRightSidebarOpen] = useState(false);
  const [showReviewModal, setShowReviewModal] = useState(false);

  const [myLikes,     setMyLikes]     = useState(new Set());
  const [saved,        setSaved]       = useState(false);
  const [currentFlame,   setCurrentFlame]   = useState(0);
  const [flameVoteCount, setFlameVoteCount] = useState(0);
  const [flameVoting,    setFlameVoting]    = useState(false);
  const [reviewerAdminIds, setReviewerAdminIds] = useState(new Set());
  const [reportedIds,  setReportedIds] = useState(new Set());
  const [shareCopied,  setShareCopied] = useState(false);

  // Snapshot of the latest session for code (like the view-tracking insert in
  // loadVenue) that wants "whoever's logged in right now" without making
  // loadVenue itself re-run — and therefore re-fetch everything and log a
  // duplicate view — every time auth state changes.
  const sessionRef = useRef(null);
  useEffect(() => { sessionRef.current = session; }, [session]);
  useEffect(() => {
    setFollowedReviewers(new Set());
    if (!socialDevelopmentEnabled || !session?.user) return;
    let active=true;
    supabase.rpc('wadup_my_following').then(({data})=>{
      if (active) setFollowedReviewers(new Set(data || []));
    });
    return ()=>{active=false;};
  },[session?.user.id]);

  // ── Auth session — same pattern used on the map page ──
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session?.user) { setProfile(null); return; }
    let cancelled = false;
    supabase.from('profiles').select('id, username, city, account_type').eq('id', session.user.id).single()
      .then(({ data, error }) => { if (!cancelled && !error) setProfile(data); });
    return () => { cancelled = true; };
  }, [session]);

  const requireLogin = useCallback(() => setRightSidebarOpen(true), []);
  useEffect(()=>{if(router.isReady)setEditRequested(router.query.edit==='1');},[router.isReady,router.query.edit]);
  const startEditing=useCallback((section=null)=>{
    if(!venue)return;
    setProfileDraft({name:venue.name||'',description:venue.description||'',phone:venue.phone||'',website:venue.website||'',cover_photo_url:venue.cover_photo_url||'',address:venue.address||'',categories:venueCategories(venue),subcategories:Array.isArray(venue.subcategories)?venue.subcategories:(venue.subcategory?[venue.subcategory]:[]),custom_emoji:venue.custom_emoji||''});
    setEditSection(section);setClassificationStep(1);setEditingProfile(true);setEditError('');
  },[venue]);
  // The edit URL grants access to the pencil control; it never opens a full form automatically.
  useEffect(()=>{
    const token=session?.access_token;
    setAdminEditorOpen(false);
    setEditorAccess(null);
    if(!id||!token){setCanManage(false);setCanManageSchedule(false);setCanCorrectImportedEvent(false);return;}
    const controller=new AbortController();
    fetch('/api/admin/venue-permissions?venueId='+encodeURIComponent(id),{headers:{Authorization:'Bearer '+token},signal:controller.signal})
      .then(r=>r.ok?r.json():{}).catch(()=>({})).then(result=>{
        if(controller.signal.aborted)return;
        setCanManage(!!result.canManage);
        setCanManageSchedule(!!result.canManageSchedule);
        setCanCorrectImportedEvent(!!result.canCorrectImportedEvent);
        if(result.canEditVenue)setEditorAccess({id,token});
      });
    return ()=>controller.abort();
  },[id,session?.access_token]);
  const canEditVenue=businessDevelopmentEnabled && editorAccess?.id===id && editorAccess?.token===session?.access_token && !!session;
  const reloadActivities=useCallback(async()=>{
    if(!id)return;
    setScheduleLoading(true);
    try{const r=await fetch('/api/admin/venue-schedule?venueId='+encodeURIComponent(id));if(r.ok){const d=await r.json();setActivitySchedule(d.items||[]);}}catch(e){}finally{setScheduleLoading(false);}
  },[id]);
  useEffect(()=>{reloadActivities();},[reloadActivities]);
  const sendEdit=async(url,body)=>{
    const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},body:JSON.stringify(body)});
    const d=await r.json();
    if(!r.ok)throw Error(d.error||'Unable to save');
    return d;
  };
  const reloadManagedSchedule=useCallback(async()=>{
    if (!id || !canManageSchedule || !session?.access_token || profileTab!=='schedule') return;
    try {
      const response=await fetch('/api/admin/venue-schedule',{method:'POST',
        headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},
        body:JSON.stringify({venueId:id,action:'list'})});
      const result=await response.json();
      setManagedSchedule(response.ok ? {venueId:id,items:result.items} : null);
    } catch {setManagedSchedule(null);}
  },[id,canManageSchedule,session?.access_token,profileTab]);
  useEffect(()=>{setManagedSchedule(null);reloadManagedSchedule();},[reloadManagedSchedule]);
  const scheduleForEditing=canManageSchedule && managedSchedule?.venueId===id ? managedSchedule.items : activitySchedule;
  const saveInlineProfile=async()=>{
    setEditBusy(true);setEditError('');
    try{
      const fields=editSection==='identity'?['name']:editSection==='about'?['description','phone','website']:editSection==='address'?['address']:['categories','subcategories','custom_emoji'];
      const updates=Object.fromEntries(fields.map(field=>[field,profileDraft[field]]));
      const result=await sendEdit('/api/admin/venue-profile',{venueId:id,updates});
      setVenue(result.venue);setEditingProfile(false);setEditSection(null);setEditRequested(false);
    }catch(e){setEditError(e.message);}finally{setEditBusy(false);}
  };
  const saveActivity=async(action,item)=>{
    setEditBusy(true);setEditError('');
    try{
      const result=await sendEdit('/api/admin/venue-schedule',{venueId:id,action,item});
      if(action==='correct_import') {
        setEvents(rows=>rows.map(row=>row.id===item.id?result.item:row));
        refreshCalendar(n=>n+1);
      }
      setEditingActivity(null);await Promise.all([reloadActivities(),reloadManagedSchedule()]);
    }catch(e){setEditError(e.message);}finally{setEditBusy(false);}
  };


  // ── Fetch the venue + everything hanging off it ──
  const loadVenue = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setNotFound(false);

    const { data: venueData, error: venueErr } = await supabase
      .from('venues').select('*').eq('id', id).eq('is_hidden', false).single();

    if (venueErr || !venueData) {
      setNotFound(true);
      setLoading(false);
      return;
    }
    if (profileDevelopmentEnabled) {
      const {data:specialties} = await supabase.from('venue_food_specialties').select('food_specialties(id,label)').eq('venue_id',id);
      venueData.foodSpecialties = (specialties || []).map(row=>row.food_specialties).filter(Boolean);
    }
    if(profileDevelopmentEnabled&&experienceOptions(venueData).length){
      const {data:ratings}=await supabase.rpc('wadup_experience_rankings',{venue_ids:[id]});
      venueData.experienceRatings=ratings||[];
    }
    setVenue(venueData);
    setCurrentFlame(venueData.current_flame || 0);

    const todayIso = new Date().toISOString().slice(0, 10);
    const [{ data: reviewData }, { data: eventData }, { data: scheduleData }, { data: flameData }, {data:visitData}] = await Promise.all([
      // profiles!reviews_user_id_fkey disambiguates the embed — reviews also
      // reaches profiles indirectly via review_likes (many-to-many), so the
      // bare `profiles(...)` embed is ambiguous and PostgREST rejects it
      // outright (verified directly against the REST API: PGRST201).
      supabase.from('reviews').select('*, profiles!reviews_user_id_fkey(username, city, is_local)').eq('venue_id', id).order('created_at', { ascending: false }),
      // Filtering on start_time >= now would exclude any event currently in
      // progress (its start_time is necessarily in the past), which would
      // make the "🔴 Live Now" badge structurally unreachable. Filter on
      // end_time instead so ongoing events stay included until they're over.
      calendarEvents(supabase,true).select('*').eq('venue_id', id)
        .or(`end_time.gte.${new Date().toISOString()},and(end_time.is.null,start_time.gte.${todayIso})`)
        .order('start_time', { ascending: true }),
      supabase.from('venue_schedule').select('*').eq('venue_id', id).order('day_of_week', { ascending: true }),
      supabase.from('venue_flames').select('id').eq('venue_id', id).eq('vote_date', todayIso),
      profileDevelopmentEnabled ? supabase.from('rating_visits').select(ratingVisitFields+',profiles(username)')
        .eq('venue_id',id).eq('imported',false).order('created_at',{ascending:false}).limit(200) : {},
    ]);
    setReviews(profileDevelopmentEnabled ? formatRatingVisits(visitData,reviewData) : reviewData || []);
    setEvents(eventData || []);
    setSchedule(scheduleData || []);
    setFlameVoteCount((flameData || []).length);

    // Rankings within the same city — gated on having enough peers for the
    // number to mean anything, rather than trivially always being "#1".
    if (venueData.city) {
      const [{ data: byRating }, { data: byPopularity }, bestInCategory] = await Promise.all([
        supabase.from('venues').select('id').eq('city', venueData.city).eq('is_hidden', false).order('average_rating', { ascending: false }),
        supabase.from('venues').select('id').eq('city', venueData.city).eq('is_hidden', false).order('total_ratings', { ascending: false }),
        // Local Favorite: top 10 best-rated within this exact city + primary
        // category (a tighter, more meaningful peer group than city-wide
        // bestRated above). Uses the venue's first category for a multi-
        // category venue, same "primary category" convention used for pins.
        getBestRated(venueData.city, 10, venueCategories(venueData)[0]),
      ]);
      const enough = (list) => Array.isArray(list) && list.length >= 3;
      const rank = (list) => {
        const idx = list.findIndex(v => v.id === venueData.id);
        return idx >= 0 && idx < 10 ? idx + 1 : null;
      };
      setRankings({
        bestRated: enough(byRating) ? rank(byRating) : null,
        trending:  enough(byPopularity) ? rank(byPopularity) : null,
        localFavorite: bestInCategory.length >= 3 && bestInCategory.some(v => v.id === venueData.id),
      });
    }

    // Fire-and-forget page view — feeds the "Views last 24h" trending signal
    // in lib/rankings.js. Anonymous visitors are allowed to insert (RLS
    // policy venue_views_insert_public); user_id is best-effort.
    supabase.from('venue_views').insert({ venue_id: venueData.id, user_id: sessionRef.current?.user?.id || null });

    setLoading(false);
  }, [id]);

  useEffect(() => { loadVenue(); }, [loadVenue]);

  // ── My own like / saved state (RLS only lets us see our own rows anyway) ──
  // Keyed on the *set of review ids*, not the `reviews` array reference —
  // toggleLike's own optimistic update to a review's `likes` count creates a
  // new array each time, which would otherwise re-trigger this fetch and
  // clobber the optimistic myLikes update before the write even lands.
  const reviewIdsKey = useMemo(() => reviews.map(r => r.id).join(','), [reviews]);
  useEffect(() => {
    if (!session?.user || !reviewIdsKey) { setMyLikes(new Set()); return; }
    supabase
      .from('review_likes')
      .select('review_id')
      .eq('user_id', session.user.id)
      .in('review_id', reviewIdsKey.split(','))
      .then(({ data }) => setMyLikes(new Set((data || []).map(r => r.review_id))));
  }, [session, reviewIdsKey]);

  // Admin badge on a review — admin_roles' RLS only lets a user read their
  // OWN row, so there's no way to embed "is this reviewer an admin" in the
  // reviews query itself; is_super_admin_user is a SECURITY DEFINER RPC that
  // safely answers that for any user id without exposing the admin_roles
  // table. Only flags super_admins, not ambassadors — there's no equivalent
  // public-safe RPC for the broader admin_roles check.
  useEffect(() => {
    const userIds = [...new Set(reviews.map(r => r.user_id).filter(Boolean))];
    if (!userIds.length) { setReviewerAdminIds(new Set()); return; }
    let cancelled = false;
    Promise.all(userIds.map(id =>
      supabase.rpc('is_super_admin_user', { check_user_id: id }).then(({ data }) => (data ? id : null))
    )).then(results => {
      if (!cancelled) setReviewerAdminIds(new Set(results.filter(Boolean)));
    });
    return () => { cancelled = true; };
  }, [reviews]);

  useEffect(() => {
    if (!session?.user || !venue?.id) { setSaved(false); return; }
    supabase
      .from('saved_venues')
      .select('venue_id')
      .eq('user_id', session.user.id)
      .eq('venue_id', venue.id)
      .maybeSingle()
      .then(({ data }) => setSaved(!!data));
  }, [session, venue?.id]);


  const applyLikeDelta = (reviewId, delta, liked) => {
    setMyLikes(prev => {
      const next = new Set(prev);
      liked ? next.add(reviewId) : next.delete(reviewId);
      return next;
    });
    setReviews(prev => prev.map(r => r.id === reviewId ? { ...r, likes: Math.max((r.likes || 0) + delta, 0) } : r));
  };

  const toggleLike = async (reviewId) => {
    if (!session) { requireLogin(); return; }
    const alreadyLiked = myLikes.has(reviewId);
    const delta = alreadyLiked ? -1 : 1;

    applyLikeDelta(reviewId, delta, !alreadyLiked);

    const { error } = alreadyLiked
      ? await supabase.from('review_likes').delete().eq('user_id', session.user.id).eq('review_id', reviewId)
      : await supabase.from('review_likes').insert({ user_id: session.user.id, review_id: reviewId });

    // Roll back the optimistic update if the write didn't actually land —
    // otherwise the displayed count silently drifts from the real value.
    if (error) applyLikeDelta(reviewId, -delta, alreadyLiked);
  };

  const submitReport = async (reviewId) => {
    if (!session) { requireLogin(); return; }
    if (reportedIds.has(reviewId)) return;
    setReportedIds(prev => new Set(prev).add(reviewId));
    await supabase.from('review_reports').insert({
      review_id: reviewId,
      reporter_id: session.user.id,
      reason: REPORT_REASON,
    });
  };

  const toggleSave = async () => {
    if (!session) { requireLogin(); return; }
    if (saved) {
      setSaved(false);
      await supabase.from('saved_venues').delete().eq('user_id', session.user.id).eq('venue_id', venue.id);
    } else {
      setSaved(true);
      await supabase.from('saved_venues').insert({ user_id: session.user.id, venue_id: venue.id });
    }
  };

  const voteFlame = async (level) => {
    if (flameVoting) return;
    setFlameVoting(true);
    try {
      const res = await fetch('/api/venues/flame', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(session ? { Authorization: `Bearer ${session.access_token}` } : {}),
        },
        body: JSON.stringify({ venue_id: venue.id, flame_level: level }),
      });
      const data = await res.json();
      if (res.ok) {
        setCurrentFlame(data.current_flame);
        const counts = data.vote_counts || {};
        setFlameVoteCount((counts[1] || 0) + (counts[2] || 0) + (counts[3] || 0));
      }
    } catch (e) { /* vote failed — non-critical, leave state as-is */ }
    setFlameVoting(false);
  };

  // history.back() (rather than a plain Link to "/") is what lets the
  // browser use its back-forward cache when available, instantly restoring
  // the map exactly as the user left it — pages/index.js's sessionStorage
  // save/restore (see its beforeunload handler) is what covers the rest of
  // the cases (no bfcache available, or this tab has no real "back" target
  // at all — e.g. a shared link straight to this page, where history.back()
  // would otherwise leave the button doing nothing).
  const goBack = () => {
    // Returning from the map should restore the existing map page rather than
    // creating a fresh visit (which can show the mobile welcome screen).
    let cameFromMap = false;
    try { cameFromMap = !!window.sessionStorage.getItem('wadup_map_state'); } catch (_) {}
    if (cameFromMap && window.history.length > 1) {
      router.back();
    } else {
      // Direct/shared profile link: there is no map page in this tab's history.
      router.push('/');
    }
  };

  const share = async () => {
    const url = typeof window !== 'undefined' ? window.location.href : '';
    if (navigator.share) {
      try { await navigator.share({ title: venue?.name, url }); } catch (e) { /* user cancelled */ }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 2000);
    } catch (e) { /* clipboard unavailable */ }
  };

  const sortedReviews = [...reviews].sort((a, b) => {
    const priority = Number(followedReviewers.has(b.user_id))-Number(followedReviewers.has(a.user_id));
    if (priority) return priority;
    if (sortMode === 'helpful') return (b.likes || 0) - (a.likes || 0);
    if (sortMode === 'highest') return (b.overall_rating || 0) - (a.overall_rating || 0);
    if (sortMode === 'lowest')  return (a.overall_rating || 0) - (b.overall_rating || 0);
    return new Date(b.created_at) - new Date(a.created_at);
  });

  if (loading) {
    return (
      <div className="venue-page-status">
        <div className="cover-spin" />
      </div>
    );
  }

  if (notFound || !venue) {
    return (
      <div className="venue-page-status">
        <p>Venue not found.</p>
        <Link href="/venue" className="venue-back-link">← Browse venues</Link>
      </div>
    );
  }

  const social = businessDetails?.instagram!==undefined ? businessDetails : venue.social_links || {};
  const businessCover=businessMediaUrl(businessDetails?.cover);
  const businessLogo=businessMediaUrl(businessDetails?.logo);
  const businessMenu=businessMediaUrl(businessDetails?.menu) || businessDetails?.menu_url;
  const locationLabel=venueAddressLabel(venue.address,venue.city,venue.state);
  const checkInAvailable=socialDevelopmentEnabled&&venueCategories(venue).some(category=>['restaurant','bars','nightlife','events','sports'].includes(category));
  const website=businessDetails?.website ?? venue.website;
  const phone=businessDetails?.phone ?? venue.phone;
  const description=businessDetails?.description ?? venue.description;
  const researchedHours=businessDetails ? null : researchedVenueHours(venue.hours,agendaClock.date);
  const weeklyHours=businessDetails?.hours ?? researchedHours?.weekly;
  const holidayHours=businessDetails?.holidays ?? researchedHours?.holidays;
  const selectedHoliday=calendarDay && holidayHours?.find(holiday=>holiday.date===monthKey+'-'+String(calendarDay).padStart(2,'0'));

  return (
    <>
      <Head>
        <title>{venue.name} — WadUp</title>
        <meta name="description" content={venue.description || `${venue.name} on WadUp`} />
      </Head>

      <style jsx global>{`
      .wu-inline-name{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:8px 0}.wu-inline-name input{font:inherit;font-size:24px;font-weight:800;min-width:180px;flex:1}
      .wu-inline-name input,.wu-edit-inline input:not([type=checkbox]),.wu-edit-inline textarea{background:#fff;color:#101820;border:2px solid #00bcd5;border-radius:8px;padding:9px;width:100%}
      .wu-inline-name button,.wu-inline-actions button{background:#00bed9;border:0;border-radius:8px;padding:9px 15px;font-weight:800;cursor:pointer}
      .wu-edit-inline{display:grid;gap:10px;margin:12px 0;padding:8px 0}.wu-edit-inline label{display:grid;gap:5px}.wu-edit-inline textarea{min-height:80px}
      .wu-option-grid{display:flex;flex-wrap:wrap;gap:7px}.wu-option-grid label{display:flex;align-items:center;gap:5px;background:#eef9fb;border:1px solid #c4e8ec;padding:8px;border-radius:9px;cursor:pointer}.wu-option-grid input{accent-color:#00acc8}
      .wu-inline-actions{display:flex;gap:8px}
      .inline-editor-toolbar{display:flex;gap:10px;align-items:center;flex-wrap:wrap;background:#083342;color:#e9ffff;border:1px solid #00b6d0;border-radius:10px;padding:12px;margin:14px 0}
      .inline-editor-toolbar span{font-size:12px;opacity:.8;flex:1}
      .inline-editor-toolbar button{background:#1b5260;color:white;border:1px solid #46a3b7;border-radius:7px;padding:8px}
      .inline-category-fieldset{border:1px solid #3e6678;border-radius:9px;padding:12px;display:flex;gap:12px;flex-wrap:wrap}
      .inline-category-fieldset label{display:flex!important;gap:6px;align-items:center}
      .inline-edit-trigger{background:#073c4d;color:#00d5ed;border:1px solid #00b7d1;border-radius:10px;padding:10px 14px;margin:10px 0;font-weight:700;cursor:pointer}
      .inline-edit-form{display:grid;gap:14px;background:#071724;color:#f0faff;border:1px solid #13708a;border-radius:16px;padding:18px;margin:16px 0}
      .inline-edit-form h3{margin:0}.inline-edit-form label{display:grid;gap:6px;font-size:13px;font-weight:700}
      .inline-edit-form input:not([type=checkbox]),.inline-edit-form select,.inline-edit-form textarea{width:100%;min-width:0;background:#142536;color:white;border:1px solid #427083;border-radius:8px;padding:12px;font:inherit}
      .inline-edit-form textarea{min-height:90px}
      .inline-edit-actions{display:flex;gap:10px;flex-wrap:wrap}.inline-edit-actions button{background:#00bfdc;color:#06121b;border:0;border-radius:9px;padding:12px 18px;font-weight:800}
      .inline-edit-actions button+button{background:#263a48;color:white}
      .inline-days{display:flex;gap:10px;flex-wrap:wrap}.inline-days label,.inline-check{display:flex!important;align-items:center;gap:5px}
      .inline-time-row{display:grid;grid-template-columns:1fr 1fr;gap:12px}
      .wu-profile-tabs{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:18px 0}
      .wu-profile-tabs button{border:1px solid #0a7084;background:white;color:#073242;padding:14px 8px;border-radius:12px;font-weight:800;cursor:pointer}
      .wu-profile-tabs button[aria-selected=true]{background:#00c8e5;color:#04151d}
      .wu-profile-admin-edit{min-height:44px;padding:8px 14px;margin:4px 0 12px;border:1px solid #0a7084;border-radius:9px;background:#e0faff;color:#073242;font-weight:800;cursor:pointer}
      .wu-calendar-nav{display:flex;justify-content:space-between;align-items:center;gap:10px;margin:12px 0}
      .wu-calendar-nav button{border:1px solid #a6c9d0;background:white;border-radius:8px;padding:9px 13px;cursor:pointer}
      .wu-calendar-grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:5px}
      .wu-calendar-weekday{text-align:center;color:#65717b;font-size:12px;font-weight:700}
      .wu-calendar-day{min-height:58px;border:1px solid #e2e6e9;border-radius:9px;background:white;text-align:left;padding:7px 4px;cursor:pointer;min-width:0}
      .wu-calendar-day[aria-pressed=true]{background:#e0faff;border-color:#00b8d2}
      .wu-calendar-day{vertical-align:top;align-content:start}
      .wu-calendar-icons{display:flex;flex-wrap:wrap;align-items:center;column-gap:2px;row-gap:4px;margin-top:5px;font-size:12px;line-height:1}
      .wu-calendar-overflow{font-size:9px;font-weight:700;color:#334956}
      .wu-calendar-hot-clock{display:inline-grid;place-items:center;line-height:1}
      .wu-calendar-hot-clock>span{grid-area:1/1}
      .wu-calendar-hot-clock>span:first-child{font-size:1.6em;animation:wadup-deal-pulse 2.8s ease-in-out infinite}
      .wu-calendar-hot-clock>span:last-child{z-index:1}
      @media(prefers-reduced-motion:reduce){.wu-calendar-hot-clock>span:first-child{animation:none}}
      @media(max-width:420px){.wu-calendar-grid{gap:3px}.wu-calendar-day{padding:5px 2px}.wu-calendar-icons{font-size:11px;column-gap:1px}}
      .wu-calendar-entry-title{display:flex;align-items:baseline;gap:8px}
      .wu-calendar-entry{padding:12px;border-bottom:1px solid #e5e5e5}
      .wu-calendar-entry strong{display:block}.wu-calendar-entry small{color:#64727d}
      .wu-venue-check-in{min-height:44px;padding:0 10px;border:1px solid #a6c9d0;border-radius:8px;text-decoration:none}
      .wu-venue-check-in-friends{font-size:.8rem;color:#526673}
      .wu-venue-check-in-panel{flex-basis:100%;min-width:0;border:1px solid #c1dbe0;border-radius:10px;padding:12px 14px;background:#f6fbfc}
      .wu-venue-check-in-panel h3{margin:0 0 8px}
      .wu-agenda-day{margin:20px 0 0}
      .wu-agenda-date{padding:9px 12px;margin:0 0 12px;background:#e0faff;color:#073242;border-radius:8px;font-size:1rem;font-weight:800}
      .wu-agenda-entry{padding:3px 0 12px}
      .wu-agenda-entry+.wu-agenda-entry{padding-top:12px;border-top:1px solid #e2e6e9}
      .wu-agenda-entry .venue-event-info{min-width:0;overflow-wrap:anywhere}
      .wu-agenda-entry .live-now-badge{display:inline-block;margin-left:8px}
      .wu-agenda-more{margin-top:12px}
      .wu-agenda-management{margin:16px 0}
      .wu-agenda-management summary{cursor:pointer;font-weight:700}
      .venue-activity-schedule{margin:16px 0}.venue-activity-schedule h3{font-size:19px;margin:0 0 12px}
      .venue-activity-item{display:flex;align-items:flex-start;gap:12px;padding:15px 0;border-bottom:1px solid #ddd}
      .venue-activity-symbol{font-size:25px}.venue-activity-info{flex:1;min-width:0}.venue-activity-info div{color:#68717a;font-size:14px;margin-top:5px}.venue-activity-info p{margin:7px 0 0;font-size:14px}
      .venue-activity-edit{display:flex;gap:6px;flex-wrap:wrap}.venue-activity-edit button{border:1px solid #007f9a;color:#007f9a;background:white;border-radius:8px;padding:7px}
      @media(max-width:600px){.inline-edit-form{padding:14px}.venue-activity-item{flex-wrap:wrap}.venue-activity-edit{width:100%;padding-left:40px}}
      `}</style>
      {canEditVenue&&adminEditorOpen&&<AdminEditPanel key={id} venue={venue} onClose={()=>setAdminEditorOpen(false)}
        onSave={async updates=>{
          await sendEdit('/api/admin/update-venue',{venueId:id,updates,profileEditor:true});
          setAdminEditorOpen(false);
          await loadVenue();
        }}
        onScheduleRequest={async request=>{
          const response=await sendEdit('/api/admin/venue-schedule',{...request,profileEditor:true});
          if(request.action!=='list')await Promise.all([reloadActivities(),reloadManagedSchedule()]);
          return response;
        }}
        listingEditor={businessListingEnabled?<AdminProfileListing venue={venue} session={session} onChange={()=>refreshListing(n=>n+1)}/>:null}/>}
      <div className="venue-page">
        <div className="venue-header">
          <div className={`venue-cover ${coverEditorOpen?'wu-cover-direct-edit':''} ${coverEditorOpen&&coverPreviewMode==='mobile'?'wu-editing-map-photo':''}`} onPointerDown={startCoverDrag} onPointerMove={moveCoverDrag} onPointerUp={endCoverDrag} onPointerCancel={endCoverDrag}>
            {(businessCover||venue.cover_photo_url||venue.cover_photo_mobile_url||coverSource) ? <>
              <img className="wu-cover-hero-image wu-cover-desktop" src={coverEditorOpen&&coverPreviewMode==='desktop'&&coverSource?coverSource:(businessCover||venue.cover_photo_url||venue.cover_photo_mobile_url)} alt="" style={coverImageStyle('desktop')}/>
              <img className="wu-cover-hero-image wu-cover-mobile" src={coverEditorOpen&&coverPreviewMode==='mobile'&&coverSource?coverSource:(businessCover||venue.cover_photo_mobile_url||venue.cover_photo_url)} alt="" style={coverImageStyle('mobile')}/>
              <div className="wu-cover-photo-shade"/>
            </> : <div className="venue-cover-gradient" />}
            {canManage&&editingProfile&&<button type="button" className="wu-cover-edit-trigger" onClick={openCoverEditor} title="Upload or reposition cover photo" aria-label="Edit cover photo">📷 Edit cover photo</button>}
            <button
              type="button"
              className="venue-back-btn"
              aria-label="Back to map"
              style={{ cursor: 'pointer' }}
              onClick={goBack}
            >
              ←
            </button>
            {canManage && !canEditVenue && <button
              type="button"
              className="right-sidebar-toggle venue-account-btn"
              onClick={() => { if (editingProfile) { setEditingProfile(false); setEditSection(null); } else startEditing(null); }}
              aria-label={editingProfile ? 'Finish editing' : 'Edit venue'}
              title={editingProfile ? 'Finish editing' : 'Edit venue'}
            >{editingProfile ? '✓' : '✏️'}</button>}
          </div>

          {coverEditorOpen&&<div className="wu-cover-inline-controls" onPointerDown={e=>e.stopPropagation()}>
            <div className="wu-cover-inline-top"><strong>📷 Edit cover on profile</strong><button type="button" onClick={()=>setCoverEditorOpen(false)} aria-label="Close cover editor">✕</button></div>
            <p>Drag the actual picture to position it. Zoom out or in, then save.</p>
            <div className="wu-cover-inline-actions">
              <label className="wu-cover-choose">📷 {coverSource?'Change':'Upload'} {coverPreviewMode==='mobile'?'map & phone':'desktop cover'} photo<input type="file" accept="image/jpeg,image/png,image/webp" onChange={chooseCover} style={{display:'none'}}/></label>
            </div>
            <label>Zoom <span>{Math.round(coverZoom*100)}%</span><input type="range" min="0.5" max="3" step="0.05" value={coverZoom} onChange={e=>setCoverZoom(Number(e.target.value))}/></label>
            <label>Left / right<input type="range" min="0" max="100" value={coverX} onChange={e=>setCoverX(Number(e.target.value))}/></label>
            <label>Up / down<input type="range" min="0" max="100" value={coverY} onChange={e=>setCoverY(Number(e.target.value))}/></label>
            {editError&&<p role="alert" className="wu-cover-error">{editError}</p>}
            <div className="wu-cover-modal-actions"><button type="button" onClick={()=>setCoverEditorOpen(false)}>Cancel</button><button type="button" disabled={coverUploading||(!coverSources.desktop&&!coverSources.mobile&&!venue.cover_photo_url&&!venue.cover_photo_mobile_url)} onClick={saveCover}>{coverUploading?'Saving…':'Save photo'}</button></div>
          </div>}
          <div className="venue-header-content">
            {canEditVenue&&<button type="button" className="wu-profile-admin-edit" onClick={()=>setAdminEditorOpen(true)}>Edit Venue</button>}
            {canManage&&editingProfile&&editSection==='identity'?<div className="wu-inline-name"><input aria-label="Venue name" autoFocus value={profileDraft.name||''} onChange={e=>setProfileDraft(d=>({...d,name:e.target.value}))}/><button disabled={editBusy} onClick={saveInlineProfile}>Save</button><button onClick={()=>setEditSection(null)}>Cancel</button>{editError&&<span role="alert">{editError}</span>}</div>:<h1 className="venue-name" onClick={()=>{if(canManage&&editingProfile)setEditSection('identity');}} style={canManage&&editingProfile?{cursor:'text',outline:'1px dashed #24cbe2',borderRadius:6,padding:5}:undefined}>{venue.name}{canManage&&editingProfile?' ✎':''}</h1>}
            
            {venue.is_verified && <div className="venue-verified">✓ Verified Business</div>}
            {venue.is_private && <div className="venue-private-badge">🔒 Private Venue</div>}
            {rankings.localFavorite && <div className="venue-local-favorite-badge">🏆 Local Favorite</div>}

            <div className="venue-rating-line">
              {venue.weighted_rating_count > 0 ? (
                <>
                  <span className="venue-rating-big">
                    {(venue.weighted_rating || 0).toFixed(1)}<span className="venue-rating-big-suffix">/10</span>
                  </span>
                  <span className="venue-rating-count-label">
                    {venue.weighted_rating_count} rating{venue.weighted_rating_count === 1 ? '' : 's'}
                  </span>
                </>
              ) : null}
            </div>
            {profileDevelopmentEnabled && venue.restaurant_rater_count>0 && venue.bar_rater_count>0 && (
              <div className="venue-subcat-ratings-row">
                <span className="venue-subcat-rating-chip">Bar overall {Number(venue.bar_weighted_rating).toFixed(1)}/10
                  {' · '}{venue.bar_rater_count} {venue.bar_rater_count===1?'rater':'raters'}
                </span>
              </div>
            )}
            {venue.subcategory_weighted_ratings && Object.keys(venue.subcategory_weighted_ratings).length > 0 && (
              <div className="venue-subcat-ratings-row">
                {Object.entries(venue.subcategory_weighted_ratings).map(([subcat, rating]) => (
                  <span key={subcat} className="venue-subcat-rating-chip">
                    {subcat}: {Number(rating).toFixed(1)}
                  </span>
                ))}
              </div>
            )}

            {(rankings.trending || rankings.bestRated) && (
              <div className="venue-rankings">
                {rankings.trending && <span>🔥 #{rankings.trending} Trending</span>}
                {rankings.trending && rankings.bestRated && <span className="venue-rankings-sep">·</span>}
                {rankings.bestRated && <span>🏆 #{rankings.bestRated} Best Rated</span>}
              </div>
            )}

            <div className="venue-location" onClick={()=>{if(canManage&&editingProfile)setEditSection('address');}} style={canManage&&editingProfile?{cursor:'pointer',outline:'1px dashed #24cbe2',borderRadius:6,padding:5}:undefined}>
              📍 {editSection==='address'&&canManage&&editingProfile?
                <span onClick={e=>e.stopPropagation()} style={{display:'inline-flex',flexWrap:'wrap',gap:8,alignItems:'center'}}>
                  <input aria-label="Street address" autoFocus value={profileDraft.address||''} onChange={e=>setProfileDraft(d=>({...d,address:e.target.value}))} style={{padding:'8px 10px',borderRadius:8,border:'1px solid #00c4df',minWidth:240}}/>
                  <button type="button" disabled={editBusy||!profileDraft.address?.trim()} onClick={saveInlineProfile}>Save address</button>
                  <button type="button" onClick={()=>setEditSection(null)}>Cancel</button>
                  <button type="button" onClick={()=>router.push(`/?placePin=${encodeURIComponent(id)}`)}>📍 Place pin on map</button>
                  {editError&&<span role="alert">{editError}</span>}
                </span>:
                <>{canManage&&editingProfile ? <span>{locationLabel} ✎</span> : <a className="wu-directions-link" href={`${/iPhone|iPad|iPod/i.test(typeof navigator!=='undefined'?navigator.userAgent:'')?'https://maps.apple.com/?daddr=':'https://www.google.com/maps/dir/?api=1&destination='}${encodeURIComponent(Number.isFinite(Number(venue.lat)) && Number.isFinite(Number(venue.lng)) ? `${venue.lat},${venue.lng}` : locationLabel)}`} target="_blank" rel="noopener noreferrer" title="Get directions">{locationLabel} ↗</a>}</>}
            </div>
            <div className="venue-category-line" onClick={()=>{if(canManage&&editingProfile)setEditSection('categories');}} style={canManage&&editingProfile?{cursor:'pointer',outline:'1px dashed #24cbe2',borderRadius:6,padding:5}:undefined}>
              <div style={{display:'flex',flexDirection:'column',gap:6,width:'100%'}}>
                {venueCategories(venue).map((c,i) => (
                  <div key={c} style={{display:'flex',alignItems:'center',flexWrap:'wrap',gap:8}}>
                    <span className="venue-category-badge">{profileCategoryEmoji(venue,c)} {c==='restaurant'?'Restaurants':(CATEGORY_LABELS[c]||c).replace(/^[^a-zA-Z]+/,'')}</span>
                    <span className="venue-subcategory-text">{categorySubs(venue,c).join(' · ') || (i===0?'':'')}</span>
                  </div>
                ))}
              </div>
            </div>


          </div>
        </div>

        <div className="venue-body">

          {venue.google_photo_refs?.length > 0 && (
            <div className="google-photos-gallery">
              {venue.google_photo_refs.slice(0, 3).map((ref, i) => (
                <img key={i} src={`/api/places/photo?ref=${encodeURIComponent(ref)}&maxWidth=400`} alt={venue.name} />
              ))}
            </div>
          )}

          <section className="venue-section">
            <h2 onClick={()=>{if(canManage&&editingProfile)setEditSection('about');}} style={canManage&&editingProfile?{cursor:'pointer',outline:'1px dashed #24cbe2',borderRadius:6,padding:5}:undefined}>About {canManage&&editingProfile?'✎':''}</h2>
            {canManage&&editingProfile&&editSection==='about'&&<div className="wu-edit-inline">
              <label>Description<textarea value={profileDraft.description||''} onChange={e=>setProfileDraft(d=>({...d,description:e.target.value}))}/></label>
              <label>Phone<input value={profileDraft.phone||''} onChange={e=>setProfileDraft(d=>({...d,phone:e.target.value}))}/></label>
              <label>Website<input value={profileDraft.website||''} onChange={e=>setProfileDraft(d=>({...d,website:e.target.value}))}/></label>
              <div className="wu-inline-actions"><button disabled={editBusy} onClick={saveInlineProfile}>Save</button><button onClick={()=>setEditSection(null)}>Cancel</button></div>{editError&&<p role="alert">{editError}</p>}
            </div>}
            {canManage&&editingProfile&&editSection==='categories'&&<div className="wu-edit-inline">
              <h3 style={{margin:'0 0 12px'}}>Help people find your place</h3>
              <p style={{margin:'0 0 16px',color:'#536575'}}>Step {classificationStep} of 3</p>
              {classificationStep===1&&<>
                <strong>1. What is this business primarily?</strong>
                <div style={{display:'grid',gap:8,marginTop:12}}>
                  {[['restaurant','🍔 Restaurants'],['nightlife','🍸 Bars & Nightlife'],['activities','🎳 Activities']].map(([key,label])=><label key={key} style={{display:'flex',alignItems:'center',gap:12,padding:'14px 16px',border:'1px solid #b9e7ef',borderRadius:12,cursor:'pointer',background:profileDraft.categories?.[0]===key?'#e5faff':'#fff'}}><input type="radio" name="primaryVenueCategory" checked={profileDraft.categories?.[0]===key} onChange={()=>setProfileDraft(d=>({...d,categories:[key],subcategories:(d.subcategories||[]).filter(sub=>CATEGORY_CHIPS.some(ch=>ch.id===(key==='nightlife'?'bars':key)&&ch.subcategories.some(x=>x.id===sub))).filter((sub,i,all)=>key!=='nightlife'||i===0)}))}/><span>{label}</span></label>)}
                </div>
              </>}
              {classificationStep===2&&<>
                <strong>2. What kind of {profileDraft.categories?.[0]==='restaurant'?'restaurant':profileDraft.categories?.[0]==='nightlife'?'bar':'activity'} is it?</strong>
                <p style={{color:'#536575'}}>{profileDraft.categories?.[0]==='nightlife'?'Choose one bar type.':'Select all that apply.'}</p>
                <div style={{display:'flex',flexWrap:'wrap',gap:8,marginTop:12}}>
                  {CATEGORY_CHIPS.filter(ch=>ch.id===(profileDraft.categories?.[0]==='nightlife'?'bars':profileDraft.categories?.[0])).flatMap(ch=>ch.subcategories).map(sub=><label key={sub.id} style={{display:'flex',alignItems:'center',gap:7,padding:'10px 12px',border:'1px solid #b9e7ef',borderRadius:10,cursor:'pointer',background:(profileDraft.subcategories||[]).includes(sub.id)?'#e5faff':'#fff'}}><input type={profileDraft.categories?.[0]==='nightlife'?'radio':'checkbox'} name={profileDraft.categories?.[0]==='nightlife'?'primaryBarType':undefined} checked={(profileDraft.subcategories||[]).includes(sub.id)} onChange={e=>setProfileDraft(d=>({...d,subcategories:d.categories?.[0]==='nightlife'?[sub.id]:e.target.checked?[...(d.subcategories||[]),sub.id]:(d.subcategories||[]).filter(x=>x!==sub.id)}))}/>{sub.label}</label>)}
                </div>
              </>}
              {classificationStep===2&&<div style={{marginTop:18,padding:14,background:'#eefaff',borderRadius:10}}>
                <strong>Which emoji represents this place?</strong>
                <p style={{color:'#536575',margin:'8px 0'}}>Choose one map icon. This does not change the restaurant or bar types you selected.</p>
                <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
                  {(MAP_EMOJI_OPTIONS[profileDraft.categories?.[0]]||[]).map(emoji=><button type="button" key={emoji} aria-label={mapEmojiLabel(emoji)} aria-pressed={profileDraft.custom_emoji===emoji} style={{padding:'9px 12px',minWidth:52,borderRadius:10,border:'1px solid #9adce9',background:profileDraft.custom_emoji===emoji?'#a8f2ff':'#fff',cursor:'pointer',fontSize:22}} onClick={()=>setProfileDraft(d=>({...d,custom_emoji:emoji}))}>{emoji==='winged-burger'?<img src="/icons/winged-burger.svg" alt="Burger with wings" style={{width:36,height:30,objectFit:'contain'}}/>:emoji}</button>)}
                </div>
              </div>}
              {classificationStep===3&&<>
                <strong>3. Does it also fit other categories?</strong>
                <p style={{color:'#536575'}}>Optional. Choose either or both additional categories. Your primary category stays the same.</p>
                <div style={{display:'grid',gap:8,marginTop:12}}>
                  {([['restaurant','🍔 Restaurants'],['nightlife','🍸 Bars & Nightlife'],['activities','🎳 Activities']].filter(([key])=>key!==profileDraft.categories?.[0])).map(([key,label])=><div key={key}>
                    <label style={{display:'flex',alignItems:'center',gap:12,padding:'12px 16px',border:'1px solid #b9e7ef',borderRadius:10,cursor:'pointer',background:(profileDraft.categories||[]).includes(key)?'#e5faff':'#fff'}}>
                      <input type="checkbox" checked={(profileDraft.categories||[]).includes(key)} onChange={e=>setProfileDraft(d=>{const categories=e.target.checked?[...d.categories,key]:d.categories.filter(c=>c!==key);const subcategories=(d.subcategories||[]).filter(sub=>CATEGORY_CHIPS.some(ch=>categories.includes(ch.id==='bars'?'nightlife':ch.id)&&ch.subcategories.some(x=>x.id===sub)));return {...d,categories,subcategories};})}/>{label}
                    </label>
                    {(profileDraft.categories||[]).includes(key)&&<div style={{display:'flex',flexWrap:'wrap',gap:8,padding:'12px 0 14px 12px'}}>
                      {CATEGORY_CHIPS.filter(ch=>ch.id===(key==='nightlife'?'bars':key)).flatMap(ch=>ch.subcategories).map(sub=><label key={sub.id} style={{display:'flex',alignItems:'center',gap:7,padding:'9px 12px',border:'1px solid #b9e7ef',borderRadius:10,background:(profileDraft.subcategories||[]).includes(sub.id)?'#e5faff':'#fff'}}>
                        <input type={key==='nightlife'?'radio':'checkbox'} name={key==='nightlife'?'additionalBarType':undefined} checked={(profileDraft.subcategories||[]).includes(sub.id)} onChange={e=>setProfileDraft(d=>({...d,subcategories:key==='nightlife'?[...(d.subcategories||[]).filter(x=>!CATEGORY_CHIPS.find(ch=>ch.id==='bars').subcategories.some(b=>b.id===x)),sub.id]:e.target.checked?[...(d.subcategories||[]),sub.id]:(d.subcategories||[]).filter(x=>x!==sub.id)}))}/>{sub.label}
                      </label>)}
                    </div>}
                  </div>)}
                </div>
                <div style={{margin:'18px 0',padding:14,background:'#eefaff',border:'1px solid #a9e9f1',borderRadius:12}}>
                  <strong>PROFILE CLASSIFICATION PREVIEW</strong>
                  {(profileDraft.categories||[]).map((cat,i)=><div key={cat} style={{marginTop:10}}><strong>{CATEGORY_LABELS[cat]||cat}{i===0?' · Primary':' · Additional'}</strong><div>{(profileDraft.subcategories||[]).filter(sub=>CATEGORY_CHIPS.some(ch=>ch.id===(cat==='nightlife'?'bars':cat)&&ch.subcategories.some(x=>x.id===sub))).join(' · ')||'No type selected'}</div></div>)}
                </div>
              </>}
              <div className="wu-inline-actions" style={{marginTop:20}}>
                {classificationStep>1&&<button type="button" onClick={()=>setClassificationStep(n=>n-1)}>Back</button>}
                {classificationStep<3?<button type="button" disabled={!(profileDraft.categories||[]).length||(classificationStep===2&&profileDraft.categories[0]==='nightlife'&&!(profileDraft.subcategories||[]).some(s=>CATEGORY_CHIPS.find(ch=>ch.id==='bars').subcategories.some(b=>b.id===s)))} onClick={()=>setClassificationStep(n=>n+1)}>Next</button>:<button disabled={editBusy||!(profileDraft.categories||[]).length||((profileDraft.categories||[]).includes('nightlife')&&!(profileDraft.subcategories||[]).some(s=>CATEGORY_CHIPS.find(ch=>ch.id==='bars').subcategories.some(b=>b.id===s)))} onClick={saveInlineProfile}>Save classification</button>}
                <button type="button" onClick={()=>setEditSection(null)}>Cancel</button>
              </div>
              {editError&&<p role="alert">{editError}</p>}
            </div>}
            {businessLogo && <img src={businessLogo} width="64" height="64" alt={venue.name+' logo'}/>}
            {description && <p className="venue-description">{description}</p>}
            {businessDetails?.closure && <p>
              Temporary closure from {businessDetails.closure.start} through {businessDetails.closure.end}.
              {businessDetails.closure.note && ` ${businessDetails.closure.note}`}
            </p>}
            {holidayHours?.length>0 && <ul aria-label="Holiday hours">
              {holidayHours.map(holiday=><li key={holiday.date}>{holiday.date} · {holiday.hours}</li>)}
            </ul>}

            {weeklyHours?.some(Boolean) ? (
              <div className="venue-hours">{DAY_NAMES.map((name,index)=><div className="venue-hours-row" key={name}>
                <span>{name}</span><span>{weeklyHours[index] || 'Hours unavailable'}</span>
              </div>)}</div>
            ) : schedule.length > 0 && (
              <div className="venue-hours">
                {DAY_NAMES.map((name, i) => {
                  const hours = publicWeekdayHours(schedule, i);
                  return (
                    <div key={i} className="venue-hours-row">
                      <span>{name}</span>
                      <span>{hours}</span>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="venue-contact-row">
              {phone && <a href={`tel:${phone}`}>📞 {phone}</a>}
              {website ? (
                <a href={ensureUrl(website)} target="_blank" rel="noreferrer">🌐 Visit website</a>
              ) : (
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([venue.name,locationLabel].filter(Boolean).join(', '))}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  📍 Find business details on Google Maps
                </a>
              )}
              <button type="button" className="wu-about-share" onClick={share}>{shareCopied?'✓ Link copied':'🔗 Share'}</button>
              {checkInAvailable&&(session
                ? <VenuePresence key={session.user.id+venue.id} venueId={venue.id} session={session}
                    performance={typeof router.query.performance==='string'?router.query.performance:undefined}/>
                : <button type="button" className="wu-about-share wu-venue-check-in" onClick={requireLogin}>Check In</button>)}
            </div>

            {(social.instagram || social.facebook || social.twitter) && (
              <div className="venue-social-row">
                {social.instagram && <a href={ensureUrl(social.instagram)} target="_blank" rel="noreferrer">Instagram</a>}
                {social.facebook && <a href={ensureUrl(social.facebook)} target="_blank" rel="noreferrer">Facebook</a>}
                {social.twitter && <a href={ensureUrl(social.twitter)} target="_blank" rel="noreferrer">Twitter</a>}
              </div>
            )}
            {(businessMenu || businessDetails?.reservation_url || businessDetails?.order_url) && <div className="venue-social-row">
              {businessMenu && <a href={businessMenu} target="_blank" rel="noreferrer">Menu</a>}
              {businessDetails.reservation_url && <a href={businessDetails.reservation_url} target="_blank" rel="noreferrer">Reservations</a>}
              {businessDetails.order_url && <a href={businessDetails.order_url} target="_blank" rel="noreferrer">Order online</a>}
            </div>}
            {businessDetails?.amenities?.length>0 && <ul className="review-tags" aria-label="Business amenities">
              {businessDetails.amenities.map(amenity=><li className="review-tag" key={amenity}>{businessAmenities[amenity]}</li>)}
            </ul>}
            {businessDetails?.gallery?.length>0 && <div className="review-photos" aria-label="Official business gallery">
              {businessDetails.gallery.map(path=><img key={path} src={businessMediaUrl(path)} loading="lazy" alt={venue.name+' official photo'}/>)}
            </div>}
          </section>

          <PublicHotDeals venue={id} session={session}/>
          {restaurantMenuAvailable && businessMenuData?.id===id && <PublicMenu menu={businessMenuData.result}/>}
          <nav className="wu-profile-tabs" aria-label="Venue profile sections">
            <button type="button" aria-selected={profileTab==='reviews'} onClick={()=>setProfileTab('reviews')}>⭐ Reviews &amp; Rankings</button>
            <button type="button" aria-selected={profileTab==='schedule'} onClick={()=>setProfileTab('schedule')}>📅 Schedule</button>
          </nav>
          {profileTab==='schedule'&&<section className="venue-section">
            <div className="wu-calendar-nav">
              <button type="button" aria-label="Previous month" onClick={()=>{setCalendarMonth(d=>new Date(d.getFullYear(),d.getMonth()-1,1));setCalendarDay(1);}}>‹</button>
              <h2>{calendarMonth.toLocaleDateString('en-US',{month:'long',year:'numeric'})}</h2>
              <button type="button" aria-label="Next month" onClick={()=>{setCalendarMonth(d=>new Date(d.getFullYear(),d.getMonth()+1,1));setCalendarDay(1);}}>›</button>
            </div>
            <div className="wu-calendar-grid">
              {scheduleDays.map((d,i)=><div className="wu-calendar-weekday" key={i}>{d}</div>)}
              {calendarCells.map((day,i)=>{
                if(!day)return <div key={i}/>;
                const entries=calendarEntries.get(day)||[];
                return <button type="button" key={i} className="wu-calendar-day" aria-pressed={calendarDay===day}
                  aria-label={day+(entries.length?' · '+entries.length+' scheduled entries':'')} onClick={()=>setCalendarDay(day)}>
                  <strong>{day}</strong>
                  {entries.length>0&&<span className="wu-calendar-icons" aria-hidden="true">
                    {entries.slice(0,4).map(entry=><CalendarGlyph key={entry.id} entry={entry}/>)}
                    {entries.length>4&&<span className="wu-calendar-overflow">+{entries.length-4}</span>}
                  </span>}
                </button>;
              })}
            </div>
            <h3>{new Date(calendarMonth.getFullYear(),calendarMonth.getMonth(),calendarDay).toLocaleDateString('en-US',{weekday:'long',month:'short',day:'numeric'})}</h3>
            {selectedHoliday&&<p>Holiday hours · {selectedHoliday.hours}</p>}
            {selectedMonth?.error&&<p role="status">Some calendar entries could not be loaded.</p>}
            {selectedEntries.length===0?<p className="venue-empty-note">Nothing scheduled for this day.</p>:selectedEntries.map(e=><div className="wu-calendar-entry" key={e.id}>
              <div className="wu-calendar-entry-title"><CalendarGlyph entry={e}/><strong>{e.title}</strong></div>
              <small>{e.exceptional?'Exceptional happy hour':e.kind?.replaceAll('_',' ')}{e.start?' · '+formatTime(e.start):''}{e.end?' – '+formatTime(e.end):''}</small>
              {e.presenceRequired&&<small>{performerLiveLabel(e.performerLive)}</small> }
              {e.exceptional&&<p>{calendarMoney.format(e.offerCents/100)} · Regularly {calendarMoney.format(e.regularCents/100)}</p>}
              {e.price&&<p>{e.price}</p>}
              {e.performerUsername&&<Link href={'/profile/'+encodeURIComponent(e.performerUsername)}>{e.performer}</Link>}
              {e.description&&<p>{e.description}</p>}{e.restrictions&&<p>{e.restrictions}</p>}{/^https?:\/\//i.test(e.ticketUrl||'')&&<a href={e.ticketUrl} target="_blank" rel="noreferrer">Tickets →</a>}
              {e.source && <small>{e.source==='owner_correction'?'Owner corrected':e.source==='owner_created'?'Owner created':'Venue schedule'}</small>}
              {canManageSchedule&&e.itemId&&<div className="inline-edit-actions">
                <button type="button" onClick={()=>{setEditError('');setEditingActivity({id:e.itemId,date:e.originalDate,new_date:e.date,title:e.title,start_time:e.start||'',end_time:e.end||'',description:e.description||''});}}>Edit this occurrence</button>
                <button type="button" disabled={editBusy} onClick={()=>{if(window.confirm('Cancel only this occurrence?'))saveActivity('cancel_occurrence',{id:e.itemId,date:e.originalDate});}}>Cancel this occurrence</button>
              </div>}
            </div>)}
          </section>}
          {profileTab==='schedule'&&<>
          <section className="venue-section">
            <h2>What&apos;s Happening</h2>
            {canManageSchedule&&<button className="inline-edit-trigger" onClick={()=>{setEditingActivity(blankActivity());setEditError('');}}>+ Add activity or special</button>}
            {editingActivity&&canManageSchedule&&<div className="inline-edit-form" ref={scheduleEditorRef}>
              <h3>{editingActivity.imported?'Correct imported event':editingActivity.date?'Edit this occurrence':editingActivity.id?'Edit schedule':'Add schedule item'}</h3>
              <label>Activity name<input value={editingActivity.title} onChange={e=>{const title=e.target.value;setEditingActivity(d=>({...d,title,patch:d.imported?{...d.patch,title}:d.patch}));}}/></label>
              {editingActivity.imported ? <>
                <label>Category<select value={editingActivity.patch.event_type ?? editingActivity.eventType ?? ''} onChange={e=>updateImportedField('event_type',e.target.value)}><option value="" disabled>Choose a category</option>{IMPORT_EVENT_TYPES.map(type=><option key={type} value={type}>{EVENT_TYPE_LABELS[type]}</option>)}</select></label>
                <label>Showtime<input type="datetime-local" value={editingActivity.patch.start_time ?? editingActivity.importStart} onChange={e=>updateImportedField('start_time',e.target.value)}/></label>
                <label>End time<input type="datetime-local" value={editingActivity.patch.end_time === null ? '' : editingActivity.patch.end_time ?? editingActivity.importEnd} onChange={e=>updateImportedField('end_time',e.target.value || null)}/></label>
                <label>Ticket link<input type="url" value={editingActivity.patch.ticket_url ?? editingActivity.importTicket} onChange={e=>updateImportedField('ticket_url',e.target.value)}/></label>
                <label className="inline-check"><input type="checkbox" checked={editingActivity.patch.canceled ?? editingActivity.importCanceled} onChange={e=>updateImportedField('canceled',e.target.checked)}/>Cancel this showtime</label>
              </> : editingActivity.date ? <label>Occurrence date<input type="date" value={editingActivity.new_date} onChange={e=>setEditingActivity(d=>({...d,new_date:e.target.value}))}/></label> : <>
              <label>Type<select value={editingActivity.kind} onChange={e=>setEditingActivity(d=>({...d,kind:e.target.value}))}>{activityTypes.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
              <label>Frequency<select value={editingActivity.recurrence} onChange={e=>setEditingActivity(d=>({...d,recurrence:e.target.value,week_interval:1,month_ordinals:[]}))}><option value="weekly">Every week</option><option value="one_time">One-time event</option></select></label>
              {editingActivity.recurrence==='weekly'?<>{canManageSchedule&&<ScheduleRepeatPattern item={editingActivity} update={setEditingActivity} anchorInput/>}<label>Ends on<input type="date" value={editingActivity.ends_on||''} onChange={e=>setEditingActivity(d=>({...d,ends_on:e.target.value}))}/></label><div className="inline-days">{scheduleDays.map((day,i)=><label key={day}><input type="checkbox" checked={editingActivity.weekdays.includes(i)} onChange={e=>setEditingActivity(d=>({...d,weekdays:e.target.checked?[...d.weekdays,i]:d.weekdays.filter(x=>x!==i)}))}/>{day}</label>)}</div></>:<label>Event date<input type="date" value={editingActivity.event_date||''} onChange={e=>setEditingActivity(d=>({...d,event_date:e.target.value}))}/></label>}
              {editingActivity.kind==='promotion'&&editingActivity.recurrence==='one_time'&&<label>Expires on<input type="date" value={editingActivity.ends_on||''} onChange={e=>setEditingActivity(d=>({...d,ends_on:e.target.value}))}/></label>}
              {canManageSchedule&&<SchedulePriceFields item={editingActivity} update={price_draft=>setEditingActivity(d=>({...d,price_draft}))}/>}
              </>}
              {!editingActivity.imported&&<div className="inline-time-row"><label>Starts<input type="time" value={editingActivity.start_time||''} onChange={e=>setEditingActivity(d=>({...d,start_time:e.target.value}))}/></label><label>Ends<input type="time" value={editingActivity.end_time||''} onChange={e=>setEditingActivity(d=>({...d,end_time:e.target.value}))}/></label></div>}
              <label>Details<textarea value={editingActivity.description||''} onChange={e=>{const description=e.target.value;setEditingActivity(d=>({...d,description,patch:d.imported?{...d.patch,description}:d.patch}));}}/></label>
              {!editingActivity.date&&!editingActivity.imported&&<><label>Source URL<input value={editingActivity.source_url||''} onChange={e=>setEditingActivity(d=>({...d,source_url:e.target.value}))}/></label>
              <label className="inline-check"><input type="checkbox" checked={!!editingActivity.verified} onChange={e=>setEditingActivity(d=>({...d,verified:e.target.checked}))}/>Verified against official source</label></>}
              {editError&&<p role="alert">{editError}</p>}
              <div className="inline-edit-actions"><button disabled={editBusy||!editingActivity.title.trim()||(editingActivity.imported&&!Object.keys(editingActivity.patch).length)} onClick={()=>saveActivity(editingActivity.imported?'correct_import':editingActivity.date?'edit_occurrence':'save',editingActivity)}>{editingActivity.imported?'Save correction':editingActivity.date?'Save this occurrence':'Save schedule'}</button><button onClick={()=>setEditingActivity(null)}>Cancel</button></div>
            </div>}
            <div className="wu-venue-agenda" aria-label="Upcoming agenda" aria-busy={!agendaReady}>
              {agendaSources.some(source=>source?.error)&&<p role="status">Some agenda entries could not be loaded.</p>}
              {agenda.map(day=><section className="wu-agenda-day" key={day.date}>
                <h3 className="wu-agenda-date"><time dateTime={day.date}>{agendaDateLabel.format(new Date(day.date+'T12:00:00Z'))}</time></h3>
                {day.items.map(entry=><VenueAgendaEntry key={entry.id} entry={entry}/>)}
              </section>)}
              {agenda.length===0&&<p className="venue-empty-note">{!agendaReady?'Loading agenda…':
                agendaSources.some(source=>source?.error)?'The agenda is unavailable right now.':'Nothing scheduled for the dates shown.'}</p>}
              <button className="inline-edit-trigger wu-agenda-more" type="button" disabled={!agendaReady}
                onClick={()=>setAgendaDays(days=>days+AGENDA_PAGE_DAYS)}>Load More</button>
            </div>
            {performersEnabled&&canManageSchedule&&session&&<VenuePerformerModeration key={id} venue={id} session={session} liveRows={liveRows} onRemove={()=>refreshCalendar(n=>n+1)}/>}
            {canManageSchedule&&<details className="wu-agenda-management"><summary>Manage schedules</summary>
            {scheduleForEditing.length>0&&<div className="venue-activity-schedule">
              <h3>Weekly schedule & specials</h3>
              {scheduleForEditing.map(item=><div className="venue-activity-item" key={item.id}>
                <div className="venue-activity-symbol">{getEventIcon(item.kind,'📅')}</div>
                <div className="venue-activity-info"><strong>{item.title}</strong>
                  <div>{scheduleRepeatLabel(item,scheduleDays)}{item.start_time?' · '+formatTime(item.start_time):''}{item.end_time?' – '+formatTime(item.end_time):''}</div>
                  {formatSchedulePrice(item)&&<p>{formatSchedulePrice(item)}</p>}
                  {item.description&&<p>{item.description}</p>}
                  {canManageSchedule&&item.ends_on&&<small>Ends {item.ends_on}</small>}
                  {canManageSchedule&&item.reconfirm_on&&<small>Reconfirm by {item.reconfirm_on}{item.reminder_days ? ' · '+item.reminder_days+' days remaining' : ''}</small>}
                </div>
                {canManageSchedule&&<div className="venue-activity-edit"><button onClick={()=>{setEditingActivity({...item,verified:!!item.verified_at,start_time:item.start_time?.slice(0,5)||'',end_time:item.end_time?.slice(0,5)||''});setEditError('');}}>Edit</button><button onClick={()=>{if(window.confirm('Remove this schedule entry?'))saveActivity('delete',{id:item.id});}}>Remove</button></div>}
              </div>)}
            </div>}
            {canCorrectImportedEvent&&events.filter(ev=>ev.source==='scraped').map(ev=><div className="venue-activity-edit" key={ev.id}>
              <span>{ev.title} · {ev.start_time?.slice(0,10)} {formatTime(ev.start_time?.slice(11,16))}{ev.canceled?' · Canceled':''}</span>
              <button type="button" onClick={()=>{setEditError('');setEditingActivity({imported:true,id:ev.id,title:ev.title,description:ev.description,patch:{},expected:ev.owner_corrected_at ?? null,eventType:ev.event_type,importStart:ev.start_time?.slice(0,16)||'',importEnd:ev.end_time?.slice(0,16)||'',importTicket:ev.ticket_url||'',importCanceled:!!ev.canceled});}}>Correct imported event</button>
            </div>)}
            </details>}
          </section>

          </>}
          {profileTab==='reviews'&&<>
          <section className="venue-section" id="venue-reviews">
            <div className="reviews-header">
              <h2>Reviews</h2>
              <select
                className="reviews-sort"
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value)}
              >
                {SORT_OPTIONS.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
              </select>
            </div>

            {profileDevelopmentEnabled&&venue.experienceRatings?.map(item=><div key={item.scope}>
              {experienceOptions(venue).find(option=>option.id===item.scope)?.label} · ⭐ {Number(item.score).toFixed(1)}/10
            </div>)}
            <button className="write-review-btn" onClick={() => setShowReviewModal(true)}>
              {profileDevelopmentEnabled&&experienceOptions(venue).length&&!venueCategories(venue).some(kind=>kind==='restaurant'||kind==='nightlife'||kind==='bars')
                ? 'Rate experience' : 'Write a Review'}
            </button>

            {sortedReviews.length === 0 ? (
              <p className="venue-empty-note">No reviews yet — be the first!</p>
            ) : (
              <div className="reviews-list">
                {sortedReviews.map(r => (
                  <div key={r.id} className="review-card">
                    <div className="review-card-header">
                      <span className="review-username">{r.profiles?.username || 'Anonymous'}</span>
                      {followedReviewers.has(r.user_id) && <span className="review-tag">Following</span>}
                      {r.profiles?.is_local && r.profiles?.city === venue.city && (
                        <span className="local-badge">📍 Local</span>
                      )}
                      {reviewerAdminIds.has(r.user_id) && (
                        <span className="admin-badge">⚙️ Admin</span>
                      )}
                      <span className="review-date">{formatReviewDate(r.created_at)}</span>
                    </div>
                    <div className="review-rating-line">
                      {r.overall_rating != null && <span className="review-overall-rating">
                        {r.visitRating && (r.kind==='bar'?'Bar ':'Restaurant ')}{Number(r.overall_rating).toFixed(1)}/10
                      </span>}
                      {r.subcategory_ratings && Object.keys(r.subcategory_ratings).length > 0 && (
                        <span className="review-subcat-ratings">
                          {Object.entries(r.subcategory_ratings).map(([subcat, rating]) => (
                            <span key={subcat} className="review-subcat-rating-chip">
                              {subcat}: {Number(rating).toFixed(1)}
                            </span>
                          ))}
                        </span>
                      )}
                    </div>
                    {r.tags?.length > 0 && (
                      <div className="review-tags">
                        {r.tags.map(t => <span key={t} className="review-tag">{t}</span>)}
                      </div>
                    )}
                    {r.content && <p className="review-content">{r.content}</p>}
                    {businessResponses?.filter(response=>r.visitRating
                      ? response.review_kind==='visit' && r.visitIds?.includes(response.review_id)
                      : response.review_kind==='legacy' && response.review_id===r.id).map(response=><div key={response.review_id}>
                      <strong>Verified business response</strong>
                      <p className="review-content">{response.content}</p>
                    </div>)}
                    {r.photo_urls?.length > 0 && (
                      <div className="review-photos">
                        {r.photo_urls.map((u, i) => <img key={i} src={u} alt="" />)}
                      </div>
                    )}
                    {r.foodVisits?.some(food=>food.photo_path) && <div className="review-photos">
                      {r.foodVisits.filter(food=>food.photo_path).map(food=><img key={food.id} loading="lazy"
                        src={supabase.storage.from('food-rating-photos').getPublicUrl(food.photo_path).data.publicUrl}
                        alt={food.specialty+' from this visit'}/>)}
                    </div>}
                    {!r.visitRating && <div className="review-actions">
                      <button
                        className={`review-action-btn${myLikes.has(r.id) ? ' active' : ''}`}
                        onClick={() => toggleLike(r.id)}
                      >
                        👍 Helpful ({r.likes || 0})
                      </button>
                      <button
                        className="review-action-btn"
                        onClick={() => submitReport(r.id)}
                        disabled={reportedIds.has(r.id)}
                      >
                        {reportedIds.has(r.id) ? 'Reported' : 'Report'}
                      </button>
                    </div>}
                    {r.business_response && (
                      <div className="business-response">
                        <div className="business-response-label">Response from {venue.name}</div>
                        <p>{r.business_response}</p>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {venue.google_reviews?.length > 0 && (
              <div className="google-reviews-section">
                <div className="google-reviews-header">— Reviews from Google —</div>
                {venue.google_reviews.map((review, i) => (
                  <div key={i} className="google-review-item">
                    <div className="review-author">{review.authorAttribution?.displayName || 'Google user'}</div>
                    <div className="review-rating">{'⭐'.repeat(review.rating || 0)}</div>
                    <div className="review-text">{review.text?.text}</div>
                    <div className="review-time">{review.relativePublishTimeDescription}</div>
                  </div>
                ))}
                <div className="google-attribution">Reviews provided by Google</div>
              </div>
            )}
          </section>

          </>}

          {!venue.owner_id && (
            <section className="venue-section claim-section">
              <p>
                Is this your business?{' '}
                {businessDevelopmentEnabled && session
                  ? <Link href={`/business?claim=${venue.id}`} className="claim-link">Claim this business →</Link>
                  : <button className="claim-link" onClick={() => setRightSidebarOpen(true)}>Claim this business →</button>}
              </p>
            </section>
          )}
        </div>
      </div>

      <WriteReviewModal
        open={showReviewModal}
        onClose={() => setShowReviewModal(false)}
        venue={venue}
        session={session}
        onRequireLogin={() => { setShowReviewModal(false); requireLogin(); }}
        onSubmitted={() => { setShowReviewModal(false); refreshMenu(count=>count+1); loadVenue(); }}
      />

      <AuthSidebar
        open={rightSidebarOpen}
        onClose={() => setRightSidebarOpen(false)}
        session={session}
        profile={profile}
      />
    </>
  );
}
