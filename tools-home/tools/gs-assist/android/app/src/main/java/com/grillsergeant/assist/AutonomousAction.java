package com.grillsergeant.assist;

import java.util.Objects;

/** Serial, durable account-action dispatcher. It does not accept screen commands from a model. */
public final class AutonomousAction {
    public interface Store {
        boolean exists(Plan p);int rollingAttempts(Plan p);
        boolean reserve(Plan p);void outcome(Plan p,String state);
    }
    public interface Driver {
        Observation observe(Plan p);
        boolean click(Plan p);
        void later(Runnable work,long millis);
    }
    public interface Result {void done(String state);}
    public static final class Plan {
        public String run,actor,platform,action,uri,kind,object,control,reason;
        public int sessionAttempts,sessionCap,rollingCap;
    }
    public static final class Observation {
        public boolean active,warning,actorVerified,alreadyDone;
        public String run,actor,platform,uri,object,control,state;
    }
    private final Store store;private final Driver driver;private boolean active=true,busy;
    public AutonomousAction(Store store,Driver driver){this.store=store;this.driver=driver;}
    public void stop(){active=false;}
    public boolean busy(){return busy;}
    private boolean matches(Plan p,Observation o){
        return o!=null&&o.active&&o.actorVerified&&!o.warning&&Objects.equals(p.run,o.run)&&Objects.equals(p.actor,o.actor)
            &&Objects.equals(p.platform,o.platform)&&Objects.equals(p.uri,o.uri)&&Objects.equals(p.object,o.object)&&Objects.equals(p.control,o.control);
    }
    public void attempt(Plan p,Result result){
        if(!active||busy){result.done("STOPPED");return;}busy=true;
        try{
            Observation first=driver.observe(p);
            if(!matches(p,first)){finish(result,"BINDING_REJECTED");return;}
            if(first.alreadyDone){finish(result,"ALREADY_DONE");return;}
            if(AutopilotPolicy.entityKey(p.platform,p.uri,p.kind).isEmpty()||!AutopilotPolicy.canDispatch(first.actorVerified,active,first.warning,true,false,p.uri,p.kind,p.sessionAttempts,p.sessionCap,store.rollingAttempts(p),p.rollingCap)){finish(result,"CAP_OR_IDENTITY_REJECTED");return;}
            if(store.exists(p)){finish(result,"DUPLICATE_OR_UNCERTAIN");return;}
            if(!store.reserve(p)){finish(result,"RESERVATION_REJECTED");return;}
            // Reservation can race Stop or a changed native surface. Never dispatch after either.
            Observation fresh=driver.observe(p);
            if(!active||!matches(p,fresh)||fresh.alreadyDone){store.outcome(p,"UNKNOWN_NO_RETRY");finish(result,"UNKNOWN_NO_RETRY");return;}
            if(!driver.click(p)){store.outcome(p,"UNKNOWN_NO_RETRY");finish(result,"UNKNOWN_NO_RETRY");return;}
            driver.later(()->verify(p,result),1200);
        }catch(RuntimeException failure){active=false;try{store.outcome(p,"UNKNOWN_NO_RETRY");}catch(RuntimeException ignored){}finish(result,"STORAGE_OR_DRIVER_FAILURE");}
    }
    private void verify(Plan p,Result result){
        try{Observation o=driver.observe(p);boolean confirmed=active&&matches(p,o)&&o.alreadyDone;
            String state=confirmed?(o.state==null?"UI_CONFIRMED":o.state):"UNKNOWN_NO_RETRY";store.outcome(p,state);finish(result,state);
        }catch(RuntimeException failure){active=false;finish(result,"STORAGE_OR_DRIVER_FAILURE");}
    }
    private void finish(Result result,String state){busy=false;result.done(state);}
}
