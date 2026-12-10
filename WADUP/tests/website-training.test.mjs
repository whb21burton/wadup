import test from 'node:test';
import assert from 'node:assert/strict';
import {navigateVenueWebsite,rankWebsiteLinks} from '../lib/website-navigation.js';
import {effectiveRating,effectiveRatingCount,venueRatingTier} from '../lib/data.js';
import {dedupeNearbyVenues} from '../lib/nearby-venues.js';

test('starts at unfamiliar homepage, tries a city directory and chooses the exact locality',async()=>{
  const origin='https://venues.example';
  const root=origin+'/';
  const directory=origin+'/find';
  const branch=origin+'/our-sites/river-west';
  const visited=[];
  const result=await navigateVenueWebsite({
    homepage:root,location:'River West',allowedOrigins:[origin],
    lessons:[{strategy:'exact_branch',note:'Prefer the exact locality'}],
    visit:async url=>{
      visited.push(url);
      if(url===root)return {status:'permitted',links:[{label:'Our Locations',href:'/find'},{label:'Events',href:'/unrelated'}]};
      if(url===directory)return {status:'permitted',links:[{label:'River West',href:'/our-sites/river-west'},{label:'River East',href:'/our-sites/river-east'}]};
      return {status:'permitted',branchVerified:url===branch};
    },
  });
  assert.deepEqual(visited,[root,directory,branch]);
  assert.equal(result.branch,branch);
  assert.equal(result.paths[2].from,directory);
});
test('ignores unsupported schemes, unapproved hosts and checkout links',()=>{
  const selected=rankWebsiteLinks({base:'https://venues.example/',location:'East',
    allowedOrigins:['https://venues.example'],links:[
      {label:'Events',href:'https://elsewhere.example/calendar'},
      {label:'East',href:'javascript:void(0)'},
      {label:'Buy East Tickets',href:'/buy'},
      {label:'East',href:'/east'},
    ]});
  assert.deepEqual(selected.map(x=>x.url),['https://venues.example/east']);
});
test('a restricted page stops expansion and the navigation budget is respected',async()=>{
  const result=await navigateVenueWebsite({homepage:'https://venues.example/',location:'Norwood',
    allowedOrigins:['https://venues.example'],maxPages:1,
    visit:async()=>({status:'restricted',links:[{label:'Norwood',href:'/branch'}]})});
  assert.equal(result.branch,null);
  assert.equal(result.paths.length,1);
});
test('Google stars and review counts cannot contribute to rank or rating displays',()=>{
  const googleOnly={google_rating:5,google_review_count:9000};
  assert.equal(venueRatingTier(googleOnly),null);
  assert.equal(effectiveRating(googleOnly),null);
  assert.equal(effectiveRatingCount(googleOnly),0);
  assert.equal(venueRatingTier({...googleOnly,admin_rating:8}).source,'admin');
  assert.equal(venueRatingTier({...googleOnly,admin_rating:8,weighted_rating:6,weighted_rating_count:5}).value,6);
  assert.equal(effectiveRating({...googleOnly,total_ratings:5,average_rating:4}),4);
  const branch={name:'Blue Place',lat:35,lng:-85};
  assert.equal(dedupeNearbyVenues([{...branch,id:'a',google_rating:5},{...branch,id:'b',weighted_rating:8,weighted_rating_count:7}])[0].id,'b');
});
