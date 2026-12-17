// This DEV integration uses the same RLS-protected event cache as the map.
export default function handler(req,res) {
  res.setHeader('Cache-Control','no-store');
  return res.status(410).json({error:'Use the cached event feed'});
}
