#!/usr/bin/env python3
"""Pinned SDK/tool bootstrap, normal Android dependency merger, tests and prototype signing."""
import argparse,datetime,hashlib,json,os,pathlib,shutil,subprocess,tarfile,urllib.parse,urllib.request,xml.etree.ElementTree as ET,zipfile

args=argparse.ArgumentParser();args.add_argument('--refresh-locks',action='store_true');args.add_argument('--native-fixtures',action='store_true');options=args.parse_args()
src=pathlib.Path(__file__).resolve().parents[1]
cache=pathlib.Path(os.environ.get('GS_ANDROID_BUILD_DIR','/tmp/gs-assist-build'))
toolchain=pathlib.Path(os.environ.get('GS_ASSIST_TOOLCHAIN_DIR','/tmp/gs-assist-toolchain'))
cache.mkdir(parents=True,exist_ok=True);toolchain.mkdir(parents=True,exist_ok=True)
def download(dest,url,sha):
 if not dest.exists():
  with urllib.request.urlopen(url,timeout=90) as r,open(str(dest)+'.part','wb') as out:shutil.copyfileobj(r,out)
  pathlib.Path(str(dest)+'.part').replace(dest)
 if hashlib.sha256(dest.read_bytes()).hexdigest()!=sha:raise RuntimeError('Checksum mismatch: '+dest.name)
sdk=cache/'sdk'
for name,url,sha,dest in [
 ('platform.zip','https://dl.google.com/android/repository/platform-36_r02.zip','37607369a28c5b640b3a7998868d45898ebcb777565a0e85f9acf36f29631d2e',sdk/'platforms/android-36'),
 ('build-tools.zip','https://dl.google.com/android/repository/build-tools_r36_linux.zip','5d9ac77fb6ff43d9da518a337b4fcf8f9097113df531d99ccefe80ef7ce8250b',sdk/'build-tools/36.0.0')]:
 download(cache/name,url,sha)
 if not dest.exists():
  temporary=cache/('extract-'+name);temporary.mkdir(exist_ok=True)
  with zipfile.ZipFile(cache/name) as z:z.extractall(temporary)
  root=next(temporary.iterdir());dest.parent.mkdir(parents=True,exist_ok=True);shutil.move(str(root),dest);temporary.rmdir()
for binary in ('aapt2','apksigner','zipalign','d8'):
 f=sdk/'build-tools/36.0.0'/binary;f.chmod(f.stat().st_mode|0o111)
download(toolchain/'gradle.zip','https://downloads.gradle.org/distributions/gradle-8.13-bin.zip','20f1b1176237254a6fc204d8434196fa11a4cfb387567519c61556e8710aed78')
if not(toolchain/'gradle-8.13').exists():
 with zipfile.ZipFile(toolchain/'gradle.zip') as z:z.extractall(toolchain)
gradle=toolchain/'gradle-8.13/bin/gradle';gradle.chmod(0o755)
download(toolchain/'jdk.tar.gz','https://download.java.net/java/GA/jdk21.0.2/f2283984656d49d69e91c558476027ac/13/GPL/openjdk-21.0.2_linux-x64_bin.tar.gz','a2def047a73941e01a73739f92755f86b895811afb1f91243db214cff5bdac3f')
if not(toolchain/'jdk-21.0.2').exists():
 with tarfile.open(toolchain/'jdk.tar.gz') as t:t.extractall(toolchain,filter='data')
task_env=os.environ.copy();task_env['JAVA_HOME']=str(toolchain/'jdk-21.0.2');task_env['GRADLE_USER_HOME']=str(toolchain/'gradle-cache')
trust=pathlib.Path('/etc/ssl/certs/java/cacerts')
if trust.exists():task_env['JAVA_TOOL_OPTIONS']=(task_env.get('JAVA_TOOL_OPTIONS','')+' -Djavax.net.ssl.trustStore='+str(trust)).strip()
(src/'local.properties').write_text('sdk.dir='+str(sdk)+'\n')
command=[str(gradle),'--no-daemon','--console=plain']
proxy=urllib.parse.urlsplit(task_env.get('HTTPS_PROXY',task_env.get('https_proxy','')))
if proxy.hostname and proxy.port and not proxy.username:
 command+=['-Dhttps.proxyHost='+proxy.hostname,'-Dhttps.proxyPort='+str(proxy.port),'-Dhttp.proxyHost='+proxy.hostname,'-Dhttp.proxyPort='+str(proxy.port)]
command+=['-Dorg.gradle.internal.http.connectionTimeout=15000','-Dorg.gradle.internal.http.socketTimeout=15000',':app:assembleRelease',':app:testReleaseUnitTest']
if options.native_fixtures:command+=[':app:assembleDebug',':app:assembleDebugAndroidTest']
if options.refresh_locks:command+=['--write-locks','--write-verification-metadata','sha256']
subprocess.run(command,cwd=src,env=task_env,check=True)
private=cache/'private-signing';private.mkdir(exist_ok=True);private.chmod(0o700)
key=private/'gs-assist-prototype.p12';password=private/'password.txt'
if not password.exists():
 import secrets;password.write_text(secrets.token_urlsafe(36)+'\n');password.chmod(0o600)
if not key.exists():
 subprocess.run([str(toolchain/'jdk-21.0.2/bin/keytool'),'-genkeypair','-alias','gs-assist-prototype','-keystore',str(key),'-storetype','PKCS12','-storepass:file',str(password),'-keypass:file',str(password),'-keyalg','RSA','-keysize','3072','-validity','10000','-dname','CN=Grill Sergeant Private Installation,O=GS,C=US'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,check=True);key.chmod(0o600)
dist=src/'dist';dist.mkdir(exist_ok=True);apk=dist/'gs-assist-autopilot-0.3.apk';apksigner=sdk/'build-tools/36.0.0/apksigner'
subprocess.run([str(apksigner),'sign','--ks',str(key),'--ks-key-alias','gs-assist-prototype','--ks-pass','file:'+str(password),'--out',str(apk),str(src/'app/build/outputs/apk/release/app-release-unsigned.apk')],env=task_env,check=True)
signature=subprocess.check_output([str(apksigner),'verify','--verbose','--print-certs',str(apk)],env=task_env,text=True)
tests=[]
for f in (src/'app/build/test-results/testReleaseUnitTest').glob('TEST-*.xml'):
 root=ET.parse(f).getroot();tests.append({'file':f.name,**{k:root.attrib.get(k) for k in ('tests','failures','errors','skipped')}})
sources={str(f.relative_to(src)):{'sha256':hashlib.sha256(f.read_bytes()).hexdigest(),'bytes':f.stat().st_size} for f in sorted(src.rglob('*')) if f.is_file() and not any(x in f.relative_to(src).parts for x in ('dist','review','build','.gradle')) and f.name not in ('local.properties','build-upstream.sh','setup-tools.sh')}
manifest=next((src/'app/build/intermediates/merged_manifests/release').glob('*/AndroidManifest.xml'))
ns='{http://schemas.android.com/apk/res/android}';m=ET.parse(manifest).getroot();permissions=[x.get(ns+'name') for x in m.findall('uses-permission')]
receipt={'schema':'GS-Assist-Autopilot-Build-3','builtAtUtc':datetime.datetime.now(datetime.timezone.utc).isoformat(),'version':'0.3-autopilot','sources':sources,'apk':{'filename':apk.name,'bytes':apk.stat().st_size,'sha256':hashlib.sha256(apk.read_bytes()).hexdigest()},'signatureVerification':signature,'tests':tests,'mergedManifestPermissions':permissions,'runtimeAcceptance':'Separate native acceptance receipt required','physicalSamsungAcceptance':'UNOBSERVED','modelInferenceOnDevice':'NOT_RUN','accountActions':'Autonomous native Like/Follow implemented; no real account actions performed during build','contentScope':'accessible text and optional current screenshot; no audio capture','signingCustody':'private external signing cache; durable backup required before production rollout'}
(dist/'build-receipt-0.3.json').write_text(json.dumps(receipt,indent=2)+'\n');print(json.dumps({'apk':receipt['apk'],'tests':tests,'permissions':permissions}))
