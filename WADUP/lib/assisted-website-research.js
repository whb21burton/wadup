import {researchWebsite} from './website-research.js';

const proposalTypes=new Set(['event','series','closed_day','complex']);
const privateResult='private_review';
const normalize=value=>value.replace(/\s+/g,' ').trim();
const nonweekly=/\b(?:every other week|every other (?:sun|mon|tues|wednes|thurs|fri|satur)day|of (?:each|the|every) month|once a month|monthly)\b|\b(?:first|second|third|fourth|fifth|last|1st|2nd|3rd|4th|5th)\s+(?:sun|mon|tues|wednes|thurs|fri|satur)day\b/i;

// The operator supplies permitted visible text and separately generated proposals.
// A matching excerpt is a review aid, never evidence that the proposed facts are correct.
export function reviewAssistedWebsiteProposals({venue,documents,proposals,checkedOn,existing=[],verifyTicket}){
  const permitted=new Map(documents.filter(doc=>doc.access==='permitted'
    &&venue.sources?.some(source=>source.url===doc.url&&source.channel===doc.channel)
    &&(Array.isArray(doc.blocks)?doc.blocks.length<=400:true)
    &&(typeof doc.visibleText==='string'&&doc.visibleText.length<=100_000 || Array.isArray(doc.blocks)))
    .map(doc=>[doc.url,{...doc,visibleText:normalize(doc.visibleText??''),
      blocks:Array.isArray(doc.blocks)?new Map(doc.blocks.map((block,position)=>[block?.id,{...block,position}]).filter(([id,block])=>
        typeof id==='string'&&typeof block.text==='string'&&block.text.length<=1600)):null}]));
  const grouped=new Map(),citations=[],rejected=[];

  for(const [index,proposal] of proposals.slice(0,100).entries()){
    const doc=permitted.get(proposal?.url);
    const excerpt=typeof proposal?.excerpt==='string'?normalize(proposal.excerpt):'';
    const observation=proposal?.observation;
    const ids=proposal?.blockIds;
    const cited=doc?.blocks&&Array.isArray(ids)&&ids.length>0&&ids.length<=12&&new Set(ids).size===ids.length
      ?ids.map(id=>doc.blocks.get(id)):[];
    if(!doc){rejected.push({index,reason:'unverified_evidence_page'});continue;}
    if(doc.blocks&&(!cited.length||!cited.every((block,index)=>block&&(!index||block.position>cited[index-1]?.position)))){
      rejected.push({index,reason:'invalid_evidence_block_ids'});continue;
    }
    const evidenceText=doc.blocks?normalize(cited.map(block=>block.text).join(' ')):doc.visibleText;
    if(excerpt.length<15||excerpt.length>500||!evidenceText.includes(excerpt)){
      rejected.push({index,reason:'unverified_excerpt'});continue;
    }
    if(!proposalTypes.has(observation?.type)){
      rejected.push({index,reason:'unsupported_observation'});continue;
    }
    const scheduleContext=[evidenceText,...cited.flatMap(block=>Array.isArray(block.headings)?block.headings:[])].join(' ');
    if(observation.type==='series'&&observation.recurrence==='weekly'&&nonweekly.test(scheduleContext)){
      rejected.push({index,reason:'nonweekly_evidence_for_weekly_series'});continue;
    }
    if((observation.type==='event'||observation.type==='series'&&observation.kind!=='business_hours')&&doc.blocks){
      const after=[...doc.blocks.values()][cited.at(-1)?.position+1];
      const sameHeading=after&&JSON.stringify(after.headings??[])===JSON.stringify(cited.at(-1)?.headings??[]);
      const locationContext=[scheduleContext,sameHeading?after.text:''].join(' ');
      const namedLocation=locationContext.match(/\b(?:at|on) (?:the )?([A-Z][\p{L}'’-]*(?: [A-Z][\p{L}'’-]*){0,4} (?:Square|Park|Plaza|Library|Stadium|Arena|Theatre|Theater|Museum))\b/u)?.[1];
      if(namedLocation&&!normalize(venue.label??'').toLowerCase().includes(namedLocation.toLowerCase())){
        rejected.push({index,reason:'schedule_venue_attribution_unverified'});continue;
      }
    }
    const ticket=observation.ticket;
    if(ticket&&(typeof ticket!=='string'||!excerpt.includes(ticket)&&!cited.some(block=>Array.isArray(block?.links)&&block.links.some(link=>link?.url===ticket&&/\b(?:tickets?|admission)\b/i.test(link.text))))){
      rejected.push({index,reason:'unverified_ticket_link'});continue;
    }
    if(ticket&&verifyTicket&&!verifyTicket(ticket)){
      rejected.push({index,reason:'unapproved_ticket_destination'});continue;
    }
    if(!grouped.has(doc.url))grouped.set(doc.url,{url:doc.url,channel:doc.channel,access:'permitted',format:'notes',observations:[]});
    grouped.get(doc.url).observations.push(observation);
    citations.push({index,url:doc.url,excerpt,observation,...(doc.blocks?{blockIds:ids}:{})});
  }
  return {status:privateResult,citations,rejected,findings:researchWebsite({venue,checkedOn,existing,documents:[...grouped.values()]})};
}
