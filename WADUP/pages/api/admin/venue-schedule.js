import {readSchedulePrices} from '../../../lib/schedule-prices';
import {correctedTicketDestination,importedCorrectionsEnabled,IMPORT_EVENT_TYPES} from '../../../lib/imported-calendar';
import {isIsolatedSocialDatabase} from '../../../lib/social-development';
import {scheduleOccurrenceIsPublic,schedulePolicyDate,scheduleReconfirmationDate,scheduleReminderDays} from '../../../lib/schedule-publication';
import {scheduleOccursOn,scheduleOccurrencesOn} from '../../../lib/schedule-occurrences';
import { businessVenueClock, businessVenueDate, isUpcomingScheduleItem } from '../../../lib/business-dashboard';
import {canManageVerifiedSchedule,hasLegacyScheduleAccess} from '../../../lib/business-schedule-access';
import { supabaseAdmin } from '../supabase-admin';
import { canEditVenueFromProfile, requireAdmin } from './_authAdmin';
import { canAccessCity } from '../../../lib/admin';

const KINDS = new Set(['trivia','game_night','karaoke','live_music','special_event','happy_hour','brunch','food_special','promotion','comedy','watch_party','themed_party','other']);
const MONTH_ORDINALS = new Set([-1,1,2,3,4]);
const DAYS = new Set([0,1,2,3,4,5,6]);
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const validDate = d => DATE.test(d || '') && !Number.isNaN(Date.parse(d+'T12:00:00Z')) && new Date(d+'T12:00:00Z').toISOString().slice(0,10) === d;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const clean = value => typeof value === 'string' ? value.trim() : '';

export default async function handler(req, res) {
  res.setHeader('Cache-Control','no-store');
  if (req.method !== 'POST' && req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const { venueId, action, item } = req.method === 'GET' ? {venueId:req.query.venueId,action:'public'} : (req.body || {});
  if (!UUID.test(venueId || '')) return res.status(400).json({ error: 'Invalid venue' });
  const { data: venue } = await supabaseAdmin.from('venues').select('id,city,owner_id,is_hidden,lat,lng').eq('id', venueId).maybeSingle();
  if (!venue) return res.status(404).json({ error: 'Venue not found' });
  const publicationPolicy = isIsolatedSocialDatabase(process.env.NEXT_PUBLIC_SUPABASE_URL)
    ? schedulePolicyDate(process.env.WADUP_SCHEDULE_POLICY_START) : null;
  if (action === 'public') {
    if (venue.is_hidden) return res.status(404).json({error:'Venue not found'});
    const {data,error} = await supabaseAdmin.from('venue_schedule_items')
      .select('id,title,kind,recurrence,weekdays,event_date,start_time,end_time,description,source_url,verified_at,starts_on,ends_on,occurrence_overrides' + (publicationPolicy ? ',calendar_origin,week_interval,month_ordinals,offer_price_cents,regular_price_cents,discount_cents,discount_percent' : ''))
      .eq('venue_id',venueId).eq('is_active',true).order('created_at');
    if (error) return res.status(500).json({error:'Unable to load schedule'});
    const local = businessVenueClock(venue);
    const today = local?.date;
    const items=(data || []).flatMap(item => {
      if (!publicationPolicy || !today || today < publicationPolicy) return isUpcomingScheduleItem(item,today) ? [item] : [];
      const confirmed = item.verified_at ? businessVenueDate(venue,new Date(item.verified_at)) : null;
      const deadline = scheduleReconfirmationDate(item,today,publicationPolicy,confirmed);
      if (item.recurrence === 'weekly') {
        return isUpcomingScheduleItem(item,today) && (!deadline || today < deadline)
          ? [{...item,publication_ends_before:deadline}] : [];
      }
      const date = item.occurrence_overrides?.[item.event_date]?.date ?? item.event_date;
      return scheduleOccurrencesOn(item,date).some(occurrence =>
        scheduleOccurrenceIsPublic(item,occurrence,local,publicationPolicy,confirmed)) ? [item] : [];
    });
    return res.json({items});
  }
  const auth = await requireAdmin(req);
  if (req.body?.profileEditor && !await canEditVenueFromProfile(auth)) return res.status(403).json({error:'Super-admin access is required.'});
  let authorized = !!auth && canAccessCity(auth.adminRole, venue.city);
  let verifiedBusiness = false;
  let actor = null;
  if (!authorized) {
    const token=(req.headers.authorization||'').replace(/^Bearer\s+/i,'');
    if(token) {
      const {data:{user}}=await supabaseAdmin.auth.getUser(token);
      actor=user?.id ?? null;
      verifiedBusiness=await canManageVerifiedSchedule(supabaseAdmin,user,venueId);
      authorized=verifiedBusiness || hasLegacyScheduleAccess(user,venue,publicationPolicy);
    }
  }
  if (!authorized) return res.status(403).json({ error: 'Not authorized for this venue' });

  const atomic = verifiedBusiness && publicationPolicy;
  async function writeSchedule(operation,id,patch,expected=null) {
    const {data,error}=await supabaseAdmin.rpc('wadup_calendar_write',{
      p_actor:actor,p_venue:venueId,p_item:id,p_action:operation,p_patch:patch,p_expected:expected,
    });
    if(error) {
      const status={42501:403,P0002:404,'40001':409,'22023':400}[error.code] ?? 500;
      return res.status(status).json({error:status===500?'Could not update schedule':error.message});
    }
    return res.json({success:true,item:data});
  }
  if (action==='correct_import') {
    if (!atomic) return res.status(403).json({error:'Verified venue owner required'});
    if (!UUID.test(item?.id || '')) return res.status(400).json({error:'Invalid imported event ID'});
    if (!importedCorrectionsEnabled) return res.status(404).end();
    const source=item.patch;
    if (!source || typeof source!=='object' || Array.isArray(source)) return res.status(400).json({error:'Missing correction'});
    const patch={};
    for (const field of ['title','description','event_type','start_time','end_time','canceled','ticket_url']) {
      if (Object.hasOwn(source,field)) patch[field]=source[field];
    }
    for (const field of ['start_time','end_time']) {
      if (!Object.hasOwn(patch,field) || (field==='end_time' && patch[field]===null)) continue;
      const parts=typeof patch[field]==='string' ? patch[field].split('T') : [];
      if (parts.length!==2 || !validDate(parts[0]) || !TIME.test(parts[1])) return res.status(400).json({error:'Enter a valid date and time'});
    }
    if (Object.hasOwn(patch,'event_type') && !IMPORT_EVENT_TYPES.includes(patch.event_type))
      return res.status(400).json({error:'Choose a valid event category'});
    if (Object.hasOwn(patch,'ticket_url')) {
      patch.ticket_url=correctedTicketDestination(patch.ticket_url);
      if (patch.ticket_url===undefined) return res.status(400).json({error:'Enter a supported HTTPS ticket link for this showtime'});
    }
    const {data,error}=await supabaseAdmin.rpc('wadup_calendar_save_import',{
      p_actor:actor,p_venue:venueId,p_event:item.id,p_patch:patch,p_expected:item.expected ?? null,
    });
    if(error) return res.status({42501:403,P0002:404,'22023':400,'40001':409}[error.code] ?? 500)
      .json({error:error.code==='40001'?'The event changed. Reload before editing.':'Could not correct imported event'});
    return res.json({success:true,item:data});
  }
  if (action === 'list') {
    const { data, error } = await supabaseAdmin.from('venue_schedule_items').select('*').eq('venue_id', venueId).order('created_at');
    if(error) return res.status(500).json({error:'Could not load schedule'});
    const today=businessVenueDate(venue);
    const items=(data || []).map(item=>{
      const confirmed=item.verified_at ? businessVenueDate(venue,new Date(item.verified_at)) : null;
      const deadline=today ? scheduleReconfirmationDate(item,today,publicationPolicy,confirmed) : null;
      return {...item,reconfirm_on:deadline,reminder_days:scheduleReminderDays(deadline,today)};
    });
    return res.json({items});
  }
  if (['edit_occurrence','cancel_occurrence','restore_occurrence','delete_occurrence','delete_future','cancel_future'].includes(action)) {
    if (!UUID.test(item?.id || '') || !validDate(item?.date)) return res.status(400).json({error:'Select a valid occurrence'});
    const {data:row,error:loadError}=await supabaseAdmin.from('venue_schedule_items').select('*').eq('venue_id',venueId).eq('id',item.id).maybeSingle();
    if(loadError) return res.status(500).json({error:'Could not load schedule'});
    if(!row) return res.status(404).json({error:'Schedule not found'});
    if(!scheduleOccursOn(row,item.date)) return res.status(400).json({error:'Date is not part of this schedule'});
    const overrides={...(row.occurrence_overrides||{})};
    const now=new Date().toISOString();
    if(action==='edit_occurrence') {
      const title=clean(item.title);
      const date=clean(item.new_date);
      const start=clean(item.start_time);
      const end=clean(item.end_time);
      if (!title || title.length>160 || !validDate(date) ||
          (start ? !TIME.test(start) : row.kind!=='brunch' || !end) || (end && (!TIME.test(end) || end<=start))) {
        return res.status(400).json({error:'Enter a valid title, date and time for this occurrence'});
      }
      overrides[item.date]={title,date,start_time:start,end_time:end,description:clean(item.description).slice(0,3000)};
    }
    if(action==='cancel_occurrence') {
      const existing=overrides[item.date];
      overrides[item.date]=existing && typeof existing==='object' ? {...existing,status:'canceled'} : 'canceled';
    }
    if(action==='delete_occurrence') overrides[item.date]='deleted';
    if(action==='restore_occurrence') {
      const existing=overrides[item.date];
      if (existing && typeof existing==='object') delete existing.status;
      else delete overrides[item.date];
    }
    if(action==='delete_future'||action==='cancel_future') {
      if(row.recurrence==='one_time') {
        if(action==='delete_future') {
          if(atomic) return writeSchedule('delete',row.id,{});
          const {error}=await supabaseAdmin.from('venue_schedule_items').delete().eq('id',row.id).eq('venue_id',venueId);
          return error?res.status(500).json({error:error.message}):res.json({success:true});
        }
        overrides[item.date]='canceled';
      } else {
        // Ending a recurring series is non-destructive: history remains.
        const previous=new Date(item.date+'T12:00:00Z');previous.setUTCDate(previous.getUTCDate()-1);
        const endDate=previous.toISOString().slice(0,10);
        if(atomic) return writeSchedule('end_series',row.id,{ends_on:endDate});
        const {error}=await supabaseAdmin.from('venue_schedule_items').update({ends_on:endDate,updated_at:now}).eq('id',row.id).eq('venue_id',venueId);
        return error?res.status(500).json({error:error.message}):res.json({success:true});
      }
    }
    if(atomic) return writeSchedule('occurrence',row.id,{occurrence_overrides:overrides},row.updated_at);
    const update=supabaseAdmin.from('venue_schedule_items').update({occurrence_overrides:overrides,updated_at:now})
      .eq('id',row.id).eq('venue_id',venueId);
    const {data,error}=await (row.updated_at ? update.eq('updated_at',row.updated_at) : update.is('updated_at',null))
      .select('id').maybeSingle();
    if(error) return res.status(500).json({error:'Could not update occurrence'});
    if(!data) return res.status(409).json({error:'The schedule changed. Reload before editing this occurrence.'});
    return res.json({success:true});
  }
  if (action === 'delete') {
    if (!UUID.test(item?.id || '')) return res.status(400).json({ error: 'Invalid schedule item' });
    if(atomic) return writeSchedule('delete',item.id,{});
    const { error } = await supabaseAdmin.from('venue_schedule_items').delete().eq('venue_id', venueId).eq('id', item.id);
    return error ? res.status(500).json({ error: error.message }) : res.json({ success: true });
  }
  if (action !== 'save') return res.status(400).json({ error: 'Unknown action' });
  const title = clean(item?.title);
  const kind = item?.kind;
  const recurrence = item?.recurrence;
  const weekdays = Array.isArray(item?.weekdays) ? [...new Set(item.weekdays)] : [];
  const interval = item?.week_interval ?? 1;
  const ordinals = item?.month_ordinals ?? [];
  if (![1,2].includes(interval) || !Array.isArray(ordinals) || ordinals.length>5 ||
      !ordinals.every(n=>MONTH_ORDINALS.has(n)) || (interval===2 && ordinals.length) ||
      ((!publicationPolicy || recurrence!=='weekly') && (interval!==1 || ordinals.length))) {
    return res.status(400).json({error:'Choose a valid repeat pattern'});
  }
  const date = clean(item?.event_date);
  const start = clean(item?.start_time);
  const end = clean(item?.end_time);
  const url = clean(item?.source_url);
  const startsOn = clean(item?.starts_on);
  const endsOn = clean(item?.ends_on);
  if ((interval===2 && !startsOn) || (startsOn && !validDate(startsOn)) || (endsOn && !validDate(endsOn)) || (startsOn && endsOn && endsOn < startsOn) || (start && end && end <= start) || !title || title.length > 160 || !KINDS.has(kind) || !['weekly','one_time'].includes(recurrence) ||
      (recurrence === 'weekly' && (!weekdays.length || !weekdays.every(x => DAYS.has(x)))) ||
      (recurrence === 'one_time' && !validDate(date)) ||
      (start && !TIME.test(start)) || (end && (!TIME.test(end) || (!start && kind!=='brunch'))) || (kind==='brunch' && !start && !end) ||
      (url && (!url.startsWith('https://') && !url.startsWith('http://') || url.length > 2048))) {
    return res.status(400).json({ error: 'Check title, date, weekdays, times and source URL' });
  }
  if (verifiedBusiness && recurrence==='weekly' && ((!publicationPolicy && !endsOn) || !item.verified || (endsOn && endsOn < (businessVenueDate(venue) || '')))) {
    return res.status(400).json({error:'Confirm the weekly schedule and check the end date'});
  }
  if (publicationPolicy && recurrence==='one_time' &&
      (kind==='promotion' ? !endsOn || endsOn<date : kind!=='brunch' && (!start || !end))) {
    return res.status(400).json({error:'Enter an expiration date for promotions or start and end times for one-time events'});
  }
  const prices=publicationPolicy ? readSchedulePrices(item.price_draft,kind) : {};
  if (!prices) return res.status(400).json({error:'Enter one offer price or discount. A regular price must be higher than its offer price.'});
  const payload = {
    venue_id: venueId, title, kind, recurrence, ...prices,
    ...(publicationPolicy ? {week_interval:interval,month_ordinals:[...new Set(ordinals)]} : {}),
    weekdays: recurrence === 'weekly' ? weekdays : [],
    starts_on: recurrence === 'weekly' ? (startsOn || null) : null,
    ends_on: recurrence === 'weekly' || kind==='promotion' ? (endsOn || null) : null,
    event_date: recurrence === 'one_time' ? date : null,
    start_time: start || null, end_time: end || null,
    description: clean(item.description).slice(0,3000),
    source_url: url || null,
    verified_at: item.verified ? new Date().toISOString() : null,
    is_active: item.is_active !== false,
    updated_at: new Date().toISOString(),
  };
  if (item.id) {
    if (!UUID.test(item.id)) return res.status(400).json({ error: 'Invalid item ID' });
    if(atomic) return writeSchedule('save',item.id,payload);
    const { data, error } = await supabaseAdmin.from('venue_schedule_items').update(payload)
      .eq('venue_id', venueId).eq('id', item.id).select().maybeSingle();
    if (error) return res.status(500).json({ error: error.message });
    if (!data) return res.status(404).json({ error: 'Schedule item not found' });
    return res.json({ item: data });
  }
  if(atomic) return writeSchedule('insert',null,payload);
  const { data, error } = await supabaseAdmin.from('venue_schedule_items').insert(payload).select().single();
  return error ? res.status(500).json({ error: error.message }) : res.json({ item: data });
}
