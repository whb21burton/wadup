const pageSize=400;

export const viewportInventoryEnabled=process.env.NEXT_PUBLIC_SUPABASE_URL==='https://abershsbvasnmexgaeje.supabase.co';

export function viewportDimensions(bounds){
  const sw=bounds?.getSouthWest?.(),ne=bounds?.getNorthEast?.();
  if(!sw||!ne)return null;
  const west=sw.lng(),east=ne.lng(),south=sw.lat(),north=ne.lat();
  if(![west,east,south,north].every(Number.isFinite)||south>north)return null;
  return {west,east,south,north};
}

export function coverViewport(bounds){
  const height=bounds.north-bounds.south;
  const width=bounds.east>=bounds.west?bounds.east-bounds.west:360-bounds.west+bounds.east;
  const padLat=Math.max(0.002,height*0.15),padLng=Math.max(0.002,width*0.15);
  const wrap=value=>value<-180?value+360:value>180?value-360:value;
  return {
    west:width+padLng*2>=360?-180:wrap(bounds.west-padLng),
    east:width+padLng*2>=360?180:wrap(bounds.east+padLng),
    south:Math.max(-90,bounds.south-padLat),north:Math.min(90,bounds.north+padLat),
  };
}

export function containsViewport(container,bounds){
  if(!container||!bounds||container.south>bounds.south||container.north<bounds.north)return false;
  if(container.west===-180&&container.east===180)return true;
  if(container.west<=container.east){
    return bounds.west<=bounds.east&&container.west<=bounds.west&&container.east>=bounds.east;
  }
  if(bounds.west<=bounds.east)return bounds.west>=container.west||bounds.east<=container.east;
  return bounds.west>=container.west&&bounds.east<=container.east;
}

export async function pageViewportVenues(fetchPage,signal){
  const rows=[];
  let cursor=null;
  for(;;){
    if(signal?.aborted)throw signal.reason;
    const page=await fetchPage(cursor);
    if(signal?.aborted)throw signal.reason;
    if(!Array.isArray(page)||page.length>pageSize)throw Error('Invalid venue page');
    if(!page.length)return rows;
    for(const venue of page){
      if(typeof venue?.id!=='string'||venue.id===''||(cursor!==null&&venue.id<=cursor))
        throw Error('Venue page cursor did not advance');
      rows.push(venue);
      cursor=venue.id;
    }
  }
}
