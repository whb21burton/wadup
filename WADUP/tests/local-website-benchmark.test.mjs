import assert from 'node:assert/strict';
import {test} from 'node:test';
import {benchmarkPrompts,scoreWebsiteRun,websiteCases} from '../scripts/local-website-benchmark.mjs';

test('benchmark shows the original evidence without exposing its normalized answer key',()=>{
  const prompts=benchmarkPrompts();
  assert.equal(prompts.length,6);
  assert.ok(prompts.every((row,index)=>row.prompt.includes(websiteCases[index].evidence)));
  assert.ok(!prompts[0].prompt.includes('business_hours tue,wed,thu,fri,sat 17:00 21:00'));
  assert.ok(!prompts[4].prompt.includes('discount_cents beer 200'));
  const empty=scoreWebsiteRun([]);
  assert.equal(empty.comparison.reduce((sum,row)=>sum+row.missed,0),10);
  assert.equal(empty.extended.reduce((sum,row)=>sum+row.missed,0),9);
});

test('benchmark counts model errors, fabricated citations, omissions and repeats separately',()=>{
  const {id,evidence}=websiteCases[0];
  const matching={value:'closed sun',excerpt:'Closed Sun and Mon.'};
  const report=scoreWebsiteRun([{id,facts:[matching,matching,
    {value:'closed wed',excerpt:evidence},{value:'closed mon',excerpt:'invented text'}, {value:'closed mon',excerpt:'Dining Tue–Sat 5–9 PM.'}]}]);
  assert.deepEqual(report.comparison[0],{id,expected:3,matched:1,missed:2,incorrect:1,unsupported:2,duplicates:1});
  assert.throws(()=>scoreWebsiteRun([{id,facts:[]},{id,facts:[]}]),/repeated/);
  assert.throws(()=>scoreWebsiteRun([{id,facts:[],publish:true}]),/Invalid/);
});
