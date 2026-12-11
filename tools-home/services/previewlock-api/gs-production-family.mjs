// Exact production-family identities shared by the existing derivative route.
// Titles, durations and provider upload success never establish parentage.
import {basename,extname} from 'node:path';
const SHA=/^[a-f0-9]{64}$/;
const fail=code=>{throw Object.assign(new Error(code),{status:409});};
export function productionFamily(original,root='/Grill Sergeant/Derivative Engine'){
 if(!original||original.kind!=='original'||original.immutable!==true||!SHA.test(original.sha256||''))fail('immutable_original_family_required');
 const name=original.name;if(typeof name!=='string'||name!==basename(name)||!name||name==='.'||name==='..')fail('invalid_family_name');
 return {id:original.id,name:basename(name,extname(name)),rootFilename:name,rootSha256:original.sha256,rootBytes:original.bytes,path:root+'/productions/'+basename(name,extname(name)),active:true};
}
export function resolveProductionParent(state,p,root){
 const original=state.assets.find(x=>x.id===p.sourceId&&x.kind==='original');if(!original)fail('registered_original_required');
 const family=productionFamily(original,root);
 if(p.explicitBranch!==true){if(p.parent||p.parentJobId||p.parentSha256||p.branchAuthorizationRef)fail('explicit_branch_required');return {original,family,parent:original,mode:'direct'};}
 if(typeof p.branchAuthorizationRef!=='string'||!p.branchAuthorizationRef.trim()||!p.parent||typeof p.parent!=='object')fail('exact_branch_parent_and_authorization_required');
 if(p.recipe?.number===1)fail('recipe_01_requires_immutable_original');
 const job=state.jobs.find(x=>x.id===p.parent.jobId&&x.sourceId===original.id);
 const parent=job?.files?.find(x=>x.name===p.parent.filename&&x.sha256===p.parent.sha256&&x.name.endsWith('.mp4'));
 if(!parent||!SHA.test(p.parent.sha256||'')||!['RENDERED','AWAITING_REVIEW','CORRECTIONS','REVIEWED_LIMITED','REVIEWED'].includes(job.status))fail('exact_branch_parent_not_verified');
 if(!parent.name.endsWith(original.name))fail('branch_parent_must_preserve_original_filename');
 if(parent.lineage?.original_root_sha256&&parent.lineage.original_root_sha256!==original.sha256)fail('branch_family_mismatch');
 return {original,family,parent,mode:'branch',parentJobId:job.id,authorizationRef:p.branchAuthorizationRef.trim()};
}
export function productionOutputName(parent,recipe){
 if(!Number.isInteger(recipe.number)||recipe.number<1)fail('invalid_recipe_number');
 if(recipe.filename_prefix&&String(recipe.filename_prefix)!==String(recipe.number))fail('numeric_recipe_prefix_required');
 return recipe.number+'_'+basename(parent.name,extname(parent.name))+'.mp4';
}
export function outputLineage({original,parent,recipe,recipeSha256,output,mode='direct',parentJobId=null,authorizationRef=null}){
 const expected=productionOutputName(parent,recipe);if(output.name!==expected||!SHA.test(output.sha256||'')||!SHA.test(parent.sha256||''))fail('output_lineage_identity_mismatch');
 return {schema:'GS-Production-Lineage-1',root_filename:original.name,original_root_sha256:original.sha256,parent_filename:parent.name,parent_sha256:parent.sha256,parent_job_id:parentJobId,recipe_number:recipe.number,recipe_sha256:recipeSha256,output_filename:output.name,output_sha256:output.sha256,output_bytes:output.bytes,mode,branch_authorization_ref:authorizationRef};
}
export function familyLineage(state,sourceId,root){
 const original=state.assets.find(x=>x.id===sourceId&&x.kind==='original');const family=productionFamily(original,root);
 const jobs=state.jobs.filter(x=>x.sourceId===sourceId);
 return {schema:'GS-Production-Family-1',...family,registryRevision:state.revision,root:{filename:original.name,url:'/api/gs-derivative/sources/'+original.id+'/file',downloadUrl:'/api/gs-derivative/sources/'+original.id+'/file?download=1',sha256:original.sha256,bytes:original.bytes,storagePath:original.storagePath,readbackVerified:original.readbackVerified===true,driveMirror:original.driveMirror||null},descendants:jobs.flatMap(j=>(j.files||[]).map(f=>({jobId:j.id,name:f.name,sha256:f.sha256,bytes:f.bytes,storagePath:f.storagePath,relativePath:f.familyRelativePath||null,lineage:f.lineage||null,url:f.url,downloadUrl:f.downloadUrl||f.url+'?download=1',driveMirror:f.driveMirror||null}))),pendingJobs:jobs.filter(j=>!['RENDERED','AWAITING_REVIEW','CORRECTIONS','REVIEWED_LIMITED','REVIEWED'].includes(j.status)).map(j=>({id:j.id,status:j.status})),deletionPolicy:'Active originals, descendants, covers and delivery packages cannot be trashed by routine production, delivery, cleanup or synchronization. Verified export is not disposal authority.'};
}
export function productionProtectionSnapshot(state){
 const fileIds=new Set(),folderIds=new Set();
 function retain(v){if(!v||typeof v!=='object')return;for(const key of ['id','fileId','providerFileId'])if(typeof v[key]==='string')fileIds.add(v[key]);for(const key of ['folderId','parentId','familyFolderId','rootFolderId','familyRootId'])if(typeof v[key]==='string')folderIds.add(v[key]);for(const id of v.parent_ids||v.parentIds||[])folderIds.add(id);}
 for(const a of state.assets||[]){retain(a.driveMirror);retain(a.sourceImportReceipt);}for(const r of Object.values(state.familyLineages||{}))retain(r.driveMirror);
 for(const j of state.jobs||[]){for(const f of [...j.files||[],...j.pendingFiles||[]])retain(f.driveMirror);for(const r of j.deliveryReceipts||[])retain(r);}
 return {fileIds:[...fileIds],folderIds:[...folderIds],basis:'Exact private derivative registry assets, pending and final outputs; active family protection is permanent until explicit disposition.'};
}
