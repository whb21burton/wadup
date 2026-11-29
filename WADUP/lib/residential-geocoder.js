import timeZoneAt from '@photostructure/tz-lookup';

export async function matchResidentialAddress({street,city,state,zip}, request = fetch) {
  const endpoint = new URL('https://geocoding.geo.census.gov/geocoder/locations/address');
  endpoint.search = new URLSearchParams({street,city,state,zip,benchmark:'Public_AR_Current',format:'json'});
  const response = await request(endpoint,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(5000)});
  if (!response.ok) throw new Error('Address lookup is unavailable.');
  const {result} = await response.json();
  const matches = result?.addressMatches;
  if (!Array.isArray(matches) || matches.length !== 1) return null;
  const match = matches[0];
  const address = match.matchedAddress;
  const lat = match.coordinates?.y;
  const lng = match.coordinates?.x;
  if (typeof address !== 'string' || !address || !Number.isFinite(lat) || !Number.isFinite(lng) ||
    Math.abs(lat)>90 || Math.abs(lng)>180 || match.addressComponents?.zip !== zip ||
    match.addressComponents?.state?.toUpperCase() !== state) return null;
  return {address,lat,lng,zone:timeZoneAt(lat,lng)};
}
