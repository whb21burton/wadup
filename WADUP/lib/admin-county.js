// Server-only. Census TIGERweb ACS 2025 county polygons rounded to six decimals.
// A near-boundary or wrong-state point stays unresolved. Never infer a city or permission.
export function indexCounties(extract){
const states={'47':'TN','13':'GA','01':'AL','37':'NC'};
const shapes=extract.features.map(({geometry:g,properties:p})=>{
  const parts=g.type==='Polygon'?[g.coordinates]:g.coordinates;
  const box=[180,90,-180,-90];
  for(const polygon of parts)for(const ring of polygon)for(const [x,y] of ring){
    box[0]=Math.min(box[0],x);box[1]=Math.min(box[1],y);
    box[2]=Math.max(box[2],x);box[3]=Math.max(box[3],y);
  }
  return {parts,box,state:states[p.GEOID.slice(0,2)],name:p.NAME};
});
return function countyOf({lat:y,lng:x,state}){
  if(!Number.isFinite(y)||!Number.isFinite(x))return;
  const names=[];
  for(const c of shapes){
    const [w,s,e,n]=c.box;
    if(x<w||x>e||y<s||y>n||!c.state||state!==c.state)continue;
    for(const polygon of c.parts){
      let inside=false;
      for(const ring of polygon)for(let j=1;j<ring.length;j++){
        const [a,b]=ring[j-1],[u,v]=ring[j];
        if(y<Math.min(b,v)-0.0006||y>Math.max(b,v)+0.0006)continue;
        if((b>y)!==(v>y)&&x<a+(u-a)*(y-b)/(v-b))inside=!inside;
        const dx=u-a,dy=v-b,t=Math.max(0,Math.min(1,((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy||1)));
        if(Math.hypot(a+t*dx-x,b+t*dy-y)<0.0006)return;
      }
      if(inside)names.push(c.name+', '+c.state);
    }
  }
  return names.length===1?names[0]:undefined;
}
}
