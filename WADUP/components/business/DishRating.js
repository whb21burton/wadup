import {useEffect,useState} from 'react';
import {getImageContents,menuRequest} from '../../lib/business-menu';

export default function DishRating({venue,session,onSubmitted,onBack}) {
  const [category,setCategory]=useState('');
  const [restaurantMenu,setRestaurantMenu]=useState([]);
  const [categories,setCategories]=useState(venue.foodSpecialties ?? []);
  const [dish,setDish]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [loading,setLoading]=useState(true);
  useEffect(()=>{
    const controller=new AbortController();
    const options={signal:controller.signal};
    Promise.all([
      fetch('/api/business/menu?venue='+encodeURIComponent(venue.id),options),
      fetch('/api/business/menu-categories',options),
    ]).then(async ([menuResponse,catalogResponse])=>{
      if (!catalogResponse.ok) throw new Error('The food categories are unavailable.');
      const catalog=await catalogResponse.json();
      const menu=menuResponse.ok ? await menuResponse.json() : null;
      if (!controller.signal.aborted) {
        setCategories(catalog.categories);
        setRestaurantMenu(menu?.result?.dishes ?? []);
      }
    }).catch(failure=>{if(!controller.signal.aborted)setError(failure.message);})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[venue.id]);
  async function submit(event) {
    event.preventDefault();
    const fields=new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      const photo=fields.get('photo');
      const unlisted=String(fields.get('unlisted') ?? '').trim();
      const result=await menuRequest(session,{
        action:'rate',target:venue.id,category,dish_id:dish || null,score:Number(fields.get('score')),
        comment:String(fields.get('comment') ?? ''),
        ...(unlisted && !dish ? {unlisted_name:unlisted} : {}),
        ...(photo?.size ? {image:await getImageContents(photo)} : {}),
      });
      onSubmitted(result.venue);
    } catch (failure) {setError(failure.message);}
    finally {setBusy(false);}
  }
  return <form className="review-modal-body" onSubmit={submit}>
    <button type="button" className="auth-link" disabled={busy} onClick={onBack}>Back to overall or category review</button>
    <label>Food category<select aria-label="Food category" required value={category} onChange={event=>{setCategory(event.target.value);setDish('');}}>
      <option value="">Choose a food category</option>
      {categories.map(food=><option key={food.id} value={food.id}>{food.label}</option>)}
    </select></label>
    {category && <>
      <label>Dish<select aria-label="Dish" value={dish} onChange={event=>setDish(event.target.value)}>
        <option value="">Other / Not Listed</option>
        {restaurantMenu.filter(item=>item.specialty===category)
          .map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
      {!dish && <label>Unlisted dish name (optional)<input name="unlisted" maxLength={120}/></label>}
    </>}
    <label>Dish rating<input type="number" name="score" min={1} max={10} step={0.5} required/></label>
    <label>Original food photo (optional)<input name="photo" type="file" accept="image/jpeg,image/png,image/webp"/></label>
    <label>Written review (optional)<textarea name="comment" maxLength={4000}/></label>
    <p>Qualifying Pro Food Rater submissions need a food rating, original photo and written review.</p>
    {loading && <p role="status">Loading food choices…</p>}
    {error && <p role="alert">{error}</p>}
    <button className="auth-submit" disabled={busy||loading||!category}>Submit dish rating</button>
  </form>;
}
