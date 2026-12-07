import {useState} from 'react';
import {supabase} from '../lib/supabase';

export default function FoodRatingPhoto({rating,token,onUploaded}) {
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const url = rating.photo_path && supabase.storage.from('food-rating-photos').getPublicUrl(rating.photo_path).data.publicUrl;

  function upload(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size>2*1024*1024) { setError('Choose a photo under 2 MB.'); return; }
    setError('');
    setBusy(true);
    const reader = new FileReader();
    reader.onerror = () => {setBusy(false);setError('Could not read this photo.');};
    reader.onload = async () => {
      try {
        const response = await fetch('/api/reviews/food-photo',{
          method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
          body:JSON.stringify({ratingId:rating.id,image:String(reader.result).split(',')[1]}),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Could not add the photo.');
        onUploaded(data.photo_path);
      } catch (failure) {setError(failure.message);}
      finally {setBusy(false);}
    };
    reader.readAsDataURL(file);
  }
  return <div>
    {url && <div className="review-photos"><img src={url} alt={rating.specialty+' from this visit'} loading="lazy"/></div>}
    {token && <div className="auth-form profile-edit-form">
      <label htmlFor={'food-photo-'+rating.id}>{url?'Replace':'Add'} original {rating.specialty} photo</label>
      <input id={'food-photo-'+rating.id} type="file" accept="image/jpeg,image/png,image/webp" onChange={upload} disabled={busy}/>
    </div>}
    {error && <div className="auth-error" role="alert">{error}</div>}
  </div>;
}
