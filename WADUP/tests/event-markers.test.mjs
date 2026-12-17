import test from 'node:test';
import assert from 'node:assert/strict';
import {layoutEventStacks,ticketmasterOnDay} from '../lib/event-stack.js';
test('ticket badge follows seller and date, including affiliate links',()=>{
 const url='https://www.ticketmaster.com/event/ABC';
 const event={showings:[{dateStr:'a',officialUrl:url},{dateStr:'b',url:'https://www.ticketweb.com/event/ABC'}]};
 assert.equal(ticketmasterOnDay(event,'a'),true);
 assert.equal(ticketmasterOnDay(event,'b'),false);
 assert.equal(ticketmasterOnDay({url:'https://ticketmaster.evyy.net/c/APP/264167/4272?u='+encodeURIComponent(url)},'a'),true);
 assert.equal(ticketmasterOnDay({url:'https://ticketmaster.com.example.org/event/ABC'},'a'),false);
});
test('a single event retains its clickable name and emoji at normal zoom',()=>{
 const content={style:{},querySelector:()=>null};
 const el={style:{},firstElementChild:content,querySelector:()=>null};
 layoutEventStacks([{el,event:{name:'Music'},id:'1'}],{getZoom:()=>12},'day');
 assert.equal(content.style.display,'flex');
});
