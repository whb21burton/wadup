import test from 'node:test';
import assert from 'node:assert/strict';
import {draftAssignments,suggestedTerritory,tennesseeProposal} from '../lib/territory-proposal.js';

test('Chattanooga and Cleveland resolve to the same proposed territory',()=>{
  assert.equal(suggestedTerritory({lat:35.0456,lng:-85.3097},tennesseeProposal),'chattanooga');
  assert.equal(suggestedTerritory({lat:35.1595,lng:-84.8766},tennesseeProposal),'chattanooga');
});
test('ties resolve consistently and drafts contain exactly six disabled assignments',()=>{
  const anchors=[{id:'east',lat:0,lng:1},{id:'west',lat:0,lng:-1}];
  assert.equal(suggestedTerritory({lat:0,lng:0},anchors),'east');
  assert.equal(suggestedTerritory({lat:0,lng:0},anchors.reverse()),'east');
  const draft=draftAssignments('chattanooga');
  assert.equal(new Set(draft.map(role=>role.id)).size,6);
  assert.ok(draft.every(role=>role.state==='disabled'));
});
