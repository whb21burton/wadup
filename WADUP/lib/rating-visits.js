export const ratingVisitFields = 'id,user_id,venue_id,kind,specialty,rating_day,score,content,created_at,photo_path';

export function formatRatingVisits(visits,legacy) {
  const grouped = new Map();
  for (const visit of visits || []) {
    const key = [visit.user_id,visit.venue_id,visit.kind,visit.rating_day].join(':');
    if (!grouped.has(key)) grouped.set(key,{...visit,visitRating:true,overall_rating:null,subcategory_ratings:{},foodVisits:[],visitIds:[]});
    const entry = grouped.get(key);
    entry.visitIds.push(visit.id);
    if (visit.specialty) {
      entry.subcategory_ratings[visit.specialty] = visit.score;
      entry.foodVisits.push({id:visit.id,specialty:visit.specialty,photo_path:visit.photo_path});
    }
    else {
      entry.overall_rating = Number(visit.score);
      entry.content = visit.content || entry.content;
    }
  }
  return [...grouped.values(),...(legacy || [])].sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at));
}
