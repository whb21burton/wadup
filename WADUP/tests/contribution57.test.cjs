const test=require('node:test'),assert=require('node:assert/strict'),sharp=require('sharp');
const {cleanPhoto}=require('../lib/contribution57.cjs');
test('reject non-photo, malformed and oversized input',async()=>{
 for(const x of ['PHN2Zz4=','/9j/',null,'a'.repeat(3800001)])await assert.rejects(cleanPhoto(x));
});
test('reject tiny photos',async()=>{
 const b=await sharp({create:{width:319,height:400,channels:3,background:'red'}}).png().toBuffer();
 await assert.rejects(cleanPhoto(b.toString('base64')));
});
test('re-encode, orient, strip private metadata, deterministic duplicates',async()=>{
 const x=await sharp({create:{width:1400,height:830,channels:3,background:'white'}}).composite([{input:Buffer.from('<svg width="1400" height="830"><text x="50" y="330" font-size="128">Test only</text></svg>')}]).withMetadata({orientation:6}).jpeg().toBuffer();
 const result=await cleanPhoto(x.toString('base64'));
 assert.equal(result,await cleanPhoto(x.toString('base64')));
 const m=await sharp(Buffer.from(result,'base64')).metadata();
 assert.equal(m.format,'webp');assert.equal(m.height,1024);assert.equal(m.exif,undefined);
});
