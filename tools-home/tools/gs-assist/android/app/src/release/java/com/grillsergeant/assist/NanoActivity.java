package com.grillsergeant.assist;

import android.app.Activity;
import android.os.*;
import android.graphics.Color;
import android.graphics.Bitmap;
import android.widget.*;
import com.google.mlkit.genai.common.FeatureStatus;
import com.google.mlkit.genai.common.DownloadCallback;
import com.google.mlkit.genai.common.GenAiException;
import com.google.mlkit.genai.prompt.*;
import com.google.mlkit.genai.prompt.java.GenerativeModelFutures;
import java.util.concurrent.*;
import com.google.common.util.concurrent.ListenableFuture;
import java.util.concurrent.atomic.AtomicBoolean;

/** A real foreground inference activity: AICore does not promise background inference. */
public final class NanoActivity extends Activity {
    private final Handler main=new Handler(Looper.getMainLooper());
    private final ExecutorService work=Executors.newSingleThreadExecutor();
    private volatile GenerativeModelFutures model;
    private volatile ListenableFuture<?> pending;
    private final AtomicBoolean closed=new AtomicBoolean();
    private static NanoActivity active;
    private String session,prompt;private Bitmap inputImage;private volatile boolean done;private boolean started,prepare;
    private TextView info;
    @Override public void onCreate(Bundle state){
        super.onCreate(state);session=getIntent().getStringExtra("session");prepare=getIntent().getBooleanExtra("prepare",false);active=this;
        if(!prepare){AssistService service=AssistService.instance;prompt=service==null?null:service.scanPrompt(session);NativeAutopilot.ModelJob j=service==null?null:service.autopilotModel(session);inputImage=j==null?null:j.image;if(prompt==null){done=true;finish();return;}}
        LinearLayout box=new LinearLayout(this);box.setOrientation(1);box.setPadding(28,48,28,28);box.setBackgroundColor(Color.BLACK);
        info=new TextView(this);info.setTextColor(Color.YELLOW);info.setTextSize(23);info.setText(prepare?"Preparing local Gemini":"Grill Sergeant is assessing the page quietly.");box.addView(info);
        TextView note=new TextView(this);note.setTextColor(Color.WHITE);note.setTextSize(18);note.setText("No page narration or per-item approval. Analysis runs locally through Android AICore. This activity stays visible because Google does not promise background inference. It returns automatically when finished.");box.addView(note);
        Button stop=new Button(this);stop.setText("Stop session");stop.setOnClickListener(v->{if(AssistService.instance!=null)AssistService.instance.stopScan("Stopped by you.");cancel();});box.addView(stop);setContentView(box);
    }
    @Override protected void onResume(){super.onResume();if(!started){started=true;work.execute(this::run);}}
    private void run(){
        try{
            if(done)return;
            model=GenerativeModelFutures.from(Generation.INSTANCE.getClient());
            if(done){closeModel();return;}
            int status=await(model.checkStatus(),20);
            if(status!=FeatureStatus.AVAILABLE){
                if(prepare && status==FeatureStatus.DOWNLOADABLE){
                    pending=model.download(new DownloadCallback(){
                        public void onDownloadStarted(long bytes){main.post(()->info.setText("Downloading the local Gemini model. No per-call AI subscription."));}
                        public void onDownloadProgress(long bytes){}
                        public void onDownloadCompleted(){finishResult(null,"Local Gemini is ready. You can start automatic engagement.");}
                        public void onDownloadFailed(GenAiException e){finishResult(null,"Local Gemini download failed. No browsing session started.");}
                    });return;
                }
                finishResult(null,status==FeatureStatus.DOWNLOADABLE?"Local Gemini needs a one-time model download. Open setup and choose Prepare local AI.":status==FeatureStatus.DOWNLOADING?"Local Gemini is still downloading. Start a session after that finishes.":"Local Gemini is unavailable on this device/configuration. No AI judgement or engagement performed.");return;
            }
            if(prepare){finishResult(null,"Local Gemini is ready.");return;}
            if(done)return;
            GenerateContentRequest.Builder b=inputImage==null?new GenerateContentRequest.Builder(new TextPart(prompt)):new GenerateContentRequest.Builder(new ImagePart(inputImage),new TextPart(prompt));b.setTemperature(.1f);b.setMaxOutputTokens(700);
            GenerateContentRequest request=b.build();int inputTokens=await(model.countTokens(request),15).getTotalTokens();int tokenLimit=await(model.getTokenLimit(),15);
            if(inputTokens+700>tokenLimit){finishResult(null,"This page exceeds the local model token budget. Session stopped.");return;}
            GenerateContentResponse response=await(model.generateContent(request),45);
            if(response.getCandidates().isEmpty() || !Integer.valueOf(Candidate.FinishReason.STOP).equals(response.getCandidates().get(0).getFinishReason())){finishResult(null,"Local AI did not return a complete normal response. Session stopped.");return;}
            String text=response.getCandidates().get(0).getText();
            finishResult(text,text==null?"Gemini returned no decision.":null);
        }catch(Throwable e){
            // No automatic inference retry: quota/foreground/unavailable errors stop the session honestly.
            Throwable cause=e instanceof ExecutionException && e.getCause()!=null?e.getCause():e;
            if(cause instanceof GenAiException){GenAiException g=(GenAiException)cause;
                String reason=g.getErrorCode()==GenAiException.ErrorCode.BACKGROUND_USE_BLOCKED?"Android AICore blocked this foreground inference flow":g.getErrorCode()==GenAiException.ErrorCode.PER_APP_BATTERY_USE_QUOTA_EXCEEDED?"Local model battery quota reached":"Local AI error code "+g.getErrorCode();
                long delay=Math.max(0,g.getRetryDelay().toMillis());if(g.getErrorCode()==GenAiException.ErrorCode.PER_APP_BATTERY_USE_QUOTA_EXCEEDED && delay==0)delay=60*60*1000;
                if(AssistService.instance!=null && delay>0)AssistService.instance.setModelCooldown(delay);
                finishResult(null,reason+". Session stopped; no automatic retry or account action.");
            }else finishResult(null,"Local AI paused ("+cause.getClass().getSimpleName()+"). No automatic retry or account action.");
        }finally{if(done)closeModel();}
    }
    private <T> T await(ListenableFuture<T> future,int seconds)throws Exception{pending=future;if(done){future.cancel(true);throw new CancellationException();}try{return future.get(seconds,TimeUnit.SECONDS);}catch(TimeoutException e){future.cancel(true);throw e;}finally{if(pending==future)pending=null;}}
    static void cancelSession(String token){NanoActivity a=active;if(a!=null && token!=null && token.equals(a.session))a.runOnUiThread(a::cancel);}
    private void cancel(){if(done)return;done=true;ListenableFuture<?> f=pending;if(f!=null)f.cancel(true);work.shutdownNow();closeModel();finish();}
    private void closeModel(){GenerativeModelFutures m=model;if(m!=null && closed.compareAndSet(false,true))m.getGenerativeModel().close();}
    private void finishResult(String json,String error){main.post(()->{
        if(done || isFinishing())return;done=true;
        if(AssistService.instance!=null){if(prepare)AssistService.instance.modelNotice(error==null?"Local Gemini ready.":error);else AssistService.instance.scanResult(session,json,error);}
        finish();
    });}
    @Override protected void onStop(){super.onStop();if(!done){if(!prepare && AssistService.instance!=null)AssistService.instance.analysisCancelled(session);cancel();}}
    @Override protected void onDestroy(){if(!done && !prepare && AssistService.instance!=null)AssistService.instance.analysisCancelled(session);done=true;ListenableFuture<?> f=pending;if(f!=null)f.cancel(true);work.shutdownNow();closeModel();if(active==this)active=null;super.onDestroy();}
}
