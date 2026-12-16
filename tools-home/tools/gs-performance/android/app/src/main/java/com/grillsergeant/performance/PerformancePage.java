package com.grillsergeant.performance;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.os.Handler;
import android.os.Looper;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.widget.*;
import java.text.NumberFormat;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import org.json.JSONArray;
import org.json.JSONObject;

/** Ordinary full-screen app. Optional overlay permission is never consulted here. */
final class PerformancePage {
    private final Activity activity;
    private final ExecutorService worker;
    private final SharedPreferences prefs;
    private final Runnable pair, settings;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final String[] keys = {"title", "qty", "gain", "growthPercent", "vpm", "vpmDeltaPercent"};
    private final String[] labels = {"Title", "Qty", "Gain", "Growth %", "VPM", "VPM Δ%"};
    private final float[] weights = {26, 18, 14, 14, 13, 15};
    private JSONObject snapshot;
    private LinearLayout root, rows, total;
    private TextView notice;
    TextView status;
    private String platform = "", sort = "gain";
    private boolean descending = true, busy, active, showAll = false;
    PerformancePage(Activity activity, ExecutorService worker, SharedPreferences prefs, Runnable pair, Runnable settings) {
        this.activity = activity; this.worker = worker; this.prefs = prefs; this.pair = pair; this.settings = settings;
        try { JSONArray saved=new JSONArray(prefs.getString("fullColumnWidths","[]"));float sum=0;boolean valid=saved.length()==6;for(int i=0;i<6&&valid;i++){double w=saved.getDouble(i);valid=w>=7&&w<=45;sum+=w;}if(valid&&Math.abs(sum-100)<.01)for(int i=0;i<6;i++)weights[i]=(float)saved.getDouble(i); }catch(Exception ignored){}
        platform = prefs.getString("fullPlatform", "");
        try { snapshot = new JSONObject(prefs.getString("lastGrid", "{}")); } catch (Exception ignored) { snapshot = new JSONObject(); }
        if (new SecureToken(activity).read() == null) { snapshot = new JSONObject(); prefs.edit().remove("lastGrid").apply(); }
    }
    private int dp(float value) { return Math.round(value * activity.getResources().getDisplayMetrics().density); }
    private TextView text(String value, float size) { TextView v = new TextView(activity); v.setText(value); v.setTextSize(size); v.setTextColor(Color.WHITE); return v; }
    private Button button(String value, Runnable action) { Button b = new Button(activity); b.setText(value); b.setTextSize(14); b.setAllCaps(false); b.setPadding(dp(6),0,dp(6),0); b.setMinWidth(0); b.setMinimumWidth(0); b.setOnClickListener(v -> action.run()); return b; }
    void show() {
        root = new LinearLayout(activity); root.setOrientation(LinearLayout.VERTICAL); root.setBackgroundColor(Color.BLACK); root.setPadding(dp(8), dp(12), dp(8), dp(12));
        activity.setContentView(root);
        root.setOnApplyWindowInsetsListener((view, insets) -> { root.setPadding(dp(8), dp(8)+insets.getSystemWindowInsetTop(), dp(8), dp(8)+insets.getSystemWindowInsetBottom()); return insets; });
        TextView name = text("GS Light Cockpit",24); name.setTextColor(Color.rgb(255,220,0)); root.addView(name);
        root.addView(text("Manual refresh · Current checkpoint · Central Time",11));
        LinearLayout actions = new LinearLayout(activity);
        actions.addView(button("Refresh", () -> load(false)), new LinearLayout.LayoutParams(0,dp(46),1));
        actions.addView(button("Copy", this::copy), new LinearLayout.LayoutParams(0,dp(46),1));
        actions.addView(button("Share", this::share), new LinearLayout.LayoutParams(0,dp(46),1)); root.addView(actions);
        status = text("Loading saved readings…",14); status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE); root.addView(status);
        LinearLayout filter = new LinearLayout(activity);
        for (String p : new String[]{"", "facebook", "instagram"}) filter.addView(button(p.isEmpty()?"All":p.equals("facebook")?"FB":"IG", () -> { platform=p; prefs.edit().putString("fullPlatform",p).apply(); render(); }), new LinearLayout.LayoutParams(0,dp(42),1));
        root.addView(filter);
        Button movement = button("Show all", () -> {}); movement.setOnClickListener(v -> {showAll=!showAll;movement.setText(showAll?"Show significant moves":"Show all");render();}); root.addView(movement);
        LinearLayout headings = new LinearLayout(activity); headings.setBackgroundColor(Color.rgb(16,38,56));
        for (int i=0;i<labels.length;i++) {
            final int index=i; TextView h=cell(labels[i],i,11,true); h.setContentDescription("Sort by "+labels[i]);
            h.setOnClickListener(v -> { descending=sort.equals(keys[index])?!descending:true;sort=keys[index];render(); });
            h.setOnLongClickListener(v -> { if(index<5)resizeColumn(index,headings);return true; });
            headings.addView(h,new LinearLayout.LayoutParams(0,dp(32),weights[i]));
        }
        root.addView(headings);
        ScrollView scroll = new ScrollView(activity); scroll.setFillViewport(false);
        rows = new LinearLayout(activity); rows.setOrientation(LinearLayout.VERTICAL); scroll.addView(rows);
        root.addView(scroll,new LinearLayout.LayoutParams(-1,0,1));
        total = new LinearLayout(activity); total.setBackgroundColor(Color.rgb(16,38,56)); root.addView(total);
        notice = text("",12); root.addView(notice);
        LinearLayout bottom = new LinearLayout(activity); bottom.setBaselineAligned(false);
        bottom.addView(button("Connect app",pair),new LinearLayout.LayoutParams(0,dp(42),1));
        bottom.addView(button("Facebook",()->activity.startActivity(new Intent(Intent.ACTION_VIEW,android.net.Uri.parse(Api.DASHBOARD+"?connect=facebook")))),new LinearLayout.LayoutParams(0,dp(42),1));
        bottom.addView(button("Overlay settings",settings),new LinearLayout.LayoutParams(0,dp(42),1));root.addView(bottom);
        render(); resume();
    }
    void resume() { if(active)return;active=true;load(false); }
    void pause() { active=false; }
    private TextView cell(String value,int i,float size,boolean bold) {
        TextView v=text(value,size);v.setSingleLine(true);v.setHorizontallyScrolling(false);if(i==0&&!bold)v.setEllipsize(TextUtils.TruncateAt.END);else v.setAutoSizeTextTypeUniformWithConfiguration(6,Math.round(size),1,TypedValue.COMPLEX_UNIT_SP);v.setGravity(Gravity.START|Gravity.CENTER_VERTICAL);v.setPadding(dp(2),0,dp(2),0);if(bold)v.setTypeface(null,Typeface.BOLD);return v;
    }
    private ArrayList<JSONObject> selected() {
        ArrayList<JSONObject> list=platformRows();if(!showAll)list.removeIf(r -> !significant(r));
        Collections.sort(list,(a,b)->{if(sort.equals("title"))return(descending?-1:1)*a.optString(sort).compareToIgnoreCase(b.optString(sort));boolean am=missing(a,sort),bm=missing(b,sort);if(am||bm)return am?(bm?0:1):-1;return(descending?-1:1)*Double.compare(a.optDouble(sort),b.optDouble(sort));});return list;
    }
    private ArrayList<JSONObject> platformRows(){ArrayList<JSONObject> list=new ArrayList<>();JSONArray source=snapshot.optJSONArray("rows");if(source!=null)for(int i=0;i<source.length();i++){JSONObject r=source.optJSONObject(i);if(r!=null&&(platform.isEmpty()||platform.equals(r.optString("platform"))))list.add(r);}return list;}
    private boolean significant(JSONObject r){try{if(r.optBoolean("stale",false)||System.currentTimeMillis()-Instant.parse(r.optString("observedAtUtc")).toEpochMilli()>1800000)return false;}catch(Exception e){return false;}return Math.abs(r.optDouble("gain",0))>=100||Math.abs(r.optDouble("gain",0))>=25&&r.optDouble("vpm",0)>=5&&Math.abs(r.optDouble("vpmDeltaPercent",0))>=50;}
    private static boolean missing(JSONObject o,String key) { return !o.has(key)||o.isNull(key)||!Double.isFinite(o.optDouble(key)); }
    private static String number(double value,int digits) { NumberFormat n=NumberFormat.getNumberInstance(Locale.US);n.setMaximumFractionDigits(digits);n.setMinimumFractionDigits(digits);return n.format(value); }
    private String formatted(JSONObject row,int i) {
        if(i==0)return row.optString("title","Unnamed video");if(i==5)return row.optString("deltaLabel","—");String key=keys[i];if(missing(row,key))return "—";double value=row.optDouble(key);return(i==2&&value>0?"+":"")+number(value,i==3?1:i==4?2:0)+(i==3?"%":"");
    }
    private void render() {
        if(rows==null)return;rows.removeAllViews();total.removeAllViews();ArrayList<JSONObject> list=selected();
        for(JSONObject r:list){
            LinearLayout line=new LinearLayout(activity);line.setBackgroundColor(r.optString("platform").equals("facebook")?Color.rgb(25,58,91):Color.rgb(87,38,61));
            for(int i=0;i<6;i++){TextView v=cell(formatted(r,i),i,i==0||i==1?14:12,false);v.setContentDescription(labels[i]+": "+formatted(r,i));if(i>=4){String direction=r.optString("direction");v.setTextColor(direction.equals("up")?Color.rgb(128,230,161):direction.equals("down")?Color.rgb(255,119,119):Color.rgb(196,208,221));}line.addView(v,new LinearLayout.LayoutParams(0,dp(31),weights[i]));}rows.addView(line);
        }
        String[] values=totals(list);
        for(int i=0;i<6;i++)total.addView(cell(values[i],i,i==1?14:11,true),new LinearLayout.LayoutParams(0,dp(34),weights[i]));
        String observed=snapshot.optString("observedAtUtc","");status.setText("Readings: "+stamp(observed));
        boolean excluded=false;for(JSONObject row:list)if(row.optBoolean("excludedFromTotals",false)){excluded=true;break;}
        notice.setText(list.isEmpty()?"No significant moves. Quiet films are hidden. Refresh reads the latest saved checkpoint.":"Automatic refresh OFF. Latest checkpoint only. "+(excluded?"Unverified counts are excluded from TOTAL. ":"")+"Quiet films are hidden unless Show all is selected.");
    }
    private String[] totals(ArrayList<JSONObject> displayed){ArrayList<JSONObject> list=platformRows();double qty=0,gain=0,baseline=0,vpm=0;int known=0,comparable=0;String interval=null;boolean aligned=true;for(JSONObject r:list){if(r.optBoolean("excludedFromTotals",false))continue;if(!missing(r,"qty")){known++;qty+=r.optDouble("qty");}if(!missing(r,"gain")){comparable++;gain+=r.optDouble("gain");baseline+=r.optDouble("previousQty");String key=r.optString("baselineAtUtc")+"|"+r.optString("observedAtUtc");if(interval==null)interval=key;else if(!interval.equals(key))aligned=false;if(missing(r,"vpm"))aligned=false;else vpm+=r.optDouble("vpm");}}return new String[]{"TOTAL · "+list.size(),known>0?number(qty,0):"—",comparable>0?(gain>0?"+":"")+number(gain,0):"—",baseline>0?number(100*gain/baseline,1)+"%":"—",comparable>0&&aligned?number(vpm,2):"—","—"};}
    private static String stamp(String value) { try{return DateTimeFormatter.ofPattern("MMM d, h:mm:ss a 'CT'",Locale.US).withZone(ZoneId.of("America/Chicago")).format(Instant.parse(value));}catch(Exception ignored){return "not yet available";} }
    void load(boolean collect) {
        if(busy||!active)return;String token=new SecureToken(activity).read();if(token==null){status.setText("Connect this app once to load your readings.");return;}busy=true;if(collect)status.setText("Pulling Facebook metrics…");
        worker.execute(()->{
            JSONObject current=null;String result=null;boolean expired=false;
            try{if(collect){JSONObject source=Api.refresh(token);String state=source.optString("status");if(!state.equals("success")&&!state.equals("partial"))result="Saved readings retained · "+source.optString("errorCategory",state);}
                current=Api.get("",token).getJSONObject("grid");prefs.edit().putString("lastGrid",current.toString()).apply();
            }catch(SecurityException e){expired=true;new SecureToken(activity).clear();prefs.edit().remove("lastGrid").apply();result="Connection expired. Tap Connect app.";}
            catch(Exception e){result=e.getMessage()==null?"Network unavailable. Saved readings retained.":e.getMessage();}
            final JSONObject loaded=current;final String message=result;final boolean clear=expired;
            activity.runOnUiThread(()->{busy=false;if(activity.isFinishing()||!active)return;if(clear)snapshot=new JSONObject();if(loaded!=null)snapshot=loaded;render();if(message!=null)status.setText(message+" · "+stamp(snapshot.optString("observedAtUtc")));});
        });
    }
    private static String copyTitle(String value) {
        // Enumerate ECMAScript whitespace: Android/ICU \s also matches U+0085.
        for(String line:(value==null?"":value).split("\\r\\n?|\\n|\\u2028|\\u2029",-1)) {
            String title=line.replaceAll("[\\u0009-\\u000D \\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000\\uFEFF]+"," ").replaceAll("\\A +| +\\z","");
            if(!title.isEmpty())return title.codePointCount(0,title.length())>64?title.substring(0,title.offsetByCodePoints(0,63)).replaceAll(" +\\z","")+"…":title;
        }
        return "—";
    }
    private String exportText() {
        StringBuilder text=new StringBuilder();for(int i=0;i<6;i++)text.append(i>0?"\t":"").append(labels[i]);
        ArrayList<JSONObject> list=selected();
        for(JSONObject r:list){text.append('\n');for(int i=0;i<6;i++)text.append(i>0?"\t":"").append(i==0?copyTitle(r.isNull("title")?null:r.optString("title","")):formatted(r,i));}
        text.append('\n');String[] sums=totals(list);for(int i=0;i<6;i++)text.append(i>0?"\t":"").append(sums[i]);
        return text.toString();
    }
    private void copy(){ClipboardManager clipboard=(ClipboardManager)activity.getSystemService(Context.CLIPBOARD_SERVICE);clipboard.setPrimaryClip(ClipData.newPlainText("GS Performance",exportText()));Toast.makeText(activity,"Readings copied",Toast.LENGTH_SHORT).show();}
    private void share(){Intent intent=new Intent(Intent.ACTION_SEND);intent.setType("text/plain");intent.putExtra(Intent.EXTRA_TEXT,exportText());activity.startActivity(Intent.createChooser(intent,"Share performance readings"));}
    private void resizeColumn(int index,LinearLayout headings){SeekBar bar=new SeekBar(activity);bar.setMax(30);bar.setProgress(Math.round(weights[index]-7));new AlertDialog.Builder(activity).setTitle(labels[index]+" width").setView(bar).setPositiveButton("Apply",(dialog,which)->{float requested=bar.getProgress()+7,change=Math.max(7-weights[index],Math.min(weights[index+1]-7,requested-weights[index]));weights[index]+=change;weights[index+1]-=change;JSONArray saved=new JSONArray();for(float w:weights)saved.put((Object)Float.valueOf(w));prefs.edit().putString("fullColumnWidths",saved.toString()).apply();for(int i=0;i<6;i++)headings.getChildAt(i).setLayoutParams(new LinearLayout.LayoutParams(0,dp(32),weights[i]));render();}).setNegativeButton("Cancel",null).show();}
}
