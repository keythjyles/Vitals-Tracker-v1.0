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
    private boolean ready() { return getSharedPreferences("assist",MODE_PRIVATE).getBoolean("setup",false); }
    private void setup() {
        ScrollView scroll=new ScrollView(this); LinearLayout box=new LinearLayout(this); box.setOrientation(1); box.setPadding(24,24,24,32); box.setBackgroundColor(Color.BLACK); scroll.addView(box); setContentView(scroll);
        TextView title=new TextView(this); title.setText("Grill Sergeant Assist · quiet scanner 0.2"); title.setTextSize(26); title.setTextColor(Color.YELLOW); box.addView(title);
        TextView intro=new TextView(this);intro.setTextSize(18);intro.setTextColor(Color.WHITE);box.addView(intro);
        intro.setText("One start runs a quiet, bounded scanning session. The app reads available text, assesses brand relevance with on-device Gemini, scrolls and collects the best matches. You do not need to listen to pages or approve each finding.\n\nThis build performs analysis and shortlisting only. Automatic likes, follows and published replies are NOT active. It does not yet fulfill the complete community-management system. Native browsing may register views or other activity.\n\nThe phone must remain awake and unlocked with the social app in front; the app does not keep it awake. A short visible analysis screen appears for each local model request, then returns automatically. No background or locked-phone execution is promised.\n\nEnable Grill Sergeant assistive scanner in Android Accessibility once, prepare the local AI model once, and select the correct Grill Sergeant account inside Facebook or Instagram. The app cannot verify that identity yet.\n\nGemini input and output stay on-device. ML Kit sends usage and diagnostic data and adds network permissions/components. Your selected Android speech recognizer and text-to-speech engine may process voice/text remotely.\n\nOpen Grill Sergeant Assist after setup to start scanning. Stop and Results are on the floating panel. Voice commands remain optional. Native Samsung operation is still untested.");
        button(box,"1. Open accessibility settings",()->startActivity(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)));
        button(box,"2. Ready — show overlay",()->{getSharedPreferences("assist",MODE_PRIVATE).edit().putBoolean("setup",true).apply(); if(AssistService.instance!=null){AssistService.instance.showPanel(); AssistService.instance.say("Assist is ready. Prepare the local AI once, then start a quiet scan from Facebook or Instagram."); finish();}else Toast.makeText(this,"Enable Grill Sergeant assistive scanner in Accessibility settings first.",Toast.LENGTH_LONG).show();});
        button(box,"3. Prepare local AI",()->startActivity(new Intent(this,NanoActivity.class).putExtra("prepare",true)));
        button(box,"Start quiet scan",()->{if(AssistService.instance!=null){AssistService.instance.startScan();finish();}});
        button(box,"Stop scanning",()->{if(AssistService.instance!=null)AssistService.instance.stopScan("Stopped by you.");});
        Switch spoken=new Switch(this);spoken.setText("Speak one short result when a session ends");spoken.setChecked(getSharedPreferences("assist",MODE_PRIVATE).getBoolean("scanSpeakSummary",true));spoken.setOnCheckedChangeListener((b,checked)->getSharedPreferences("assist",MODE_PRIVATE).edit().putBoolean("scanSpeakSummary",checked).apply());box.addView(spoken);
        button(box,"Results",this::showResults);
        button(box,"Optional voice command",this::voice);
        button(box,"Open Instagram",()->open("com.instagram.android"));
        button(box,"Open Facebook",()->open("com.facebook.katana"));
        button(box,"Disable assistance",()->{if(AssistService.instance!=null)AssistService.instance.disableSelf();getSharedPreferences("assist",MODE_PRIVATE).edit().putBoolean("setup",false).apply();});
    }
    private void showResults(){ScrollView scroll=new ScrollView(this);LinearLayout box=new LinearLayout(this);box.setOrientation(1);box.setPadding(24,24,24,32);scroll.addView(box);TextView text=new TextView(this);text.setTextSize(19);text.setText(AssistService.instance==null?"No active service. Start a scan first.":AssistService.instance.scanResultsText());box.addView(text);button(box,"Speak short summary",()->{if(AssistService.instance!=null)AssistService.instance.scanSummary(true);});button(box,"Setup",this::setup);setContentView(scroll);}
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
