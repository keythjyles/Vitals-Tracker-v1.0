package com.grillsergeant.assist;

import android.app.Instrumentation;
import android.content.*;
import android.os.*;
import android.accessibilityservice.AccessibilityServiceInfo;
import java.util.*;
import java.util.concurrent.atomic.*;
import org.json.*;

/** Isolated native UI test runner; no real AI, Meta session, or live engagement. */
public final class NativeAcceptance extends Instrumentation {
    private final ArrayList<String> passes=new ArrayList<>();
    @Override public void onCreate(Bundle args){super.onCreate(args);start();}
    private void require(boolean ok,String label){if(!ok)throw new AssertionError(label);passes.add(label);}
    private void ui(Runnable task){runOnMainSync(task);}
    private void waitFor(java.util.function.BooleanSupplier condition,int seconds,String label)throws Exception{long end=SystemClock.elapsedRealtime()+seconds*1000L;while(SystemClock.elapsedRealtime()<end){if(condition.getAsBoolean())return;Thread.sleep(200);}throw new AssertionError("Timeout: "+label);}
    private void selectorChecks(){NativeScene scene=new NativeScene();scene.pkg=AutopilotPolicy.IG;scene.text="10 posts 100 followers 42 following";NativeScene.Node n=new NativeScene.Node();n.path="/1";n.text="Following";n.description="";n.id="";n.klass="android.widget.Button";n.bounds=new android.graphics.Rect(10,100,200,150);n.enabled=true;n.click=true;scene.nodes.add(n);require(scene.completedFollow()==null,"unscoped Following button is not relationship proof");n.text="Follow";n.id="fixture:id/recommended_follow_button";require(scene.followControl()==null,"recommended-account Follow is not current-profile action");n.id="fixture:id/profile_follow_button";require(scene.followControl()==n,"recognized current-profile Follow is selectable");n.text="Following";n.description="Follow";require(scene.completedFollow()==null,"contradictory completion labels rejected");}
    @Override public void onStart(){Bundle result=new Bundle();AssistService service=null;AccessibilityServiceInfo prior=null;
        try{
            selectorChecks();
            waitFor(()->AssistService.instance!=null,15,"accessibility service connected");service=AssistService.instance;final AssistService s=service;String fixture=getTargetContext().getPackageName();
            AccessibilityServiceInfo info=s.getServiceInfo();prior=s.getServiceInfo();info.packageNames=new String[]{AutopilotPolicy.FB,AutopilotPolicy.IG,fixture};ui(()->s.setServiceInfo(info));
            getTargetContext().getSharedPreferences("assist",0).edit().putBoolean("setup",false).putBoolean("paused",false).putBoolean("scanSpeakSummary",false).putInt("sessionLikes",2).putInt("sessionFollows",2).putInt("dailyLikes",4).putInt("dailyFollows",4).commit();
            getTargetContext().deleteDatabase("gs-engagement.db");
            AtomicReference<NativeAutopilot> ref=new AtomicReference<>();ui(()->ref.set(s.instrumentationPilot()));NativeAutopilot pilot=ref.get();
            ui(()->{pilot.instrumentationPackage(AutopilotPolicy.FB,fixture);pilot.instrumentationPackage(AutopilotPolicy.IG,fixture);pilot.instrumentationModel(job->{try{String j=new JSONObject().put("relevant",true).put("like",true).put("follow",true).put("contextComplete",true).put("score",95).put("reason","Fatherly encouragement with complete fixture text.").put("evidence",FixtureActivity.EVIDENCE).toString();pilot.modelResult(job.token,j,null);}catch(Exception e){throw new RuntimeException(e);}});});
            FixtureActivity.wrongAccount=true;ui(pilot::start);waitFor(()->!pilot.running(),40,"wrong account rejected before dedup exists");
            require(FixtureActivity.likeClicks==0&&FixtureActivity.followClicks==0,"wrong account with empty ledger dispatches zero");require(pilot.report().contains("exact Grill Sergeant profile"),"wrong account identity rejection reported");FixtureActivity.wrongAccount=false;
            ui(pilot::start);
            waitFor(()->FixtureActivity.likeClicks>=2&&FixtureActivity.followClicks>=2,160,"both platforms like and follow");
            ui(()->pilot.stop("Native fixture acceptance complete."));
            require(FixtureActivity.likeClicks==2,"exactly one native Like per platform");require(FixtureActivity.followClicks==2,"exactly one native Follow per platform");
            String report=pilot.report();require(report.contains("UI_LIKED")&&report.contains("UI_REQUESTED"),"fresh native completion states persisted");
            ui(pilot::start);Thread.sleep(18000);ui(()->pilot.stop("Restart duplicate check."));
            require(FixtureActivity.likeClicks==2&&FixtureActivity.followClicks==2,"new session cannot repeat previously reserved targets");
            FixtureActivity.identityVariant=1;FixtureActivity.noFollowChange=true;ui(pilot::start);waitFor(()->!pilot.running(),90,"unchanged Follow stops without false success");
            require(FixtureActivity.followClicks==3,"unchanged Follow dispatches once");require(pilot.report().contains("UNKNOWN_NO_RETRY"),"Following statistic cannot confirm unchanged Follow");
            AutoLedger reopened=new AutoLedger(getTargetContext());require(reopened.exists("https://www.facebook.com/profile.php?id=61595288664671",AutopilotPolicy.FB,"follow","https://www.facebook.com/profile.php?id=1234567890123451"),"SQLite reopen preserves uncertain target reservation");reopened.close();FixtureActivity.noFollowChange=false;
            result.putString("status","PASS_NATIVE_FIXTURES_ONLY");result.putStringArrayList("passed",passes);result.putString("limits","Synthetic native UI and injected model only. No real Meta/Samsung/AICore acceptance.");finish(0,result);
        }catch(Throwable failure){result.putString("status","FAIL");result.putString("error",failure.toString());result.putStringArrayList("passed",passes);if(AssistService.instance!=null){result.putString("pilot",AssistService.instance.instrumentationPilot().report());ui(()->AssistService.instance.stopScan("Native test failure."));}finish(1,result);
        }finally{if(service!=null&&prior!=null){final AssistService s=service;final AccessibilityServiceInfo old=prior;ui(()->s.setServiceInfo(old));}}
    }
}
