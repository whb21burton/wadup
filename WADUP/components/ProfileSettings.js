import {useState} from 'react';

export default function ProfileSettings({profile, token, onUpdate}) {
  const [form, setForm] = useState({display_name:profile.display_name || '', biography:profile.biography || '', public_hometown:profile.public_hometown || ''});
  const [message,setMessage] = useState('');
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);

  async function submit(path, method, body, confirmation) {
    setMessage('');
    setError('');
    setBusy(true);
    try {
      const result = await fetch(path,{method,headers:{Authorization:`Bearer ${token}`, 'Content-Type':'application/json'},body:body && JSON.stringify(body)});
      const data = await result.json();
      if (!result.ok) throw new Error(data.error || 'Could not save your changes.');
      onUpdate(data);
      setMessage(confirmation);
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  function setField(event) {
    const {name,value} = event.target;
    setForm(previous => ({...previous,[name]:value}));
  }

  function upload(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    event.target.value = '';
    if (file.size > 2 * 1024 * 1024) { setError('Choose a picture under 2 MB.'); return; }
    const reader = new FileReader();
    reader.onload = () => submit('/api/profile/avatar','POST',{image:String(reader.result).split(',')[1]},'Profile picture updated.');
    reader.onerror = () => setError('Could not read the selected picture.');
    reader.readAsDataURL(file);
  }

  return (
    <form className="auth-form profile-edit-form" onSubmit={event => {event.preventDefault(); submit('/api/profile/settings','PATCH',form,'Profile saved.');}}>
      <label htmlFor="profile-display-name">Display name</label>
      <input id="profile-display-name" name="display_name" maxLength={60} value={form.display_name} onChange={setField} />
      <label htmlFor="profile-hometown">Public hometown</label>
      <input id="profile-hometown" name="public_hometown" maxLength={100} value={form.public_hometown} onChange={setField} />
      <label htmlFor="profile-biography">Biography</label>
      <textarea id="profile-biography" name="biography" rows={4} maxLength={500} value={form.biography} onChange={setField} />
      <button className="auth-submit" type="submit" disabled={busy}>Save profile</button>
      <label htmlFor="profile-picture">Profile picture</label>
      <input id="profile-picture" type="file" accept="image/jpeg,image/png,image/webp" onChange={upload} disabled={busy} />
      {profile.avatar_path && <button type="button" className="auth-link" disabled={busy} onClick={() => submit('/api/profile/avatar','DELETE',null,'Profile picture removed.')}>Remove profile picture</button>}
      {error && <div className="auth-error" role="alert">{error}</div>}
      {message && <div className="auth-info" role="status">{message}</div>}
    </form>
  );
}
