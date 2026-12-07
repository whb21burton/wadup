import {useEffect,useState} from 'react';
import Head from 'next/head';
import Link from 'next/link';
import {supabase} from '../../lib/supabase';
import {businessDevelopmentEnabled} from '../../lib/business-development';
import {businessMediaUrl} from '../../lib/business-listing';
import {getImageContents,menuPrice,menuRequest} from '../../lib/business-menu';

export function getServerSideProps({query}) {
  if (!businessDevelopmentEnabled || process.env.VERCEL_ENV==='production' ||
      typeof query.venue!=='string' || !/^[a-f0-9-]{36}$/i.test(query.venue)) return {notFound:true};
  return {props:{venue:query.venue}};
}

function MenuDishForm({dish,categories,onSubmit,busy}) {
  return <form className="auth-form profile-edit-form" onSubmit={event=>{
    event.preventDefault();
    const form=new FormData(event.currentTarget);
    const price=String(form.get('price') ?? '');
    onSubmit(dish?'edit':'add',{
      name:form.get('name'),description:form.get('description'),price_cents:price?Math.round(Number(price)*100):null,
      ...(dish?{dish_id:dish.id}:{category:form.get('category')}),
    });
  }}>
    <label>Dish name<input name="name" maxLength={120} required defaultValue={dish?.name ?? ''}/></label>
    {!dish && <label>Food category<select aria-label="Food category" name="category" required defaultValue="">
      <option value="">Choose a food category</option>
      {categories.map(food=><option key={food.id} value={food.id}>{food.label}</option>)}
    </select></label>}
    <label>Description<textarea name="description" maxLength={1000} defaultValue={dish?.description ?? ''}/></label>
    <label>Price in dollars<input name="price" type="number" min={0} max={10000} step={0.01}
      defaultValue={dish?.price_cents==null?'':dish.price_cents/100}/></label>
    <button className="auth-submit" disabled={busy}>{dish?'Save dish':'Publish dish'}</button>
  </form>;
}

function Suggestion({suggestion,menu,submit,busy}) {
  const matches=menu.dishes.filter(dish=>!dish.archived_at&&dish.specialty===suggestion.specialty);
  return <article className="browse-card">
    <h3>{suggestion.name}</h3>
    <p>{suggestion.ratings} {suggestion.ratings===1?'rating':'ratings'}</p>
    <button type="button" className="auth-link" disabled={busy} onClick={()=>submit('accept',{suggestion_id:suggestion.id})}>Add suggested dish</button>
    <button type="button" className="auth-link" disabled={busy} onClick={()=>submit('dismiss',{suggestion_id:suggestion.id})}>Dismiss suggestion</button>
    {matches.length>0 && <form className="auth-form profile-edit-form" onSubmit={event=>{
      event.preventDefault();
      submit('match',{suggestion_id:suggestion.id,dish_id:new FormData(event.currentTarget).get('match')});
    }}>
      <label>Match existing dish<select aria-label="Match existing dish" name="match" required defaultValue="">
        <option value="">Choose a menu item</option>
        {matches.map(dish=><option key={dish.id} value={dish.id}>{dish.name}</option>)}
      </select></label>
      <button className="auth-submit" disabled={busy}>Match suggestion</button>
    </form>}
  </article>;
}

function MenuEditor({session,venue}) {
  const [menu,setMenu]=useState(null);
  const [categories,setCategories]=useState([]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [revision,setRevision]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    Promise.all([
      menuRequest(session,{action:'manage',target:venue}),
      fetch('/api/business/menu-categories',{signal:controller.signal}).then(response=>response.ok?response.json():null),
    ]).then(([result,catalog])=>{
      if(!controller.signal.aborted){setMenu(result);setCategories(catalog?.categories ?? []);}
    }).catch(failure=>{if(!controller.signal.aborted)setError(failure.message);});
    return ()=>controller.abort();
  },[session,venue]);

  async function submit(action,details) {
    setBusy(true);setError('');setNotice('');
    try {
      if (action==='photo') {
        const {file,dish_id}=details;
        details={dish_id,image:await getImageContents(file)};
      }
      await menuRequest(session,{action,target:venue,...details});
      setMenu(await menuRequest(session,{action:'manage',target:venue}));
      setRevision(current=>current+1);
      setNotice('Menu updated.');
    } catch (failure) {setError(failure.message);}
    finally {setBusy(false);}
  }
  return <>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {!menu&&!error && <p role="status">Loading menu…</p>}
    {menu && <>
      <h2>{menu.venue_name}</h2>
      <p><Link href={`/venue/${venue}#venue-menu-heading`}>Preview public menu</Link></p>
      {menu.can_edit && <>
        <h2>Publish a permanent dish</h2>
        <MenuDishForm key={revision} categories={categories} onSubmit={submit} busy={busy}/>
        <h2>Existing dishes</h2>
        {menu.dishes.length===0 && <p>No permanent dishes yet.</p>}
        {menu.dishes.map(dish=><details className="browse-card" key={dish.id}>
          <summary>{dish.name}{dish.price_cents!=null?' · '+menuPrice(dish.price_cents):''}{dish.archived_at?' · Archived':''}</summary>
          {dish.photo_path && <img width="120" alt={'Official photo of '+dish.name} src={businessMediaUrl(dish.photo_path)}/>}
          <MenuDishForm key={revision} dish={dish} onSubmit={submit} busy={busy}/>
          <label>Official dish photo <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={event=>{
            const file=event.target.files?.[0];
            event.target.value='';
            if(file)submit('photo',{dish_id:dish.id,file});
          }}/></label>
          <button type="button" className="auth-link" disabled={busy} onClick={()=>submit(dish.archived_at?'restore':'archive',{dish_id:dish.id})}>
            {dish.archived_at?'Restore dish':'Archive dish'}
          </button>
        </details>)}
        <h2>Customer dish suggestions</h2>
        {menu.suggestions.length===0 && <p>No pending suggestions.</p>}
        {menu.suggestions.map(suggestion=><Suggestion key={suggestion.id} suggestion={suggestion} menu={menu} submit={submit} busy={busy}/>)}
      </>}
      {menu.admin_access && <form key={revision} className="auth-form profile-edit-form" onSubmit={event=>{
        event.preventDefault();
        const minimum=new FormData(event.currentTarget).get('minimum');
        submit('set_policy',{minimum_unique_raters:minimum?Number(minimum):null});
      }}>
        <h2>Dish ranking eligibility</h2>
        <label>Minimum unique raters<input name="minimum" type="number" min={2} max={10000} defaultValue={menu.policy ?? ''}/></label>
        <p>Leave blank while the ranking threshold is undecided.</p>
        <button className="auth-submit" disabled={busy}>Save ranking threshold</button>
      </form>}
    </>}
  </>;
}

export default function BusinessMenuPage({venue}) {
  const [session,setSession]=useState(undefined);
  useEffect(()=>{
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,active)=>setSession(active));
    return ()=>subscription.unsubscribe();
  },[]);
  return <main className="browse-page">
    <Head><title>Manage Menu — WADUP</title><meta name="robots" content="noindex,nofollow"/></Head>
    <header className="browse-header">
      <Link href="/business" className="venue-back-btn" aria-label="Back to My Businesses">←</Link>
      <h1>Manage Menu</h1>
    </header>
    {session===undefined ? <p role="status">Loading account…</p> : session
      ? <MenuEditor key={session.user.id+venue} session={session} venue={venue}/>
      : <p>Sign in to manage a menu. <Link href="/">Return to WADUP</Link></p>}
  </main>;
}
