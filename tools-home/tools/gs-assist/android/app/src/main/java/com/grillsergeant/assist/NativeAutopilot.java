package com.grillsergeant.assist;

import android.accessibilityservice.AccessibilityService;
import android.content.*;
import android.graphics.*;
import android.hardware.HardwareBuffer;
import android.os.*;
import android.view.*;
import android.view.accessibility.*;
import java.util.*;
import java.util.function.Consumer;

/** Native assistive browsing and engagement. One state transition and one account action at a time. */
final class NativeAutopilot {
    static final class ModelJob {String token,prompt;Bitmap image;Consumer<String> result;}
    static final class ClipJob {String token,kind;long notBefore;Consumer<String> result;}
    private static final class ExpectedClick {String pkg,id,unique,label,klass;int window;Rect bounds;long expires;}
    private static final class Subject {String kind,object,text,uri,proofUri,proofFrame,proofActor;int proofWindow;long proofAt,proofGeneration;NativeScene.Card card;NativeScene.Node followBinding;}
    private final AssistService service;private final Handler main=new Handler(Looper.getMainLooper());
    private final SharedPreferences prefs;private final AutoLedger ledger;
    private boolean running,actorVerified,currentActorProven,selfProfileOpened,accountMenuOpened,analyzing;private String run,platform,actor,actorLabel,actorNonce;
    private long started,proofAt,expectedWindowUntil;private int platformIndex,steps,feedPages,queryIndex,resultPages,likes,follows,requests,likeAttempts,followAttempts,skips;
    private Subject subject;private ExpectedClick expected;private AutonomousAction dispatcher;
    private final Set<String> visited=new HashSet<>(),visitedProfiles=new HashSet<>();private final List<String> notices=new ArrayList<>();
    private ModelJob modelJob;private ClipJob clipJob;private String status="Not started.";
    private Consumer<ModelJob> instrumentationModel;
    private String scheduledSlot;
    private Runnable afterActorProof;private long surfaceGeneration;private boolean awaitingCompletion;
    private String expectedSurface,returnKind,returnAnchor;private NativeScene.Node expectedScroll;private int scrollWindow;private long scrollDeadline;
    private final Map<String,String> packageOverrides=new HashMap<>();
    NativeAutopilot(AssistService service){this.service=service;prefs=service.getSharedPreferences("assist",Context.MODE_PRIVATE);ledger=new AutoLedger(service);String previous=prefs.getString("lastEngagementStatus",null);if(previous!=null)status="No session is running. Previous result: "+previous;}
    boolean running(){return running;}
    String status(){return status;}
    private String nativePackage(){return packageOverrides.getOrDefault(platform,platform);}
    // Package-private dependency injection is used only by a signed instrumentation APK; no intent/pref exposes it.
    void instrumentationPackage(String logical,String actual){if(running)throw new IllegalStateException();packageOverrides.put(logical,actual);}
    void instrumentationModel(Consumer<ModelJob> model){if(running||packageOverrides.isEmpty())throw new IllegalStateException();instrumentationModel=model;}
    private void update(String value){status=value;prefs.edit().putString("lastEngagementStatus",value).apply();service.modelNotice(value);}
    void start(){start(null);}
    void startScheduled(String slot){if(SessionSchedule.within(slot,java.time.Instant.now()))start(slot);}
    private boolean inWindow(){return scheduledSlot==null||SessionSchedule.within(scheduledSlot,java.time.Instant.now());}
    private void start(String slot){
        if(running)return;
        if(prefs.getBoolean("accountWarningHold",false)){update("A platform warning hold is active. Review account standing before resuming.");return;}
        if(System.currentTimeMillis()<prefs.getLong("modelCooldownUntil",0)){update("Local model cooldown is active.");return;}
        scheduledSlot=slot;afterActorProof=null;surfaceGeneration=0;awaitingCompletion=false;run=UUID.randomUUID().toString();running=true;started=SystemClock.elapsedRealtime();steps=0;likes=0;follows=0;requests=0;likeAttempts=0;followAttempts=0;skips=0;platformIndex=-1;notices.clear();visited.clear();visitedProfiles.clear();
        try{ledger.runStart(run);}catch(RuntimeException e){running=false;update("Cannot create durable engagement record. No actions started.");return;}
        final String watchedRun=run;main.postDelayed(()->{if(running&&Objects.equals(watchedRun,run))stop("Session deadline reached.");},AutopilotPolicy.SESSION_MILLIS);
        service.autopilotPanel(true);nextPlatform();
    }
    void stop(String reason){
        if(!running)return;String old=run;running=false;run=null;actorVerified=false;actorNonce=null;expected=null;analyzing=false;
        if(dispatcher!=null)dispatcher.stop();if(modelJob!=null){NanoActivity.cancelSession(modelJob.token);modelJob=null;}if(clipJob!=null){LinkActivity.cancelSession(clipJob.token);clipJob=null;}
        String summary="Engagement stopped. App UI confirmed "+likes+" likes, "+requests+" follow requests and "+follows+" immediate follows; "+skips+" skipped. "+reason;
        try{ledger.runEnd(old,summary);}catch(RuntimeException e){summary+=" Report save failed.";}
        update(summary);service.autopilotPanel(false);service.autopilotFinished(summary);
    }
    private void later(Runnable work,long delay){final String token=run;main.postDelayed(()->{if(running&&Objects.equals(token,run)){if(!inWindow()){stop("Scheduled workload window ended.");return;}if(SystemClock.elapsedRealtime()-started>AutopilotPolicy.SESSION_MILLIS||++steps>AutopilotPolicy.MAX_SCREEN_STEPS){stop("Session work budget reached.");return;}if(!service.autopilotDeviceReady()){stop("Phone locked, screen off, low battery or thermal limit.");return;}try{work.run();}catch(RuntimeException failure){stop("A native stage or durable record failed. No automatic retry.");}}},delay);}
    private void nextPlatform(){
        actorVerified=false;currentActorProven=false;selfProfileOpened=false;accountMenuOpened=false;actorNonce=null;subject=null;expected=null;platformIndex++;
        if(platformIndex>=2){stop(notices.isEmpty()?"Session completed.":String.join(" ",notices));return;}
        platform=platformIndex==0?AutopilotPolicy.FB:AutopilotPolicy.IG;
        actorLabel=platform.equals(AutopilotPolicy.IG)?prefs.getString("instagramActor","sergeant_grill"):prefs.getString("facebookActor","Grill Sergeant");actor=platform.equals(AutopilotPolicy.IG)?"https://www.instagram.com/"+actorLabel+"/":prefs.getString("facebookActorUri","https://www.facebook.com/profile.php?id=61595288664671");
        Intent open=service.getPackageManager().getLaunchIntentForPackage(nativePackage());if(open==null){notices.add(platformName()+" is not installed.");nextPlatform();return;}
        try{if(packageOverrides.containsKey(platform))open.putExtra("GS_ACCEPTANCE_PLATFORM",platform);expectSurface("INITIAL");service.startActivity(open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));update("Checking the active "+platformName()+" brand account.");later(()->preflight(0),1300);}catch(RuntimeException e){notices.add(platformName()+" could not open.");nextPlatform();}
    }
    private String platformName(){return platform.equals(AutopilotPolicy.IG)?"Instagram":"Facebook";}
    private NativeScene scene(){
        if(!running||!service.autopilotDeviceReady())return null;AccessibilityNodeInfo root=service.autopilotRoot(nativePackage());if(root==null)return null;
        try{NativeScene s=NativeScene.capture(root);s.pkg=platform;if(actorVerified&&s.differentSelectedActor(actorLabel)){stop("The selected native actor changed.");return null;}if(s.warning){prefs.edit().putBoolean("accountWarningHold",true).apply();stop("Possible platform account warning. No automatic retry.");return null;}return s;}finally{root.recycle();}
    }
    private void preflight(int tries){
        NativeScene s=scene();if(s==null){if(running&&tries<3){later(()->preflight(tries+1),800);return;}if(running){notices.add(platformName()+" account screen unavailable.");nextPlatform();}return;}
        if(tries>5){failActor();return;}
        if(platform.equals(AutopilotPolicy.FB)&&s.currentActorRow(actorLabel)!=null)currentActorProven=true;
        if(s.ownProfile(actorLabel)&&(!platform.equals(AutopilotPolicy.FB)||(currentActorProven&&selfProfileOpened))){
            if(platform.equals(AutopilotPolicy.IG)){bindActor();return;}
            copyProfile(s,uri->{if(uri!=null&&uri.equals(prefs.getString("facebookActorUri","https://www.facebook.com/profile.php?id=61595288664671")))bindActor();else failActor();});return;
        }
        // The own-profile tab routes to the current actor, unlike a public profile deep link.
        if(currentActorProven&&selfProfileOpened&&s.profile()&&platform.equals(AutopilotPolicy.FB)&&s.unique("edit profile","edit public details")!=null&&s.unique("professional dashboard","creator dashboard","manage posts")!=null){
            copyProfile(s,uri->{if(uri!=null&&uri.equals(prefs.getString("facebookActorUri","https://www.facebook.com/profile.php?id=61595288664671")))bindActor();else failActor();});return;
        }
        NativeScene.Node tab=s.profileTab();if(tab!=null&&tries<3){selfProfileOpened=true;click(tab,s,()->preflight(tries+1));return;}
        if(accountMenuOpened&&tries<4){NativeScene.Node view=s.unique("view your profile","your profile");if(view==null&&s.unique("see all profiles")!=null)view=s.unique(AutopilotPolicy.normal(actorLabel));if(view!=null){selfProfileOpened=true;click(view,s,()->preflight(tries+1));return;}}
        // An explicit selected current-profile row can also prove the route through Facebook's menu.
        NativeScene.Node menu=s.unique("menu","menu, tab","your profile and menu");if(platform.equals(AutopilotPolicy.FB)&&menu!=null&&tries==0){accountMenuOpened=true;click(menu,s,()->preflight(1));return;}
        for(NativeScene.Node n:s.nodes)if(n.click&&n.enabled&&(n.selected||n.checked)&&AutopilotPolicy.normal(n.label()).contains(AutopilotPolicy.normal(actorLabel))&&n.id.contains("profile")){selfProfileOpened=true;click(n,s,()->preflight(tries+1));return;}
        failActor();
    }
    private void failActor(){if(afterActorProof!=null){afterActorProof=null;stop("Current brand identity could not be re-proved before an account action.");return;}notices.add(platformName()+" needs the exact Grill Sergeant profile selected or a supported identity control. No actions on that platform.");nextPlatform();}
    private void bindActor(){actorVerified=true;actorNonce=UUID.randomUUID().toString();proofAt=SystemClock.elapsedRealtime();update(platformName()+" brand account verified from its own-profile UI.");if(afterActorProof!=null){Runnable next=afterActorProof;afterActorProof=null;next.run();return;}feedPages=0;queryIndex=0;resultPages=0;NativeScene s=scene();if(s==null){if(running)stop("Brand profile lost before navigation.");return;}NativeScene.Node home=s.unique("home","home, tab");if(home!=null)click(home,s,this::feed);else search();}
    private boolean authority(){if(!running||!actorVerified||actorNonce==null)return false;if(!inWindow()){stop("Scheduled workload window ended.");return false;}if(SystemClock.elapsedRealtime()-proofAt>AutopilotPolicy.SESSION_MILLIS){stop("Brand-account proof expired.");return false;}return true;}
    private void feed(){
        if(!authority())return;NativeScene s=scene();if(s==null){if(running)stop("Social feed unavailable.");return;}
        for(NativeScene.Card card:s.cards())if(CommandPolicy.eligible("like",card.like.text,card.like.description,card.like.selected,true,card.like.checked)&&visited.add(platform+"|"+card.object)){
            Subject x=new Subject();x.kind="post";x.card=card;x.text=card.text;x.object=card.object;subject=x;
            if(AutopilotPolicy.normal(x.text).matches("(?s).*(sponsored|paid partnership|follow.for.follow|giveaway).*")){skips++;later(this::feed,100);return;}
            copyPost(s,card,uri->{if(uri==null){skips++;later(this::feed,300);return;}x.uri=uri;if(ledger.exists(actor,platform,"like",uri)){skips++;later(this::feed,100);return;}analyzeSubject(x,this::afterPostDecision);});return;
        }
        if(++feedPages>4){search();return;}NativeScene.Node scroll=s.scroll();if(scroll==null){search();return;}scroll(scroll,s,this::feed);
    }
    private void afterPostDecision(AutopilotPolicy.Decision d){
        Subject x=subject;if(x==null)return;
        if(!AutopilotPolicy.approves(d,"like")){skips++;later(this::feed,100);return;}
        // Re-copy from the current publication before reserving an action; path IDs are not publication IDs.
        NativeScene s=scene();NativeScene.Card current=s==null?null:card(s,x.object);if(current==null){skips++;later(this::feed,100);return;}
        reproveAndDispatch(x,"like",d.reason,()->later(this::feed,500));
    }
    private NativeScene.Card card(NativeScene s,String object){NativeScene.Card found=null;for(NativeScene.Card c:s.cards())if(c.object.equals(object)){if(found!=null)return null;found=c;}return found;}
    private void search(){
        if(!authority())return;if(queryIndex>=AutopilotPolicy.QUERIES.length){nextPlatform();return;}
        NativeScene s=scene();if(s==null){if(running)stop("Search screen unavailable.");return;}
        NativeScene.Node field=s.searchField();if(field!=null){type(field,s,AutopilotPolicy.QUERIES[queryIndex],()->searchResults(0));return;}
        NativeScene.Node button=s.searchTab();if(button==null){notices.add(platformName()+" search control is not exposed. Feed work retained.");nextPlatform();return;}
        click(button,s,()->{NativeScene n=scene();if(n==null){if(running)stop("Search navigation lost the social app.");return;}NativeScene.Node f=n.searchField();if(f==null){notices.add(platformName()+" editable search not exposed.");nextPlatform();return;}type(f,n,AutopilotPolicy.QUERIES[queryIndex],()->searchResults(0));});
    }
    private void searchResults(int tried){
        if(!authority())return;if(tried>=8){queryIndex++;search();return;}NativeScene s=scene();if(s==null){if(running)stop("Search results unavailable.");return;}
        if(s.profile()){
            inspectProfile(()->back(()->searchResults(tried+1)));return;
        }
        NativeScene.Node result=s.profileResult(visitedProfiles);if(result!=null){click(result,s,()->inspectProfile(()->back(()->searchResults(tried+1))));return;}
        NativeScene.Node accounts=s.unique("accounts","people","pages");if(accounts!=null&&!accounts.selected){click(accounts,s,()->searchResults(tried+1));return;}
        NativeScene.Node scroll=s.scroll();if(scroll!=null&&resultPages++<3){scroll(scroll,s,()->searchResults(tried+1));return;}
        queryIndex++;resultPages=0;search();
    }
    private void inspectProfile(Runnable after){
        NativeScene s=scene();if(s==null){if(running)stop("Profile unavailable.");return;}
        if(!s.profile()||s.profileAnchor().isEmpty()){skips++;after.run();return;}
        if(s.completedFollow()!=null){copyProfile(s,uri->{if(uri!=null&&s.relationshipBadge())ledger.reciprocal(actor,platform,uri);skips++;after.run();});return;}
        NativeScene.Node follow=s.followControl();if(follow==null){skips++;after.run();return;}
        Subject x=new Subject();x.kind="profile";x.followBinding=follow;x.text=s.profileAnchor();x.object=CommandPolicy.hash(platform+"|"+s.profileAnchor());subject=x;
        copyProfile(s,uri->{if(uri==null||AutopilotPolicy.entityKey(platform,uri,"profile").isEmpty()||uri.equals(actor)){skips++;after.run();return;}x.uri=uri;if(s.relationshipBadge())ledger.reciprocal(actor,platform,uri);
            if(ledger.exists(actor,platform,"follow",uri)){skips++;after.run();return;}
            analyzeSubject(x,d->{if(!AutopilotPolicy.approves(d,"follow")){skips++;after.run();return;}NativeScene fresh=scene();if(fresh==null){if(running)stop("Model returned after leaving the profile.");return;}if(!sameProfile(x,fresh)){skips++;after.run();return;}reproveAndDispatch(x,"follow",d.reason,after);});
        });
    }
    private boolean sameProfile(Subject x,NativeScene s){return s.profile()&&x.object.equals(CommandPolicy.hash(platform+"|"+s.profileAnchor()));}
    private void analyzeSubject(Subject x,Consumer<AutopilotPolicy.Decision> result){
        if(!authority())return;analyzing=true;final String session=run;ModelJob job=new ModelJob();job.token=run+"/model/"+UUID.randomUUID();job.prompt=AutopilotPolicy.prompt(x.kind,x.uri,x.text,false);
        job.result=raw->{if(!running||!Objects.equals(session,run))return;analyzing=false;if(raw==null){stop("Local AI did not return a usable result.");return;}try{result.accept(AutopilotPolicy.decision(raw,x.text));}catch(Exception e){stop("AI response did not pass validation. No retry.");}};modelJob=job;
        update("Assessing a "+x.kind+" for brand fit. No per-item input needed.");
        if(instrumentationModel!=null){instrumentationModel.accept(job);return;}
        if(x.kind.equals("profile")){try{service.startActivity(new Intent(service,NanoActivity.class).putExtra("session",job.token).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));}catch(RuntimeException e){stop("Android did not open the foreground AI activity.");}return;}
        NativeScene before=scene();NativeScene.Card captured=before==null?null:card(before,x.object);if(before==null||(x.kind.equals("post")?captured==null:!sameProfile(x,before))){stop("Content changed before model capture.");return;}Rect bounds=captured==null?null:new Rect(captured.bounds);int captureWindow=before.window;
        service.autopilotScreenshot(bounds,image->{if(!running||!Objects.equals(session,run)||modelJob!=job){if(image!=null)image.recycle();return;}NativeScene fresh=scene();NativeScene.Card current=fresh==null?null:card(fresh,x.object);if(fresh==null||fresh.window!=captureWindow||(x.kind.equals("post")?current==null||!current.bounds.equals(bounds):!sameProfile(x,fresh))){if(image!=null)image.recycle();stop("Content changed during model capture.");return;}job.image=image;job.prompt=AutopilotPolicy.prompt(x.kind,x.uri,x.text,image!=null);try{service.startActivity(new Intent(service,NanoActivity.class).putExtra("session",job.token).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));}catch(RuntimeException e){if(image!=null)image.recycle();stop("Android did not open the foreground AI activity.");}});
    }
    ModelJob model(String token){return modelJob!=null&&modelJob.token.equals(token)?modelJob:null;}
    boolean modelResult(String token,String json,String error){ModelJob j=model(token);if(j==null)return false;modelJob=null;expectSurface("SUBJECT");later(()->{if(error!=null){stop(error);return;}j.result.accept(json);},850);return true;}
    boolean modelCancelled(String token){if(model(token)==null)return false;stop("Local AI activity was interrupted.");return true;}
    ClipJob clipboard(String token){return clipJob!=null&&clipJob.token.equals(token)?clipJob:null;}
    boolean clipboardResult(String token,String uri){ClipJob job=clipboard(token);if(job==null)return false;clipJob=null;expectSurface("RETURN");later(()->job.result.accept(uri),750);return true;}
    private void copyPost(NativeScene s,NativeScene.Card card,Consumer<String> result){NativeScene.Node open=card.more!=null?card.more:card.share;if(open==null){result.accept(null);return;}copy(s,open,"post",result);}
    private void copyProfile(NativeScene s,Consumer<String> result){
        if(platform.equals(AutopilotPolicy.IG)){String h=s.profileHandle();if(!h.isEmpty()){result.accept("https://www.instagram.com/"+h+"/");return;}}
        NativeScene.Node open=s.unique("share profile","share page","profile settings see more options","more options","more");if(open==null){result.accept(null);return;}copy(s,open,"profile",result);
    }
    private void copy(NativeScene s,NativeScene.Node open,String kind,Consumer<String> result){returnKind=kind;returnAnchor=kind.equals("profile")?s.profileAnchor():null;if(kind.equals("post"))for(NativeScene.Card c:s.cards())if((c.more!=null&&c.more.path.equals(open.path))||(c.share!=null&&c.share.path.equals(open.path)))returnAnchor=c.object;click(open,s,()->copyMenu(kind,result,0));}
    private void reproveAndDispatch(Subject x,String action,String reason,Runnable after){
        if(!authority())return;actorVerified=false;currentActorProven=false;actorNonce=null;selfProfileOpened=false;accountMenuOpened=false;
        afterActorProof=()->{
            Intent target=new Intent(Intent.ACTION_VIEW,android.net.Uri.parse(x.uri)).setPackage(nativePackage()).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            android.content.pm.ResolveInfo supported=service.getPackageManager().resolveActivity(target,android.content.pm.PackageManager.MATCH_DEFAULT_ONLY);
            if(supported==null||supported.activityInfo==null||!nativePackage().equals(supported.activityInfo.packageName)){stop("The social app does not expose a verified route back to this target. No browser fallback.");return;}
            if(packageOverrides.containsKey(platform))target.putExtra("GS_ACCEPTANCE_PLATFORM",platform);expectSurface("SUBJECT");service.startActivity(target);
            later(()->{NativeScene fresh=scene();if(fresh==null){if(running)stop("Target did not return in the expected social app.");return;}
                NativeScene.Card c=x.kind.equals("post")?card(fresh,x.object):null;if(x.kind.equals("post")?c==null||!NativeScene.stableText(x.text).equals(NativeScene.stableText(c.text)):!sameProfile(x,fresh)){skips++;after.run();return;}
                if(x.kind.equals("post"))x.card=c;else{x.followBinding=fresh.followControl();if(x.followBinding==null){skips++;after.run();return;}}
                String beforeFrame=frame(x,fresh);int beforeWindow=fresh.window;Consumer<String> verified=uri->{NativeScene returned=scene();if(returned==null){if(running)stop("Copied-link return lost the exact target.");return;}if(!Objects.equals(uri,x.uri)||returned.window!=beforeWindow||!frame(x,returned).equals(beforeFrame)||!seal(x,action,uri)){skips++;after.run();return;}dispatch(x,action,reason,after);};
                if(x.kind.equals("post"))copyPost(fresh,c,verified);else copyProfile(fresh,verified);
            },1200);
        };preflight(0);
    }
    private void copyMenu(String kind,Consumer<String> result,int tries){
        NativeScene s=scene();if(s==null){if(running)stop("Link menu unavailable.");return;}
        NativeScene.Node copy=s.unique("copy link","copy profile link","copy post link","copy page link");
        if(copy!=null){long before=System.currentTimeMillis();click(copy,s,()->{ClipJob job=new ClipJob();job.token=run+"/clip/"+UUID.randomUUID();job.kind=kind;job.notBefore=before;job.result=result;clipJob=job;service.startActivity(new Intent(service,LinkActivity.class).putExtra("session",job.token).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));});return;}
        NativeScene.Node share=s.unique("share","share profile","share to");if(tries<2&&share!=null){click(share,s,()->copyMenu(kind,result,tries+1));return;}
        back(()->result.accept(null));
    }
    private void dispatch(Subject x,String action,String reason,Runnable after){
        if(!authority())return;
        int sessionCap=action.equals("like")?prefs.getInt("sessionLikes",20):prefs.getInt("sessionFollows",10);
        int rollingCap=action.equals("like")?prefs.getInt("dailyLikes",80):prefs.getInt("dailyFollows",40);
        if((action.equals("like")?likeAttempts:followAttempts)>=sessionCap){skips++;after.run();return;}
        AutonomousAction.Plan p=new AutonomousAction.Plan();p.run=run;p.actor=actor;p.platform=platform;p.action=action;p.uri=x.uri;p.kind=x.kind;p.object=x.object;p.control=action;p.reason=reason;p.sessionAttempts=action.equals("like")?likeAttempts:followAttempts;p.sessionCap=sessionCap;p.rollingCap=rollingCap;
        dispatcher=new AutonomousAction(new AutonomousAction.Store(){
            public boolean exists(AutonomousAction.Plan v){return ledger.exists(v.actor,v.platform,v.action,v.uri);}
            public int rollingAttempts(AutonomousAction.Plan v){return ledger.attempts(v.actor,v.action,System.currentTimeMillis()-86400000L);}
            public boolean reserve(AutonomousAction.Plan v){boolean saved=ledger.reserve(v.actor,v.platform,v.action,v.uri,v.reason,v.rollingCap);if(saved){if(action.equals("like"))likeAttempts++;else followAttempts++;}return saved;}
            public void outcome(AutonomousAction.Plan v,String state){ledger.outcome(v.actor,v.platform,v.action,v.uri,state);}
        },new AutonomousAction.Driver(){
            public AutonomousAction.Observation observe(AutonomousAction.Plan v){return observation(x,v);}
            public boolean click(AutonomousAction.Plan v){NativeScene s=scene();if(s==null)return false;NativeScene.Node target=target(x,s,v.action);awaitingCompletion=true;return target!=null&&nativeClick(target,s,v.action);}
            public void later(Runnable work,long ms){NativeAutopilot.this.later(work,ms);}
        });
        dispatcher.attempt(p,state->{awaitingCompletion=false;x.proofUri=null;if(!running)return;if(state.startsWith("UI_")){if(action.equals("like"))likes++;else if(state.equals("UI_REQUESTED"))requests++;else follows++;update("App UI confirmed "+likes+" likes, "+requests+" requests and "+follows+" immediate follows.");later(after,350);}else if(Arrays.asList("ALREADY_DONE","DUPLICATE_OR_UNCERTAIN","CAP_OR_IDENTITY_REJECTED","RESERVATION_REJECTED","BINDING_REJECTED").contains(state)){skips++;later(after,200);}else stop("Uncertain account action saved. It will not be retried.");});
    }
    private String frame(Subject x,NativeScene s){NativeScene.Node n=target(x,s,x.kind.equals("post")?"like":"follow");if(n==null&&x.kind.equals("profile"))n=s.completedFollow(x.followBinding);if(n==null)return "";return CommandPolicy.hash((x.kind.equals("post")?card(s,x.object).object:s.profileAnchor())+"|"+n.path+"|"+n.id+"|"+n.bounds+"|"+n.instance+"|"+n.unique);}
    private boolean seal(Subject x,String action,String uri){NativeScene s=scene();if(s==null||AutopilotPolicy.entityKey(platform,uri,x.kind).isEmpty())return false;String f=frame(x,s);if(f.isEmpty())return false;x.proofUri=uri;x.proofFrame=f;x.proofWindow=s.window;x.proofAt=SystemClock.elapsedRealtime();x.proofGeneration=surfaceGeneration;x.proofActor=actorNonce;return true;}
    private NativeScene.Node target(Subject x,NativeScene s,String action){if(action.equals("follow"))return sameProfile(x,s)?s.followControl():null;NativeScene.Card c=card(s,x.object);return c==null?null:c.like;}
    private AutonomousAction.Observation observation(Subject x,AutonomousAction.Plan p){
        AutonomousAction.Observation o=new AutonomousAction.Observation();o.run=run;o.actor=actor;o.platform=platform;o.active=running;o.actorVerified=actorVerified&&authority();NativeScene s=scene();if(s==null){o.active=false;return o;}o.warning=s.warning;
        // This is fresh native frame binding to the immediately copied public link, not an API receipt.
        if(!Objects.equals(x.proofActor,actorNonce)||s.window!=x.proofWindow||surfaceGeneration!=x.proofGeneration||SystemClock.elapsedRealtime()-x.proofAt>8000||!frame(x,s).equals(x.proofFrame)){o.active=false;return o;}o.uri=x.proofUri;
        if(p.action.equals("follow")){
            if(!sameProfile(x,s)){o.object="changed";return o;}o.object=CommandPolicy.hash(platform+"|"+s.profileAnchor());NativeScene.Node done=s.completedFollow(x.followBinding);o.alreadyDone=done!=null;o.state=done==null?null:AutopilotPolicy.normal(done.label()).contains("requested")?"UI_REQUESTED":"UI_FOLLOWING";o.control=done!=null||s.followControl()!=null?"follow":"missing";
            if(!o.alreadyDone&&s.followControl()==null)o.control="missing";
        }else{
            NativeScene.Card c=card(s,x.object);if(c==null){o.object="changed";return o;}o.object=c.object;NativeScene.Node n=c.like;o.alreadyDone=CommandPolicy.stateConfirmed("like",n.text,n.description);o.state="UI_LIKED";o.control=o.alreadyDone||CommandPolicy.eligible("like",n.text,n.description,n.selected,n.enabled,n.checked)?"like":"missing";
        }return o;
    }
    private boolean nativeClick(NativeScene.Node n,NativeScene s){return nativeClick(n,s,null);}
    private boolean allowedNative(){if(!running)return false;if(!inWindow()){stop("Scheduled workload window ended.");return false;}return service.autopilotDeviceReady();}
    private boolean nativeClick(NativeScene.Node n,NativeScene s,String outbound){
        if(!allowedNative())return false;
        AccessibilityNodeInfo root=service.autopilotRoot(nativePackage());if(root==null)return false;
        try{if(root.getWindowId()!=s.window)return false;AccessibilityNodeInfo node=service.autopilotNode(root,n.path);if(node==null)return false;try{
            if(!node.refresh()||!node.isVisibleToUser()||!node.isEnabled()||!node.isClickable())return false;Rect b=new Rect();node.getBoundsInScreen(b);String id=node.getViewIdResourceName()==null?"":node.getViewIdResourceName();if(!b.equals(n.bounds)||!id.equals(n.id))return false;
            String text=node.getText()==null?"":node.getText().toString();String desc=node.getContentDescription()==null?"":node.getContentDescription().toString();if(!text.equals(n.text)||!desc.equals(n.description))return false;
            if(outbound!=null&&!CommandPolicy.eligible(outbound,text,desc,node.isSelected(),node.isEnabled(),node.isCheckable()&&node.isChecked()))return false;
            ExpectedClick e=new ExpectedClick();e.pkg=nativePackage();e.window=s.window;e.bounds=new Rect(b);e.id=id;e.unique=Build.VERSION.SDK_INT>=33?node.getUniqueId():null;e.label=n.label();e.klass=n.klass;e.expires=SystemClock.elapsedRealtime()+2200;expected=e;expectSurface(outbound==null?navigationSurface(n):"SUBJECT");
            return node.performAction(AccessibilityNodeInfo.ACTION_CLICK);
        }finally{node.recycle();}}finally{root.recycle();}
    }
    private void click(NativeScene.Node n,NativeScene s,Runnable next){if(!nativeClick(n,s)){stop("A native navigation control changed. No blind retry.");return;}later(next,800);}
    private void type(NativeScene.Node n,NativeScene s,String query,Runnable next){if(!allowedNative())return;AccessibilityNodeInfo root=service.autopilotRoot(nativePackage());if(root==null){stop("Search input unavailable.");return;}boolean ok=false;try{NativeScene live=NativeScene.capture(root);NativeScene.Node current=live.searchField();if(root.getWindowId()!=s.window||current==null||!current.path.equals(n.path)||!current.id.equals(n.id)||!current.bounds.equals(n.bounds)){stop("Search control changed. No text entered.");return;}AccessibilityNodeInfo field=service.autopilotNode(root,n.path);if(field!=null)try{if(field.refresh()&&field.isEditable()&&field.isVisibleToUser()&&field.isEnabled()){Rect bnd=new Rect();field.getBoundsInScreen(bnd);String id=field.getViewIdResourceName()==null?"":field.getViewIdResourceName();if(!bnd.equals(n.bounds)||!id.equals(n.id)){stop("Search control changed before typing.");return;}Bundle b=new Bundle();b.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE,query);ok=field.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT,b);}}finally{field.recycle();}}finally{root.recycle();}if(!ok){stop("Native search rejected input.");return;}later(next,1400);}
    private void scroll(NativeScene.Node n,NativeScene s,Runnable next){if(!allowedNative())return;AccessibilityNodeInfo root=service.autopilotRoot(nativePackage());if(root==null){stop("Scroll surface unavailable.");return;}boolean ok=false;try{if(root.getWindowId()==s.window){AccessibilityNodeInfo node=service.autopilotNode(root,n.path);if(node!=null)try{expectedScroll=n;scrollWindow=s.window;scrollDeadline=SystemClock.elapsedRealtime()+2200;ok=node.refresh()&&node.isScrollable()&&node.performAction(AccessibilityNodeInfo.ACTION_SCROLL_FORWARD);}finally{node.recycle();}}}finally{root.recycle();}if(!ok){search();return;}later(next,900);}
    private void back(Runnable next){if(!allowedNative())return;AccessibilityNodeInfo root=service.autopilotRoot(nativePackage());if(root==null){stop("Social app is no longer in front. Back cancelled.");return;}root.recycle();expectSurface("SEARCH_OR_FEED");if(!service.performGlobalAction(AccessibilityService.GLOBAL_ACTION_BACK)){stop("Native Back unavailable.");return;}later(next,800);}
    private void expectSurface(String value){expectedSurface=value;expectedWindowUntil=SystemClock.elapsedRealtime()+4000;}
    private String navigationSurface(NativeScene.Node n){String label=NativeScene.navigationLabel(n.label());if(label.contains("copy")&&label.contains("link"))return "RETURN";if(label.equals("more")||label.equals("more options")||label.equals("share")||label.equals("share profile")||label.equals("share page"))return "LINK_MENU";if(label.equals("home"))return "FEED";if(label.contains("search")||Arrays.asList("accounts","people","pages").contains(label))return "SEARCH";if(label.startsWith("@")||n.id.endsWith("/search_result_title")||n.id.endsWith("/result_name"))return "PROFILE";return "OWN";}
    private boolean matchesExpectedSurface(){if(expectedSurface==null||SystemClock.elapsedRealtime()>expectedWindowUntil)return false;NativeScene s=scene();if(s==null)return false;switch(expectedSurface){case "LINK_MENU":return s.unique("copy link","copy profile link","copy page link","copy post link")!=null||s.unique("share","share to")!=null;case "RETURN":return returnAnchor!=null&&(returnKind.equals("profile")?s.profileAnchor().equals(returnAnchor):card(s,returnAnchor)!=null);case "SUBJECT":return subject!=null&&(subject.kind.equals("profile")?sameProfile(subject,s):card(s,subject.object)!=null);case "FEED":return !s.cards().isEmpty();case "SEARCH":return s.searchField()!=null||s.unique("accounts","people","pages")!=null;case "SEARCH_OR_FEED":return s.searchField()!=null||!s.cards().isEmpty();case "PROFILE":return s.profile()&&!s.profileAnchor().isEmpty();case "OWN":return s.ownProfile(actorLabel)||s.currentActorRow(actorLabel)!=null||s.unique("see all profiles","view your profile")!=null;default:return !actorVerified;}}
    void event(AccessibilityEvent event){
        if(!running)return;if(packageOverrides.containsKey(platform)&&(LinkActivity.class.getName().equals(String.valueOf(event.getClassName()))||NanoActivity.class.getName().equals(String.valueOf(event.getClassName()))))return;int type=event.getEventType();
        boolean structural=type==AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED||type==AccessibilityEvent.TYPE_VIEW_SCROLLED||(type==AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED&&(event.getContentChangeTypes()&AccessibilityEvent.CONTENT_CHANGE_TYPE_SUBTREE)!=0);
        if(structural&&subject!=null&&subject.proofUri!=null){NativeScene fresh=scene();boolean completion=false;if(awaitingCompletion&&fresh!=null&&frame(subject,fresh).equals(subject.proofFrame)){if(subject.kind.equals("profile"))completion=fresh.completedFollow(subject.followBinding)!=null;else{NativeScene.Card c=card(fresh,subject.object);completion=c!=null&&CommandPolicy.stateConfirmed("like",c.like.text,c.like.description);}}if(!completion){surfaceGeneration++;stop("Native target changed after the copied-link proof. No retry.");return;}}
        else if(structural)surfaceGeneration++;
        if(type==AccessibilityEvent.TYPE_VIEW_SCROLLED){boolean planned=expectedScroll!=null&&SystemClock.elapsedRealtime()<=scrollDeadline&&event.getWindowId()==scrollWindow&&nativePackage().equals(String.valueOf(event.getPackageName()));AccessibilityNodeInfo source=event.getSource();if(source!=null)try{Rect r=new Rect();source.getBoundsInScreen(r);planned=planned&&source.getClassName().toString().equals(expectedScroll.klass)&&r.equals(expectedScroll.bounds);}finally{source.recycle();}else planned=false;expectedScroll=null;if(!planned){stop("Unexpected native scroll. Candidate identity must be checked again.");}return;}
        if(type==AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED&&actorVerified&&!matchesExpectedSurface()){stop("Unexpected social window transition. Brand identity must be checked again.");return;}if(type!=AccessibilityEvent.TYPE_VIEW_CLICKED)return;
        AccessibilityNodeInfo source=event.getSource();boolean match=false;
        if(expected!=null&&SystemClock.elapsedRealtime()<=expected.expires&&source!=null)try{Rect b=new Rect();source.getBoundsInScreen(b);String id=source.getViewIdResourceName()==null?"":source.getViewIdResourceName();String unique=Build.VERSION.SDK_INT>=33?source.getUniqueId():null;String label=source.getContentDescription()==null||source.getContentDescription().length()==0?String.valueOf(source.getText()):source.getContentDescription().toString();String eventLabel=event.getText().isEmpty()?"":event.getText().get(0).toString();boolean semantic=expected.label.equals(label)||expected.label.equals(eventLabel)||("like".equals(CommandPolicy.action(expected.label))&&CommandPolicy.completed("like",label))||("follow".equals(CommandPolicy.action(expected.label))&&CommandPolicy.completed("follow",label));match=semantic&&expected.klass.equals(String.valueOf(source.getClassName()))&&expected.pkg.equals(String.valueOf(source.getPackageName()))&&expected.window==source.getWindowId()&&expected.bounds.equals(b)&&expected.id.equals(id)&&(expected.unique==null||Objects.equals(expected.unique,unique));}finally{source.recycle();}else if(source!=null)source.recycle();
        else if(expected!=null&&SystemClock.elapsedRealtime()<=expected.expires){String label=event.getContentDescription()==null?"":event.getContentDescription().toString();if(label.isEmpty()&&!event.getText().isEmpty())label=event.getText().get(0).toString();match=expected.pkg.equals(String.valueOf(event.getPackageName()))&&expected.window==event.getWindowId()&&expected.klass.equals(String.valueOf(event.getClassName()))&&!expected.label.isEmpty()&&expected.label.equals(label);}
        expected=null;if(!match)stop("Unexpected native interaction. Session stopped.");
    }
    String report(){return status+"\n\n"+ledger.report()+"\n\n"+String.join("\n",notices);}
    String readableReport(){return status+"\n\n"+ledger.readableReport();}
}
