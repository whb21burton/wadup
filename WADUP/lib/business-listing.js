export const businessAmenities = {
  outdoor_seating:'Outdoor seating', dog_friendly:'Dog friendly', kid_friendly:'Kid friendly',
  live_music:'Live music', sports_tv:'Sports televisions', free_parking:'Free parking',
  rooftop:'Rooftop seating', waterfront:'Waterfront', private_event_space:'Private event space',
  takeout:'Takeout', delivery:'Delivery', reservations:'Reservations',
  wheelchair_accessible:'Wheelchair accessibility', late_night_food:'Late-night food',
  full_bar:'Full bar', drive_through:'Drive-through',
};

export const businessLinks = {
  website:'Website', instagram:'Instagram', facebook:'Facebook', twitter:'X',
  menu_url:'Menu link', reservation_url:'Reservations', order_url:'Online ordering',
};

export const businessMediaBucket = 'business-listing-media';
export const businessMediaSlots = {logo:'Logo',cover:'Cover photo',gallery:'Gallery photo',menu:'Menu image'};

export function businessMediaUrl(path) {
  if (typeof path!=='string' || !/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.webp$/.test(path)) return null;
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${businessMediaBucket}/${path}`;
}

export async function listingRequest(session, body) {
  const response=await fetch('/api/business/listing',{
    method:'POST', headers:{Authorization:`Bearer ${session.access_token}`,'Content-Type':'application/json'},
    body:JSON.stringify(body),
  });
  const data=await response.json();
  if (!response.ok) throw new Error(data.error || 'Business listing unavailable.');
  return data.result;
}
