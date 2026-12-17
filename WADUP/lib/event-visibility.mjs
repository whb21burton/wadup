// Only evaluate advertised programming. Ignore venue and personal attributes.
function fields(row) {
  return [row.name,row.title,row.event_type,row.kind,row.genre,row.sub_genre,row.subGenre,row.program?.title,row.program?.terms,row.terms,row.description]
    .filter(value=>typeof value==='string')
    .map(value=>value.normalize('NFKC').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim());
}

const performance = /\b(?:drag (?:competitions?|experience|match|progeny|and clowns|queens?|kings?|shows?|brunch(?:es)?|bingo|cabaret|revue|performances?|artists?|ball|night|pageant|story ?time|trivia|karaoke|dinner|burlesque|extravaganza)|in drag|is a drag|ru ?paul(?: s)? drag race|drag race (?:live|watch party|viewing party|all stars|werq the world))\b/;
const racing = /\b(?:nhra|ihra|drag ?(?:races?|racing|racers?|strip|cars?|bikes?|trucks?|boats?|nationals|radial)|dragsters?)\b/;

export function visibleEvent(row) {
  return !fields(row).some(value=>performance.test(value) || value==='drag');
}

export function dragRacing(row) {
  return visibleEvent(row) && fields(row).some(value=>racing.test(value));
}
