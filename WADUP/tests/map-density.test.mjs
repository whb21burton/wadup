import test from 'node:test';
import assert from 'node:assert/strict';
import {mapDensityScale} from '../lib/map-density.mjs';

const bounds = {contains: ({lat,lng}) => lat === 35 && lng === -85};
const pin = () => ({el:{style:{}}, lat:35, lng:-85});
test('density returns to baseline at 21 and grows again when filtered', () => {
  for (const [n,scale] of [[0,1],[1,1.3],[5,1.3],[6,1.2],[10,1.2],[11,1.1],[20,1.1],[21,1],[2,1.3]])
    assert.equal(mapDensityScale(Array.from({length:n}, pin),bounds),scale);
});
test('hidden shows and off-screen places do not inflate marker density', () => {
  const pins=Array.from({length:5},pin);
  pins.push({...pin(),lat:34},{...pin(),el:{style:{display:'none'}}});
  assert.equal(mapDensityScale(pins,bounds),1.3);
  assert.equal(mapDensityScale(pins,null),1);
});
