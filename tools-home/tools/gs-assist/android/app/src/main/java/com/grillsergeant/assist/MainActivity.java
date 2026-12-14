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
    private boolean returnToApp,voiceInFlight;
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        if(state!=null){returnToApp=state.getBoolean("returnToApp");voiceInFlight=state.getBoolean("voiceInFlight");}
        if (state==null && ready() && AssistService.instance!=null) { AssistService.instance.showPanel();voice(); return; }
        setup();
    }
    private boolean ready() { return getSharedPreferences("assist",MODE_PRIVATE).getBoolean("setup",false); }
    private void setup() {
        ScrollView scroll=new ScrollView(this); LinearLayout box=new LinearLayout(this); box.setOrientation(1); box.setPadding(24,24,24,32); box.setBackgroundColor(Color.BLACK); scroll.addView(box); setContentView(scroll);
        TextView title=new TextView(this); title.setText("Grill Sergeant Assist · prototype 0.1"); title.setTextSize(26); title.setTextColor(Color.YELLOW); box.addView(title);
        TextView intro=new TextView(this); intro.setText("Read Facebook and Instagram aloud. Use voice to operate a visible Like or Follow control.\n\nFirst select Grill Sergeant inside those apps. This tool uses whichever account you have open; it cannot verify the signed-in identity.\n\nEnable Grill Sergeant voice assistance in Android Accessibility settings once. Android may also require Allow restricted settings for an installed APK.\n\nThis version reads accessible text, not the picture or Reel soundtrack. Brand check finds relevant words. Draft reply offers a suggestion aloud and never posts it.\n\nOnly your explicit commands perform actions. No scheduled outreach. The app does not upload screen text. Your chosen text-to-speech engine receives text to speak and may process it remotely. Hashed action records stay on this device. Android speech recognition may send your voice to your speech provider. The offline preference is not a guarantee.\n\nAfter setup, say to your phone’s assistant: Open Grill Sergeant Assist. It will ask for one command and return to your previous app. TalkBack and Voice Access remain available."); intro.setTextSize(18); intro.setTextColor(Color.WHITE); box.addView(intro);
        button(box,"1. Open accessibility settings",()->startActivity(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)));
        button(box,"2. Ready — show overlay",()->{getSharedPreferences("assist",MODE_PRIVATE).edit().putBoolean("setup",true).apply(); if(AssistService.instance!=null){AssistService.instance.showPanel(); AssistService.instance.say("Assist is ready. Open Facebook or Instagram, then say read screen."); finish();}else Toast.makeText(this,"Enable Grill Sergeant voice assistance in Accessibility settings first.",Toast.LENGTH_LONG).show();});
        button(box,"Say a command",this::voice);
        button(box,"Open Instagram",()->open("com.instagram.android"));
        button(box,"Open Facebook",()->open("com.facebook.katana"));
        button(box,"Disable assistance",()->{if(AssistService.instance!=null)AssistService.instance.disableSelf();getSharedPreferences("assist",MODE_PRIVATE).edit().putBoolean("setup",false).apply();});
    }
    private void button(LinearLayout box,String label,Runnable action) {Button b=new Button(this);b.setText(label);b.setTextSize(18);b.setAllCaps(false);b.setMinHeight(64);b.setOnClickListener(v->action.run());box.addView(b,new LinearLayout.LayoutParams(-1,-2));}
    private void open(String pkg) { Intent i=getPackageManager().getLaunchIntentForPackage(pkg); if(i!=null){startActivity(i);finish();}else Toast.makeText(this,"App is not installed.",Toast.LENGTH_LONG).show(); }
    private void voice() {
        if(!ready() || AssistService.instance==null){setup();return;}
        if(voiceInFlight)return;
        AssistService.instance.prepareVoice(); returnToApp=true;voiceInFlight=true;
        Intent intent=new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL,RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE,"en-US");intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS,1);
        intent.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE,true);intent.putExtra(RecognizerIntent.EXTRA_PROMPT,"Grill Sergeant command: read screen, next, like this, follow this account, pause");
        try {startActivityForResult(intent,VOICE);}catch(android.content.ActivityNotFoundException e){returnToApp=false;voiceInFlight=false;AssistService.instance.voiceDone();setup();Toast.makeText(this,"No Android speech recognizer found. Use overlay buttons or enable your phone's voice input.",Toast.LENGTH_LONG).show();}
    }
    @Override protected void onSaveInstanceState(Bundle state){state.putBoolean("returnToApp",returnToApp);state.putBoolean("voiceInFlight",voiceInFlight);super.onSaveInstanceState(state);}
    @Override protected void onActivityResult(int request,int result,Intent data) {
        super.onActivityResult(request,result,data);
        if(request!=VOICE)return;
        voiceInFlight=false;if(AssistService.instance!=null)AssistService.instance.voiceDone();
        String command=null;
        if(result==RESULT_OK && data!=null){ArrayList<String> values=data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);if(values!=null && !values.isEmpty())command=values.get(0);}
        if(command!=null && AssistService.instance!=null)AssistService.instance.queueCommand(command);
        if(returnToApp)finish();else setup();
    }
}
