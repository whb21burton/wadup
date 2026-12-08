import {socialDevelopmentEnabled} from './social-development.js';

const stage = process.env.NEXT_PUBLIC_WADUP_BUSINESS_STAGE;
export const claimsOnlySignup = process.env.NEXT_PUBLIC_WADUP_CLAIMS_ONLY === '1';
export const businessDevelopmentEnabled = socialDevelopmentEnabled && claimsOnlySignup &&
  ['claims','listings','menu'].includes(stage);
export const businessListingEnabled = businessDevelopmentEnabled && ['listings','menu'].includes(stage);
export const businessMenuEnabled = businessDevelopmentEnabled && stage === 'menu';

export const claimRelationships = {
  owner:'Business owner', general_manager:'General manager', marketing:'Authorized marketing representative',
  representative:'Other authorized representative',
};
export const claimMethods = {
  email:'Official business email', phone:'Independently confirmed business phone', documents:'Authorization documents',
  manual:'Manual review',
};
export const claimStatuses = {
  pending:'Pending verification', verified:'Verified', rejected:'Rejected', revoked:'Revoked', suspended:'Suspended',
};

export async function businessRequest(session, body) {
  const response = await fetch('/api/business/access', {
    method:'POST',
    headers:{Authorization:`Bearer ${session.access_token}`, 'Content-Type':'application/json'},
    body:JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Business access is unavailable.');
  return data.result;
}
