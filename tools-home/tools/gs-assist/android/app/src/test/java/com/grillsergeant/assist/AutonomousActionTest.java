package com.grillsergeant.assist;
import org.junit.Test;
import static org.junit.Assert.*;
import java.util.*;

public final class AutonomousActionTest {
    static class Store implements AutonomousAction.Store {
        Set<String> attempted=new HashSet<>();int count;boolean fail;Runnable duringReserve;String outcome;
        public boolean exists(AutonomousAction.Plan p){return attempted.contains(p.uri);}
        public int rollingAttempts(AutonomousAction.Plan p){return count;}
        public boolean reserve(AutonomousAction.Plan p){if(fail||attempted.contains(p.uri))return false;attempted.add(p.uri);count++;if(duringReserve!=null)duringReserve.run();return true;}
        public void outcome(AutonomousAction.Plan p,String value){outcome=value;}
    }
    static class Driver implements AutonomousAction.Driver {
        AutonomousAction.Observation o;int clicks;boolean changeAfterReserve;int reads;Runnable delayed;
        Driver(AutonomousAction.Plan p){o=new AutonomousAction.Observation();o.run=p.run;o.actor=p.actor;o.platform=p.platform;o.uri=p.uri;o.object=p.object;o.control=p.control;o.active=true;o.actorVerified=true;}
        public AutonomousAction.Observation observe(AutonomousAction.Plan p){reads++;if(changeAfterReserve&&reads>1)o.object="reused-native-node-for-another-card";return o;}
        public boolean click(AutonomousAction.Plan p){clicks++;o.alreadyDone=true;o.state="UI_LIKED";return true;}
        public void later(Runnable r,long ms){delayed=r;}
    }
    static AutonomousAction.Plan plan(){AutonomousAction.Plan p=new AutonomousAction.Plan();p.run="run1";p.actor="sergeant_grill";p.platform=AutopilotPolicy.IG;p.action="like";p.kind="post";p.uri="https://www.instagram.com/p/TEST123/";p.object="post123";p.control="like-post";p.reason="Father-son encouragement";p.sessionCap=20;p.rollingCap=80;return p;}
    @Test public void automaticDispatchVerifiesAndRecords(){AutonomousAction.Plan p=plan();Store s=new Store();Driver d=new Driver(p);AutonomousAction a=new AutonomousAction(s,d);String[] result={null};a.attempt(p,x->result[0]=x);assertEquals(1,d.clicks);assertEquals(1,s.count);assertNull(result[0]);d.delayed.run();assertEquals("UI_LIKED",result[0]);assertEquals("UI_LIKED",s.outcome);}
    @Test public void wrongActorNeverClicks(){AutonomousAction.Plan p=plan();Store s=new Store();Driver d=new Driver(p);d.o.actor="personal-account";new AutonomousAction(s,d).attempt(p,x->{});assertEquals(0,d.clicks);assertEquals(0,s.count);}
    @Test public void missingOwnAccountProofNeverClicks(){AutonomousAction.Plan p=plan();Driver d=new Driver(p);d.o.actorVerified=false;new AutonomousAction(new Store(),d).attempt(p,x->{});assertEquals(0,d.clicks);}
    @Test public void anotherCardModelBindingNeverClicks(){AutonomousAction.Plan p=plan();Driver d=new Driver(p);d.o.uri="https://www.instagram.com/p/OTHER/";new AutonomousAction(new Store(),d).attempt(p,x->{});assertEquals(0,d.clicks);}
    @Test public void reusedNodeAfterReservationNeverClicks(){AutonomousAction.Plan p=plan();Driver d=new Driver(p);d.changeAfterReserve=true;Store s=new Store();new AutonomousAction(s,d).attempt(p,x->{});assertEquals(0,d.clicks);assertEquals("UNKNOWN_NO_RETRY",s.outcome);}
    @Test public void selectedOrCompletedControlNeverClicks(){AutonomousAction.Plan p=plan();Driver d=new Driver(p);d.o.alreadyDone=true;new AutonomousAction(new Store(),d).attempt(p,x->{});assertEquals(0,d.clicks);}
    @Test public void storageFailureNeverClicks(){AutonomousAction.Plan p=plan();Driver d=new Driver(p);Store s=new Store();s.fail=true;new AutonomousAction(s,d).attempt(p,x->{});assertEquals(0,d.clicks);}
    @Test public void stoppedDuringReservationNeverClicks(){AutonomousAction.Plan p=plan();Driver d=new Driver(p);Store s=new Store();AutonomousAction a=new AutonomousAction(s,d);s.duringReserve=a::stop;a.attempt(p,x->{});assertEquals(0,d.clicks);assertEquals("UNKNOWN_NO_RETRY",s.outcome);}
    @Test public void pendingSurvivesNewDispatcherAndBlocksRetry(){AutonomousAction.Plan p=plan();Driver d=new Driver(p);Store s=new Store();s.reserve(p);new AutonomousAction(s,d).attempt(p,x->{});assertEquals(0,d.clicks);}
    @Test public void unknownAttemptsConsumeCap(){AutonomousAction.Plan p=plan();Driver d=new Driver(p);Store s=new Store();s.count=80;new AutonomousAction(s,d).attempt(p,x->{});assertEquals(0,d.clicks);}
    @Test public void stopBeforeDelayedVerificationCannotConfirm(){AutonomousAction.Plan p=plan();Driver d=new Driver(p);Store s=new Store();AutonomousAction a=new AutonomousAction(s,d);a.attempt(p,x->{});a.stop();d.delayed.run();assertEquals(1,d.clicks);assertEquals("UNKNOWN_NO_RETRY",s.outcome);}
    @Test public void canonicalLinksRejectTrackingAndUnrelatedHosts(){assertEquals("https://www.instagram.com/p/ABC123/",AutopilotPolicy.canonical("https://www.instagram.com/p/ABC123/?igsh=tracking","post"));assertEquals("",AutopilotPolicy.canonical("https://instagram.com.evil.test/p/ABC123/","post"));assertEquals("",AutopilotPolicy.canonical("https://www.facebook.com/share/p/opaque/","post"));}
}
