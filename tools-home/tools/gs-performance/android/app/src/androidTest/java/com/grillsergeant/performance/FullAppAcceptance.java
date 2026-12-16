package com.grillsergeant.performance;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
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
    private boolean waitAbsent(String label){long until=SystemClock.uptimeMillis()+10000;do{if(find(label)==null)return true;SystemClock.sleep(150);}while(SystemClock.uptimeMillis()<until);return false;}
    private AccessibilityNodeInfo find(AccessibilityNodeInfo node,String label){if(label.equals(String.valueOf(node.getText())))return node;for(int i=0;i<node.getChildCount();i++){AccessibilityNodeInfo child=node.getChild(i);if(child!=null){AccessibilityNodeInfo match=find(child,label);if(match!=null)return match;}}return null;}
    private void fit(View view){if(view instanceof TextView){TextView text=(TextView)view;String label=String.valueOf(text.getContentDescription());if(label.startsWith("Qty:")||label.startsWith("Gain:")||label.startsWith("VPM")||String.valueOf(text.getText()).equals("402,575"))require(text.getLayout()!=null&&text.getLayout().getLineWidth(0)<=text.getWidth()-text.getTotalPaddingLeft()-text.getTotalPaddingRight()+1,"Complete numeric text fits: "+text.getText());}if(view instanceof ViewGroup)for(int i=0;i<((ViewGroup)view).getChildCount();i++)fit(((ViewGroup)view).getChildAt(i));}
    @Override public void onStart(){Context target=getTargetContext();Bundle result=new Bundle();Activity activity=null;int code=Activity.RESULT_OK;
      try{
       require(!Settings.canDrawOverlays(target),"Ordinary app runs with overlay permission denied");
       target.getSharedPreferences("monitor",Context.MODE_PRIVATE).edit().clear().commit();new SecureToken(target).clear();
       activity=startActivitySync(new Intent(target,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));SystemClock.sleep(600);
       require(waitNode("GS Performance")!=null,"Ordinary app opens directly to performance screen");
       for(String label:new String[]{"Title","Qty","Gain","Growth %","VPM","VPM Δ%","Refresh","Copy","Share","Facebook"})require(find(label)!=null,"Visible full-app control: "+label);
       JSONObject fixture=new JSONObject().put("schema","GS-Performance-Grid-3").put("observedAtUtc","2026-12-15T20:34:00Z");JSONArray rows=new JSONArray();
       rows.put(new JSONObject().put("publicationId","fixture_fb").put("title","FIXTURE ONLY · Facebook").put("platform","facebook").put("qty",402575).put("gain",3628).put("previousQty",398947).put("growthPercent",.9094).put("vpm",42.68).put("direction","up").put("deltaLabel","↑ +100.0%").put("baselineAtUtc","2026-12-15T20:29:00Z").put("observedAtUtc","2026-12-15T20:34:00Z"));
       rows.put(new JSONObject().put("publicationId","fixture_ig").put("title","FIXTURE ONLY · Instagram").put("platform","instagram").put("qty",0).put("gain",JSONObject.NULL).put("previousQty",JSONObject.NULL).put("growthPercent",JSONObject.NULL).put("vpm",JSONObject.NULL).put("direction","neutral").put("deltaLabel","—"));
       rows.put(new JSONObject().put("publicationId","fixture_combined").put("title","FIXTURE ONLY · Combined Meta").put("platform","instagram").put("qty",150).put("gain",10).put("previousQty",140).put("growthPercent",7.1429).put("vpm",2).put("direction","neutral").put("deltaLabel","—").put("excludedFromTotals",true).put("totalsExclusionReason","combined_meta_requires_disjoint_mapping"));fixture.put("rows",rows);
       final Activity visible=activity;Field pageField=MainActivity.class.getDeclaredField("performance");pageField.setAccessible(true);Object page=pageField.get(visible);Field data=PerformancePage.class.getDeclaredField("snapshot");data.setAccessible(true);Method render=PerformancePage.class.getDeclaredMethod("render");render.setAccessible(true);
       checkedMain(()->{try{data.set(page,fixture);render.invoke(page);}catch(Exception e){throw new RuntimeException(e);}});waitForIdleSync();
       require(waitNode("402,575")!=null&&waitNode("+3,628")!=null,"Exact measured quantity and gain displayed");require(waitNode("0")!=null&&waitNode("—")!=null,"Observed zero and unknown remain distinct");
       checkedMain(()->fit(visible.getWindow().getDecorView()));
       require(find("Copy").performAction(AccessibilityNodeInfo.ACTION_CLICK),"Actual Copy button clicked");SystemClock.sleep(200);
       checkedMain(()->{ClipboardManager clipboard=(ClipboardManager)visible.getSystemService(Context.CLIPBOARD_SERVICE);String text=String.valueOf(clipboard.getPrimaryClip().getItemAt(0).getText());require(text.contains("TOTAL · 3\t402,575\t+3,628\t")&&text.contains("CT"),"Clipboard excludes combined Meta from total and retains exact readings and as-of");});
       File folder=new File(target.getExternalFilesDir(null),"acceptance");folder.mkdirs();Bitmap screenshot=getUiAutomation().takeScreenshot();try(FileOutputStream output=new FileOutputStream(new File(folder,"full-app-"+target.getResources().getDisplayMetrics().widthPixels+".png"))){screenshot.compress(Bitmap.CompressFormat.PNG,100,output);}
       require(find("IG").performAction(AccessibilityNodeInfo.ACTION_CLICK),"Platform filter clicked");require(waitAbsent("FIXTURE ONLY · Facebook")&&waitNode("FIXTURE ONLY · Instagram")!=null,"Filter actually changes native rows");
       require(waitNode("150")!=null,"Combined Meta remains visible as individual historical data");
       require(find("Copy").performAction(AccessibilityNodeInfo.ACTION_CLICK),"Filtered Copy button clicked");SystemClock.sleep(200);
       checkedMain(()->{ClipboardManager clipboard=(ClipboardManager)visible.getSystemService(Context.CLIPBOARD_SERVICE);String text=String.valueOf(clipboard.getPrimaryClip().getItemAt(0).getText());require(text.contains("TOTAL · 2\t0\t—\t")&&text.contains("Combined or unverified counts are excluded from TOTAL."),"Instagram-only total excludes overlapping combined views, retains real zero and explains excluded rows");});
       result.putString("stream","OK ("+checks+" full-app checks). Fixture only; no provider request or production data change.\n");
      }catch(Throwable e){try{File folder=new File(target.getExternalFilesDir(null),"acceptance");folder.mkdirs();Bitmap screenshot=getUiAutomation().takeScreenshot();if(screenshot!=null)try(FileOutputStream output=new FileOutputStream(new File(folder,"full-app-failure.png"))){screenshot.compress(Bitmap.CompressFormat.PNG,100,output);}}catch(Throwable unavailable){}result.putString("stream","FAIL after "+checks+": "+e.getClass().getSimpleName()+": "+e.getMessage()+"\n");code=Activity.RESULT_CANCELED;}
      finally{target.getSharedPreferences("monitor",Context.MODE_PRIVATE).edit().clear().commit();if(activity!=null){final Activity closing=activity;runOnMainSync(closing::finish);}}
      finish(code,result);
    }
}
