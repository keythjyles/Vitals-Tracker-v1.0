package com.grillsergeant.performance;

import android.accessibilityservice.AccessibilityServiceInfo;
import android.app.*;
import android.content.*;
import android.graphics.Bitmap;
import android.graphics.Rect;
import android.os.*;
import android.provider.Settings;
import android.view.InputDevice;
import android.view.MotionEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import android.view.accessibility.AccessibilityWindowInfo;
import java.io.File;
import java.io.FileOutputStream;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import org.json.JSONObject;
import org.json.JSONArray;

/** Device/emulator acceptance runner. Fixture is conspicuously labelled and cleared at exit. */
public final class OverlayAcceptance extends Instrumentation {
    private int checks;
    @Override public void onCreate(Bundle arguments) { super.onCreate(arguments); start(); }
    private void require(boolean condition, String label) {
        if (!condition) throw new AssertionError(label);
        checks++; Bundle result = new Bundle(); result.putString("stream", "PASS " + label + "\n"); sendStatus(0, result);
    }
    private AccessibilityNodeInfo find(AccessibilityNodeInfo node, String description) {
        if (node == null) return null;
        if (description.equals(String.valueOf(node.getContentDescription()))) return node;
        for (int i = 0; i < node.getChildCount(); i++) { AccessibilityNodeInfo found = find(node.getChild(i), description); if (found != null) return found; }
        return null;
    }
    private AccessibilityNodeInfo find(String description) {
        for (AccessibilityWindowInfo window : getUiAutomation().getWindows()) {
            AccessibilityNodeInfo found = find(window.getRoot(), description); if (found != null) return found;
        }
        return null;
    }
    private AccessibilityNodeInfo waitNode(String description) {
        for (int i = 0; i < 30; i++) { AccessibilityNodeInfo node = find(description); if (node != null) return node; SystemClock.sleep(200); }
        return null;
    }
    private void click(String description) {
        AccessibilityNodeInfo node = waitNode(description); require(node != null, "Control found: " + description);
        require(node.performAction(AccessibilityNodeInfo.ACTION_CLICK), "Control activated: " + description); SystemClock.sleep(600);
    }
    private void screenshot(String filename) throws Exception {
        Bitmap bitmap = getUiAutomation().takeScreenshot(); require(bitmap != null, "Screenshot captured: " + filename);
        File folder = new File(getTargetContext().getExternalFilesDir(null), "acceptance"); folder.mkdirs();
        try (FileOutputStream stream = new FileOutputStream(new File(folder, filename))) { bitmap.compress(Bitmap.CompressFormat.PNG, 100, stream); }
        bitmap.recycle();
    }
    private String shell(String command) throws Exception {
        try (ParcelFileDescriptor pipe = getUiAutomation().executeShellCommand(command);
             ParcelFileDescriptor.AutoCloseInputStream stream = new ParcelFileDescriptor.AutoCloseInputStream(pipe);
             ByteArrayOutputStream bytes = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[8192]; int count;
            while ((count = stream.read(buffer)) != -1) {
                if (bytes.size() + count > 4 * 1024 * 1024) throw new IllegalStateException("Evidence response too large");
                bytes.write(buffer, 0, count);
            }
            return new String(bytes.toByteArray(), StandardCharsets.UTF_8);
        }
    }
    private void evidence(String filename, String content) throws Exception {
        File folder = new File(getTargetContext().getExternalFilesDir(null), "acceptance"); folder.mkdirs();
        try (FileOutputStream stream = new FileOutputStream(new File(folder, filename))) { stream.write(content.getBytes(StandardCharsets.UTF_8)); }
    }
    private boolean settingsHierarchy() {
        AccessibilityNodeInfo active = getUiAutomation().getRootInActiveWindow();
        if (active != null && "com.android.settings".equals(String.valueOf(active.getPackageName()))) return true;
        for (AccessibilityWindowInfo window : getUiAutomation().getWindows()) {
            AccessibilityNodeInfo node = window.getRoot();
            if (node != null && "com.android.settings".equals(String.valueOf(node.getPackageName()))) return true;
        }
        return false;
    }
    private String hierarchyPackages() {
        StringBuilder values = new StringBuilder();
        for (AccessibilityWindowInfo window : getUiAutomation().getWindows()) {
            AccessibilityNodeInfo node = window.getRoot();
            values.append("window=").append(window.getId()).append(" type=").append(window.getType()).append(" active=").append(window.isActive()).append(" package=").append(node == null ? "unavailable" : node.getPackageName()).append('\n');
        }
        return values.toString();
    }
    private void drag(int x1, int y1, int x2, int y2) {
        long at = SystemClock.uptimeMillis();
        MotionEvent down = MotionEvent.obtain(at, at, MotionEvent.ACTION_DOWN, x1, y1, 0); down.setSource(InputDevice.SOURCE_TOUCHSCREEN); getUiAutomation().injectInputEvent(down, true); down.recycle();
        for (int i = 1; i <= 12; i++) {
            SystemClock.sleep(25); MotionEvent move = MotionEvent.obtain(at, SystemClock.uptimeMillis(), MotionEvent.ACTION_MOVE, x1 + (x2 - x1) * i / 12f, y1 + (y2 - y1) * i / 12f, 0);
            move.setSource(InputDevice.SOURCE_TOUCHSCREEN); getUiAutomation().injectInputEvent(move, true); move.recycle();
        }
        MotionEvent up = MotionEvent.obtain(at, SystemClock.uptimeMillis(), MotionEvent.ACTION_UP, x2, y2, 0); up.setSource(InputDevice.SOURCE_TOUCHSCREEN); getUiAutomation().injectInputEvent(up, true); up.recycle(); SystemClock.sleep(600);
    }
    @Override public void onStart() {
        Context target = getTargetContext(); Bundle result = new Bundle(); Activity activity = null; int resultCode = Activity.RESULT_OK;
        try {
            require(Settings.canDrawOverlays(target), "System overlay permission actually granted");
            JSONObject sample = new JSONObject();
            sample.put("totalCatalogViews", 123456); sample.put("todayViews", 789); sample.put("todayBaseline", "partial"); sample.put("vpm", 12.5);
            sample.put("viewsPerSecond", 12.5 / 60); sample.put("hourlyPace", 750); sample.put("acceleration", 1.25); sample.put("followersToday", 35);
            sample.put("hottestVideo", new JSONObject().put("title", "ACCEPTANCE FIXTURE — NOT LIVE").put("publicationId", "fixture"));
            sample.put("starsReceived", JSONObject.NULL); sample.put("starsToday", -10);
            sample.put("starsRevenueTodayCents", -10); sample.put("starsRevenueTotalCents", 1000); sample.put("starsPaidOutCents", 0);
            JSONObject starEvidence = new JSONObject();
            starEvidence.put("total", new JSONArray().put(new JSONObject().put("observedAtUtc", "2026-12-09T16:00:00Z").put("source", "fixture-total-source").put("coverage", "reported")));
            starEvidence.put("today", new JSONArray().put(new JSONObject().put("observedAtUtc", "2026-12-10T16:00:00Z").put("source", "fixture-today-source").put("coverage", "partial")));
            starEvidence.put("paidOut", new JSONArray().put(new JSONObject().put("observedAtUtc", "2026-12-08T16:00:00Z").put("source", "fixture-payout-source").put("coverage", "reported")));
            sample.put("stars", new JSONObject().put("metricEvidence", starEvidence));
            JSONObject priceAnchor = new JSONObject().put("hundredStarsCents", 100);
            require("$1.00".equals(MonitorData.moneyCents(priceAnchor, "hundredStarsCents")), "100 Stars at one cent each displays $1.00");
            require(MonitorData.knownWholeSigned(sample, "starsToday") && "-$0.10".equals(MonitorData.moneyDeltaCents(sample, "starsRevenueTodayCents")), "Known negative today correction stays -10 Stars and -$0.10");
            require("—".equals(MonitorData.moneyCents(sample, "starsRevenueTodayCents")), "Absolute amounts still reject negative values");
            require("$10.00".equals(MonitorData.moneyCents(sample, "starsRevenueTotalCents")), "1000 Stars at one cent each displays $10.00");
            require("$0.00".equals(MonitorData.moneyCents(sample, "starsPaidOutCents")), "Known zero paid out stays $0.00");
            require(!MonitorData.knownWholeNonnegative(sample, "starsReceived") && "—".equals(MonitorData.moneyCents(sample, "missingRevenue")), "Unknown Stars values do not become zero");
            sample.put("isBreakout", false); sample.put("stale", false); sample.put("observedAtUtc", Instant.now().toString()); sample.put("sourceLabel", "ACCEPTANCE FIXTURE — NOT LIVE");
            require("123,456".equals(MonitorData.number(sample, "totalCatalogViews", 0)), "Exact view formatting");
            require("12.5".equals(MonitorData.number(sample, "vpm", 1)), "Exact VPM formatting");
            require("—".equals(MonitorData.number(sample, "missing", 0)), "Missing data stays unknown");
            sample.put("zero", 0); require("0".equals(MonitorData.number(sample, "zero", 0)), "Real zero retained");
            require(!MonitorData.stale(sample, System.currentTimeMillis()), "Fresh fixture timestamp");
            require(MonitorData.stale(sample, System.currentTimeMillis() + 3600000), "Old observations marked stale");
            require(target.getSharedPreferences("monitor", Context.MODE_PRIVATE).edit().clear().putString("lastSummary", sample.toString()).putString("refreshSeconds", "0").putInt("widthDp", 260).putInt("fontPercent", 100).commit(), "Fixture saved to isolated test install");
            activity = startActivitySync(new Intent(target, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            final Activity visibleActivity = activity;
            runOnMainSync(() -> visibleActivity.startForegroundService(new Intent(target, OverlayService.class).setAction(OverlayService.SHOW)));
            SystemClock.sleep(1200);
            AccessibilityServiceInfo info = getUiAutomation().getServiceInfo(); info.flags |= AccessibilityServiceInfo.FLAG_RETRIEVE_INTERACTIVE_WINDOWS; getUiAutomation().setServiceInfo(info);
            require(waitNode("GS TOTAL VIEWS: 123,456") != null, "Native overlay renders exact fixture values");
            screenshot("overlay-before-settings.png");
            String resolved = shell("cmd package resolve-activity --brief -a android.settings.SETTINGS");
            evidence("settings-resolved.txt", resolved);
            String settingsComponent = "";
            for (String line : resolved.split("\n")) if (line.trim().matches("com[.]android[.]settings/[A-Za-z0-9_.]+")) settingsComponent = line.trim();
            require(!settingsComponent.isEmpty(), "Actual installed Settings component resolved");
            String launched = shell("am start -W -n " + settingsComponent);
            evidence("settings-launch.txt", launched);
            require(launched.contains("Status: ok") && !launched.contains("Error"), "Resolved Settings activity successfully launched");
            boolean settingsResumed = false, settingsFocused = false;
            String activities = "", windows = "";
            for (int attempt = 0; attempt < 60; attempt++) {
                settingsResumed = false; settingsFocused = false;
                activities = shell("dumpsys activity activities");
                windows = shell("dumpsys window windows");
                for (String line : activities.split("\n")) if (line.contains("ResumedActivity") && line.contains("com.android.settings/")) settingsResumed = true;
                for (String line : windows.split("\n")) if (line.contains("mCurrentFocus") && line.contains("com.android.settings/")) settingsFocused = true;
                if (settingsResumed && (settingsHierarchy() || settingsFocused)) break;
                SystemClock.sleep(250);
            }
            evidence("activities-above-settings.txt", activities);
            evidence("windows-above-settings.txt", windows);
            evidence("ui-window-packages.txt", hierarchyPackages());
            screenshot("overlay-settings-launch-state.png");
            require(settingsResumed && (settingsHierarchy() || settingsFocused), "Another application (Android Settings) is actually resumed and focused");
            // Android Settings can explicitly hide third-party overlays. Preserve that protected-screen
            // observation, then require a genuinely different ordinary application for the positive test.
            boolean settingsSuppressesOverlays = windows.contains("HIDE_NON_SYSTEM_OVERLAY_WINDOWS");
            evidence("settings-overlay-policy.txt", "HIDE_NON_SYSTEM_OVERLAY_WINDOWS=" + settingsSuppressesOverlays + "\n");
            require(OverlayService.running, "Overlay service survives protected Settings window");
            String otherPackage = "", otherComponent = "";
            StringBuilder attempts = new StringBuilder();
            for (String candidate : new String[]{"com.android.chrome", "com.android.browser", "org.chromium.webview_shell", "com.google.android.deskclock", "com.android.deskclock", "com.google.android.calculator", "com.android.calculator2"}) {
                String resolvedOther = shell("cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -p " + candidate);
                String component = "";
                for (String line : resolvedOther.split("\n")) if (line.trim().startsWith(candidate + "/") && line.trim().matches("[A-Za-z0-9_.]+/[A-Za-z0-9_.]+")) component = line.trim();
                attempts.append(candidate).append(" resolved=").append(component).append('\n');
                if (component.isEmpty()) continue;
                String launch = shell("am start -W -n " + component); evidence("launch-" + candidate + ".txt", launch);
                if (!launch.contains("Status: ok") || launch.contains("Error")) continue;
                boolean resumed = false, focused = false, overlayVisible = false;
                String activityEvidence = "", windowEvidence = "";
                for (int attempt = 0; attempt < 60; attempt++) {
                    resumed = false; focused = false;
                    activityEvidence = shell("dumpsys activity activities"); windowEvidence = shell("dumpsys window windows");
                    for (String line : activityEvidence.split("\n")) if (line.contains("ResumedActivity") && line.contains(candidate + "/")) resumed = true;
                    for (String line : windowEvidence.split("\n")) if (line.contains("mCurrentFocus") && line.contains(candidate + "/")) focused = true;
                    AccessibilityNodeInfo current = getUiAutomation().getRootInActiveWindow();
                    boolean hierarchy = current != null && candidate.equals(String.valueOf(current.getPackageName()));
                    overlayVisible = find("GS TOTAL VIEWS: 123,456") != null;
                    if (resumed && (focused || hierarchy) && overlayVisible) { otherPackage = candidate; otherComponent = component; break; }
                    SystemClock.sleep(250);
                }
                evidence("activities-" + candidate + ".txt", activityEvidence); evidence("windows-" + candidate + ".txt", windowEvidence);
                evidence("ui-packages-" + candidate + ".txt", hierarchyPackages()); screenshot("overlay-attempt-" + candidate + ".png");
                attempts.append("resumed=").append(resumed).append(" focused=").append(focused).append(" overlayVisible=").append(overlayVisible).append('\n');
                if (!otherPackage.isEmpty()) break;
            }
            evidence("ordinary-app-attempts.txt", attempts.toString());
            require(!otherPackage.isEmpty(), "Ordinary independent application is actually foreground with simultaneous overlay");
            require(waitNode("GS TOTAL VIEWS: 123,456") != null, "Overlay remains visible above another application");
            evidence("cross-app-target.json", new JSONObject().put("package", otherPackage).put("component", otherComponent).put("settingsProtectedOverlaySuppression", settingsSuppressesOverlays).toString());
            screenshot("overlay-above-other-app.png");
            AccessibilityNodeInfo grip = waitNode("Move monitor. Drag this title. Activate to expand or collapse.");
            require(grip != null, "Drag handle exposed to accessibility"); Rect before = new Rect(); grip.getBoundsInScreen(before);
            drag(before.centerX(), before.centerY(), before.centerX() + 80, before.centerY() + 150);
            Rect after = new Rect(); waitNode("Move monitor. Drag this title. Activate to expand or collapse.").getBoundsInScreen(after);
            require(Math.abs(after.top - before.top) > 40 || Math.abs(after.left - before.left) > 40, "Drag actually changes overlay position");
            click("Expand monitor"); require(waitNode("Make monitor wider") != null, "Expanded width controls visible");
            int oldWidth = target.getSharedPreferences("monitor", Context.MODE_PRIVATE).getInt("widthDp", 260);
            click("Make monitor wider"); require(target.getSharedPreferences("monitor", Context.MODE_PRIVATE).getInt("widthDp", 260) > oldWidth, "Width preference changes");
            click("Larger monitor text"); require(target.getSharedPreferences("monitor", Context.MODE_PRIVATE).getInt("fontPercent", 100) == 110, "Text size changes");
            screenshot("overlay-expanded.png");
            require(waitNode("Stars today · Correction: -10") != null, "Known negative Stars today correction is included in expanded display");
            require(waitNode("Earned today · Correction: -$0.10") != null && waitNode("Earned total: $10.00") != null, "Expanded Stars correction and earned total use integer cents accurately");
            require(waitNode("Paid out: $0.00") != null, "Actual zero paid out is displayed separately");
            require(find("Stars received: 0") == null, "Unknown Stars received is not displayed as zero");
            AccessibilityNodeInfo payout = waitNode("Paid out: $0.00"); payout.performAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_SHOW_ON_SCREEN.getId()); SystemClock.sleep(400);
            require(waitNode("Paid out: $0.00").isVisibleToUser(), "Expanded Stars rows can be brought visibly on screen");
            screenshot("overlay-expanded-stars-fixture.png");
            require(waitNode("Stars Total evidence: Total as of Dec 9, 10:00 AM CT · fixture-total-source · reported") != null, "Stars total uses its own historical as-of and source");
            require(waitNode("Stars Today evidence: Today as of Dec 10, 10:00 AM CT · fixture-today-source · partial") != null, "Stars today preserves its own source timestamp and partial coverage");
            AccessibilityNodeInfo payoutEvidence = waitNode("Stars Paid out evidence: Paid out as of Dec 8, 10:00 AM CT · fixture-payout-source · reported");
            require(payoutEvidence != null, "Stars payout keeps a separate historical as-of date");
            payoutEvidence.performAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_SHOW_ON_SCREEN.getId()); SystemClock.sleep(400);
            require(waitNode("Stars Paid out evidence: Paid out as of Dec 8, 10:00 AM CT · fixture-payout-source · reported").isVisibleToUser(), "Individual Stars evidence can be displayed visibly");
            screenshot("overlay-stars-evidence-fixture.png");
            click("Collapse monitor"); require(waitNode("Expand monitor") != null, "Collapse returns compact controls");
            require(find("Stars today · Correction: -10") == null && find("Paid out: $0.00") == null, "Collapsed monitor has no added Stars rows");
            click("Refresh saved observations"); require(waitNode("GS TOTAL VIEWS: 123,456") != null, "Missing pairing preserves prior observation");
            target.getSharedPreferences("monitor", Context.MODE_PRIVATE).edit().putString("platform", "instagram").commit();
            runOnMainSync(() -> target.startService(new Intent(target, OverlayService.class).setAction(OverlayService.REFRESH)));
            require(waitNode("GS TOTAL VIEWS: —") != null, "Offline selection change shows unknown instead of another selection's totals");
            require(find("GS TOTAL VIEWS: 123,456") == null, "Prior catalog total is not mislabelled as selected platform");
            require(target.getSharedPreferences("monitor", Context.MODE_PRIVATE).getString("lastSummary", "").contains("123456"), "Prior selection observation remains preserved");
            target.getSharedPreferences("monitor", Context.MODE_PRIVATE).edit().putString("platform", "").commit();
            runOnMainSync(() -> target.startService(new Intent(target, OverlayService.class).setAction(OverlayService.REFRESH)));
            require(waitNode("GS TOTAL VIEWS: 123,456") != null, "Returning to original selection restores its exact cached observation");
            click("Dismiss monitor and stop automatic refresh"); SystemClock.sleep(500);
            require(!OverlayService.running, "Dismiss stops foreground service");
            require(find("GS TOTAL VIEWS: 123,456") == null, "Dismiss removes overlay window");
            // singleTask restoration delivers onNewIntent to this existing activity. startActivitySync
            // waits for a fresh onCreate and can wait forever here; use normal launch and actual state.
            final Activity restoringActivity = activity;
            runOnMainSync(() -> restoringActivity.startActivity(new Intent(target, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP)));
            boolean restoredForeground = false;
            for (int attempt = 0; attempt < 60; attempt++) {
                String ownActivities = shell("dumpsys activity activities");
                boolean resumed = false;
                for (String line : ownActivities.split("\n")) if (line.contains("ResumedActivity") && line.contains(target.getPackageName() + "/")) resumed = true;
                AccessibilityNodeInfo current = getUiAutomation().getRootInActiveWindow();
                restoredForeground = resumed && current != null && target.getPackageName().equals(String.valueOf(current.getPackageName()));
                if (restoredForeground) break;
                SystemClock.sleep(250);
            }
            evidence("restoration-activities.txt", shell("dumpsys activity activities"));
            evidence("restoration-ui-packages.txt", hierarchyPackages());
            require(restoredForeground, "Existing singleTask activity is actually foreground before restoring service");
            runOnMainSync(() -> restoringActivity.startForegroundService(new Intent(target, OverlayService.class).setAction(OverlayService.SHOW)));
            require(waitNode("GS TOTAL VIEWS: 123,456") != null, "Monitor can be restored after dismissal");
            result.putString("stream", "OK (" + checks + " acceptance checks). Cross-app screenshot is an explicitly labelled synthetic fixture, not provider live data.\n");
            result.putInt("checksPassed", checks);
        } catch (Throwable failure) {
            try {
                screenshot("failure-state.png");
                evidence("failure-activities.txt", shell("dumpsys activity activities"));
                evidence("failure-windows.txt", shell("dumpsys window windows"));
                evidence("failure-ui-packages.txt", hierarchyPackages());
            } catch (Throwable evidenceUnavailable) { }
            result.putString("stream", "FAIL after " + checks + " checks: " + failure.getClass().getSimpleName() + ": " + failure.getMessage() + "\n");
            resultCode = Activity.RESULT_CANCELED;
        } finally {
            target.stopService(new Intent(target, OverlayService.class));
            target.getSharedPreferences("monitor", Context.MODE_PRIVATE).edit().clear().commit();
            if (activity != null) { final Activity closing = activity; runOnMainSync(closing::finish); }
        }
        finish(resultCode, result);
    }
}
