import json, pathlib, subprocess, sys, tempfile, unittest

SCRIPT=pathlib.Path(__file__).with_name('build_catalog.py')
class CatalogEvidenceTests(unittest.TestCase):
 def test_private_mail_files_are_excluded_before_public_catalog_ingestion(self):
  with tempfile.TemporaryDirectory() as d:
   root=pathlib.Path(d);(root/'media-services').mkdir()
   names=['GS_Canonical_Mail_Private_Review_Index_R1.json','GS_Canonical_Mail_Private_Generation_example.json','GS Canonical Mail Private Review Generations']
   rows=[{'assetId':'private:'+str(i),'provider':'test','providerId':str(i),'name':name,'location':'/My Drive/'+name,'sizeBytes':100,'scope':'GS'} for i,name in enumerate(names)]
   rows.append({'assetId':'private:encrypted','provider':'test','providerId':'encrypted','name':'mail-audit.json','location':'/Grill Sergeant/Command Center/mail-audit.json','sizeBytes':100,'scope':'GS'})
   rows.extend({'assetId':'browser:'+name,'provider':'test','providerId':name,'name':name,'location':'/Grill Sergeant/Command Center/'+name,'sizeBytes':100,'scope':'GS'} for name in ['mail-audit-browser-r3.json','mail-audit-browser-r3-packet-mail-browser-purpose-abc-mail-browser-generation-def.json'])
   (root/'media-services'/'gs-assets.json').write_text(json.dumps({'assets':rows}))
   output=root/'catalog.json';subprocess.run([sys.executable,str(SCRIPT),str(root),str(output)],check=True,capture_output=True)
   self.assertEqual(json.loads(output.read_text())['assets'],[])
 def test_partial_checkpoint_never_claims_complete_or_exposes_private_media(self):
  with tempfile.TemporaryDirectory() as d:
   root=pathlib.Path(d);(root/'drive').mkdir();(root/'scratch').mkdir();(root/'media-services').mkdir()
   (root/'drive'/'summary.json').write_text(json.dumps({'accounts':[{'known_container_traversal_complete':False,'pending_folders':3}],'indexed_files':5,'indexed_known_logical_bytes':100}))
   (root/'drive'/'gs-assets.json').write_text('{"assets":[]}')
   (root/'scratch'/'summary.json').write_text(json.dumps({'enumerationCompleteWithinDeclaredScope':False,'indexedVisibleFiles':1,'knownIndexedVisibleBytes':1}))
   (root/'media-services'/'gs-assets.json').write_text(json.dumps({'assets':[{'assetId':'private:one','provider':'test','providerId':'one','name':'Private','location':'private','sizeBytes':None,'scope':'PRIVATE'},{'assetId':'private:two','provider':'test','providerId':'two','name':'GS notes.json','location':'/Medical Records/GS notes.json','sizeBytes':1,'scope':'GS'}]}))
   output=root/'catalog.json';subprocess.run([sys.executable,str(SCRIPT),str(root),str(output)],check=True,capture_output=True)
   data=json.loads(output.read_text());self.assertFalse(data['providers']['google_drive']['indexComplete']);self.assertFalse(data['providers']['scratch']['indexComplete']);self.assertEqual(data['assets'],[]);self.assertIsNone(data['providers']['google_drive']['totalStorageUsedBytes'])

if __name__=='__main__':unittest.main()
