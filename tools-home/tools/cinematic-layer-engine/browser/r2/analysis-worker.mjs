import {analyze} from './model.mjs';
self.onmessage=async({data})=>{try{await analyze(data.project,(message,progress)=>self.postMessage({kind:'progress',message,progress}),data.runtimeBinding);self.postMessage({kind:'complete'});}catch(e){self.postMessage({kind:'complete',error:e.message||String(e)});}};
