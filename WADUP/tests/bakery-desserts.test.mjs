import assert from 'node:assert/strict';
import {test} from 'node:test';
import {CATEGORY_CHIPS,venueMatchesChip} from '../lib/data.js';
import {matchesDiscoveryReviewVenue} from '../lib/discovery-review.js';

const label='Bakery & Desserts';
test('Bakery & Desserts is a single choice under Restaurants only',()=>{
  const chips=CATEGORY_CHIPS.flatMap(chip=>chip.subcategories.filter(s=>s.id===label).map(()=>chip.id));
  assert.deepEqual(chips,['restaurant']);
});
test('existing bakery and dessert tags and private review pins use the same filter',()=>{
  for(const subcategory of [label,'Bakery','Desserts','Ice Cream Shop','Frozen Yogurt Shop','Pastry Shop','Donut Shop','Cupcake Shop']){
    const v={category:'restaurant',subcategory};
    assert(venueMatchesChip('restaurant',v,[label]));
    assert(matchesDiscoveryReviewVenue(v,'restaurant',[label],false));
    assert(!matchesDiscoveryReviewVenue(v,'restaurant',[label],true));
    assert(!matchesDiscoveryReviewVenue(v,'wadup',[],false));
    assert(!venueMatchesChip('restaurant',v,'Other Restaurants'));
  }
});
test('a generic cafe or restaurant stays out unless also tagged with a dessert type',()=>{
  for(const subcategory of ['Coffee & Cafés','restaurant','Pizza','BBQ']){
    const v={category:'restaurant',subcategory};
    assert(!venueMatchesChip('restaurant',v,label));
    assert(venueMatchesChip('restaurant',{...v,subcategories:[subcategory,'dessert shop']},label));
  }
  assert(!venueMatchesChip('restaurant',{category:'nightlife',subcategory:label},label));
});
