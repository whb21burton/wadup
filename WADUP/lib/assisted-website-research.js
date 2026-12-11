import {researchWebsite} from './website-research.js';

const proposalTypes=new Set(['event','series','closed_day','complex']);
const privateResult='private_review';
const normalize=value=>value.replace(/\s+/g,' ').trim();

// The operator supplies permitted visible text and separately generated proposals.
// A matching excerpt is a review aid, never evidence that the proposed facts are correct.
export function reviewAssistedWebsiteProposals({venue,documents,proposals,checkedOn,existing=[]}){
  const permitted=new Map(documents.filter(doc=>doc.access==='permitted'
    &&venue.sources?.some(source=>source.url===doc.url&&source.channel===doc.channel)
    &&typeof doc.visibleText==='string'&&doc.visibleText.length<=100_000)
    .map(doc=>[doc.url,{...doc,visibleText:normalize(doc.visibleText)}]));
  const grouped=new Map(),citations=[],rejected=[];

  for(const [index,proposal] of proposals.slice(0,100).entries()){
    const doc=permitted.get(proposal?.url);
    const excerpt=typeof proposal?.excerpt==='string'?normalize(proposal.excerpt):'';
    const observation=proposal?.observation;
    if(!doc||excerpt.length<15||excerpt.length>500||!doc.visibleText.includes(excerpt)){
      rejected.push({index,reason:'unverified_excerpt'});continue;
    }
    if(!proposalTypes.has(observation?.type)){
      rejected.push({index,reason:'unsupported_observation'});continue;
    }
    const ticket=observation.ticket;
    if(ticket&&(typeof ticket!=='string'||!excerpt.includes(ticket))){
      rejected.push({index,reason:'unverified_ticket_link'});continue;
    }
    if(!grouped.has(doc.url))grouped.set(doc.url,{url:doc.url,channel:doc.channel,access:'permitted',format:'notes',observations:[]});
    grouped.get(doc.url).observations.push(observation);
    citations.push({index,url:doc.url,excerpt,observation});
  }
  return {status:privateResult,citations,rejected,findings:researchWebsite({venue,checkedOn,existing,documents:[...grouped.values()]})};
}
