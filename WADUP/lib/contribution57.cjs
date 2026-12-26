const sharp=require('sharp');
exports.cleanPhoto=async function(raw) {
 if(typeof raw!=='string'||raw.length>3800000||!/^[a-zA-Z0-9+/]+={0,2}$/.test(raw)) throw Error('size');
 const input=Buffer.from(raw,'base64');
 if(input.length>2800000||!['ffd8ff','89504e','524946'].includes(input.subarray(0,3).toString('hex')))throw Error('type');
 const image=sharp(input,{limitInputPixels:20000000,failOn:'warning'});
 const meta=await image.metadata();
 if(!['jpeg','png','webp'].includes(meta.format)||meta.pages>1||Math.min(meta.width,meta.height)<320||Math.max(meta.width,meta.height)/Math.min(meta.width,meta.height)>3) throw Error('image');
 const data=await image.rotate().resize(1024,1024,{fit:'inside',withoutEnlargement:true}).flatten({background:'#fff'}).webp({quality:78}).toBuffer();
 if(data.length>150000||data.length<1000) throw Error('optimized size');
 return data.toString('base64');
};
