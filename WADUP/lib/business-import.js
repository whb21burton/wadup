import {businessListingEnabled} from './business-development';

export async function protectedBusinessLocations(admin,details) {
  if (!businessListingEnabled) return [];
  const {data,error}=await admin.rpc('wadup_business_listing',{
    actor:null,operation:'protected_import_locations',target:null,details,
  });
  if (error) throw error;
  return data ?? [];
}
