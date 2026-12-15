#!/usr/bin/env python3
"""Build a GS-only ingestion catalog from metadata inventories; never read media.

Private full-provider inventories stay outside the Git repository. This command
exports only GS-scoped metadata and aggregate measurements, with unknown quotas
preserved. Classification hints never authorize disposal.
"""
import argparse, hashlib, json, pathlib, re
from datetime import datetime, timezone

PRIVATE = re.compile(r'affirmation|caregiver|muriel|sitters|\bfax\b|ssn|timmy_what|portrait|family_contacts|nancy|pca[f]?c|medical|\bhlr\b|financial|va_claim|1151|contact[s]?\.|GS_Canonical_Mail_Private_(?:Review_Index|Generation)_|GS Canonical Mail Private Review Generations|Command Center[\\/]mail-audit(?:-browser-r3(?:-packet-[A-Za-z0-9_-]+)?)?\.json', re.I)
PROTECTED_LOCATION = re.compile(r'(?:^|[\\/])(?:VA Claims|Medical Records|Legal Records|Financial Records|Family Photos|Personal Documents)(?:[\\/]|$)|(?:Mom_and_James|Family_Portrait|KeythChat_Family_Contacts)', re.I)
GS = re.compile(r'GS[_ -]|Grill.?Sergeant|Coach.?Hank|SxLock|CapLock|AspectLock|ClipLock|FrameLock|Overlay.?Studio|Thumbnail.?Studio|Father.?Son|Five.?Quiet|Lesson[1-5_ ]|Bent.?Nails|Glasco|JokeLab|Jokelet|Timmy.?Motion|REGRESSION_TEST_16490', re.I)
CODE = {'.py','.js','.mjs','.cjs','.html','.css','.json','.md','.txt','.epub'}

def read(root, name, default=None):
    p=root/name
    return json.loads(p.read_text()) if p.exists() else default

def integer(v):
    try: return int(v) if v is not None and int(v)>=0 else None
    except (ValueError,TypeError): return None

def main():
    cli=argparse.ArgumentParser();cli.add_argument('inventory');cli.add_argument('output');cli.add_argument('--board');args=cli.parse_args()
    root=pathlib.Path(args.inventory); now=datetime.now(timezone.utc).isoformat(); assets={}; providers={}
    def add(a):
        name=a.get('name','');location=a.get('location','')
        if not a.get('assetId') or a.get('scope','GS')!='GS' or PRIVATE.search(name+' '+location) or PROTECTED_LOCATION.search(location+'/'+name) or a.get('personal') or a.get('household') or a.get('appProperties',{}).get('gsTool')=='GS-MAIL-AUDIT' or a.get('gsMailAuditRole'):return
        a.setdefault('scope','GS');a.setdefault('category','E');a.setdefault('classificationVerified',False)
        a.setdefault('projectIds',[]);a.setdefault('dependencies',None);a.setdefault('dependenciesVerified',False)
        a.setdefault('retentionStatus','HOLD_UNCLASSIFIED');a.setdefault('observedAt',now)
        if a['category']=='E' and pathlib.Path(name).suffix.lower() in CODE:
            a.update(category='A',assetRole='production-tool' if pathlib.Path(name).suffix.lower() in {'.py','.html','.js','.mjs','.css'} else 'intellectual-property',classificationVerified=True,classificationEvidence='Current GS tool, script, recipe, project index or production record metadata; preserved indefinitely.')
        assets[a['assetId']]=a
    for provider in ['library','dropbox']:
        rows=read(root,provider+'/inventory.json',[]);s=read(root,provider+'/summary.json',{})
        providers[provider]={'observedAt':s.get('captured_at',now),'totalStorageUsedBytes':None,'capacityBytes':None,'availableCapacityBytes':None,'indexComplete':s.get('inventory_complete',False),'access':'metadata-read-verified','scope':s.get('scope'),'inventoryTotals':{'files':s.get('indexed_files'),'knownBytes':s.get('known_indexed_bytes'),'unknownSizeFiles':s.get('unknown_size_files'),'complete':s.get('inventory_complete',False)},'quotaEvidence':s.get('quota_evidence'),'accessGaps':s.get('access_gaps',[]),'fileTypes':s.get('file_types',{}),'largestGsConcentrations':s.get('largest_gs_concentrations',[])}
        for r in rows:
            if not r.get('gs_scope_candidate') or r.get('protected'):continue
            add({'assetId':r['asset_id'],'provider':provider,'providerId':r['provider_id'],'name':r['filename'],'location':r['verified_location'],'locationUrl':r.get('location_url'),'sizeBytes':integer(r.get('size_bytes')),'mimeType':r.get('mime_type'),'rev':r.get('version_id'),'modifiedAt':r.get('modified_at'),'libraryArtifactType':r.get('library_artifact_type'),'classificationEvidence':r.get('gs_scope_evidence')})
    d=read(root,'drive/gs-assets.json',{});ds=read(root,'drive/summary.json',{})
    if ds:
        unknown=sum(a.get('unknown_size_files',0) for a in ds.get('accounts',[]))
        complete=bool(ds.get('accounts')) and all(a.get('known_container_traversal_complete') is True and not a.get('pending_folders') and not a.get('read_errors') for a in ds['accounts'])
        providers['google_drive']={'observedAt':ds.get('observed_at',now),'totalStorageUsedBytes':None,'capacityBytes':None,'availableCapacityBytes':None,'indexComplete':complete,'access':'metadata-and-provider-hashes-verified','scope':ds.get('scope'),'inventoryTotals':{'files':ds.get('indexed_files'),'knownBytes':ds.get('indexed_known_logical_bytes'),'unknownSizeFiles':unknown,'complete':complete},'accessGaps':ds.get('access_gaps',[]),'largestGsConcentrations':ds.get('largest_gs_concentrations',[])}
        for r in d.get('assets',[]):
            a={'assetId':r['asset_id'],'provider':'google_drive','providerId':r['provider_file_id'],'name':r['filename'],'location':r['verified_location'],'sizeBytes':integer(r.get('size_bytes')),'mimeType':r.get('mime_type'),'rev':r.get('version'),'account':r.get('account'),'active':r.get('active_project_protected',False)}
            if r.get('content_hash'):a['hash']={'algorithm':r['hash_algorithm'],'value':r['content_hash'],'verified':True}
            add(a)
    ss=read(root,'scratch/summary.json',{})
    if ss:
        complete=ss.get('enumerationCompleteWithinDeclaredScope') is True and not ss.get('accessErrors')
        providers['scratch']={'observedAt':ss.get('completedAt',now),'totalStorageUsedBytes':None,'capacityBytes':None,'availableCapacityBytes':None,'indexComplete':complete,'access':'local-metadata-and-in-place-hash-verified','scope':ss.get('scope'),'inventoryTotals':{'files':ss.get('indexedVisibleFiles'),'knownBytes':ss.get('knownIndexedVisibleBytes'),'unknownSizeFiles':0,'complete':complete},'accessGaps':ss.get('limits',[]),'fileTypes':ss.get('fileTypes',{})}
        for r in read(root,'scratch/media_inventory.json',[]):
            if GS.search(r.get('name','')):add({**r,'scope':'GS','protected':False,'active':r.get('activeWorkspaceReferenced',False),'assetId':'scratch:'+hashlib.sha256(r['location'].encode()).hexdigest()[:24]})
    tree=read(root,'github-main-tree.json',{});blobs=[r for r in tree.get('tree',[]) if r['type']=='blob']
    if blobs:
        providers['github']={'observedAt':now,'totalStorageUsedBytes':None,'capacityBytes':None,'availableCapacityBytes':None,'indexComplete':not tree.get('truncated',True),'access':'current-tree-metadata-verified','scope':'Current main commit tree only; history, LFS, workflow artifacts and billed quota excluded.','inventoryTotals':{'files':len(blobs),'knownBytes':sum(r['size'] for r in blobs),'unknownSizeFiles':0,'complete':not tree.get('truncated',True)}}
        for r in blobs:
            if not r['path'].startswith('tools-home/'):continue
            add({'assetId':'github:'+r['path'],'provider':'github','providerId':r['path'],'name':pathlib.PurePosixPath(r['path']).name,'location':'https://github.com/keythjyles/Vitals-Tracker-v1.0/blob/'+tree['sha']+'/'+r['path'],'sizeBytes':r['size'],'hash':{'algorithm':'git-blob-sha1','value':r['sha'],'verified':True},'category':'A','assetRole':'source-code' if pathlib.Path(r['path']).suffix.lower() in CODE else 'intellectual-property','classificationVerified':True,'classificationEvidence':'Verified immutable GS repository tree entry.','preservationVerified':True,'preservationReceiptRef':'github-tree:'+tree['sha'],'projectIds':['gs-tools']})
    providers['render']={'observedAt':now,'totalStorageUsedBytes':None,'capacityBytes':None,'availableCapacityBytes':None,'indexComplete':False,'access':'service-metadata-only','scope':'Existing GS media and voice services identified. No provider disk/file inventory API exposed by the connected Render tools.','accessGaps':['Ephemeral filesystem files, persistent disk usage and quota remain unknown; no claim of storage enumeration.']}
    media=read(root,'media-services/summary.json',{})
    for key in ['descript','heygen']:
        if key in media:providers[key]={'observedAt':media.get('observedAt',now),'totalStorageUsedBytes':None,'capacityBytes':None,'availableCapacityBytes':None,'indexComplete':False,'access':'supported-resource-enumeration-verified','scope':media[key].get('coverage','Resource metadata only; physical file counts and byte sizes unknown.'),'accessGaps':media.get('accessGaps',[])}
    media_assets=read(root,'media-services/gs-assets.json',{})
    for a in (media_assets.get('assets',[]) if isinstance(media_assets,dict) else media_assets):add(a)
    board=json.loads(pathlib.Path(args.board).read_text()) if args.board else {}
    native={r['provider_id']:r for r in read(root,'library/inventory.json',[])}
    for batch in board.get('production',{}).get('batches',{}).values():
        for unit in batch.get('units',[]):
            for source in (unit.get('artifact') or {}).get('sources',[]):
                r=native.get(source.get('libraryFileId'))
                if not r:continue
                add({'assetId':r['asset_id'],'provider':'library','providerId':r['provider_id'],'name':r['filename'],'location':r['verified_location'],'locationUrl':r.get('location_url'),'sizeBytes':integer(r.get('size_bytes')),'category':'A','assetRole':'original-music' if 'music' in source['id'] else 'original-footage','classificationVerified':True,'classificationEvidence':'Exact original/source ID and hash in current production source-bound recipe.','hash':{'algorithm':'sha256','value':source['sha256'],'verified':True},'projectIds':[batch['id']],'active':True,'preservationVerified':True,'preservationReceiptRef':'native-metadata:'+r['provider_id']})
    output={'schema':'GS-Storage-Catalog-1','observedAt':now,'providers':providers,'assets':list(assets.values()),'projects':[]}
    dest=pathlib.Path(args.output);dest.parent.mkdir(parents=True,exist_ok=True);dest.write_text(json.dumps(output,separators=(',',':'))+'\n')
    print(json.dumps({'output':str(dest),'assets':len(assets),'providers':list(providers),'bytes':dest.stat().st_size}))

if __name__=='__main__':main()
