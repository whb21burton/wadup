import { requireAdmin, canEditVenueFromProfile } from './_authAdmin';
import { getRankDb } from '../../../lib/rank-server';
import { rankAdminRequest } from '../../../lib/rank-admin';

export const config = {api:{bodyParser:{sizeLimit:'8kb'}}};

export default function handler(req,res) {
  return rankAdminRequest(req,res,{getRankDb,requireAdmin,canEditVenueFromProfile,env:process.env,now:Date.now()});
}
