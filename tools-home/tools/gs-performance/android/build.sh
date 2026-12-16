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
GS_ANDROID_KEYSTORE="${GS_ANDROID_KEYSTORE:-$GS_ANDROID_CACHE/private-signing/gs-performance-live.p12}"
GS_ANDROID_KEY_PASSWORD_FILE="${GS_ANDROID_KEY_PASSWORD_FILE:-$GS_ANDROID_CACHE/private-signing/password.txt}"
GS_ANDROID_KEY_ALIAS="${GS_ANDROID_KEY_ALIAS:-gs-performance-live}"
GS_ANDROID_COMPILE_ONLY="${GS_ANDROID_COMPILE_ONLY:-0}"
if [[ "$GS_ANDROID_COMPILE_ONLY" != 1 ]]; then
    if [[ ! -f "$GS_ANDROID_KEYSTORE" || ! -f "$GS_ANDROID_KEY_PASSWORD_FILE" ]]; then
        printf '%s\n' 'Update signing requires the existing production keystore and password file; no replacement key will be created.' >&2
        exit 1
    fi
    GS_ANDROID_CERTIFICATE_SHA256="$(keytool -exportcert -alias "$GS_ANDROID_KEY_ALIAS" -keystore "$GS_ANDROID_KEYSTORE" -storepass:file "$GS_ANDROID_KEY_PASSWORD_FILE" 2>/dev/null | sha256sum | cut -d ' ' -f1)"
    if [[ "$GS_ANDROID_CERTIFICATE_SHA256" != 9ef29f36855158884ccd5dbcf69d6ec90920388fdb162593a76a8f8550d2973d ]]; then
        printf '%s\n' 'Signing certificate does not match the installed GS Performance production identity.' >&2
        exit 1
    fi
fi
build_apk() {
    local variant="$1" manifest="$2" sources="$3" classpath="$4" name="$5"
    local stage="$GS_ANDROID_CACHE/out/$variant"
    rm -rf -- "$stage"
    mkdir -p "$stage/classes" "$stage/dex"
    # ECJ reads the installed JRE module image for Java standard-library compiler support;
    # Android references resolve through the pinned platform and D8 desugars Java8 lambdas.
    java -jar "$GS_ANDROID_CACHE/ecj.jar" -8 -classpath "$classpath" -d "$stage/classes" -encoding UTF-8 -warn:none "$sources"/*.java
    "$GS_ANDROID_TOOLS/aapt2" link -I "$GS_ANDROID_PLATFORM" --manifest "$manifest" --min-sdk-version 26 --target-sdk-version 36 -o "$stage/resources.apk"
    mapfile -t classfiles < <(python3 - "$stage/classes" <<'PYCLASSES'
import pathlib,sys
for p in sorted(pathlib.Path(sys.argv[1]).rglob('*.class')):print(p)
PYCLASSES
    )
    java -cp "$GS_ANDROID_TOOLS/lib/d8.jar" com.android.tools.r8.D8 --min-api 26 --lib "$GS_ANDROID_PLATFORM" --classpath "$GS_ANDROID_CACHE/out/app/classes" --output "$stage/dex" "${classfiles[@]}"
    python3 - "$stage" <<'PY'
import pathlib,sys,zipfile
p=pathlib.Path(sys.argv[1])
with zipfile.ZipFile(p/'resources.apk','a',compression=zipfile.ZIP_STORED) as z:
 for dex in sorted((p/'dex').glob('*.dex')):z.write(dex,dex.name)
PY
    "$GS_ANDROID_TOOLS/zipalign" -f -p 4 "$stage/resources.apk" "$stage/aligned.apk"
    if [[ "$GS_ANDROID_COMPILE_ONLY" == 1 ]]; then
        printf '%s\n' "Compiled and aligned without signing: $variant"
        return
    fi
    "$GS_ANDROID_TOOLS/apksigner" sign --ks "$GS_ANDROID_KEYSTORE" --ks-key-alias "$GS_ANDROID_KEY_ALIAS" --ks-pass "file:$GS_ANDROID_KEY_PASSWORD_FILE" --out "$GS_ANDROID_SOURCE/dist/$name" "$stage/aligned.apk"
    "$GS_ANDROID_TOOLS/apksigner" verify --verbose --print-certs "$GS_ANDROID_SOURCE/dist/$name" > "$stage/signature.txt"
    printf '%s\n' "Built and signature-verified: $name"
}
build_apk app "$GS_ANDROID_SOURCE/app/src/main/AndroidManifest.xml" "$GS_ANDROID_SOURCE/app/src/main/java/com/grillsergeant/performance" "$GS_ANDROID_PLATFORM" gs-performance-v4.apk
build_apk acceptance "$GS_ANDROID_SOURCE/app/src/androidTest/AndroidManifest.xml" "$GS_ANDROID_SOURCE/app/src/androidTest/java/com/grillsergeant/performance" "$GS_ANDROID_PLATFORM:$GS_ANDROID_CACHE/out/app/classes" gs-performance-acceptance-v4.apk
if [[ "$GS_ANDROID_COMPILE_ONLY" == 1 ]]; then exit 0; fi
cp "$GS_ANDROID_SOURCE/dist/gs-performance-v4.apk" "$GS_ANDROID_SOURCE/../gs-performance.apk"
python3 - <<'PY'
import hashlib,json,os,pathlib,subprocess
src=pathlib.Path(os.environ['GS_ANDROID_SOURCE']);cache=pathlib.Path(os.environ['GS_ANDROID_CACHE'])
files={str(p.relative_to(src)):{'sha256':hashlib.sha256(p.read_bytes()).hexdigest(),'bytes':p.stat().st_size} for p in sorted(src.rglob('*')) if p.is_file() and p.suffix not in ['.apk','.idsig'] and 'dist' not in p.parts}
apks={p.name:{'sha256':hashlib.sha256(p.read_bytes()).hexdigest(),'bytes':p.stat().st_size} for p in sorted((src/'dist').glob('*.apk'))}
signature=(cache/'out/app/signature.txt').read_text()
record={'schema':'GS-Android-Build-4','targetSdk':36,'minSdk':26,'version':'3.1','versionCode':4,'applicationId':'com.grillsergeant.performance.live','builder':'Pinned ECJ + official Android SDK aapt2/D8/apksigner','sources':files,'apks':apks,'signatureVerification':signature,'runtimeAcceptance':'NOT_RUN by build; separate actual emulator/device receipt required','physicalSamsungAcceptance':'NOT_RUN','signingKey':'Existing production certificate required; private external build cache; never commit signing files or password'}
(src/'dist/build-receipt.json').write_text(json.dumps(record,indent=2)+'\n')
print(json.dumps(apks,indent=2))
PY
