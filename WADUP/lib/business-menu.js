export async function menuRequest(session,body) {
  const response=await fetch('/api/business/menu',{
    method:'POST',headers:{Authorization:`Bearer ${session.access_token}`,'Content-Type':'application/json'},
    body:JSON.stringify(body),
  });
  const data=await response.json();
  if (!response.ok) throw new Error(data.error || 'The menu is unavailable.');
  return data.result;
}

export function menuPrice(cents) {
  return cents==null ? '' : new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100);
}

export function getImageContents(file) {
  if (file.size>2*1024*1024) throw new Error('Choose an image under 2 MB.');
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(String(reader.result).split(',')[1]);
    reader.onerror=()=>reject(new Error('Could not read the image.'));
    reader.readAsDataURL(file);
  });
}
