import sharp from 'sharp';
import {createHash} from 'node:crypto';

const MAX_UPLOAD = 2 * 1024 * 1024;

export async function sanitizePhoto(base64, size = 512) {
  if (typeof base64 !== 'string' || base64.length > Math.ceil(MAX_UPLOAD / 3) * 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
    throw new Error('Choose a JPEG, PNG, or WebP photo under 2 MB.');
  }
  const input = Buffer.from(base64, 'base64');
  if (input.length > MAX_UPLOAD || input.length < 16) throw new Error('Invalid photo size.');
  const image = sharp(input, {limitInputPixels: 16_000_000, failOn: 'error'});
  const metadata = await image.metadata();
  if (!['jpeg','png','webp'].includes(metadata.format) || (metadata.pages || 1) !== 1) throw new Error('Unsupported photo format.');
  return image.autoOrient().resize(size,size,{fit:'inside',withoutEnlargement:true}).webp({quality:80}).toBuffer();
}

export async function foodPhotoFingerprints(photo) {
  const thumbnail = await sharp(photo).resize(9,8,{fit:'fill'}).toColourspace('b-w').raw().toBuffer();
  let similarity = '';
  for (let y=0;y<8;y++) for (let x=0;x<8;x++) {
    similarity += thumbnail[y*9+x] > thumbnail[y*9+x+1] ? '1' : '0';
  }
  return {fingerprint:createHash('sha256').update(photo).digest('hex'),similarity};
}
