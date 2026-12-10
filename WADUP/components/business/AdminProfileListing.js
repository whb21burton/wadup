import {useEffect,useState} from 'react';
import {DetailsForm,ListingMedia} from './ListingEditor';
import {getImageContents} from '../../lib/business-menu';
import {listingRequest} from '../../lib/business-listing';

export default function AdminProfileListing({venue,session,onChange}) {
  const [listing,setListing]=useState(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [saved,setSaved]=useState(false);
  useEffect(()=>{
    let current=true;
    listingRequest(session,{action:'manage',target:venue.id}).then(result=>{
      if(!current)return;
      if(result?.admin_access)setListing(result);
      else setError('Super-admin access is required.');
    }).catch(failure=>{if(current)setError(failure.message);});
    return ()=>{current=false;};
  },[venue.id,session]);

  async function submit(action,details) {
    setBusy(true);
    setError('');
    setSaved(false);
    try {
      if(action==='upload'){
        const {file,...fields}=details;
        details={...fields,image:await getImageContents(file)};
      }
      await listingRequest(session,{action,target:venue.id,...details});
      onChange();
      setListing(await listingRequest(session,{action:'manage',target:venue.id}));
      setSaved(true);
    } catch(failure){setError(failure.message);}
    finally{setBusy(false);}
  }

  return <>
    {error&&<p role="alert">{error}</p>}
    {saved&&<p role="status">Published changes saved.</p>}
    {!listing&&!error&&<p role="status">Loading published listing…</p>}
    {listing?.admin_access&&<>
      <ListingMedia listing={listing} submit={submit} busy={busy} slots={['cover','gallery']}/>
      {['description','phone','website'].some(key=>Object.hasOwn(listing.content,key))&&
        <DetailsForm key={listing.revision} listing={{...listing,content:{description:venue.description,phone:venue.phone,website:venue.website,...listing.content}}} submit={submit} busy={busy}/>}
    </>}
  </>;
}
