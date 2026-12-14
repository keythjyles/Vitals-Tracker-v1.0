#!/usr/bin/env bash
# Reproducible Java-only Android build. No Gradle, third-party app runtime, or paid service.
set -euo pipefail
GS_ANDROID_SOURCE="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
GS_ANDROID_CACHE="${GS_ANDROID_BUILD_DIR:-${TMPDIR:-/tmp}/gs-android-build}"
mkdir -p "$GS_ANDROID_CACHE" "$GS_ANDROID_SOURCE/dist"
export GS_ANDROID_SOURCE GS_ANDROID_CACHE
python3 - <<'PY'
import hashlib, os, pathlib, shutil, urllib.request, zipfile
p=pathlib.Path(os.environ['GS_ANDROID_CACHE']); sdk=p/'sdk'
files=[
 ('platform.zip','https://dl.google.com/android/repository/platform-36_r02.zip','37607369a28c5b640b3a7998868d45898ebcb777565a0e85f9acf36f29631d2e'),
 ('build-tools.zip','https://dl.google.com/android/repository/build-tools_r36_linux.zip','5d9ac77fb6ff43d9da518a337b4fcf8f9097113df531d99ccefe80ef7ce8250b'),
 ('ecj.jar','https://repo.maven.apache.org/maven2/org/eclipse/jdt/ecj/3.33.0/ecj-3.33.0.jar','f7686c4960cf70c2ebc5c500a73a8cfc04541b730c18f1c5c21329889b137f45')]
for name,url,sha in files:
 dest=p/name
 if not dest.exists():
  with urllib.request.urlopen(url,timeout=120) as response, open(str(dest)+'.part','wb') as output: shutil.copyfileobj(response,output)
  pathlib.Path(str(dest)+'.part').replace(dest)
 if hashlib.sha256(dest.read_bytes()).hexdigest()!=sha: raise SystemExit('Tool checksum failed: '+name)
for archive,dest in [('platform.zip',sdk/'platforms/android-36'),('build-tools.zip',sdk/'build-tools/36.0.0')]:
 if not dest.exists():
  temporary=p/('extract-'+archive)
  temporary.mkdir(exist_ok=True)
  with zipfile.ZipFile(p/archive) as z: z.extractall(temporary)
  root=next(temporary.iterdir());dest.parent.mkdir(parents=True,exist_ok=True);shutil.move(str(root),str(dest));temporary.rmdir()
for name in ['aapt2','zipalign','apksigner','d8']:
 tool=sdk/'build-tools/36.0.0'/name;tool.chmod(tool.stat().st_mode|0o111)
print('Pinned Android API36 / build tools36.0.0 / ECJ3.33.0 verified')
PY
GS_ANDROID_TOOLS="$GS_ANDROID_CACHE/sdk/build-tools/36.0.0"
GS_ANDROID_PLATFORM="$GS_ANDROID_CACHE/sdk/platforms/android-36/android.jar"
GS_ANDROID_KEYSTORE="${GS_ANDROID_KEYSTORE:-$GS_ANDROID_CACHE/private-signing/gs-assist-prototype.p12}"
GS_ANDROID_KEY_PASSWORD_FILE="${GS_ANDROID_KEY_PASSWORD_FILE:-$GS_ANDROID_CACHE/private-signing/password.txt}"
GS_ANDROID_KEY_ALIAS="${GS_ANDROID_KEY_ALIAS:-gs-assist-prototype}"
if [[ ! -f "$GS_ANDROID_KEYSTORE" ]]; then
    mkdir -p "$(dirname -- "$GS_ANDROID_KEYSTORE")" "$(dirname -- "$GS_ANDROID_KEY_PASSWORD_FILE")"
    chmod 700 "$(dirname -- "$GS_ANDROID_KEYSTORE")"
    if [[ ! -f "$GS_ANDROID_KEY_PASSWORD_FILE" ]]; then
        python3 -c 'import secrets; print(secrets.token_urlsafe(36))' > "$GS_ANDROID_KEY_PASSWORD_FILE"
        chmod 600 "$GS_ANDROID_KEY_PASSWORD_FILE"
    fi
    keytool -genkeypair -alias "$GS_ANDROID_KEY_ALIAS" -keystore "$GS_ANDROID_KEYSTORE" -storetype PKCS12 -storepass:file "$GS_ANDROID_KEY_PASSWORD_FILE" -keypass:file "$GS_ANDROID_KEY_PASSWORD_FILE" -keyalg RSA -keysize 3072 -validity 10000 -dname 'CN=Grill Sergeant Private Installation,O=GS,C=US' >/dev/null 2>&1
    chmod 600 "$GS_ANDROID_KEYSTORE"
fi
GS_ASSIST_STAGE="$GS_ANDROID_CACHE/out/assist"
rm -rf -- "$GS_ASSIST_STAGE"
mkdir -p "$GS_ASSIST_STAGE/classes" "$GS_ASSIST_STAGE/dex" "$GS_ASSIST_STAGE/tests" "$GS_ASSIST_STAGE/compiled-res"
java -jar "$GS_ANDROID_CACHE/ecj.jar" -8 -classpath "$GS_ANDROID_PLATFORM" -d "$GS_ASSIST_STAGE/classes" -encoding UTF-8 -warn:none "$GS_ANDROID_SOURCE/app/src/main/java/com/grillsergeant/assist/"*.java
"$GS_ANDROID_TOOLS/aapt2" compile --dir "$GS_ANDROID_SOURCE/app/src/main/res" -o "$GS_ASSIST_STAGE/compiled-res"
"$GS_ANDROID_TOOLS/aapt2" link -I "$GS_ANDROID_PLATFORM" --manifest "$GS_ANDROID_SOURCE/app/src/main/AndroidManifest.xml" --min-sdk-version 26 --target-sdk-version 36 -o "$GS_ASSIST_STAGE/resources.apk" "$GS_ASSIST_STAGE/compiled-res/"*.flat
mapfile -t gs_assist_classes < <(find "$GS_ASSIST_STAGE/classes" -name '*.class' | sort)
java -cp "$GS_ANDROID_TOOLS/lib/d8.jar" com.android.tools.r8.D8 --min-api 26 --lib "$GS_ANDROID_PLATFORM" --output "$GS_ASSIST_STAGE/dex" "${gs_assist_classes[@]}"
python3 - "$GS_ASSIST_STAGE" <<'PY'
import pathlib,sys,zipfile
p=pathlib.Path(sys.argv[1])
with zipfile.ZipFile(p/'resources.apk','a',compression=zipfile.ZIP_STORED) as z:
 for dex in sorted((p/'dex').glob('*.dex')):z.write(dex,dex.name)
PY
"$GS_ANDROID_TOOLS/zipalign" -f -p 4 "$GS_ASSIST_STAGE/resources.apk" "$GS_ASSIST_STAGE/aligned.apk"
"$GS_ANDROID_TOOLS/apksigner" sign --ks "$GS_ANDROID_KEYSTORE" --ks-key-alias "$GS_ANDROID_KEY_ALIAS" --ks-pass "file:$GS_ANDROID_KEY_PASSWORD_FILE" --out "$GS_ANDROID_SOURCE/dist/gs-assist-prototype-0.1.apk" "$GS_ASSIST_STAGE/aligned.apk"
"$GS_ANDROID_TOOLS/apksigner" verify --verbose --print-certs "$GS_ANDROID_SOURCE/dist/gs-assist-prototype-0.1.apk" > "$GS_ASSIST_STAGE/signature.txt"
java -jar "$GS_ANDROID_CACHE/ecj.jar" -17 -d "$GS_ASSIST_STAGE/tests" -encoding UTF-8 -warn:none "$GS_ANDROID_SOURCE/app/src/main/java/com/grillsergeant/assist/CommandPolicy.java" "$GS_ANDROID_SOURCE/tests/PolicyTest.java"
java -cp "$GS_ASSIST_STAGE/tests" com.grillsergeant.assist.PolicyTest | tee "$GS_ASSIST_STAGE/policy-tests.txt"
python3 - <<'PY'
import hashlib,json,os,pathlib,datetime
src=pathlib.Path(os.environ['GS_ANDROID_SOURCE']);cache=pathlib.Path(os.environ['GS_ANDROID_CACHE']);stage=cache/'out/assist'
files={str(p.relative_to(src)):{'sha256':hashlib.sha256(p.read_bytes()).hexdigest(),'bytes':p.stat().st_size} for p in sorted(src.rglob('*')) if p.is_file() and p.suffix not in ['.apk','.idsig'] and 'dist' not in p.parts and p.name not in ['build-upstream.sh','setup-tools.sh']}
apk=src/'dist/gs-assist-prototype-0.1.apk'
receipt={'schema':'GS-Assist-Prototype-Build-1','builtAtUtc':datetime.datetime.now(datetime.timezone.utc).isoformat(),'version':'0.1','targetSdk':36,'minSdk':26,'sources':files,'apk':{'filename':apk.name,'sha256':hashlib.sha256(apk.read_bytes()).hexdigest(),'bytes':apk.stat().st_size},'signatureVerification':(stage/'signature.txt').read_text(),'policyTests':(stage/'policy-tests.txt').read_text().strip(),'nativeRuntimeAcceptance':'NOT_RUN: no emulator or phone connected','physicalSamsungAcceptance':'NOT_RUN','instagramFacebookActions':'NONE_PERFORMED','signingKey':'Prototype-only private key in external cache. Production must establish durable private signing custody before phone rollout.'}
(src/'dist/build-receipt.json').write_text(json.dumps(receipt,indent=2)+'\n');print(json.dumps(receipt['apk']))
PY
