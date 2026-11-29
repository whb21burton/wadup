import sharp from 'sharp';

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
