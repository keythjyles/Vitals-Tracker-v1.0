package com.grillsergeant.performance;

import android.app.*;
import android.content.*;
import android.content.pm.ServiceInfo;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.*;
import android.provider.Settings;
import android.view.*;
import android.widget.*;
import java.net.URLEncoder;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONObject;
import org.json.JSONArray;

public final class OverlayService extends Service {
    static final String SHOW = "com.grillsergeant.performance.SHOW";
    static final String REFRESH = "com.grillsergeant.performance.REFRESH";
    static final String DISMISS = "com.grillsergeant.performance.DISMISS";
    static volatile boolean running;
    private static final String CHANNEL = "gs_floating_monitor";
    private static final int NOTIFICATION = 2002;
    private WindowManager manager;
    private WindowManager.LayoutParams window;
    private LinearLayout panel;
    private TextView freshness;
    private SharedPreferences prefs;
    private JSONObject data = new JSONObject();
    private String error = "";
    private String dataSelection = "|";
    private boolean expanded, active, screenOn = true;
    private int failures;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService network = Executors.newSingleThreadExecutor();
    private final AtomicBoolean inFlight = new AtomicBoolean(false);
    private final Runnable automatic = () -> refresh(false);
    private final Runnable clock = new Runnable() { @Override public void run() { if (!active) return; updateFreshness(); main.postDelayed(this, 15000); } };
    private final BroadcastReceiver screen = new BroadcastReceiver() {
        @Override public void onReceive(Context c, Intent intent) {
            screenOn = !Intent.ACTION_SCREEN_OFF.equals(intent.getAction());
            main.removeCallbacks(automatic);
            if (screenOn && active) refresh(false);
        }
    };
    private int dp(int n) { return Math.round(n * getResources().getDisplayMetrics().density); }
    private float scale() { return Math.max(.8f, Math.min(1.5f, prefs.getInt("fontPercent", 100) / 100f)); }
    @Override public void onCreate() {
        super.onCreate(); prefs = getSharedPreferences("monitor", MODE_PRIVATE); manager = (WindowManager) getSystemService(WINDOW_SERVICE);
        expanded = prefs.getBoolean("expanded", false);
        dataSelection = prefs.getString("lastSummarySelection", "|");
        try { data = new JSONObject(prefs.getString("lastSummary", "{}")); } catch (Exception ignored) { }
        NotificationManager notifications = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        notifications.createNotificationChannel(new NotificationChannel(CHANNEL, "GS floating monitor", NotificationManager.IMPORTANCE_LOW));
        IntentFilter filter = new IntentFilter(); filter.addAction(Intent.ACTION_SCREEN_OFF); filter.addAction(Intent.ACTION_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(screen, filter, Context.RECEIVER_NOT_EXPORTED); else registerReceiver(screen, filter);
    }
    @Override public int onStartCommand(Intent intent, int flags, int id) {
        if (intent != null && DISMISS.equals(intent.getAction())) { dismiss(); return START_NOT_STICKY; }
        // Started only by a visible activity or a user notification action; never by boot or a worker.
        try {
            if (Build.VERSION.SDK_INT >= 34) startForeground(NOTIFICATION, notification(true), ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
            else startForeground(NOTIFICATION, notification(true));
        } catch (RuntimeException denied) { stopSelf(); return START_NOT_STICKY; }
        if (!Settings.canDrawOverlays(this)) { stopSelf(); return START_NOT_STICKY; }
        ((NotificationManager)getSystemService(NOTIFICATION_SERVICE)).cancel(NOTIFICATION + 1);
        active = true; running = true;
        if (panel == null) createPanel(); else render();
        main.removeCallbacks(clock); main.post(clock);
        refresh(true);
        return START_NOT_STICKY;
    }
    private PendingIntent launch(String action, int code) {
        Intent intent = new Intent(this, MainActivity.class).setAction(action).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(this, code, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
    private Notification notification(boolean visible) {
        Notification.Builder builder = new Notification.Builder(this, CHANNEL).setSmallIcon(android.R.drawable.ic_menu_view)
            .setContentTitle(visible ? "GS monitor is floating" : "GS monitor dismissed")
            .setContentText(visible ? "Tap for settings. Drag monitor title to move." : "Tap Restore to show the monitor again.")
            .setContentIntent(launch(visible ? "SETTINGS" : SHOW, 1)).setOngoing(visible).setOnlyAlertOnce(true)
            .addAction(new Notification.Action.Builder(null, "Restore", launch(SHOW, 2)).build());
        if (visible) {
            PendingIntent hide = PendingIntent.getService(this, 3, new Intent(this, OverlayService.class).setAction(DISMISS), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            builder.addAction(new Notification.Action.Builder(null, "Dismiss", hide).build());
        }
        return builder.build();
    }
    private Rect bounds() {
        if (Build.VERSION.SDK_INT >= 30) {
            WindowMetrics metrics = manager.getCurrentWindowMetrics();
            Rect safe = new Rect(metrics.getBounds());
            android.graphics.Insets insets = metrics.getWindowInsets().getInsetsIgnoringVisibility(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
            safe.left += insets.left; safe.right -= insets.right; safe.top += insets.top; safe.bottom -= insets.bottom;
            return safe;
        }
        android.util.DisplayMetrics dm = getResources().getDisplayMetrics(); return new Rect(0, dp(24), dm.widthPixels, dm.heightPixels - dp(32));
    }
    private void createPanel() {
        panel = new LinearLayout(this); panel.setOrientation(LinearLayout.VERTICAL); panel.setPadding(dp(8), dp(4), dp(8), dp(6));
        GradientDrawable background = new GradientDrawable(); background.setColor(Color.BLACK); background.setCornerRadius(dp(12)); background.setStroke(dp(2), Color.rgb(255, 220, 0)); panel.setBackground(background);
        panel.setElevation(dp(8));
        window = new WindowManager.LayoutParams(dp(prefs.getInt("widthDp", 260)), WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY, WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL, PixelFormat.TRANSLUCENT);
        window.gravity = Gravity.TOP | Gravity.LEFT;
        window.x = prefs.getInt("x", dp(12)); window.y = prefs.getInt("y", dp(90));
        render();
        try { manager.addView(panel, window); panel.post(this::clampPosition); }
        catch (RuntimeException revoked) { panel = null; stopSelf(); }
    }
    private TextView label(String value, float sp, boolean bold, int color) {
        TextView text = new TextView(this); text.setText(value); text.setTextSize(sp * scale()); text.setTextColor(color);
        text.setPadding(dp(3), dp(2), dp(3), dp(2)); if (bold) text.setTypeface(Typeface.DEFAULT, Typeface.BOLD); return text;
    }
    private void metric(LinearLayout box, String name, String value) {
        box.addView(label(name, 12, true, Color.LTGRAY));
        TextView number = label(value, 24, true, Color.WHITE); number.setContentDescription(name + ": " + value); box.addView(number);
    }
    private Button button(String value, String description, Runnable action) {
        Button button = new Button(this); button.setText(value); button.setAllCaps(false); button.setTextSize(15 * scale());
        button.setTextColor(Color.BLACK); button.setMinWidth(0); button.setMinimumWidth(0); button.setMinHeight(dp(48));
        button.setContentDescription(description); button.setOnClickListener(v -> action.run()); return button;
    }
    private void render() {
        if (panel == null) return;
        String requestedSelection = prefs.getString("platform", "") + "|" + prefs.getString("publicationId", "");
        if (!requestedSelection.equals(dataSelection)) {
            data = new JSONObject();
            if (requestedSelection.equals(prefs.getString("lastSummarySelection", "|"))) {
                try { data = new JSONObject(prefs.getString("lastSummary", "{}")); } catch (Exception ignored) { }
            }
            dataSelection = requestedSelection; error = "Waiting for selected observations";
        }
        panel.removeAllViews();
        String selection = prefs.getString("publicationId", "").isEmpty() ? prefs.getString("platform", "") : "Selected video";
        TextView grip = label("GS  •  " + (selection.isEmpty() ? "Catalog" : selection) + "  •  drag", 15, true, Color.rgb(255, 220, 0));
        grip.setMinHeight(dp(44)); grip.setGravity(Gravity.CENTER_VERTICAL); grip.setContentDescription("Move monitor. Drag this title. Activate to expand or collapse.");
        grip.setOnClickListener(v -> toggle()); grip.setOnTouchListener(new Drag()); panel.addView(grip);
        LinearLayout metrics = new LinearLayout(this); metrics.setOrientation(LinearLayout.VERTICAL);
        metric(metrics, "GS TOTAL VIEWS", MonitorData.number(data, "totalCatalogViews", 0));
        String baseline = data.optString("todayBaseline", "unavailable");
        metric(metrics, baseline.equals("partial") ? "TODAY +VIEWS · PARTIAL" : "TODAY +VIEWS", MonitorData.signed(data, "todayViews"));
        metric(metrics, "CURRENT VPM", MonitorData.number(data, "vpm", 1));
        TextView hottest = label("HOTTEST VIDEO\n" + MonitorData.hottest(data), 15, true, Color.WHITE); hottest.setMaxLines(3); metrics.addView(hottest);
        if (data.optBoolean("isBreakout", false)) {
            TextView breakout = label("BREAKOUT", 17, true, Color.rgb(255, 220, 0)); metrics.addView(breakout);
            metrics.addView(label("Views / second  " + MonitorData.number(data, "viewsPerSecond", 2) + "\nHourly pace  " + MonitorData.number(data, "hourlyPace", 0)
                + "\nAcceleration  " + MonitorData.number(data, "acceleration", 2) + " VPM/min\nFollowers today  " + MonitorData.signed(data, "followersToday"), 17, true, Color.WHITE));
        }
        if (expanded) {
            metrics.addView(label(data.optString("sourceLabel", "Source unavailable"), 15, false, Color.LTGRAY));
            metrics.addView(label("Daily totals use Central Time. A partial baseline covers only the observed portion of today.", 14, false, Color.LTGRAY));
            LinearLayout size = new LinearLayout(this);
            size.addView(button("A−", "Smaller monitor text", () -> resize(-10)), new LinearLayout.LayoutParams(0, -2, 1));
            size.addView(button("A+", "Larger monitor text", () -> resize(10)), new LinearLayout.LayoutParams(0, -2, 1));
            size.addView(button("⚙", "Monitor settings and video selection", this::settings), new LinearLayout.LayoutParams(0, -2, 1)); metrics.addView(size);
            LinearLayout width = new LinearLayout(this);
            width.addView(button("Narrower", "Make monitor narrower", () -> width(-20)), new LinearLayout.LayoutParams(0, -2, 1));
            width.addView(button("Wider", "Make monitor wider", () -> width(20)), new LinearLayout.LayoutParams(0, -2, 1)); metrics.addView(width);
            starsRows(metrics);
        }
        ScrollView scroll = new ScrollView(this); scroll.addView(metrics);
        int available = Math.max(dp(140), bounds().height() - dp(180));
        panel.addView(scroll, new LinearLayout.LayoutParams(-1, Math.min(measuredHeight(metrics), available)));
        freshness = label("", 13, false, Color.LTGRAY); freshness.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE); panel.addView(freshness); updateFreshness();
        LinearLayout actions = new LinearLayout(this);
        actions.addView(button("↻", "Refresh saved observations", () -> refresh(true)), new LinearLayout.LayoutParams(0, -2, 1));
        actions.addView(button(expanded ? "−" : "+", expanded ? "Collapse monitor" : "Expand monitor", this::toggle), new LinearLayout.LayoutParams(0, -2, 1));
        actions.addView(button("↗", "Open full performance dashboard", () -> startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(Api.DASHBOARD)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))), new LinearLayout.LayoutParams(0, -2, 1));
        actions.addView(button("×", "Dismiss monitor and stop automatic refresh", this::dismiss), new LinearLayout.LayoutParams(0, -2, 1)); panel.addView(actions);
        window.width = Math.max(dp(200), Math.min(dp(prefs.getInt("widthDp", 260)), bounds().width() - dp(12)));
        if (panel.isAttachedToWindow()) { try { manager.updateViewLayout(panel, window); panel.post(this::clampPosition); } catch (RuntimeException ignored) { stopSelf(); } }
    }
    private void starsRows(LinearLayout box) {
        String[][] fields = {{"starsReceived", "Stars received"}, {"starsToday", "Stars today"},
            {"starsRevenueTodayCents", "Earned today"}, {"starsRevenueTotalCents", "Earned total"}, {"starsPaidOutCents", "Paid out"}};
        boolean heading = false;
        java.util.LinkedHashSet<String> evidenceGroups = new java.util.LinkedHashSet<>();
        for (String[] field : fields) {
            boolean todayDelta = field[0].equals("starsToday") || field[0].equals("starsRevenueTodayCents");
            if (todayDelta ? !MonitorData.knownWholeSigned(data, field[0]) : !MonitorData.knownWholeNonnegative(data, field[0])) continue;
            if (!heading) {
                box.addView(label("Facebook Stars", 18, true, Color.rgb(255, 220, 0)));
                box.addView(label("Earned amounts are estimates. Negative today values are counter corrections; paid out is separate.", 13, false, Color.LTGRAY));
                heading = true;
            }
            evidenceGroups.add(field[0].equals("starsPaidOutCents") ? "paidOut" : todayDelta ? "today" : "total");
            String amount = field[0].endsWith("Cents") ? (todayDelta ? MonitorData.moneyDeltaCents(data, field[0]) : MonitorData.moneyCents(data, field[0])) : MonitorData.number(data, field[0], 0);
            boolean correction = todayDelta && ((Number)data.opt(field[0])).doubleValue() < 0;
            String name = field[1] + (correction ? " · Correction" : "");
            TextView row = label(name + "  " + amount, 17, true, Color.WHITE);
            row.setContentDescription(name + ": " + amount); box.addView(row);
        }
        JSONObject stars = data.optJSONObject("stars");
        JSONObject evidence = stars == null ? null : stars.optJSONObject("metricEvidence");
        for (String group : evidenceGroups) {
            String groupLabel = group.equals("paidOut") ? "Paid out" : group.equals("today") ? "Today" : "Total";
            JSONArray entries = evidence == null ? null : evidence.optJSONArray(group);
            if (entries == null || entries.length() == 0) {
                TextView row = label(groupLabel + " as of unavailable · Source unknown", 13, false, Color.LTGRAY);
                row.setContentDescription("Stars " + groupLabel + " evidence unavailable"); box.addView(row); continue;
            }
            for (int index = 0; index < entries.length(); index++) {
                JSONObject entry = entries.optJSONObject(index); if (entry == null) continue;
                String stamp = MonitorData.updated(entry);
                if (stamp.equals("No observations")) stamp = "unavailable";
                String source = entry.optString("source", "unknown"); if (source.isEmpty() || source.equals("null")) source = "unknown";
                String coverage = entry.optString("coverage", ""); if (coverage.equals("null")) coverage = "";
                String line = groupLabel + " as of " + stamp + " · " + source + (coverage.isEmpty() ? "" : " · " + coverage);
                TextView row = label(line, 13, false, Color.LTGRAY);
                row.setContentDescription("Stars " + groupLabel + " evidence: " + line); box.addView(row);
            }
        }
    }
    private int measuredHeight(View view) {
        view.measure(View.MeasureSpec.makeMeasureSpec(Math.max(dp(180), Math.min(dp(prefs.getInt("widthDp", 260)) - dp(20), bounds().width() - dp(32))), View.MeasureSpec.AT_MOST), View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED));
        return view.getMeasuredHeight();
    }
    private void toggle() { expanded = !expanded; prefs.edit().putBoolean("expanded", expanded).apply(); render(); }
    private void resize(int delta) { prefs.edit().putInt("fontPercent", Math.max(80, Math.min(150, prefs.getInt("fontPercent", 100) + delta))).apply(); render(); }
    private void width(int delta) { prefs.edit().putInt("widthDp", Math.max(220, Math.min(400, prefs.getInt("widthDp", 260) + delta))).apply(); render(); }
    private void settings() { startActivity(new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP)); }
    private void updateFreshness() {
        if (freshness == null) return;
        boolean stale = MonitorData.stale(data, System.currentTimeMillis());
        freshness.setText((stale ? "STALE · " : "Updated · ") + MonitorData.updated(data) + (error.isEmpty() ? "" : "\n" + error));
        freshness.setTextColor(stale || !error.isEmpty() ? Color.rgb(255, 210, 80) : Color.rgb(170, 255, 180));
    }
    private void refresh(boolean manual) {
        main.removeCallbacks(automatic);
        if (!active || (!manual && (!screenOn || "0".equals(prefs.getString("refreshSeconds", "-1"))))) { updateFreshness(); return; }
        if (!inFlight.compareAndSet(false, true)) return;
        String token = new SecureToken(this).read();
        if (token == null) { inFlight.set(false); error = "Pair device in GS Floating Monitor"; updateFreshness(); schedule(); return; }
        String platform = prefs.getString("platform", ""), publication = prefs.getString("publicationId", "");
        String selected = platform + "|" + publication;
        network.execute(() -> {
            JSONObject result = null; String failure = "";
            try {
                String query = "?platform=" + URLEncoder.encode(platform, "UTF-8") + "&publicationId=" + URLEncoder.encode(publication, "UTF-8");
                result = Api.get(query, token);
            } catch (SecurityException expired) { failure = "Pairing expired — open settings"; }
            catch (Exception unavailable) { failure = "Offline / refresh failed — observation retained"; }
            final JSONObject response = result; final String message = failure;
            main.post(() -> {
                inFlight.set(false); if (!active) return;
                if (!selected.equals(prefs.getString("platform", "") + "|" + prefs.getString("publicationId", ""))) { refresh(true); return; }
                error = message;
                if (response != null) { data = response; dataSelection = selected; failures = 0; prefs.edit().putString("lastSummary", response.toString()).putString("lastSummarySelection", selected).apply(); }
                else failures = Math.min(5, failures + 1);
                render(); schedule();
            });
        });
    }
    private void schedule() {
        main.removeCallbacks(automatic);
        if (!active || !screenOn) return;
        int seconds;
        try { seconds = Integer.parseInt(prefs.getString("refreshSeconds", "-1")); } catch (NumberFormatException ignored) { seconds = -1; }
        if (seconds == 0) return;
        if (seconds < 0) seconds = data.optBoolean("isBreakout", false) ? 60 : 300;
        seconds = Math.max(30, Math.min(3600, seconds));
        long backoff = Math.min(3600, seconds * (1L << failures));
        main.postDelayed(automatic, backoff * 1000);
    }
    private void clampPosition() {
        if (panel == null || !panel.isAttachedToWindow()) return;
        Rect safe = bounds();
        // TOP/LEFT offsets are relative to Android's usable display origin for overlay windows.
        window.x = Math.max(dp(4), Math.min(window.x, safe.width() - panel.getWidth() - dp(4)));
        window.y = Math.max(dp(4), Math.min(window.y, safe.height() - panel.getHeight() - dp(4)));
        try { manager.updateViewLayout(panel, window); } catch (RuntimeException ignored) { stopSelf(); }
        prefs.edit().putInt("x", window.x).putInt("y", window.y).apply();
    }
    private final class Drag implements View.OnTouchListener {
        float downX, downY; int startX, startY; boolean moved;
        @Override public boolean onTouch(View view, android.view.MotionEvent event) {
            if (event.getAction() == MotionEvent.ACTION_DOWN) { downX = event.getRawX(); downY = event.getRawY(); startX = window.x; startY = window.y; moved = false; return true; }
            if (event.getAction() == MotionEvent.ACTION_MOVE) {
                float dx = event.getRawX() - downX, dy = event.getRawY() - downY;
                if (Math.abs(dx) + Math.abs(dy) > dp(6)) moved = true;
                if (moved) { window.x = startX + Math.round(dx); window.y = startY + Math.round(dy); clampPosition(); } return true;
            }
            if (event.getAction() == MotionEvent.ACTION_UP) { if (!moved) view.performClick(); else clampPosition(); return true; }
            return event.getAction() == MotionEvent.ACTION_CANCEL;
        }
    }
    private void dismiss() {
        active = false; main.removeCallbacksAndMessages(null);
        if (panel != null) { try { manager.removeView(panel); } catch (RuntimeException ignored) { } panel = null; }
        stopForeground(STOP_FOREGROUND_REMOVE);
        NotificationManager notifications = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        notifications.notify(NOTIFICATION + 1, notification(false));
        stopSelf();
    }
    @Override public void onConfigurationChanged(android.content.res.Configuration newConfig) { super.onConfigurationChanged(newConfig); if (panel != null) { render(); panel.post(this::clampPosition); } }
    @Override public void onDestroy() {
        active = false; running = false; main.removeCallbacksAndMessages(null); network.shutdownNow();
        try { unregisterReceiver(screen); } catch (RuntimeException ignored) { }
        if (panel != null) { try { manager.removeView(panel); } catch (RuntimeException ignored) { } panel = null; }
        super.onDestroy();
    }
    @Override public IBinder onBind(Intent intent) { return null; }
}
