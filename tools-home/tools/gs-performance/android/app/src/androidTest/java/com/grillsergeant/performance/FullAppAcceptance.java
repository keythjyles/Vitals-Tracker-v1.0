package com.grillsergeant.performance;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Rect;
import android.os.Bundle;
import android.os.SystemClock;
import android.provider.Settings;
import android.view.View;
import android.view.ViewGroup;
import android.view.accessibility.AccessibilityNodeInfo;
import android.widget.TextView;
import java.io.File;
import java.io.FileOutputStream;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import org.json.JSONArray;
import org.json.JSONObject;

/** Test APK only: non-exported in-process fixture; never connects to production. */
public final class FullAppAcceptance extends Instrumentation {
    private int checks;
    @Override public void onCreate(Bundle args){super.onCreate(args);start();}
    private void require(boolean value,String description){if(!value)throw new AssertionError(description);checks++;}
    private void checkedMain(Runnable work){final Throwable[] error={null};runOnMainSync(()->{try{work.run();}catch(Throwable e){error[0]=e;}});if(error[0]!=null)throw new AssertionError(error[0]);}
    private AccessibilityNodeInfo find(String label){AccessibilityNodeInfo root=getUiAutomation().getRootInActiveWindow();return root==null?null:find(root,label);}
    private AccessibilityNodeInfo waitNode(String label){long until=SystemClock.uptimeMillis()+10000;AccessibilityNodeInfo node;do{node=find(label);if(node!=null)return node;SystemClock.sleep(150);}while(SystemClock.uptimeMillis()<until);return null;}
    private boolean waitAbsent(Activity activity,String label){long until=SystemClock.uptimeMillis()+10000;final boolean[] absent={false};do{checkedMain(()->absent[0]=findNativeText(activity.getWindow().getDecorView(),label)==null);if(absent[0])return true;SystemClock.sleep(150);}while(SystemClock.uptimeMillis()<until);return false;}
    private AccessibilityNodeInfo find(AccessibilityNodeInfo node,String label){if(label.equals(String.valueOf(node.getText())))return node;for(int i=0;i<node.getChildCount();i++){AccessibilityNodeInfo child=node.getChild(i);if(child!=null){AccessibilityNodeInfo match=find(child,label);if(match!=null)return match;}}return null;}
    private TextView findNativeText(View view,String label){if(view instanceof TextView&&label.contentEquals(((TextView)view).getText()))return (TextView)view;if(view instanceof ViewGroup)for(int i=0;i<((ViewGroup)view).getChildCount();i++){TextView match=findNativeText(((ViewGroup)view).getChildAt(i),label);if(match!=null)return match;}return null;}
    private void fit(View view){if(view instanceof TextView){TextView text=(TextView)view;String label=String.valueOf(text.getContentDescription());if(label.startsWith("Qty:")||label.startsWith("Gain:")||label.startsWith("VPM")||String.valueOf(text.getText()).equals("402,575"))require(text.getLayout()!=null&&text.getLayout().getLineWidth(0)<=text.getWidth()-text.getTotalPaddingLeft()-text.getTotalPaddingRight()+1,"Complete numeric text fits: "+text.getText());}if(view instanceof ViewGroup)for(int i=0;i<((ViewGroup)view).getChildCount();i++)fit(((ViewGroup)view).getChildAt(i));}
    private String clipboard(Activity activity){ClipboardManager clipboard=(ClipboardManager)activity.getSystemService(Context.CLIPBOARD_SERVICE);return String.valueOf(clipboard.getPrimaryClip().getItemAt(0).getText());}
    private String repeat(String value,int count){StringBuilder text=new StringBuilder();for(int i=0;i<count;i++)text.append(value);return text.toString();}
    private void compactTitles() throws Exception {
       Method compact=PerformancePage.class.getDeclaredMethod("copyTitle",String.class);compact.setAccessible(true);
       String[][] cases={{null,"—"},{"","—"},{" \t\r\n\u00A0\uFEFF\u2028 First\t line \u00A0\n#not-copied","First line"},{"\r\n \t\n\u2029Title\rSubtitle","Title"},{repeat("x",64),repeat("x",64)},{repeat("x",65),repeat("x",63)+"…"},{repeat("😀",65),repeat("😀",63)+"…"},{repeat("x",62)+"  words",repeat("x",62)+"…"},{"A\u0085B","A\u0085B"},{"\u0000Title\u0000","\u0000Title\u0000"},{"\u1680A\u2003\u202FB\u205F\u3000","A B"},{"Title \u0085","Title \u0085"},{repeat("x",61)+" \u0085abcdef",repeat("x",61)+" \u0085…"}};
       for(String[] row:cases)require(row[1].equals(compact.invoke(null,row[0])),"Compact title matches web whitespace, first line and Unicode limit");
    }
    @Override public void onStart(){Context target=getTargetContext();Bundle result=new Bundle();Activity activity=null;int code=Activity.RESULT_OK;
      try{
       compactTitles();
       require(!Settings.canDrawOverlays(target),"Ordinary app runs with overlay permission denied");
       target.getSharedPreferences("monitor",Context.MODE_PRIVATE).edit().clear().commit();new SecureToken(target).clear();
       activity=startActivitySync(new Intent(target,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));SystemClock.sleep(600);
       require(waitNode("GS Light Cockpit")!=null,"Ordinary app opens directly to performance screen");
       for(String label:new String[]{"Title","Qty","Gain","Growth %","VPM","VPM Δ%","Refresh","Copy","Share","Facebook"})require(find(label)!=null,"Visible full-app control: "+label);
       JSONObject fixture=new JSONObject().put("schema","GS-Performance-Grid-3").put("observedAtUtc","2026-12-15T20:34:00Z");JSONArray rows=new JSONArray();
       String facebookTitle="\r\n \t\u00a0\r\n FIXTURE ONLY · Facebook \t title\n#full-caption-retained";
       rows.put(new JSONObject().put("publicationId","fixture_fb").put("title",facebookTitle).put("platform","facebook").put("qty",402575).put("gain",3628).put("previousQty",398947).put("growthPercent",.9094).put("vpm",42.68).put("direction","up").put("deltaLabel","↑ +100.0%").put("baselineAtUtc","2026-12-15T20:29:00Z").put("observedAtUtc","2026-12-15T20:34:00Z"));
       rows.put(new JSONObject().put("publicationId","fixture_ig").put("title","FIXTURE ONLY · Instagram").put("platform","instagram").put("qty",0).put("gain",JSONObject.NULL).put("previousQty",JSONObject.NULL).put("growthPercent",JSONObject.NULL).put("vpm",JSONObject.NULL).put("direction","neutral").put("deltaLabel","—"));
       rows.put(new JSONObject().put("publicationId","fixture_combined").put("title","FIXTURE ONLY · Combined Meta").put("platform","instagram").put("qty",150).put("gain",10).put("previousQty",140).put("growthPercent",7.1429).put("vpm",2).put("direction","neutral").put("deltaLabel","—").put("excludedFromTotals",true).put("totalsExclusionReason","combined_meta_requires_disjoint_mapping"));fixture.put("rows",rows);
       String now=java.time.Instant.now().toString(),before=java.time.Instant.now().minusSeconds(300).toString();fixture.put("observedAtUtc",now);rows.getJSONObject(0).put("observedAtUtc",now).put("baselineAtUtc",before);rows.put(new JSONObject().put("publicationId","fixture_quiet").put("title","FIXTURE ONLY · Quiet").put("platform","facebook").put("qty",100).put("gain",3).put("previousQty",97).put("growthPercent",3.0928).put("vpm",.6).put("direction","neutral").put("deltaLabel","—").put("observedAtUtc",now).put("baselineAtUtc",before));
       final Activity visible=activity;Field pageField=MainActivity.class.getDeclaredField("performance");pageField.setAccessible(true);Object page=pageField.get(visible);Field data=PerformancePage.class.getDeclaredField("snapshot");data.setAccessible(true);Method render=PerformancePage.class.getDeclaredMethod("render");render.setAccessible(true);
       checkedMain(()->{try{data.set(page,fixture);render.invoke(page);}catch(Exception e){throw new RuntimeException(e);}});waitForIdleSync();
       require(waitNode("402,575")!=null&&waitNode("+3,628")!=null,"Exact measured quantity and gain displayed");
       require(find("FIXTURE ONLY · Quiet")==null&&waitNode("402,675")!=null,"Counted quiet film stays in TOTAL while hidden");
       require(find("FIXTURE ONLY · Combined Meta")==null,"Quiet ten-view gain is hidden by default");
       require(find("Show all").performAction(AccessibilityNodeInfo.ACTION_CLICK),"Owner can explicitly show quiet readings");waitForIdleSync();
       require(waitNode("0")!=null&&waitNode("—")!=null,"Observed zero and unknown remain distinct");
       checkedMain(()->{TextView caption=findNativeText(visible.getWindow().getDecorView(),facebookTitle);Rect bounds=new Rect();require(caption!=null&&caption.isShown()&&caption.getGlobalVisibleRect(bounds)&&bounds.width()>0&&bounds.height()>0&&("Title: "+facebookTitle).equals(String.valueOf(caption.getContentDescription()))&&facebookTitle.equals(rows.optJSONObject(0).optString("title")),"Visible native title text, full content description and underlying caption are retained");});
       checkedMain(()->fit(visible.getWindow().getDecorView()));
       require(find("Copy").performAction(AccessibilityNodeInfo.ACTION_CLICK),"Actual Copy button clicked");SystemClock.sleep(200);
       String header="Title\tQty\tGain\tGrowth %\tVPM\tVPM Δ%",facebookLine="FIXTURE ONLY · Facebook title\t402,575\t+3,628\t0.9%\t42.68\t↑ +100.0%",combinedLine="FIXTURE ONLY · Combined Meta\t150\t+10\t7.1%\t2.00\t—",instagramLine="FIXTURE ONLY · Instagram\t0\t—\t—\t—\t—",quietLine="FIXTURE ONLY · Quiet\t100\t+3\t3.1%\t0.60\t—",totalLine="TOTAL · 4\t402,675\t+3,631\t0.9%\t43.28\t—";
       String expected=header+"\n"+facebookLine+"\n"+combinedLine+"\n"+quietLine+"\n"+instagramLine+"\n"+totalLine;
       checkedMain(()->{String text=clipboard(visible);require(expected.equals(text),"Copy is only the six-column selected grid and total with exact zero, unknown and excluded-total values");for(String line:text.split("\n",-1))require(line.split("\t",-1).length==6,"Every copied line has exactly six cells");});
       final Intent[] shared={null};ActivityMonitor monitor=new ActivityMonitor(){@Override public ActivityResult onStartActivity(Intent intent){if(Intent.ACTION_CHOOSER.equals(intent.getAction())){shared[0]=intent.getParcelableExtra(Intent.EXTRA_INTENT);return new ActivityResult(Activity.RESULT_CANCELED,null);}return null;}};
       addMonitor(monitor);try{require(find("Share").performAction(AccessibilityNodeInfo.ACTION_CLICK),"Actual Share button clicked");waitForIdleSync();SystemClock.sleep(200);require(shared[0]!=null&&Intent.ACTION_SEND.equals(shared[0].getAction())&&"text/plain".equals(shared[0].getType())&&expected.equals(shared[0].getStringExtra(Intent.EXTRA_TEXT)),"Share uses the exact same compact text as Copy");}finally{removeMonitor(monitor);}
       File folder=new File(target.getExternalFilesDir(null),"acceptance");folder.mkdirs();Bitmap screenshot=getUiAutomation().takeScreenshot();try(FileOutputStream output=new FileOutputStream(new File(folder,"full-app-"+target.getResources().getDisplayMetrics().widthPixels+".png"))){screenshot.compress(Bitmap.CompressFormat.PNG,100,output);}
       require(find("Qty").performAction(AccessibilityNodeInfo.ACTION_CLICK)&&find("Qty").performAction(AccessibilityNodeInfo.ACTION_CLICK),"Quantity heading selects ascending order");
       require(find("Copy").performAction(AccessibilityNodeInfo.ACTION_CLICK),"Sorted Copy button clicked");SystemClock.sleep(200);
       checkedMain(()->require((header+"\n"+instagramLine+"\n"+quietLine+"\n"+combinedLine+"\n"+facebookLine+"\n"+totalLine).equals(clipboard(visible)),"Copy follows the visible ascending sort order"));
       require(find("IG").performAction(AccessibilityNodeInfo.ACTION_CLICK),"Platform filter clicked");require(waitAbsent(visible,facebookTitle)&&waitNode("FIXTURE ONLY · Instagram")!=null,"Filter removes the exact native Facebook caption while retaining the Instagram row");
       require(waitNode("150")!=null,"Combined Meta remains visible as individual historical data");
       require(find("Copy").performAction(AccessibilityNodeInfo.ACTION_CLICK),"Filtered Copy button clicked");SystemClock.sleep(200);
       checkedMain(()->require((header+"\n"+instagramLine+"\n"+combinedLine+"\nTOTAL · 2\t0\t—\t—\t—\t—").equals(clipboard(visible)),"Filtered Copy retains visible rows, real zero and excluded-total semantics without a footer"));
       checkedMain(()->{try{data.set(page,new JSONObject().put("rows",new JSONArray()));render.invoke(page);}catch(Exception e){throw new RuntimeException(e);}});waitForIdleSync();require(find("Copy").performAction(AccessibilityNodeInfo.ACTION_CLICK),"Empty grid Copy clicked");SystemClock.sleep(200);
       checkedMain(()->require((header+"\nTOTAL · 0\t—\t—\t—\t—\t—").equals(clipboard(visible)),"An empty grid still exports exactly the header and unknown total"));
       result.putString("stream","OK ("+checks+" full-app checks). Fixture only; no provider request or production data change.\n");
      }catch(Throwable e){try{File folder=new File(target.getExternalFilesDir(null),"acceptance");folder.mkdirs();Bitmap screenshot=getUiAutomation().takeScreenshot();if(screenshot!=null)try(FileOutputStream output=new FileOutputStream(new File(folder,"full-app-failure.png"))){screenshot.compress(Bitmap.CompressFormat.PNG,100,output);}}catch(Throwable unavailable){}result.putString("stream","FAIL after "+checks+": "+e.getClass().getSimpleName()+": "+e.getMessage()+"\n");code=Activity.RESULT_CANCELED;}
      finally{target.getSharedPreferences("monitor",Context.MODE_PRIVATE).edit().clear().commit();if(activity!=null){final Activity closing=activity;runOnMainSync(closing::finish);}}
      finish(code,result);
    }
}
