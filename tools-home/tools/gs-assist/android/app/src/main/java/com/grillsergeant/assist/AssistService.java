package com.grillsergeant.assist;

import android.accessibilityservice.AccessibilityService;
import android.content.*;
import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.os.*;
import android.speech.tts.TextToSpeech;
import android.view.*;
import android.view.accessibility.*;
import android.widget.*;
import org.json.*;
import java.util.*;

/** Accessibility service for standing-rule native engagement with local workload windows. */
public final class AssistService extends AccessibilityService {
    static AssistService instance;
    private static final String IG="com.instagram.android", FB="com.facebook.katana";
    private final Handler main=new Handler(Looper.getMainLooper());
    private NativeAutopilot autopilot;
    private WindowManager manager; private WindowManager.LayoutParams layout; private LinearLayout panel;
    private TextView status,panelGrip;private LinearLayout panelControls; private TextToSpeech tts; private boolean speechReady,paused,collapsed,muted,listening;
    private android.content.SharedPreferences prefs;
    private String pendingCommand,voiceToken; private long commandDeadline; private boolean automaticRead;
    private Snapshot announced; private long announcedAt;
    private final Runnable commandTask=this::tryCommand;
    private final Runnable readTask=()->readScreen();
    private boolean scanning,analysisInFlight,speakScanSummary;private String scanToken,scanPackage,scanFingerprint;
    private long scanStarted;private int scannedScreens,scannedItems,strongMatches,scanStalls,scanWindow;
    private final Set<String> seenScanContexts=new HashSet<>();
    private final LinkedHashMap<String,String> scanInputs=new LinkedHashMap<>();
    private final List<ScanPolicy.Finding> scanFindings=new ArrayList<>();
    private String scanState="No scan session has run.",lastSocialPackage=IG;
    private final Runnable scanTask=this::scanStep;
    private final Runnable scheduleTask=new Runnable(){public void run(){try{updateAwakeWindow();scheduledTick();}catch(RuntimeException ignored){}finally{main.postDelayed(this,60000);}}};
    private final BroadcastReceiver screenOff=new BroadcastReceiver(){@Override public void onReceive(Context c,Intent i){
        pendingCommand=null;main.removeCallbacks(commandTask);main.removeCallbacks(readTask);announced=null;if(tts!=null)tts.stop();stopScan("Screen turned off. Session stopped.");
    }};
    static final class Target {
        String path,label,action,context,key; Rect bounds;
    }
    static final class Snapshot {
        String pkg,text,fingerprint; int window; boolean warning;
        List<Target> targets=new ArrayList<>(); String scrollPath; int scrollArea;
    }
    @Override protected void onServiceConnected(){
        super.onServiceConnected(); instance=this;prefs=getSharedPreferences("assist",MODE_PRIVATE);
        autopilot=new NativeAutopilot(this);
        paused=prefs.getBoolean("paused",false);manager=(WindowManager)getSystemService(WINDOW_SERVICE);
        tts=new TextToSpeech(this,code->{speechReady=code==TextToSpeech.SUCCESS;if(speechReady){tts.setLanguage(Locale.US);tts.setSpeechRate(.93f);}});
        IntentFilter filter=new IntentFilter(Intent.ACTION_SCREEN_OFF);
        if(Build.VERSION.SDK_INT>=33)registerReceiver(screenOff,filter,Context.RECEIVER_NOT_EXPORTED);else registerReceiver(screenOff,filter);
        if(prefs.getBoolean("setupV3",false))showPanel();main.postDelayed(scheduleTask,60000);
    }
    @Override public void onAccessibilityEvent(AccessibilityEvent e){
        if(instance==null)return;
        if(autopilot!=null&&autopilot.running()){autopilot.event(e);return;}
        if(social(String.valueOf(e.getPackageName())))lastSocialPackage=String.valueOf(e.getPackageName());
        if(scanning && e.getEventType()==AccessibilityEvent.TYPE_VIEW_CLICKED){stopScan("Native screen interaction detected. Session stopped.");return;}
        if(pendingCommand!=null)main.post(commandTask);
        // Next schedules one bounded read; changing Reel counters must not defer it indefinitely.
    }
    @Override public void onInterrupt(){if(tts!=null)tts.stop();stopScan("Accessibility was interrupted.");}
    @Override public void onDestroy(){
        stopScan("Assistance service stopped.");instance=null;pendingCommand=null;main.removeCallbacksAndMessages(null);
        try{unregisterReceiver(screenOff);}catch(Exception ignored){}
        if(tts!=null){tts.stop();tts.shutdown();}if(panel!=null)try{manager.removeView(panel);}catch(Exception ignored){}
        super.onDestroy();
    }
    void say(String words){
        if(status!=null)status.setText(words);
        if(speechReady && tts!=null && !muted && !listening)tts.speak(words.substring(0,Math.min(words.length(),TextToSpeech.getMaxSpeechInputLength())),TextToSpeech.QUEUE_FLUSH,null,"gs-assist");
    }
    String prepareVoice(){pendingCommand=null;main.removeCallbacks(commandTask);listening=true;if(scanning||(autopilot!=null&&autopilot.running()))stopScan("Paused for explicit voice control.");listening=true;voiceToken=UUID.randomUUID().toString();automaticRead=false;main.removeCallbacks(readTask);if(tts!=null)tts.stop();return voiceToken;}
    void voiceDone(String token){if(token!=null && Objects.equals(token,voiceToken))listening=false;}
    void queueCommand(String words,String token){if(token==null||!Objects.equals(token,voiceToken))return;pendingCommand=CommandPolicy.parse(words);commandDeadline=SystemClock.elapsedRealtime()+8000;main.removeCallbacks(commandTask);main.postDelayed(commandTask,600);}
    private void tryCommand(){
        main.removeCallbacks(commandTask);
        if(pendingCommand==null)return;
        String cmd=pendingCommand;
        boolean immediate=Arrays.asList("pause","resume","quiet","hide","help","instagram","facebook","unknown","scan","scan-stop","results").contains(cmd);
        if(!immediate && snapshot()==null){
            if(SystemClock.elapsedRealtime()<commandDeadline){main.postDelayed(commandTask,350);return;}
            pendingCommand=null;say("I cannot find Facebook or Instagram in front. Open one of those apps and try again.");return;
        }
        pendingCommand=null;execute(cmd);
    }
    private void execute(String cmd){
        if(cmd.equals("scan")){startScan();return;}
        if(cmd.equals("scan-stop")){stopScan("Stopped by you.");return;}
        if(cmd.equals("results")){scanSummary(true);return;}
        if(cmd.equals("quiet")){muted=true;speakScanSummary=false;automaticRead=false;main.removeCallbacks(readTask);if(tts!=null)tts.stop();return;}
        muted=false;
        if(cmd.equals("hide")){stopScan("Overlay hidden. Session stopped.");if(panel!=null){manager.removeView(panel);panel=null;}say("Overlay hidden. Open Grill Sergeant Assist by voice to return.");return;}
        if(cmd.equals("pause")){stopScan("Paused by you.");pause("Actions paused. Reading and navigation still work.");return;}
        if(cmd.equals("resume")){Snapshot s=snapshot();if(s!=null && s.warning){pause("A possible account warning is still visible. Actions remain paused.");return;}paused=false;prefs.edit().putBoolean("paused",false).apply();say("Actions resumed. Each action still needs your command.");return;}
        if(cmd.equals("help")||cmd.equals("unknown")){say((cmd.equals("unknown")?"I did not recognize an exact command. ":"")+CommandPolicy.HELP);return;}
        if(cmd.equals("instagram")||cmd.equals("facebook")){Intent i=getPackageManager().getLaunchIntentForPackage(cmd.equals("instagram")?IG:FB);if(i!=null){i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);startActivity(i);}else say("That app is not installed.");return;}
        if(cmd.equals("read")){readScreen();return;}
        if(cmd.equals("back")){announced=null;performGlobalAction(GLOBAL_ACTION_BACK);return;}
        if(cmd.equals("next")||cmd.equals("previous")){scroll(cmd.equals("next"));return;}
        Snapshot s=snapshot();if(s==null){say("Open Facebook or Instagram first.");return;}
        if(cmd.equals("brand")){say(CommandPolicy.brand(s.text));return;}
        if(cmd.equals("draft")){say("Suggested Coach Hank reply: I appreciate you being here. Say what matters to the people you love while you have the chance. This is a suggestion only. I have not entered or posted it.");return;}
        if(cmd.startsWith("like")||cmd.startsWith("follow"))engage(cmd,s);
    }
    private void pause(String reason){paused=true;prefs.edit().putBoolean("paused",true).commit();say(reason);}
    private boolean social(String p){return IG.equals(p)||FB.equals(p);}
    private AccessibilityNodeInfo root(){
        // Nonfocusable accessibility overlay leaves the app active. Never select a hidden social window behind another app.
        if(((android.app.KeyguardManager)getSystemService(KEYGUARD_SERVICE)).isKeyguardLocked())return null;
        if(!((PowerManager)getSystemService(POWER_SERVICE)).isInteractive())return null;
        AccessibilityNodeInfo r=getRootInActiveWindow();
        if(r!=null && social(String.valueOf(r.getPackageName())))return r;
        if(r!=null)r.recycle();return null;
    }
    private Snapshot snapshot(){
        AccessibilityNodeInfo r=root();if(r==null)return null;
        try{
            Snapshot s=new Snapshot();s.pkg=String.valueOf(r.getPackageName());s.window=r.getWindowId();
            LinkedHashSet<String> words=new LinkedHashSet<>();StringBuilder signature=new StringBuilder();int[] budget={1100};
            walk(r,"",s,words,signature,budget,0);
            StringBuilder text=new StringBuilder();for(String w:words){if(text.length()>6500)break;text.append(w).append(". ");}s.text=text.toString();
            s.fingerprint=CommandPolicy.hash(s.pkg+"|"+s.window+"|"+signature);s.warning=CommandPolicy.warning(s.text);return s;
        }catch(RuntimeException changed){return null;}finally{r.recycle();}
    }
    private void walk(AccessibilityNodeInfo n,String path,Snapshot s,Set<String> words,StringBuilder signature,int[] budget,int depth){
        if(depth>36 || --budget[0]<0 || !n.isVisibleToUser() || n.isPassword())return;
        Rect b=new Rect();n.getBoundsInScreen(b);if(b.isEmpty())return;
        String text=n.getText()==null?"":n.getText().toString().trim();String desc=n.getContentDescription()==null?"":n.getContentDescription().toString().trim();
        if(!text.isEmpty())words.add(text);if(!desc.isEmpty()&&!desc.equals(text))words.add(desc);
        signature.append(path).append('|').append(text).append('|').append(desc).append('|').append(b.toShortString()).append(';');
        String action=CommandPolicy.action(desc);if(action.isEmpty())action=CommandPolicy.action(text);
        boolean clickable=n.isClickable() && n.getActionList().contains(AccessibilityNodeInfo.AccessibilityAction.ACTION_CLICK);
        if(!action.isEmpty() && clickable && n.isEnabled() && CommandPolicy.eligible(action,text,desc,n.isSelected(),n.isCheckable(),n.isChecked()) && s.targets.size()<30){
            Target t=new Target();t.path=path;t.action=action;t.label=desc.isEmpty()?text:desc;t.bounds=b;t.context=context(n);
            // No anonymous control: require meaningful nearby accessible text, beyond navigation/counts.
            if(t.context.length()>=12){t.key=CommandPolicy.hash(s.pkg+"|"+action+"|"+t.context);s.targets.add(t);}
        }
        if(n.isScrollable() && n.isEnabled()){
            long area=(long)b.width()*b.height();if(area>s.scrollArea){s.scrollArea=(int)Math.min(area,Integer.MAX_VALUE);s.scrollPath=path;}
        }
        for(int i=0;i<n.getChildCount();i++){AccessibilityNodeInfo child=n.getChild(i);if(child==null)continue;try{walk(child,path+"/"+i,s,words,signature,budget,depth+1);}finally{child.recycle();}}
    }
    private String context(AccessibilityNodeInfo node){
        AccessibilityNodeInfo parent=node.getParent();String result="";
        for(int level=0;level<3 && parent!=null;level++){
            LinkedHashSet<String> texts=new LinkedHashSet<>();collectContext(parent,texts,0,new int[]{90});String joined=String.join("; ",texts);
            if(joined.length()>=12){result=joined.substring(0,Math.min(550,joined.length()));parent.recycle();break;}
            AccessibilityNodeInfo next=parent.getParent();parent.recycle();parent=next;
        }
        if(parent!=null && result.isEmpty())parent.recycle();
        return result;
    }
    private void collectContext(AccessibilityNodeInfo n,Set<String> out,int depth,int[] budget){
        if(depth>7 || --budget[0]<0 || !n.isVisibleToUser() || n.isPassword())return;
        CharSequence v=n.getText();if(v==null||v.length()==0)v=n.getContentDescription();
        if(v!=null){String text=v.toString().trim();String low=CommandPolicy.normalize(text);
            if(text.length()>=3 && !low.matches("(like|unlike|liked|follow|following|requested|follow back|comment|comments|share|save|send|home|reels|search|profile|menu|more|back|[\\d., kmb]+( likes?| followers?| following)?)"))out.add(text);
        }
        for(int i=0;i<n.getChildCount();i++){AccessibilityNodeInfo c=n.getChild(i);if(c!=null){try{collectContext(c,out,depth+1,budget);}finally{c.recycle();}}}
    }
    private AccessibilityNodeInfo at(AccessibilityNodeInfo root,String path){
        AccessibilityNodeInfo n=AccessibilityNodeInfo.obtain(root);
        for(String token:path.split("/")){if(token.isEmpty())continue;AccessibilityNodeInfo next=n.getChild(Integer.parseInt(token));n.recycle();if(next==null)return null;n=next;}
        return n;
    }
    private void readScreen(){
        automaticRead=false;Snapshot s=snapshot();if(s==null){say("Open Facebook or Instagram. I can read only their current visible accessible screen.");return;}
        if(s.warning)pause("Possible account warning detected. Actions paused.");
        announced=s;announcedAt=SystemClock.elapsedRealtime();StringBuilder read=new StringBuilder((s.warning?"Possible account warning. Actions paused. ":"")+(s.pkg.equals(IG)?"Instagram. ":"Facebook. "));
        read.append(s.text.substring(0,Math.min(s.text.length(),2200)));
        for(String action:new String[]{"like","follow"}){int number=0;for(Target t:s.targets)if(t.action.equals(action)){number++;if(number<=9)read.append(" ").append(action).append(" ").append(number).append(" for ").append(shortContext(t.context)).append(".");}}
        if(s.targets.isEmpty())read.append(" No unambiguous labeled Like or Follow controls found.");
        say(read.toString());
    }
    private String shortContext(String s){return s.substring(0,Math.min(130,s.length()));}
    private void scroll(boolean forward){
        Snapshot s=snapshot();if(s==null || s.scrollPath==null){say("There is no accessible scrolling control here. Use the app's native navigation for this screen.");return;}
        AccessibilityNodeInfo r=root();if(r==null)return;boolean ok=false;
        try{AccessibilityNodeInfo n=at(r,s.scrollPath);if(n!=null){try{ok=n.refresh()&&n.performAction(forward?AccessibilityNodeInfo.ACTION_SCROLL_FORWARD:AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD);}finally{n.recycle();}}}finally{r.recycle();}
        announced=null;
        if(ok){automaticRead=true;main.removeCallbacks(readTask);main.postDelayed(readTask,1000);}else say("The app did not accept scrolling. I have not tried a coordinate gesture.");
    }
    private void engage(String cmd,Snapshot current){
        if(current.warning){pause("Possible account warning detected. Actions paused.");return;}
        if(paused){say("Actions are paused. Say resume when you are ready.");return;}
        if(announced==null || SystemClock.elapsedRealtime()-announcedAt>90000 || !announced.fingerprint.equals(current.fingerprint)){
            readScreen();sayAfter("Read the screen first, then repeat your command for one of the announced controls.");return;
        }
        String action=cmd.split(" ")[0];int requested=cmd.contains(" ")?Integer.parseInt(cmd.split(" ")[1]):0;
        List<Target> matches=new ArrayList<>();for(Target t:current.targets)if(t.action.equals(action))matches.add(t);
        if(matches.isEmpty()){say("No labeled "+action+" control found. It may already be done, or this screen does not expose one.");return;}
        if(requested==0 && matches.size()>1){say("There are "+matches.size()+" "+action+" controls. Say "+action+" followed by the number I read.");return;}
        if(requested>matches.size()){say("That number is not on the current screen.");return;}
        Target target=matches.get(requested==0?0:requested-1);
        if(hasRecord(target.key)){say("I already recorded an attempt for this content context. I will not repeat it; check its current state in the app.");return;}
        AccessibilityNodeInfo r=root();if(r==null)return;boolean accepted=false;
        try{
            if(!current.pkg.equals(String.valueOf(r.getPackageName()))||r.getWindowId()!=current.window){say("The app changed. Read the new screen first.");return;}
            AccessibilityNodeInfo n=at(r,target.path);if(n==null){say("That control is no longer available.");return;}
            try{
                if(!n.refresh()){say("That control is no longer available.");return;}
                Rect b=new Rect();n.getBoundsInScreen(b);String desc=n.getContentDescription()==null?"":n.getContentDescription().toString();String text=n.getText()==null?"":n.getText().toString();
                if(!n.isVisibleToUser() || !n.isEnabled() || !n.isClickable() || !b.equals(target.bounds) || !CommandPolicy.eligible(action,text,desc,n.isSelected(),n.isCheckable(),n.isChecked()) || !context(n).equals(target.context)){
                    say("The control changed. I stopped; read the new screen first.");return;
                }
                if(!record(target.key,current.pkg,action,"ATTEMPT_PENDING")){pause("I could not save an action record. Actions paused.");return;}
                accepted=n.performAction(AccessibilityNodeInfo.ACTION_CLICK);
            }finally{n.recycle();}
        }catch(RuntimeException changed){accepted=false;}finally{r.recycle();}
        announced=null;
        if(!accepted){record(target.key,current.pkg,action,"UNKNOWN_NO_RETRY");say("The app did not confirm the action. I recorded an uncertain result and will not retry automatically.");return;}
        main.postDelayed(()->verify(target,current),1400);
    }
    private void sayAfter(String message){if(speechReady && !muted && !listening)tts.speak(message,TextToSpeech.QUEUE_ADD,null,"gs-help");}
    private void verify(Target target,Snapshot before){
        boolean confirmed=false;AccessibilityNodeInfo r=root();
        if(r!=null)try{
            if(before.pkg.equals(String.valueOf(r.getPackageName()))&&r.getWindowId()==before.window){
                AccessibilityNodeInfo n=at(r,target.path);if(n!=null)try{Rect b=new Rect();n.getBoundsInScreen(b);
                    String desc=n.getContentDescription()==null?"":n.getContentDescription().toString();String text=n.getText()==null?"":n.getText().toString();
                    confirmed=b.equals(target.bounds)&&n.isVisibleToUser()&&CommandPolicy.stateConfirmed(target.action,text,desc)&&context(n).equals(target.context);
                }finally{n.recycle();}
            }
        }finally{r.recycle();}
        record(target.key,before.pkg,target.action,confirmed?"UI_CONFIRMED":"UNKNOWN_NO_RETRY");
        say(confirmed?"The app now shows "+(target.action.equals("like")?"Liked.":"Following or Requested. A follow request is not an accepted or reciprocal follow.")
            :"The app accepted the click, but I could not verify the new state. I recorded an uncertain result and will not retry.");
    }
    private JSONArray records(){try{return new JSONArray(prefs.getString("actions","[]"));}catch(JSONException e){return null;}}
    private boolean hasRecord(String key){JSONArray list=records();if(list==null)return true;for(int i=0;i<list.length();i++)if(key.equals(list.optJSONObject(i).optString("key")))return true;return false;}
    private boolean record(String key,String pkg,String action,String state){
        JSONArray list=records();if(list==null)return false;
        try{
            JSONObject entry=null;for(int i=0;i<list.length();i++){JSONObject e=list.getJSONObject(i);if(key.equals(e.optString("key"))){entry=e;break;}}
            if(entry==null){if(list.length()>=2000){pause("Local action history is full. Actions paused to preserve duplicate protection.");return false;}entry=new JSONObject().put("key",key).put("package",pkg).put("action",action);list.put(entry);}
            entry.put("state",state).put("atUtcMillis",System.currentTimeMillis());return prefs.edit().putString("actions",list.toString()).commit();
        }catch(JSONException e){return false;}
    }
    private int dp(int x){return Math.round(x*getResources().getDisplayMetrics().density);}
    private void consumeCurrentSlot(){String slot=SessionSchedule.slot(java.time.Instant.now());if(slot!=null)prefs.edit().putBoolean("scheduled:"+slot,true).commit();}
    private void quiesceForAutopilot(){voiceToken=null;pendingCommand=null;main.removeCallbacks(commandTask);announced=null;automaticRead=false;main.removeCallbacks(readTask);main.removeCallbacks(scanTask);scanning=false;analysisInFlight=false;NanoActivity.cancelSession(scanToken);scanToken=null;muted=true;speakScanSummary=prefs.getBoolean("scanSpeakSummary",true);listening=false;if(tts!=null)tts.stop();}
    void startScan(){if(autopilot==null||autopilot.running())return;consumeCurrentSlot();quiesceForAutopilot();paused=false;prefs.edit().putBoolean("paused",false).apply();autopilot.start();}
    private void scheduledTick(){
        if(!prefs.getBoolean("setupV3",false)||!prefs.getBoolean("scheduleEnabled",false)||prefs.getBoolean("paused",false)||prefs.getBoolean("accountWarningHold",false)||autopilot==null||autopilot.running()||!autopilotDeviceReady())return;
        String slot=SessionSchedule.slot(java.time.Instant.now());if(slot==null||prefs.contains("scheduled:"+slot))return;AccessibilityNodeInfo root=getRootInActiveWindow();if(root==null)return;try{if(!social(String.valueOf(root.getPackageName())))return;}finally{root.recycle();}
        if(!prefs.edit().putBoolean("scheduled:"+slot,true).commit())return;quiesceForAutopilot();autopilot.startScheduled(slot);
    }
    private void updateAwakeWindow(){if(panel==null||layout==null)return;boolean keep=false;if(prefs.getBoolean("setupV3",false)&&prefs.getBoolean("keepAwakeOnCharge",false)&&!prefs.getBoolean("paused",false)&&!prefs.getBoolean("accountWarningHold",false)&&autopilotDeviceReady()){Intent battery=registerReceiver(null,new IntentFilter(Intent.ACTION_BATTERY_CHANGED));keep=battery!=null&&battery.getIntExtra(BatteryManager.EXTRA_PLUGGED,0)!=0;}int flag=WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON;boolean old=(layout.flags&flag)!=0;if(old==keep)return;if(keep)layout.flags|=flag;else layout.flags&=~flag;try{manager.updateViewLayout(panel,layout);}catch(RuntimeException ignored){}}
    void resumeAfterWarningReview(){main.postDelayed(()->{AccessibilityNodeInfo root=getRootInActiveWindow();if(root==null)return;boolean clear=false;try{clear=social(String.valueOf(root.getPackageName()))&&!NativeScene.capture(root).warning;}finally{root.recycle();}if(clear){prefs.edit().putBoolean("accountWarningHold",false).apply();startScan();}else modelNotice("Open the platform account status before resuming. Platform restrictions cannot be cleared by this app.");},1000);}
    private void startLegacyScan(){
        voiceToken=null;listening=false;pendingCommand=null;main.removeCallbacks(commandTask);announced=null;
        if(scanning){modelNotice("A session is already running.");return;}
        if(System.currentTimeMillis()<prefs.getLong("modelCooldownUntil",0)){modelNotice("Local AI is cooling down after a provider quota/error. Session not started.");return;}
        main.removeCallbacks(readTask);automaticRead=false;muted=true;if(tts!=null)tts.stop();
        scanning=true;analysisInFlight=false;speakScanSummary=prefs.getBoolean("scanSpeakSummary",true);scanToken=UUID.randomUUID().toString();scanPackage=null;scanFingerprint=null;
        scanStarted=SystemClock.elapsedRealtime();scannedScreens=0;scannedItems=0;strongMatches=0;scanStalls=0;seenScanContexts.clear();scanInputs.clear();scanFindings.clear();
        scanState="Quiet scanning started. Analysis and shortlisting only; no automatic likes/follows.";modelNotice(scanState);
        if(snapshot()==null){Intent open=getPackageManager().getLaunchIntentForPackage(lastSocialPackage);if(open!=null)try{startActivity(open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));}catch(RuntimeException ignored){}}
        main.removeCallbacks(scanTask);main.postDelayed(scanTask,800);
    }
    void stopScan(String reason){
        consumeCurrentSlot();
        if(autopilot!=null&&autopilot.running())autopilot.stop(reason);
        voiceToken=null;pendingCommand=null;main.removeCallbacks(commandTask);announced=null;
        String endedToken=scanToken;boolean wasRunning=scanning;scanning=false;analysisInFlight=false;scanToken=null;scanInputs.clear();main.removeCallbacks(scanTask);scanState=reason;
        NanoActivity.cancelSession(endedToken);
        if(status!=null)status.setText(reason);if(wasRunning){saveScanCounts();
            if(speakScanSummary && !listening && speechReady && ((PowerManager)getSystemService(POWER_SERVICE)).isInteractive()){
                String brief="Scan stopped. "+scannedScreens+" screens assessed; "+strongMatches+" strong text matches. No automatic likes, follows or replies. "+reason;
                tts.speak(brief,TextToSpeech.QUEUE_FLUSH,null,"gs-scan-result");
            }
        }listening=false;
    }
    void modelNotice(String message){if(status!=null)status.setText(message);scanState=message;}
    void setModelCooldown(long millis){prefs.edit().putLong("modelCooldownUntil",System.currentTimeMillis()+Math.min(millis,7L*24*60*60*1000)).apply();}
    private void scanStep(){
        if(!scanning || analysisInFlight)return;
        if(!ScanPolicy.withinBudget(scannedScreens,SystemClock.elapsedRealtime()-scanStarted)){stopScan("Session budget reached.");scanSummary(false);return;}
        Snapshot s=snapshot();
        if(s==null){if(SystemClock.elapsedRealtime()-scanStarted<8000 && scannedScreens==0){main.postDelayed(scanTask,500);return;}stopScan("Facebook or Instagram is no longer in front. Session stopped.");return;}
        if(s.warning){pause("Possible account warning. Actions paused.");stopScan("Possible account warning; session stopped.");return;}
        if(scanPackage==null)scanPackage=s.pkg;if(!scanPackage.equals(s.pkg)){stopScan("The foreground social app changed; session stopped.");return;}
        scanInputs.clear();
        for(Target t:s.targets){String fingerprint=CommandPolicy.hash(s.pkg+"|"+t.context);if(seenScanContexts.contains(fingerprint))continue;
            String id="card"+scanInputs.size();scanInputs.put(id,t.context);seenScanContexts.add(fingerprint);if(scanInputs.size()>=ScanPolicy.MAX_ITEMS)break;}
        if(scanInputs.isEmpty() && !s.text.trim().isEmpty()){
            String fingerprint=CommandPolicy.hash(s.pkg+"|"+s.text);if(!seenScanContexts.contains(fingerprint)){scanInputs.put("screen",s.text.substring(0,Math.min(2400,s.text.length())));seenScanContexts.add(fingerprint);}
        }
        if(scanInputs.isEmpty()){
            if(++scanStalls>=2){stopScan("No new accessible content found.");scanSummary(false);return;}scanAdvance();return;
        }
        scanStalls=0;scanFingerprint=s.fingerprint;scanWindow=s.window;analysisInFlight=true;
        modelNotice("Quiet scan: page "+(scannedScreens+1)+"; assessing "+scanInputs.size()+" text contexts.");
        try{startActivity(new Intent(this,NanoActivity.class).putExtra("session",scanToken).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));}
        catch(RuntimeException e){stopScan("Android did not allow the visible AI activity. Session stopped.");}
    }
    String scanPrompt(String token){
        NativeAutopilot.ModelJob job=autopilotModel(token);if(job!=null)return job.prompt;
        if(Looper.myLooper()!=Looper.getMainLooper())return null;
        if(!scanning||!analysisInFlight||!Objects.equals(scanToken,token))return null;
        try{return ScanPolicy.prompt(scanInputs);}catch(JSONException e){return null;}
    }
    void scanResult(String token,String json,String error){
        if(autopilot!=null&&autopilot.modelResult(token,json,error))return;
        if(!scanning || !analysisInFlight || !Objects.equals(scanToken,token))return;
        analysisInFlight=false;
        if(error!=null){stopScan(error);return;}
        try{
            List<ScanPolicy.Finding> findings=ScanPolicy.parse(json,scanInputs.keySet());scannedScreens++;scannedItems+=scanInputs.size();
            for(ScanPolicy.Finding f:findings){f.sourceContext=scanInputs.get(f.id);f.sourcePackage=scanPackage;f.sourceFingerprint=scanFingerprint;f.screenNumber=scannedScreens;scanFindings.add(f);if(f.strong)strongMatches++;}
            scanInputs.clear();saveScanCounts();
            // Deliberately no engagement dispatch: an AI recommendation is not permission for a platform action.
            modelNotice("Scanned "+scannedScreens+" screens; "+strongMatches+" strong text matches. Automatic likes/follows/replies: zero.");
            final String expectedToken=scanToken;main.postDelayed(()->{if(scanning && Objects.equals(expectedToken,scanToken))scanAdvance();},800);
        }catch(JSONException e){stopScan("AI response did not pass the decision checks. Session stopped without account actions.");}
    }
    void analysisCancelled(String token){if(autopilot!=null&&autopilot.modelCancelled(token))return;if(scanning && Objects.equals(scanToken,token))stopScan("Local analysis was interrupted. Session stopped.");}
    private void scanAdvance(){
        if(!scanning)return;if(!ScanPolicy.withinBudget(scannedScreens,SystemClock.elapsedRealtime()-scanStarted)){stopScan("Session budget reached.");scanSummary(false);return;}
        Snapshot s=snapshot();if(s==null||!s.pkg.equals(scanPackage)||s.warning){stopScan("Screen or account warning changed. Session stopped.");return;}
        if(scannedScreens>0 && s.window!=scanWindow){stopScan("Native social window changed. Session stopped.");return;}
        if(s.scrollPath==null){stopScan("No native scrolling control is exposed on this screen.");scanSummary(false);return;}
        AccessibilityNodeInfo r=root();if(r==null){stopScan("Social screen unavailable.");return;}boolean ok=false;
        try{if(!s.pkg.equals(String.valueOf(r.getPackageName()))||s.window!=r.getWindowId()){stopScan("Native scrolling target changed. Session stopped.");return;}AccessibilityNodeInfo n=at(r,s.scrollPath);if(n!=null)try{ok=n.refresh()&&n.isScrollable()&&n.performAction(AccessibilityNodeInfo.ACTION_SCROLL_FORWARD);}finally{n.recycle();}}finally{r.recycle();}
        if(!ok){stopScan("The app did not accept scrolling.");scanSummary(false);return;}
        main.postDelayed(scanTask,800); // UI completion wait, not behavioral simulation or a quota bypass.
    }
    private void saveScanCounts(){
        prefs.edit().putInt("scanScreens",scannedScreens).putInt("scanItems",scannedItems).putInt("scanStrong",strongMatches).putString("scanStop",scanState).putLong("scanAt",System.currentTimeMillis()).apply();
    }
    void scanSummary(boolean spoken){
        if(autopilot!=null){String brief=autopilot.status();if(spoken){muted=false;say(brief);}else modelNotice(brief);return;}
        String summary="Scanned "+scannedScreens+" screens and assessed "+scannedItems+" accessible text contexts. Found "+strongMatches+" strong matches. No automatic likes, follows or replies were sent. "+scanState;
        if(spoken){muted=false;say(summary);}else if(status!=null)status.setText(summary);
    }
    String scanResultsText(){
        if(autopilot!=null)return autopilot.readableReport();
        StringBuilder out=new StringBuilder("Quiet session results\n\n");out.append(scanState).append("\nScreens: ").append(scannedScreens).append(" · Text contexts: ").append(scannedItems).append(" · Strong matches: ").append(strongMatches).append("\nAutomatic likes/follows/replies: 0. Native browsing may register views or other activity, which is not measured here.\n\n");
        List<ScanPolicy.Finding> sorted=new ArrayList<>(scanFindings);Collections.sort(sorted,(a,b)->Integer.compare(b.score,a.score));
        for(ScanPolicy.Finding f:sorted)if(f.strong){out.append(f.score).append("/100 · ").append(f.action).append(" · ").append(f.reason).append("\nSource: ").append(f.sourcePackage).append(" screen ").append(f.screenNumber).append(" · context ").append(f.id).append(" · capture ").append(f.sourceFingerprint.substring(0,12)).append("\nExcerpt: ").append(f.sourceContext.substring(0,Math.min(350,f.sourceContext.length()))).append("\nNo stable platform ID/permalink captured.\n");if(!f.reply.isEmpty())out.append("Draft only: ").append(f.reply).append("\n");out.append("\n");}
        out.append("This is text-only AI shortlisting. Full autonomous account engagement is not active. Model opinions are not measured conversion or verified profile facts.");return out.toString();
    }
    void showPanel(){
        if(panel!=null)return;panel=new LinearLayout(this);panel.setOrientation(1);panel.setPadding(dp(6),dp(4),dp(6),dp(6));
        GradientDrawable bg=new GradientDrawable();bg.setColor(Color.BLACK);bg.setCornerRadius(dp(12));bg.setStroke(dp(2),Color.YELLOW);panel.setBackground(bg);
        layout=new WindowManager.LayoutParams(dp(228),-2,WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE|WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,PixelFormat.TRANSLUCENT);
        layout.gravity=Gravity.TOP|Gravity.RIGHT;layout.x=dp(12);layout.y=dp(90);
        TextView grip=new TextView(this);panelGrip=grip;grip.setText("GS Assist · move / collapse");grip.setTextColor(Color.YELLOW);grip.setTextSize(17);grip.setMinHeight(dp(48));grip.setGravity(Gravity.CENTER_VERTICAL);grip.setContentDescription("Grill Sergeant Assist. Drag to move. Activate to collapse controls.");panel.addView(grip);
        LinearLayout controls=new LinearLayout(this);panelControls=controls;controls.setOrientation(1);panel.addView(controls);
        grip.setOnClickListener(v->{if(autopilot!=null&&autopilot.running()){stopScan("Stopped by you.");return;}collapsed=!collapsed;controls.setVisibility(collapsed?View.GONE:View.VISIBLE);});
        grip.setOnTouchListener(new View.OnTouchListener(){float x,y;int px,py;boolean moved;public boolean onTouch(View v,android.view.MotionEvent e){
            if(e.getAction()==0){x=e.getRawX();y=e.getRawY();px=layout.x;py=layout.y;moved=false;return true;}
            if(e.getAction()==2){float dx=e.getRawX()-x,dy=e.getRawY()-y;if(Math.abs(dx)+Math.abs(dy)>dp(10))moved=true;if(moved){layout.x=Math.max(dp(8),Math.min(getResources().getDisplayMetrics().widthPixels-panel.getWidth()-dp(8),px-Math.round(dx)));layout.y=Math.max(dp(8),Math.min(getResources().getDisplayMetrics().heightPixels-panel.getHeight()-dp(32),py+Math.round(dy)));manager.updateViewLayout(panel,layout);}return true;}
            if(e.getAction()==1){if(!moved)v.performClick();return true;}return false;
        }});
        addButton(controls,"Start engagement",this::startScan);
        LinearLayout row=new LinearLayout(this);controls.addView(row);addButton(row,"Stop",()->stopScan("Stopped by you."));addButton(row,"Results",()->startActivity(new Intent(this,MainActivity.class).setAction("RESULTS").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)));
        addButton(controls,"Setup / optional voice",()->startActivity(new Intent(this,MainActivity.class).setAction("SETUP").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)));
        LinearLayout row2=new LinearLayout(this);controls.addView(row2);addButton(row2,"Pause",()->execute("pause"));addButton(row2,"Quiet",()->execute("quiet"));
        status=new TextView(this);status.setText(paused?"Actions paused":"Ready · automatic brand engagement");status.setTextColor(Color.WHITE);status.setTextSize(14);status.setMaxLines(3);controls.addView(status);
        try{manager.addView(panel,layout);updateAwakeWindow();}catch(RuntimeException denied){panel=null;status=null;}
    }
    private void addButton(LinearLayout parent,String label,Runnable action){Button b=new Button(this);b.setText(label);b.setTextSize(16);b.setAllCaps(false);b.setMinWidth(0);b.setMinimumWidth(0);b.setMinHeight(dp(48));b.setOnClickListener(v->action.run());parent.addView(b,new LinearLayout.LayoutParams(parent.getOrientation()==LinearLayout.HORIZONTAL?0:-1,-2,parent.getOrientation()==LinearLayout.HORIZONTAL?1:0));}
    boolean autopilotDeviceReady(){
        if(((android.app.KeyguardManager)getSystemService(KEYGUARD_SERVICE)).isKeyguardLocked())return false;
        PowerManager p=(PowerManager)getSystemService(POWER_SERVICE);if(!p.isInteractive())return false;if(Build.VERSION.SDK_INT>=29&&p.getCurrentThermalStatus()>=PowerManager.THERMAL_STATUS_SEVERE)return false;
        Intent battery=registerReceiver(null,new IntentFilter(Intent.ACTION_BATTERY_CHANGED));if(battery!=null){int level=battery.getIntExtra(BatteryManager.EXTRA_LEVEL,100),scale=battery.getIntExtra(BatteryManager.EXTRA_SCALE,100),plug=battery.getIntExtra(BatteryManager.EXTRA_PLUGGED,0);if(plug==0&&scale>0&&level*100/scale<20)return false;}return true;
    }
    AccessibilityNodeInfo autopilotRoot(String expectedPackage){if(!autopilotDeviceReady())return null;AccessibilityNodeInfo r=getRootInActiveWindow();if(r!=null&&!expectedPackage.equals(String.valueOf(r.getPackageName()))){r.recycle();return null;}return r;}
    AccessibilityNodeInfo autopilotNode(AccessibilityNodeInfo r,String path){return at(r,path);}
    NativeAutopilot.ModelJob autopilotModel(String token){return autopilot==null?null:autopilot.model(token);}
    NativeAutopilot.ClipJob autopilotClipboard(String token){return autopilot==null?null:autopilot.clipboard(token);}
    void autopilotClipboardResult(String token,String uri){if(autopilot!=null)autopilot.clipboardResult(token,uri);}
    void autopilotFinished(String summary){if(speakScanSummary&&prefs.getBoolean("scanSpeakSummary",true)&&speechReady&&!listening&&((PowerManager)getSystemService(POWER_SERVICE)).isInteractive())tts.speak(summary,TextToSpeech.QUEUE_FLUSH,null,"gs-engagement-summary");}
    NativeAutopilot instrumentationPilot(){return autopilot;}
    void autopilotPanel(boolean active){if(panelControls==null||panelGrip==null)return;panelControls.setVisibility(active?View.GONE:collapsed?View.GONE:View.VISIBLE);panelGrip.setText(active?"Stop GS engagement":"GS Assist · move / collapse");panelGrip.setContentDescription(active?"Stop automatic Grill Sergeant engagement":"Grill Sergeant Assist. Drag to move. Activate to collapse controls.");}
    void autopilotScreenshot(Rect crop,java.util.function.Consumer<Bitmap> result){
        if(Build.VERSION.SDK_INT<30){result.accept(null);return;}
        try{takeScreenshot(android.view.Display.DEFAULT_DISPLAY,getMainExecutor(),new AccessibilityService.TakeScreenshotCallback(){
            public void onSuccess(AccessibilityService.ScreenshotResult screenshot){android.hardware.HardwareBuffer buffer=screenshot.getHardwareBuffer();Bitmap wrapped=null;try{
                wrapped=Bitmap.wrapHardwareBuffer(buffer,screenshot.getColorSpace());if(wrapped==null){result.accept(null);return;}Bitmap software=wrapped.copy(Bitmap.Config.ARGB_8888,false);Rect r=new Rect(0,0,software.getWidth(),software.getHeight());if(crop!=null)r.intersect(crop);Bitmap cut=Bitmap.createBitmap(software,r.left,r.top,r.width(),r.height());if(cut!=software)software.recycle();if(cut.getWidth()>1000){Bitmap smaller=Bitmap.createScaledBitmap(cut,1000,Math.max(1,cut.getHeight()*1000/cut.getWidth()),true);cut.recycle();cut=smaller;}result.accept(cut);
            }catch(RuntimeException e){result.accept(null);}finally{if(wrapped!=null)wrapped.recycle();buffer.close();}}
            public void onFailure(int errorCode){result.accept(null);}
        });}catch(RuntimeException denied){result.accept(null);}
    }
}
