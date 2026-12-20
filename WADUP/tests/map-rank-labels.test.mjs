import test from 'node:test';
import assert from 'node:assert/strict';
import {mapRankCandidates, nationalHappeningView, rankLayer} from '../lib/map-rank-labels.js';
import {layoutEventPins} from '../lib/event-stack.js';

test('rank each eligible scheduled show and only the selected ticket date, preserving popup identities',()=>{
  const venue={id:'club',name:'Club',lat:35,lng:-85};
  const rows=[{id:'trivia',title:'Trivia',event_type:'trivia'},{id:'concert',title:'Concert',event_type:'live_music'}];
  const showings=['Fri','Sat'].map(day=>({id:'tm_'+day,dateStr:day,name:'Show',segment:'Music'}));
  const pool=mapRankCandidates([venue],new Map([[venue.id,rows]]),[{id:'tm_Fri',showings}],'Sat',(s,d)=>s.dateStr===d);
  assert.deepEqual(pool.map(({pin,entry})=>[pin,entry.id,entry.day,entry.category]),[
    ['club','trivia','Sat','trivia'],['club','concert','Sat','live_music'],['tm_Fri','tm_Sat','Sat','Music'],
  ]);
  assert.equal(pool[1].show,rows[1]);
  assert.equal(pool[2].show,showings[1]);
});

test('wide views collapse duplicate bills without treating a local date-line viewport as national',()=>{
  assert.equal(nationalHappeningView({north:50,south:25,east:-70,west:-120}),true);
  assert.equal(nationalHappeningView({north:36,south:35,east:-179,west:179}),false);
});

test('higher ranks paint over lower ranks in every category',()=>{
  const layers=[1,2,3,4,5].map(rankLayer);
  assert.ok(layers.every((z,i)=>z>900 && (!i || z<layers[i-1])));
});

function ticketFixture(){
  const selected=[];
  const doc={createElement:()=>({style:{},querySelector:()=>null})};
  const create=(id,timeStr)=>{
    const pill={style:{},firstElementChild:{},replaceChildren(n){this.firstElementChild=n},appendChild(n){this.firstElementChild=n}};
    const glyph={replaceChildren(n){this.firstElementChild=n},set textContent(v){this.firstElementChild=null}};
    const root={style:{},querySelector:k=>({'.wu-pill':pill,'.wu-tail':{style:{}},'.wu-tm-attached-emoji':glyph})[k]};
    const el={firstElementChild:root,ownerDocument:doc,setAttribute(){},dataset:{},classList:{contains(){return false}},
      style:{setProperty(k,v){this[k]=v},removeProperty(k){delete this[k]}}};
    return {id,lat:35,lng:-85,el,pill,icon:'🎵',openRanked:id=>selected.push(id),event:{venueId:'venue',name:id,dateStr:'day',timeStr}};
  };
  return {create,doc,selected};
}

test('nearby distinct ranked shows stay anchored through redraws and rank changes',()=>{
  const {create,doc}=ticketFixture();
  const pins=[create('a','14:00'),create('b','20:00')];
  pins[1].lng+=0.00002;
  pins[1].event.venueId='other';
  const before=global.document;
  try {
    global.document=doc;
    for(const zoom of [10,12,16,12,10]){
      const ranks=zoom===16?[1,3]:[3,1];
      const winners=new Map(pins.map(({id},i)=>[id,{rank:ranks[i],name:id}]));
      layoutEventPins(pins,{getZoom:()=>zoom},'day',[],winners,rank=>({prefix:'#'+rank}));
      pins.forEach(({el,pill},i)=>{
        assert.equal(el.firstElementChild.style.translate,'none');
        assert.equal(pill.style.top,'');
        assert.equal(pill.style.left,'');
        assert.equal(pill.style.display,'');
        assert.equal(Number(el.style.zIndex),rankLayer(ranks[i]));
      });
    }
  } finally {global.document=before;}
});

test('compact label opens its own show and expanded rows include unranked names',()=>{
  const {create,doc,selected}=ticketFixture();
  const pins=[create('film','14:00'),create('music','20:00')];
  const winners=new Map([['music',{rank:3,name:'Music'}]]);
  const draw=zoom=>layoutEventPins(pins,{getZoom:()=>zoom},'day',[],winners,()=>({prefix:'#3'}));
  const before=global.document;
  try{
    global.document=doc;draw(12);
    assert.equal(pins[0].compactEvents.length,2);
    assert.equal(pins[0].pill.firstElementChild.textContent,'#3 Music');
    pins[0].pill.firstElementChild.onclick({stopPropagation(){}});
    assert.deepEqual(selected,['music']);
    draw(16);
    assert.equal(pins[0].pill.style.display,'');
    assert.equal(pins[1].pill.style.display,'');
    assert.equal(pins[1].pill.style.left,'calc(100% + 6px)');
    assert.equal(pins[1].el.style['--wu-map-emoji'],'calc(24px * var(--wu-density,1))');
    winners.clear();
    draw(16);
    assert.ok(pins.every(pin=>pin.pill.style.display===''));
    assert.equal(pins[1].el.style['--wu-map-emoji'],'calc(14px * var(--wu-density,1))');
  }finally{global.document=before;}
});

test('all three neighborhood titles stay visible to the right with one rank and a wrapped title',()=>{
  const {create,doc}=ticketFixture();
  const pins=[create('Pete Malinverni Trio','19:30'),create('Caelan Cardello Trio','21:00'),create('Solo Piano with Janice Friedman','23:55')];
  pins[2].pill.offsetHeight=48;
  const before=global.document;
  try{
    global.document=doc;
    const winners=new Map([[pins[1].id,{rank:1,name:pins[1].id}]]);
    for(const zoom of [14,15,20,12,16]){
      layoutEventPins(pins,{getZoom:()=>zoom},'day',[],winners,()=>({prefix:'#1'}));
      const shown=pins.filter(p=>p.el.style.display!=='none'&&p.pill.style.display!=='none');
      assert.equal(shown.length,zoom<15?1:3);
      if(zoom<15)continue;
      assert.equal(shown.filter(p=>p.happeningRank).length,1);
      assert.ok(shown.every(p=>p.pill.style.left==='calc(100% + 6px)'));
      const ys=shown.map(p=>parseFloat(p.el.firstElementChild.style.translate.split(' ')[1]));
      assert.ok(ys[2]-ys[1]>=44);
    }
  }finally{global.document=before;}
});
