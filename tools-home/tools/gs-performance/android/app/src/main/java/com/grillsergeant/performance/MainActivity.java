package com.grillsergeant.performance;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.view.WindowInsets;
import android.widget.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.ArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private SharedPreferences prefs;
    private PerformancePage performance;
    private boolean settingsPage;
    private TextView status;
    private LinearLayout body;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private boolean exchanging;
    private boolean restoreOnResume;
    private String lastRenderedSummary = "";
    private int dp(int value) { return Math.round(value * getResources().getDisplayMetrics().density); }
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        prefs = getSharedPreferences("monitor", MODE_PRIVATE);
        if(!prefs.getBoolean("manualCockpitV5",false))prefs.edit().putString("refreshSeconds","0").putBoolean("manualCockpitV5",true).apply();
        buildPage();
        handleIntent(getIntent());
    }
    @Override protected void onNewIntent(Intent intent) { super.onNewIntent(intent); setIntent(intent); handleIntent(intent); }
    @Override protected void onResume() {
        super.onResume();
        if (!exchanging && !lastRenderedSummary.equals(prefs.getString("lastSummary", "{}"))) buildPage();
        updateStatus();
        if (restoreOnResume) { restoreOnResume = false; showMonitor(); }
    }
    private TextView text(String content, int size) {
        TextView v = new TextView(this); v.setText(content); v.setTextColor(Color.WHITE); v.setTextSize(size);
        v.setPadding(0, dp(8), 0, dp(8)); body.addView(v); return v;
    }
    private void button(String label, Runnable action) {
        Button button = new Button(this); button.setText(label); button.setTextSize(20); button.setAllCaps(false);
        button.setMinHeight(dp(52)); button.setOnClickListener(v -> action.run());
        body.addView(button, new LinearLayout.LayoutParams(-1, -2));
    }
    private void buildPage() {
        if(performance!=null)performance.pause();
        lastRenderedSummary=prefs.getString("lastSummary","{}");
        settingsPage=false;
        performance=new PerformancePage(this,worker,prefs,this::pair,()->{performance.pause();settingsPage=true;buildSettingsPage();});
        performance.show();status=performance.status;
    }
    private void buildSettingsPage() {
        lastRenderedSummary = prefs.getString("lastSummary", "{}");
        ScrollView scroll = new ScrollView(this); scroll.setFillViewport(true); scroll.setBackgroundColor(Color.BLACK);
        body = new LinearLayout(this); body.setOrientation(LinearLayout.VERTICAL); body.setPadding(dp(16), dp(16), dp(16), dp(24));
        scroll.addView(body); setContentView(scroll);
        scroll.setOnApplyWindowInsetsListener((view, insets) -> {
            int top, bottom;
            if (Build.VERSION.SDK_INT >= 30) { android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars()); top = bars.top; bottom = bars.bottom; }
            else { top = insets.getSystemWindowInsetTop(); bottom = insets.getSystemWindowInsetBottom(); }
            scroll.setPadding(0, top, 0, bottom); return insets;
        });
        button("Back to performance readings", this::buildPage);
        TextView title = text("GS Floating Monitor", 28); title.setTextColor(Color.rgb(255, 220, 0));
        status = text("Checking connection…", 20); status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        text("Pair once, allow floating access, then tap Show monitor. Drag its title to move it above your other apps.", 20);
        button("1. Pair with my dashboard", this::pair);
        button("2. Allow display over other apps", () -> startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + getPackageName()))));
        button("3. Allow restore notification", () -> {
            if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
                requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 7);
            else startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName()));
        });
        button("Show monitor", this::showMonitor);
        button("Dismiss monitor", () -> { stopService(new Intent(this, OverlayService.class)); updateStatus(); });
        button("Open full dashboard", () -> startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(Api.DASHBOARD))));
        text("Monitor selection", 23);
        JSONObject cached;
        try { cached = new JSONObject(prefs.getString("lastSummary", "{}")); } catch (Exception ignored) { cached = new JSONObject(); }
        JSONArray platforms = cached.optJSONArray("platforms");
        ArrayList<String> platformKeys = new ArrayList<>(); ArrayList<String> platformLabels = new ArrayList<>();
        platformKeys.add(""); platformLabels.add("Entire catalog — all platforms");
        if (platforms != null) for (int i = 0; i < platforms.length(); i++) {
            String key = platforms.optString(i, ""); if (!key.isEmpty()) { platformKeys.add(key); platformLabels.add(key); }
        }
        for (String key : new String[]{"instagram", "facebook", "youtube", "tiktok", "nextdoor"}) if (!platformKeys.contains(key)) { platformKeys.add(key); platformLabels.add(key); }
        selector(platformLabels, platformKeys, "platform", "Platform");
        JSONArray publications = cached.optJSONArray("publications");
        ArrayList<String> postKeys = new ArrayList<>(); ArrayList<String> postLabels = new ArrayList<>();
        postKeys.add(""); postLabels.add("All videos in selected platform");
        if (publications != null) for (int i = 0; i < publications.length(); i++) {
            JSONObject post = publications.optJSONObject(i); if (post == null) continue;
            String id = post.optString("publicationId", "");
            if (!id.isEmpty()) { postKeys.add(id); postLabels.add(post.optString("platform") + " · " + post.optString("publicationTitle", id)); }
        }
        String savedPost = prefs.getString("publicationId", "");
        if (!savedPost.isEmpty() && !postKeys.contains(savedPost)) { postKeys.add(savedPost); postLabels.add("Selected video (refresh to load title)"); }
        selector(postLabels, postKeys, "publicationId", "Video");
        text("Size and refresh", 23);
        seek("Width", "widthDp", 220, 400, 260, " dp");
        seek("Text size", "fontPercent", 80, 150, 100, "%");
        ArrayList<String> cadenceLabels = new ArrayList<>(); ArrayList<String> cadenceKeys = new ArrayList<>();
        String[] labels = {"Adaptive — 1 min breakout / 5 min normal", "Manual only", "Every 30 seconds", "Every minute", "Every 5 minutes", "Every 15 minutes"};
        String[] values = {"-1", "0", "30", "60", "300", "900"};
        for (int i = 0; i < labels.length; i++) { cadenceLabels.add(labels[i]); cadenceKeys.add(values[i]); }
        selector(cadenceLabels, cadenceKeys, "refreshSeconds", "Automatic refresh");
        text("Refresh reads saved observations. Provider reporting may be delayed; an unchanged or stale timestamp stays visible. Automatic refresh pauses when the screen is off and stops when dismissed.", 18);
        button("Apply settings and refresh", () -> { if (OverlayService.running) startService(new Intent(this, OverlayService.class).setAction(OverlayService.REFRESH)); else showMonitor(); });
        button("Forget this device pairing", () -> {
            stopService(new Intent(this, OverlayService.class)); new SecureToken(this).clear();
            prefs.edit().remove("lastSummary").remove("lastGrid").apply(); updateStatus();
        });
        text("Restore using this app’s icon or its notification. Some secure apps and Android permission screens intentionally hide overlays. This app does not read your other apps or capture their screens.", 18);
    }
    private void selector(ArrayList<String> labels, ArrayList<String> keys, String key, String description) {
        text(description, 18);
        Spinner spinner = new Spinner(this); spinner.setContentDescription(description); spinner.setMinimumHeight(dp(52));
        ArrayAdapter<String> adapter = new ArrayAdapter<>(this, android.R.layout.simple_spinner_dropdown_item, labels);
        spinner.setAdapter(adapter); int selected = Math.max(0, keys.indexOf(prefs.getString(key, key.equals("refreshSeconds") ? "0" : "")));
        spinner.setSelection(selected, false); body.addView(spinner, new LinearLayout.LayoutParams(-1, -2));
        spinner.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener() {
            @Override public void onItemSelected(AdapterView<?> parent, View view, int position, long id) { prefs.edit().putString(key, keys.get(position)).apply(); }
            @Override public void onNothingSelected(AdapterView<?> parent) { }
        });
    }
    private void seek(String label, String key, int min, int max, int initial, String suffix) {
        int current = Math.max(min, Math.min(max, prefs.getInt(key, initial)));
        TextView value = text(label + ": " + current + suffix, 18);
        SeekBar seek = new SeekBar(this); seek.setMax(max - min); seek.setProgress(current - min);
        seek.setContentDescription(label); seek.setMinimumHeight(dp(48)); body.addView(seek);
        seek.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override public void onProgressChanged(SeekBar bar, int progress, boolean user) {
                value.setText(label + ": " + (min + progress) + suffix); if (user) prefs.edit().putInt(key, min + progress).apply();
            }
            @Override public void onStartTrackingTouch(SeekBar bar) { }
            @Override public void onStopTrackingTouch(SeekBar bar) { }
        });
    }
    void showMonitor() {
        if (!Settings.canDrawOverlays(this)) { status.setText("Allow display over other apps, return here, then tap Show monitor."); return; }
        if (new SecureToken(this).read() == null) { status.setText("Pair with your dashboard first."); return; }
        try { startForegroundService(new Intent(this, OverlayService.class).setAction(OverlayService.SHOW)); status.setText("Monitor shown. Open another app to keep using it."); }
        catch (RuntimeException denied) { status.setText("Android could not start the monitor. Keep this app visible and tap Show monitor again."); }
    }
    private void updateStatus() {
        if (status == null || exchanging) return;
        if(!settingsPage){if(performance!=null)performance.resume();return;}
        boolean paired = new SecureToken(this).read() != null;
        status.setText((paired ? "Paired" : "Not paired") + " · " + (Settings.canDrawOverlays(this) ? "Floating access allowed" : "Floating access needed") + "\n" + (OverlayService.running ? "Monitor running" : "Monitor dismissed"));
    }
    private static String randomUrl(int bytes) {
        byte[] value = new byte[bytes]; new SecureRandom().nextBytes(value);
        return android.util.Base64.encodeToString(value, android.util.Base64.URL_SAFE | android.util.Base64.NO_WRAP | android.util.Base64.NO_PADDING);
    }
    private void pair() {
        try {
            String verifier = randomUrl(32), state = randomUrl(24);
            String challenge = android.util.Base64.encodeToString(MessageDigest.getInstance("SHA-256").digest(verifier.getBytes(StandardCharsets.US_ASCII)), android.util.Base64.URL_SAFE | android.util.Base64.NO_WRAP | android.util.Base64.NO_PADDING);
            prefs.edit().putString("pairVerifier", verifier).putString("pairState", state).putLong("pairStarted", System.currentTimeMillis()).commit();
            Uri url = Uri.parse(Api.DASHBOARD + "pair.html").buildUpon().appendQueryParameter("challenge", challenge).appendQueryParameter("state", state).appendQueryParameter("app","live").build();
            startActivity(new Intent(Intent.ACTION_VIEW, url));
        } catch (Exception failed) { status.setText("Could not open pairing. Try again."); }
    }
    private void handleIntent(Intent intent) {
        if (intent == null) return;
        if (OverlayService.SHOW.equals(intent.getAction())) restoreOnResume = true;
        Uri uri = intent.getData();
        if (uri == null || !"gsperformancelive".equals(uri.getScheme()) || !"pair".equals(uri.getHost())) return;
        setIntent(new Intent(this, MainActivity.class)); // Do not retain the one-use code in activity state.
        String state = uri.getQueryParameter("state"), code = uri.getQueryParameter("code");
        String expected = prefs.getString("pairState", ""), verifier = prefs.getString("pairVerifier", "");
        long age = System.currentTimeMillis() - prefs.getLong("pairStarted", 0);
        if (exchanging || state == null || !state.equals(expected) || expected.isEmpty() || code == null || !code.matches("[A-Za-z0-9_-]{16,400}") || verifier.isEmpty() || age < 0 || age > 600000) {
            status.setText("Pairing link expired or did not match this device. Tap Pair again."); return;
        }
        exchanging = true; status.setText("Finishing secure device pairing…");
        worker.execute(() -> {
            String message;
            try {
                JSONObject response = Api.exchange(code, verifier);
                String token = response.getString("token"), expires = response.getString("expiresAtUtc");
                if (token.length() < 32 || token.length() > 4096) throw new IllegalStateException();
                Instant.parse(expires); new SecureToken(this).save(token, expires);
                message = "Connected. Loading performance readings…";
            } catch (Exception failed) { message = "Pairing could not finish. Tap Pair again; no password is needed in this app."; }
            prefs.edit().remove("pairVerifier").remove("pairState").remove("pairStarted").commit();
            final String result = message;
            runOnUiThread(() -> { exchanging = false; if(!settingsPage&&performance!=null){performance.load(false);} status.setText(result); });
        });
    }
    @Override protected void onPause() { if(performance!=null)performance.pause();super.onPause(); }
    @Override protected void onDestroy() { if(performance!=null)performance.pause();worker.shutdown(); super.onDestroy(); }
}
