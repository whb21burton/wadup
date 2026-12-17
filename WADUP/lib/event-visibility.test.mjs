import {test} from 'node:test';
import assert from 'node:assert/strict';
import {visibleEvent,dragRacing} from './event-visibility.mjs';

for(const title of ['Celebrity Drag Match','The Ultimate Drag Experience','Christmas is a Drag','Drag Progeny, The Naughty List','Circus Performances, Drag, and Clowns!', 'Drag Bingo','DRAG–BRUNCH','Drag queen story time','Drag Show','RuPaul’s Drag Race','Drag Race Live!','Drag Race watch party']){
  test(title,()=>{
    assert.equal(visibleEvent({title}),false);
    assert.equal(dragRacing({name:title}),false);
  });
}
for(const name of ['NHRA Nationals','Drag Races','Drag-Racing','IHRA','Dragster Finals']){
  test(name,()=>{
    assert.equal(visibleEvent({name}),true);
    assert.equal(dragRacing({name}),true);
  });
}
for(const title of ['Drag the River','Bingo','Drag Me to Hell','Imagine Dragons','The Main Drag','Race for Hope']){
  test(title,()=>{
    assert.equal(visibleEvent({title,venue_name:'Drag Show'}),true);
    assert.equal(dragRacing({title}),false);
  });
}
test('advertised competition and motorsport descriptions',()=>{
  assert.equal(visibleEvent({name:'Drag on Dodds!',program:{terms:'Drag competition hosted by a local artist'}}),false);
  assert.equal(visibleEvent({name:'Speedway',description:'Drag racing competition'}),true);
});
test('genre and recurring activity',()=>{
  assert.equal(visibleEvent({genre:'Drag Show'}),false);
  assert.equal(visibleEvent({kind:'drag_bingo'}),false);
  assert.equal(dragRacing({sub_genre:'Drag Racing'}),true);
});
