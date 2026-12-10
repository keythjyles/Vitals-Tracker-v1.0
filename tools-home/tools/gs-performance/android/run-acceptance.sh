#!/usr/bin/env bash
# Kept in one Bash process: the emulator action executes each script line separately.
set -euo pipefail
GS_ANDROID_DIST="tools-home/tools/gs-performance/android/dist"
GS_ANDROID_EVIDENCE_TMP="$(mktemp -d "${RUNNER_TEMP:-/tmp}/gs-overlay-evidence.XXXXXX")"
mkdir -p "$GS_ANDROID_DIST/acceptance"
collect_evidence() {
    local result=$?
    trap - EXIT
    adb pull /sdcard/Android/data/com.grillsergeant.performance/files/acceptance "$GS_ANDROID_EVIDENCE_TMP/screens" >/dev/null || true
    if [[ -d "$GS_ANDROID_EVIDENCE_TMP/screens" ]]; then
        cp -a "$GS_ANDROID_EVIDENCE_TMP/screens/." "$GS_ANDROID_DIST/acceptance/"
    fi
    adb shell dumpsys window windows > "$GS_ANDROID_DIST/acceptance/windows-after-run.txt" || true
    adb shell dumpsys activity activities > "$GS_ANDROID_DIST/acceptance/activities-after-run.txt" || true
    adb logcat -d -t 2000 > "$GS_ANDROID_DIST/acceptance/logcat.txt" || true
    adb shell dumpsys activity services com.grillsergeant.performance > "$GS_ANDROID_DIST/acceptance/services-after-dismissal.txt" || true
    exit "$result"
}
trap collect_evidence EXIT
adb shell wm size 1440x3120
adb shell wm density 560
adb install -r "$GS_ANDROID_DIST/gs-floating-monitor-v2.apk"
adb install -r "$GS_ANDROID_DIST/gs-floating-monitor-acceptance-v2.apk"
adb shell appops set com.grillsergeant.performance SYSTEM_ALERT_WINDOW allow
adb shell pm grant com.grillsergeant.performance android.permission.POST_NOTIFICATIONS
adb shell am instrument -w com.grillsergeant.performance.test/com.grillsergeant.performance.OverlayAcceptance | tee overlay-acceptance.txt
grep -F 'OK (' overlay-acceptance.txt
