package com.grillsergeant.assist;

import android.app.Activity;
import android.content.*;
import android.os.*;
import android.widget.TextView;
import java.net.*;
import javax.net.ssl.HttpsURLConnection;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.*;
import java.util.regex.*;

/** Reads only a freshly requested public Meta link while the app is foreground. */
public final class LinkActivity extends Activity {
    private static LinkActivity active;private String token;private boolean done,started;private final ExecutorService work=Executors.newSingleThreadExecutor();private final Handler main=new Handler(Looper.getMainLooper());
    @Override public void onCreate(Bundle state){super.onCreate(state);active=this;token=getIntent().getStringExtra("session");TextView text=new TextView(this);text.setText("Checking the current public content identity. No input needed.");text.setTextSize(20);text.setPadding(24,48,24,24);setContentView(text);}
    @Override protected void onResume(){super.onResume();main.postDelayed(()->{if(!done&&!started){done=true;if(AssistService.instance!=null)AssistService.instance.autopilotClipboardResult(token,null);finish();}},5000);if(hasWindowFocus())readFocused();}
    @Override public void onWindowFocusChanged(boolean focused){super.onWindowFocusChanged(focused);if(focused)readFocused();}
    private void readFocused(){if(done||started||!hasWindowFocus())return;started=true;AssistService s=AssistService.instance;NativeAutopilot.ClipJob job=s==null?null:s.autopilotClipboard(token);if(job==null){done=true;finish();return;}
        ClipboardManager manager=(ClipboardManager)getSystemService(CLIPBOARD_SERVICE);ClipDescription desc=manager.getPrimaryClipDescription();ClipData data=manager.getPrimaryClip();String raw=null;
        if(desc!=null&&desc.getTimestamp()>=job.notBefore&&data!=null&&data.getItemCount()==1&&data.getItemAt(0).getText()!=null){Matcher m=Pattern.compile("https://[^\\s<>\"]+").matcher(data.getItemAt(0).getText());if(m.find()&&AutopilotPolicy.metaUrl(m.group()))raw=m.group();}
        final String value=raw;work.execute(()->{String uri=value==null?null:resolve(value,job.kind);main.post(()->{if(done)return;done=true;if(AssistService.instance!=null)AssistService.instance.autopilotClipboardResult(token,uri);finish();});});
    }
    static String resolve(String input,String kind){
        String current=input;for(int i=0;i<5;i++){
            String direct=AutopilotPolicy.canonical(current,kind);if(!direct.isEmpty())return direct;
            if(!AutopilotPolicy.metaUrl(current))return null;HttpsURLConnection c=null;
            try{c=(HttpsURLConnection)new URL(current).openConnection();c.setInstanceFollowRedirects(false);c.setConnectTimeout(6000);c.setReadTimeout(6000);c.setRequestProperty("Cookie","");int status=c.getResponseCode();
                if(status>=300&&status<400){String next=c.getHeaderField("Location");if(next==null)return null;current=new URL(new URL(current),next).toString();continue;}
                if(status!=200)return null;
                ByteArrayOutputStream out=new ByteArrayOutputStream();try(InputStream in=c.getInputStream()){byte[] b=new byte[4096];int n;while(out.size()<131072&&(n=in.read(b,0,Math.min(b.length,131072-out.size())))>0)out.write(b,0,n);}
                String html=new String(out.toByteArray(),StandardCharsets.UTF_8);Matcher canonical=Pattern.compile("<link[^>]*rel=[\"']canonical[\"'][^>]*href=[\"']([^\"']+)[\"']",Pattern.CASE_INSENSITIVE).matcher(html);
                if(canonical.find()){String normalized=AutopilotPolicy.canonical(canonical.group(1).replace("&amp;","&"),kind);return normalized.isEmpty()?null:normalized;}return null;
            }catch(Exception error){return null;}finally{if(c!=null)c.disconnect();}
        }return null;
    }
    static void cancelSession(String token){LinkActivity a=active;if(a!=null&&token!=null&&token.equals(a.token))a.runOnUiThread(()->{a.done=true;a.work.shutdownNow();a.finish();});}
    @Override protected void onStop(){super.onStop();if(!done){done=true;if(AssistService.instance!=null)AssistService.instance.autopilotClipboardResult(token,null);finish();}}
    @Override protected void onDestroy(){done=true;work.shutdownNow();if(active==this)active=null;super.onDestroy();}
}
