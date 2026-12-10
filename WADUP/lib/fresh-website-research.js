import {navigateVenueWebsite} from './website-navigation.js';
import {researchWebsite} from './website-research.js';

// The supplied visitor may be the supervised browser or an approved HTTP
// acquisition transport. It must check scope and permissions before reading.
export async function collectVenueResearch({homepage,location,venue,allowedOrigins,visit,lessons=[],maxPages=5,checkedOn,existing}){
  const trace=await navigateVenueWebsite({homepage,location,allowedOrigins,visit,lessons,maxPages,collectAfterBranch:true});
  const documents=trace.documents.flatMap(({url,document})=>{
    if(document.access!=='permitted'||!['html','text','ical','jsonld','notes'].includes(document.format))return [];
    return [{...document,url}];
  });
  const sources=documents.map(({url,channel})=>({url,channel}));
  return {
    home:trace.home,branch:trace.branch,paths:trace.paths,elapsedMs:trace.elapsedMs,
    findings:researchWebsite({venue:{...venue,sources},documents,checkedOn,existing}),
  };
}
