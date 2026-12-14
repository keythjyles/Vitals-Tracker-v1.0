package com.grillsergeant.assist;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.os.Bundle;
import android.provider.Settings;
import android.speech.RecognizerIntent;
import android.view.View;
import android.widget.*;
import java.util.ArrayList;

/** Visible, one-shot Android speech UI; never listens in the background. */
public final class MainActivity extends Activity {
    private static final int VOICE=21;
    private boolean returnToApp,voiceInFlight;private String voiceToken;
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        if(state!=null){returnToApp=state.getBoolean("returnToApp");voiceInFlight=state.getBoolean("voiceInFlight");voiceToken=state.getString("voiceToken");}
        if("RESULTS".equals(getIntent().getAction())){showResults();return;}
        if (state==null && ready() && AssistService.instance!=null && !"SETUP".equals(getIntent().getAction())) { AssistService.instance.showPanel();AssistService.instance.startScan();finish();return; }
        setup();
    }
    private boolean ready() { return getSharedPreferences("assist",MODE_PRIVATE).getBoolean("setupV3",false); }
    private void setup() {
        ScrollView scroll=new ScrollView(this); LinearLayout box=new LinearLayout(this); box.setOrientation(1); box.setPadding(24,24,24,32); box.setBackgroundColor(Color.BLACK); scroll.addView(box); setContentView(scroll);
        TextView title=new TextView(this); title.setText("Grill Sergeant Assist · automatic engagement 0.3"); title.setTextSize(26); title.setTextColor(Color.YELLOW); box.addView(title);
        TextView intro=new TextView(this);intro.setTextSize(18);intro.setTextColor(Color.WHITE);box.addView(intro);
        intro.setText("Automatically browse Facebook and Instagram, assess brand fit with local Gemini, and Like or Follow matching posts and profiles. No page narration or approval for each item. The app checks the Grill Sergeant identity, records every attempted action and stops on uncertain outcomes.\n\nOne-time setup: enable this accessibility service, prepare local AI, and select Grill Sergeant in each social app. Android requires its own permission grant.\n\nText and optional current screenshots go to on-device Gemini. ML Kit sends usage diagnostics. Public Copy link controls temporarily replace the clipboard; no passwords or session cookies are read. Optional speech providers may process voice remotely.\n\nWhen plugged in, the visible overlay can keep an already unlocked display awake for scheduled work. The power button and Android security controls still apply. The app stops if locked, interrupted, too hot, low on battery, or shown an account warning. It does not bypass Android or platform restrictions. Meta can restrict automated engagement; accessibility access is not Meta authorization.\n\nVersion0.3 includes the automatic action engine. Its actual Samsung, Meta app and local AI compatibility still requires device acceptance. No published comment replies in this version.");
        button(box,"1. Open accessibility settings",()->startActivity(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)));
        button(box,"2. Ready — enable automatic engagement",()->{getSharedPreferences("assist",MODE_PRIVATE).edit().putBoolean("setup",true).putBoolean("setupV3",true).putBoolean("scheduleEnabled",true).putBoolean("keepAwakeOnCharge",true).apply(); if(AssistService.instance!=null){AssistService.instance.showPanel(); AssistService.instance.say("Assist is ready. Prepare the local AI once. Start engagement runs automatically without per-item input."); finish();}else Toast.makeText(this,"Enable Grill Sergeant automatic assistance in Accessibility settings first.",Toast.LENGTH_LONG).show();});
        button(box,"3. Prepare local AI",()->startActivity(new Intent(this,NanoActivity.class).putExtra("prepare",true)));
        button(box,"Start automatic engagement",()->{if(AssistService.instance!=null){AssistService.instance.startScan();finish();}});
        button(box,"Stop engagement",()->{if(AssistService.instance!=null)AssistService.instance.stopScan("Stopped by you.");});
        button(box,"Resume after reviewing account standing",()->{if(AssistService.instance!=null){AssistService.instance.resumeAfterWarningReview();finish();}});
        Switch spoken=new Switch(this);spoken.setText("Speak one short result when a session ends");spoken.setChecked(getSharedPreferences("assist",MODE_PRIVATE).getBoolean("scanSpeakSummary",true));spoken.setOnCheckedChangeListener((b,checked)->getSharedPreferences("assist",MODE_PRIVATE).edit().putBoolean("scanSpeakSummary",checked).apply());box.addView(spoken);
        Switch awake=new Switch(this);awake.setText("Keep the unlocked display awake while plugged in");awake.setChecked(getSharedPreferences("assist",MODE_PRIVATE).getBoolean("keepAwakeOnCharge",false));awake.setOnCheckedChangeListener((b,checked)->getSharedPreferences("assist",MODE_PRIVATE).edit().putBoolean("keepAwakeOnCharge",checked).apply());box.addView(awake);
        Switch schedule=new Switch(this);schedule.setText("Automatic sessions at 8 a.m., noon, 4 p.m. and 8 p.m. Central");schedule.setChecked(getSharedPreferences("assist",MODE_PRIVATE).getBoolean("scheduleEnabled",false));schedule.setOnCheckedChangeListener((b,checked)->getSharedPreferences("assist",MODE_PRIVATE).edit().putBoolean("scheduleEnabled",checked).apply());box.addView(schedule);
        TextView timing=new TextView(this);timing.setTextColor(Color.WHITE);timing.setTextSize(17);timing.setText("Each scheduled window lasts 30 minutes; sessions last at most 20. Starts require Facebook or Instagram already in front and the phone awake/unlocked. Missed windows are skipped. Start manually at any time. App budgets: 20 Likes and 10 Follow attempts per session; rolling limits of 80 Likes and 40 Follow attempts per brand/platform per 24 hours. These are app settings, not safe Instagram or Facebook limits.");box.addView(timing);
        button(box,"Results",this::showResults);
        button(box,"Optional voice command",this::voice);
        button(box,"Open Instagram",()->open("com.instagram.android"));
        button(box,"Open Facebook",()->open("com.facebook.katana"));
        button(box,"Disable assistance",()->{if(AssistService.instance!=null)AssistService.instance.disableSelf();getSharedPreferences("assist",MODE_PRIVATE).edit().putBoolean("setup",false).putBoolean("setupV3",false).putBoolean("scheduleEnabled",false).apply();});
    }
    private void showResults(){ScrollView scroll=new ScrollView(this);LinearLayout box=new LinearLayout(this);box.setOrientation(1);box.setPadding(24,24,24,32);scroll.addView(box);TextView text=new TextView(this);text.setTextSize(19);text.setText(AssistService.instance==null?new AutoLedger(this).readableReport():AssistService.instance.scanResultsText());box.addView(text);button(box,"Speak short summary",()->{if(AssistService.instance!=null)AssistService.instance.scanSummary(true);});button(box,"Setup",this::setup);setContentView(scroll);}
    private void button(LinearLayout box,String label,Runnable action) {Button b=new Button(this);b.setText(label);b.setTextSize(18);b.setAllCaps(false);b.setMinHeight(64);b.setOnClickListener(v->action.run());box.addView(b,new LinearLayout.LayoutParams(-1,-2));}
    private void open(String pkg) { Intent i=getPackageManager().getLaunchIntentForPackage(pkg); if(i!=null){startActivity(i);finish();}else Toast.makeText(this,"App is not installed.",Toast.LENGTH_LONG).show(); }
    private void voice() {
        if(!ready() || AssistService.instance==null){setup();return;}
        if(voiceInFlight)return;
        voiceToken=AssistService.instance.prepareVoice(); returnToApp=true;voiceInFlight=true;
        Intent intent=new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL,RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE,"en-US");intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS,1);
        intent.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE,true);intent.putExtra(RecognizerIntent.EXTRA_PROMPT,"Grill Sergeant command: read screen, next, like this, follow this account, pause");
        try {startActivityForResult(intent,VOICE);}catch(android.content.ActivityNotFoundException e){returnToApp=false;voiceInFlight=false;AssistService.instance.voiceDone(voiceToken);setup();Toast.makeText(this,"No Android speech recognizer found. Use overlay buttons or enable your phone's voice input.",Toast.LENGTH_LONG).show();}
    }
    @Override protected void onSaveInstanceState(Bundle state){state.putBoolean("returnToApp",returnToApp);state.putBoolean("voiceInFlight",voiceInFlight);state.putString("voiceToken",voiceToken);super.onSaveInstanceState(state);}
    @Override protected void onActivityResult(int request,int result,Intent data) {
        super.onActivityResult(request,result,data);
        if(request!=VOICE)return;
        voiceInFlight=false;if(AssistService.instance!=null)AssistService.instance.voiceDone(voiceToken);
        String command=null;
        if(result==RESULT_OK && data!=null){ArrayList<String> values=data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);if(values!=null && !values.isEmpty())command=values.get(0);}
        if(command!=null && AssistService.instance!=null)AssistService.instance.queueCommand(command,voiceToken);
        if(returnToApp)finish();else setup();
    }
}
