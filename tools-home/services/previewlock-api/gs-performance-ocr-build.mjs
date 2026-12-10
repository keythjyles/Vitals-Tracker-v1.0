// Install the pinned public English OCR model into the existing service image.
// Images and recognized text never go to a third-party OCR service.
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const target=new URL('./ocr-data/eng.traineddata',import.meta.url);
const sha='7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2';
let bytes;try{bytes=await readFile(target);}catch{}
if(!bytes||createHash('sha256').update(bytes).digest('hex')!==sha){
  const r=await fetch('https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/4.1.0/eng.traineddata',{signal:AbortSignal.timeout(60000)});
  if(!r.ok)throw Error('English OCR model download failed');bytes=Buffer.from(await r.arrayBuffer());
  if(createHash('sha256').update(bytes).digest('hex')!==sha)throw Error('English OCR model checksum mismatch');
  await mkdir(new URL('./ocr-data/',import.meta.url),{recursive:true});await writeFile(target,bytes);
}
console.log('Pinned English OCR model verified: '+bytes.length+' bytes');
