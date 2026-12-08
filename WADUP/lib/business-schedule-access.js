import {businessDevelopmentEnabled} from './business-development.js';

export function hasBusinessScheduleAccess(locations, venueId, roles = ['owner','manager']) {
  return Array.isArray(locations) && locations.some(location =>
    location.venue_id === venueId && location.status === 'active' &&
    roles.includes(location.role));
}

export function hasLegacyScheduleAccess(user, venue, publicationPolicy) {
  return !publicationPolicy && !!user && venue.owner_id === user.id;
}

export async function canManageVerifiedSchedule(admin, user, venueId, roles) {
  if (!businessDevelopmentEnabled || !user?.email_confirmed_at) return false;
  return hasBusinessScheduleAccess(await loadBusinessLocations(admin,user.id),venueId,roles);
}

async function loadBusinessLocations(admin, actor) {
  const {data,error} = await admin.rpc('wadup_business_command',{
    actor,operation:'mine',target:null,details:{},
  });
  if (error) return [];
  return data?.locations;
}
