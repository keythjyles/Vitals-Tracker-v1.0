package com.grillsergeant.assist;
import android.app.Activity;
import android.os.Bundle;
/** Debug fixture only. Never pretends that mocked assessment is real Gemini inference. */
public final class NanoActivity extends Activity {
    @Override public void onCreate(Bundle b){super.onCreate(b);if(AssistService.instance!=null)AssistService.instance.scanResult(getIntent().getStringExtra("session"),null,"Debug fixture contains no Gemini runtime.");finish();}
    static void cancelSession(String token){}
}
