#!/usr/bin/env bash
# One Bash process preserves traps. Bounded host collection survives opaque instrumentation waits.
set -euo pipefail
GS_ANDROID_DIST="tools-home/tools/gs-performance/android/dist"
GS_ANDROID_EVIDENCE_TMP="$(mktemp -d "${RUNNER_TEMP:-/tmp}/gs-overlay-evidence.XXXXXX")"
mkdir -p "$GS_ANDROID_DIST/acceptance"
command -v timeout >/dev/null
checkpoint() {
    timeout 15s adb pull /sdcard/Android/data/com.grillsergeant.performance/files/acceptance "$GS_ANDROID_EVIDENCE_TMP/screens" >/dev/null 2>&1 || true
    if [[ -d "$GS_ANDROID_EVIDENCE_TMP/screens" ]]; then
        cp -a "$GS_ANDROID_EVIDENCE_TMP/screens/." "$GS_ANDROID_DIST/acceptance/"
        # Remove only this disposable pulled copy so the next adb pull cannot nest directories.
        rm -rf -- "$GS_ANDROID_EVIDENCE_TMP/screens"
    fi
    timeout 15s adb shell dumpsys window windows > "$GS_ANDROID_DIST/acceptance/checkpoint-windows.txt" || true
    timeout 15s adb shell dumpsys activity activities > "$GS_ANDROID_DIST/acceptance/checkpoint-activities.txt" || true
    if timeout 15s adb exec-out screencap -p > "$GS_ANDROID_EVIDENCE_TMP/checkpoint.png" && [[ -s "$GS_ANDROID_EVIDENCE_TMP/checkpoint.png" ]]; then
        cp "$GS_ANDROID_EVIDENCE_TMP/checkpoint.png" "$GS_ANDROID_DIST/acceptance/checkpoint-latest.png"
    fi
}
collect_evidence() {
    local result=$?
    trap - EXIT INT TERM
    checkpoint
    timeout 15s adb logcat -d -t 2000 > "$GS_ANDROID_DIST/acceptance/logcat.txt" || true
    timeout 15s adb shell dumpsys activity services com.grillsergeant.performance > "$GS_ANDROID_DIST/acceptance/services-after-run.txt" || true
    printf '%s\n' "$result" > "$GS_ANDROID_DIST/acceptance/host-exit-code.txt"
    exit "$result"
}
trap collect_evidence EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
adb shell wm size 1440x3120
adb shell wm density 560
adb install -r "$GS_ANDROID_DIST/gs-floating-monitor-v2.apk"
adb install -r "$GS_ANDROID_DIST/gs-floating-monitor-acceptance-v2.apk"
adb shell appops set com.grillsergeant.performance SYSTEM_ALERT_WINDOW allow
adb shell pm grant com.grillsergeant.performance android.permission.POST_NOTIFICATIONS
run_instrumentation() {
    timeout --signal=TERM --kill-after=10s 480s adb shell am instrument -w com.grillsergeant.performance.test/com.grillsergeant.performance.OverlayAcceptance | tee overlay-acceptance.txt
}
run_instrumentation &
GS_ANDROID_RUN_PID=$!
while kill -0 "$GS_ANDROID_RUN_PID" 2>/dev/null; do
    sleep 20
    if kill -0 "$GS_ANDROID_RUN_PID" 2>/dev/null; then checkpoint; fi
done
if wait "$GS_ANDROID_RUN_PID"; then GS_ANDROID_RESULT=0; else GS_ANDROID_RESULT=$?; fi
if [[ "$GS_ANDROID_RESULT" -ne 0 ]]; then exit "$GS_ANDROID_RESULT"; fi
grep -F 'OK (' overlay-acceptance.txt
