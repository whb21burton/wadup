import {businessDevelopmentEnabled} from './business-development.js';

export function hasBusinessScheduleAccess(locations, venueId) {
  return Array.isArray(locations) && locations.some(location =>
    location.venue_id === venueId && location.status === 'active' &&
    ['owner','manager'].includes(location.role));
}

export async function canManageVerifiedSchedule(admin, user, venueId) {
  if (!businessDevelopmentEnabled || !user?.email_confirmed_at) return false;
  return hasBusinessScheduleAccess(await loadBusinessLocations(admin,user.id),venueId);
}

async function loadBusinessLocations(admin, actor) {
  const {data,error} = await admin.rpc('wadup_business_command',{
    actor,operation:'mine',target:null,details:{},
  });
  if (error) return [];
  return data?.locations;
}
