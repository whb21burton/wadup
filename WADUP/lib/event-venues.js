// Venue identities are independent of ticket-provider IDs.
// Coordinates must be verified before being used to replace source coordinates.
export const EVENT_VENUES = [
 {id:'chattanooga-the-signal',name:'The Signal',city:'Chattanooga',state:'TN',type:'music',emoji:'🎵',website:'https://www.thesignaltn.com/',scheduleUrl:'https://www.thesignaltn.com/tickets',aliases:['The Signal','The Signal - Concert Hall'],location:{lat:35.0383586,lng:-85.3059876,address:'21 Choo Choo Ave',status:'official-map'}},
 {id:'atlanta-alliance-theatre',name:'Alliance Theatre',city:'Atlanta',state:'GA',type:'theater',emoji:'🎭',website:'https://www.alliancetheatre.org/',scheduleUrl:'https://www.alliancetheatre.org/shows/?season_status=upcoming',aliases:['Alliance Theatre','Alliance Theatre - Coca-Cola Stage'],location:{lat:33.797401,lng:-84.386803,address:'1280 Peachtree St NE',status:'source-consensus'}},
{"id":"chattanooga-tivoli","name":"Tivoli Theatre","city":"Chattanooga","state":"TN","type":"theater","emoji":"🎭","website":"https://tivolichattanooga.com/","scheduleUrl":"https://tivolichattanooga.com/upcoming-events","sharedSchedule":true,"aliases":["Tivoli Theatre","The Tivoli Theatre"],"location":{"lat":35.04778,"lng":-85.31028,"address":"709 Broad Street","status":"historic-register-location"}},
{"id":"chattanooga-walker","name":"Walker Theatre","city":"Chattanooga","state":"TN","type":"theater","emoji":"🎭","website":"https://tivolichattanooga.com/","scheduleUrl":"https://tivolichattanooga.com/upcoming-events","sharedSchedule":true,"aliases":["Walker Theatre","The Walker Theatre"],"location":{"lat":35.048049,"lng":-85.305659,"address":"399 McCallie Avenue","status":"source-consensus"}},
{"id":"chattanooga-songbirds","name":"Songbirds","city":"Chattanooga","state":"TN","type":"music","emoji":"🎵","website":"https://venue.songbirds.org/","scheduleUrl":"https://venue.songbirds.org/concert-schedule/","aliases":["Songbirds","Songbirds Guitar Museum"],"legacyVenueId":"4352828a-d448-4e40-9827-94942784e5ff","location":{"lat":35.0369013,"lng":-85.309656,"address":"206 W Main St","status":"wadup-venue"}},
{"id":"atlanta-fox","name":"Fox Theatre","city":"Atlanta","state":"GA","type":"theater","emoji":"🎭","website":"https://www.foxtheatre.org/","scheduleUrl":"https://www.foxtheatre.org/events","aliases":["Fox Theatre","Fox Theatre Atlanta","Fox Theatre - Atlanta"],"location":{"lat":33.7714,"lng":-84.377403,"address":"660 Peachtree St NE","status":"ticketmaster-atlanta"}},
{"id":"atlanta-tabernacle","name":"Tabernacle","city":"Atlanta","state":"GA","type":"music","emoji":"🎵","website":"https://www.tabernacleatl.com/","ticketHost":"www.ticketmaster.com","fallbackScheduleUrl":"https://www.livenation.com/venue/KovZpaFEZe/tabernacle-presented-by-ithink-financial-events","aliases":["Tabernacle","The Tabernacle","Tabernacle Presented by iTHINK Financial"],"location":{"lat":33.758688,"lng":-84.391449,"address":"152 Luckie St NW","status":"ticketmaster-atlanta"}},
{"id":"atlanta-eastern","name":"The Eastern","city":"Atlanta","state":"GA","type":"music","emoji":"🎵","website":"https://www.easternatl.com/","aliases":["The Eastern","The Eastern-GA"],"location":{"lat":33.745941,"lng":-84.360993,"address":"777 Memorial Dr SE Building C","status":"ticketmaster-atlanta"}}
];
const normalize=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
export function matchEventVenue(event) {
 const name=normalize(event.venue_name||event.venueName);
 return EVENT_VENUES.find(v=>normalize(v.city)===normalize(event.city)&&normalize(v.state)===normalize(event.state)&&v.aliases.some(a=>normalize(a)===name))||null;
}

export function eventPresenceVenueId(event, venues) {
 if (event.program) return null;
 const reference = EVENT_VENUES.find(venue=>venue.id===event.venueId);
 const name = event.venueName || reference?.name;
 if (!name || event.lat==null || event.lng==null) return null;
 const matches = venues.filter(venue=>{
  if (venue.lat==null || venue.lng==null || normalize(venue.city)!==normalize(event.city) ||
      normalize(venue.state)!==normalize(event.state)) return false;
  const sameName = reference
    ? venue.id===reference.legacyVenueId || reference.aliases.some(alias=>normalize(alias)===normalize(venue.name))
    : normalize(venue.name)===normalize(name);
  return sameName && Math.hypot(Number(venue.lat)-Number(event.lat),Number(venue.lng)-Number(event.lng))<0.004;
 });
 return matches.length===1 ? matches[0].id : null;
}
