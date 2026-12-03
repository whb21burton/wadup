import {useEffect,useState} from 'react';
import Head from 'next/head';
import Link from 'next/link';
import {supabase} from '../../lib/supabase';
import {businessDevelopmentEnabled} from '../../lib/business-development';
import {listingRequest} from '../../lib/business-listing';
import {ListingEditor} from '../../components/business/ListingEditor';

export function getServerSideProps({query}) {
  if (!businessDevelopmentEnabled || process.env.VERCEL_ENV==='production' ||
      typeof query.venue!=='string' || !/^[a-f0-9-]{36}$/i.test(query.venue)) return {notFound:true};
  return {props:{venue:query.venue}};
}

function ResponseForm({review,submit,busy}) {
  return <form className="auth-form profile-edit-form" onSubmit={event=>{
    event.preventDefault();
    const content=new FormData(event.currentTarget).get('response');
    submit('respond',{target_kind:review.kind,target_id:review.id,content});
  }}>
    <label>Verified business response<textarea name="response" maxLength={2000} required defaultValue={review.response ?? ''}/></label>
    <p>Keep the response public and avoid personal or identifying information.</p>
    <button disabled={busy} className="auth-submit">Publish response</button>
  </form>;
}

function ReportForm({kind,id,submit,busy}) {
  return <details>
    <summary>Report for moderation</summary>
    <form className="auth-form profile-edit-form" onSubmit={event=>{
      event.preventDefault();
      const form=event.currentTarget;
      submit('report',{target_kind:kind,target_id:id,reason:new FormData(form).get('reason')});
    }}>
      <label>Report reason<textarea name="reason" minLength={5} maxLength={500} required/></label>
      <button disabled={busy} className="auth-submit">Submit report</button>
    </form>
  </details>;
}

function AdminListingReview({listing,submit,busy}) {
  return <section>
    <h2>WADUP review</h2>
    {listing.requests.filter(request=>request.status==='pending').map(request=><article key={request.id} className="browse-card">
      <h3>Pending listing change</h3>
      <dl>
        <dt>Name</dt><dd>{request.changes.name}</dd>
        <dt>Address</dt><dd>{request.changes.address}</dd>
        <dt>Coordinates</dt><dd>{request.changes.lat}, {request.changes.lng}</dd>
        <dt>Categories</dt><dd>{request.changes.categories.join(', ')}</dd>
      </dl>
      <form className="auth-form profile-edit-form" onSubmit={event=>{
        event.preventDefault();
        const reason=new FormData(event.currentTarget).get('reason');
        submit(event.nativeEvent.submitter.value,{request_id:request.id,reason});
      }}>
        <label>Decision reason<textarea name="reason" minLength={5} maxLength={500} required/></label>
        <button className="auth-submit" disabled={busy} value="approve_identity">Approve identity change</button>
        <button className="auth-submit" disabled={busy} value="reject_identity">Reject identity change</button>
      </form>
    </article>)}
    <h3>Listing revisions</h3>
    {listing.history.length===0 && <p>No listing revisions.</p>}
    {listing.history.map(entry=><details key={entry.id}>
      <summary>{entry.action.replaceAll('_',' ')} · {new Date(entry.created_at).toLocaleString()}</summary>
      <p>Editor account ID {entry.actor}</p>
      <pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{JSON.stringify({previous:entry.previous,current:entry.current},null,2)}</pre>
      {['publish','restore'].includes(entry.action) &&
        <button className="auth-link" disabled={busy}
          onClick={()=>submit('restore',{revision:listing.revision,change_id:entry.id})}>Restore previous listing details</button>}
      {entry.action==='approve_identity' &&
        <button className="auth-link" disabled={busy}
          onClick={()=>submit('restore_identity',{change_id:entry.id})}>Reverse approved identity change</button>}
    </details>)}
    <h3>Customer content reports</h3>
    {listing.reports.length===0 && <p>No business reports for this location.</p>}
    {listing.reports.map(report=><p key={report.id}>{report.target_kind} · {report.target_id} · {report.reason}</p>)}
  </section>;
}

function BusinessListing({venue,session}) {
  const [listing,setListing]=useState(null);
  const [error,setError]=useState('');
  const [status,setStatus]=useState('');
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    let current=true;
    listingRequest(session,{action:'manage',target:venue})
      .then(data=>{if(current)setListing(data);})
      .catch(failure=>{if(current)setError(failure.message);});
    return ()=>{current=false;};
  },[session,venue]);
  async function submit(action,details) {
    setBusy(true);
    setError('');
    setStatus('');
    try {
      if (action==='upload') {
        const {file,...fields}=details;
        if (file.size>2*1024*1024) throw new Error('Choose an image under 2 MB.');
        const image=await new Promise((resolve,reject)=>{
          const reader=new FileReader();
          reader.onload=()=>resolve(String(reader.result).split(',')[1]);
          reader.onerror=()=>reject(new Error('Could not read the image.'));
          reader.readAsDataURL(file);
        });
        details={...fields,image};
      }
      await listingRequest(session,{action,target:venue,...details});
      setListing(await listingRequest(session,{action:'manage',target:venue}));
      setStatus(action==='request_identity'?'Identity change submitted for review.':
        action==='report'?'Report submitted for moderation.':'Business listing updated.');
    } catch (failure) {setError(failure.message);}
    finally {setBusy(false);}
  }
  const canEdit=['owner','manager'].includes(listing?.member_role);
  return <>
    {error && <p role="alert">{error}</p>}
    {status && <p role="status">{status}</p>}
    {!listing&&!error && <p role="status">Loading business listing…</p>}
    {listing && <>
      <h2>{listing.name}</h2>
      <p><Link href={`/venue/${venue}`}>Preview public listing</Link></p>
      {listing.admin_access && listing.identity.categories?.includes('restaurant') &&
        <p><Link href={`/business/menu?venue=${venue}`}>Review dish ranking policy</Link></p>}
      {canEdit && <>
        <ListingEditor key={`${listing.revision}-${listing.requests[0]?.status ?? ''}`} listing={listing} submit={submit} busy={busy}/>
        <section>
          <h2>Customer reviews</h2>
          {listing.reviews.length===0 && <p>No recent written reviews.</p>}
          {listing.reviews.map(review=><article key={review.kind+review.id} className="browse-card">
            <p>{review.content}</p>
            <ResponseForm review={review} submit={submit} busy={busy}/>
            <ReportForm kind={review.kind} id={review.id} submit={submit} busy={busy}/>
          </article>)}
          <h2>Customer photos</h2>
          {listing.photos.length===0 && <p>No recent customer photos.</p>}
          {listing.photos.map(photo=><article key={photo.id} className="browse-card">
            <p>{photo.caption || `Customer photo · ${new Date(photo.created_at).toLocaleDateString()}`}</p>
            <ReportForm kind="photo" id={photo.id} submit={submit} busy={busy}/>
          </article>)}
        </section>
      </>}
      {listing.admin_access && <AdminListingReview listing={listing} submit={submit} busy={busy}/>}
      {!canEdit&&!listing.admin_access && <p>Your location role includes dashboard access. Ask the owner to manage listing changes.</p>}
    </>}
  </>;
}

export default function ListingPage({venue}) {
  const [session,setSession]=useState(undefined);
  useEffect(()=>{
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,active)=>setSession(active));
    return ()=>subscription.unsubscribe();
  },[]);
  return <main className="browse-page">
    <Head><title>Manage Business Listing — WADUP</title><meta name="robots" content="noindex,nofollow"/></Head>
    <header className="browse-header">
      <Link href="/business" className="venue-back-btn" aria-label="Back to My Businesses">←</Link>
      <h1>Manage Business Listing</h1>
    </header>
    {session===undefined ? <p role="status">Loading account…</p> : session
      ? <BusinessListing key={session.user.id+venue} venue={venue} session={session}/>
      : <p>Sign in to manage a listing. <Link href="/">Return to WADUP</Link></p>}
  </main>;
}
