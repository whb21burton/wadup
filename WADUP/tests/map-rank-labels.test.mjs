import test from 'node:test';
import assert from 'node:assert/strict';
import {mapRankCandidates, nationalHappeningView, separateRankLabels} from '../lib/map-rank-labels.js';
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

test('overlapping ranked pills separate deterministically without moving their anchors',()=>{
  const make=rank=>{
    const pill={style:{removeProperty(k){delete this[k]}},getBoundingClientRect:()=>({top:50,height:20,width:80,right:120,left:40})};
    return {type:'venue',tier:'ranked',rank,happeningMode:true,el:{querySelector:()=>pill},pill};
  };
  const leaders=[make(3),make(1),make(2)];
  for(let pass=0;pass<2;pass++) {
    separateRankLabels(leaders);
    assert.deepEqual(leaders.map(p=>p.pill.style.top),['-48px',undefined,'-24px']);
  }
});

test('only ranked shows have names and a compact label opens its own later show',()=>{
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
    assert.equal(pins[0].pill.style.display,'none');
    assert.equal(pins[1].pill.style.display,'');
    assert.equal(pins[1].pill.style.left,'calc(100% + 6px)');
    assert.equal(pins[1].el.style['--wu-map-emoji'],'24px');
    winners.clear();
    draw(16);
    assert.ok(pins.every(pin=>pin.pill.style.display==='none'));
    assert.equal(pins[1].el.style['--wu-map-emoji'],'14px');
  }finally{global.document=before;}
});
