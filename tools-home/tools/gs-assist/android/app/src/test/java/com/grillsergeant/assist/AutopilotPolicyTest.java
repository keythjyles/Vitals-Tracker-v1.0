package com.grillsergeant.assist;
import org.junit.Test;
import org.json.*;
import static org.junit.Assert.*;
import java.time.*;

public final class AutopilotPolicyTest {
    private String decision()throws Exception{return new JSONObject().put("relevant",true).put("like",true).put("follow",true).put("contextComplete",true).put("score",95).put("reason","Encouragement").put("evidence","Tell your son you love him").toString();}
    @Test public void typedGroundedDecisionCanRecommend()throws Exception{assertTrue(AutopilotPolicy.approves(AutopilotPolicy.decision(decision(),"Tell your son you love him today."),"like"));}
    @Test public void inventedEvidenceCannotAuthorize()throws Exception{assertFalse(AutopilotPolicy.approves(AutopilotPolicy.decision(decision(),"Unrelated shopping advertisement."),"like"));}
    @Test public void stringBooleanRejected()throws Exception{try{AutopilotPolicy.decision(new JSONObject(decision()).put("like","true").toString(),"Tell your son you love him");fail();}catch(JSONException expected){}}
    @Test public void incompleteContextCannotAuthorize()throws Exception{assertFalse(AutopilotPolicy.approves(AutopilotPolicy.decision(new JSONObject(decision()).put("contextComplete",false).toString(),"Tell your son you love him"),"follow"));}
    @Test public void scoreIsNotProbabilityAndBelowThresholdSkips()throws Exception{assertFalse(AutopilotPolicy.approves(AutopilotPolicy.decision(new JSONObject(decision()).put("score",89).toString(),"Tell your son you love him"),"like"));}
    @Test public void igPublicationRouteAliasesShareOneKey(){assertEquals(AutopilotPolicy.entityKey(AutopilotPolicy.IG,"https://www.instagram.com/p/ABC123/","post"),AutopilotPolicy.entityKey(AutopilotPolicy.IG,"https://www.instagram.com/reel/ABC123/?igsh=x","post"));}
    @Test public void fbPostAliasesShareOneKey(){assertEquals(AutopilotPolicy.entityKey(AutopilotPolicy.FB,"https://www.facebook.com/creator/posts/1234/","post"),AutopilotPolicy.entityKey(AutopilotPolicy.FB,"https://www.facebook.com/permalink.php?story_fbid=1234&id=456","post"));}
    @Test public void fbVideoAliasesShareOneKey(){assertEquals(AutopilotPolicy.entityKey(AutopilotPolicy.FB,"https://www.facebook.com/reel/1234/","post"),AutopilotPolicy.entityKey(AutopilotPolicy.FB,"https://www.facebook.com/watch/?v=1234","post"));}
    @Test public void wrongPlatformHasNoDispatchIdentity(){assertEquals("",AutopilotPolicy.entityKey(AutopilotPolicy.FB,"https://www.instagram.com/p/ABC123/","post"));}
    @Test public void vanityFbProfileNeedsStableNumericIdentity(){assertEquals("",AutopilotPolicy.entityKey(AutopilotPolicy.FB,"https://www.facebook.com/some.creator/","profile"));assertEquals("fb:profile:1234",AutopilotPolicy.entityKey(AutopilotPolicy.FB,"https://www.facebook.com/people/Creator/1234/","profile"));}
    @Test public void reservedPageAndEncodedQueryCannotBeProfilesOrPosts(){assertEquals("",AutopilotPolicy.canonical("https://www.facebook.com/profile.php?not_an_id=1","profile"));assertEquals("",AutopilotPolicy.canonical("https://www.facebook.com/permalink.php?story_fbid=123%26other%3Dvalue&id=123","post"));assertEquals("",AutopilotPolicy.canonical("https://www.instagram.com:444/p/ABC/","post"));}
    @Test public void centralWindowsAcrossStandardAndDaylightTime(){assertEquals("2026-12-14/8",SessionSchedule.slot(Instant.parse("2026-12-14T14:00:00Z")));assertEquals("2026-07-14/8",SessionSchedule.slot(Instant.parse("2026-07-14T13:00:00Z")));}
    @Test public void windowBoundaryAndDayRolloverInvalidateLateCallbacks(){assertFalse(SessionSchedule.within("2026-12-14/8",Instant.parse("2026-12-14T14:30:00Z")));assertFalse(SessionSchedule.within("2026-12-14/20",Instant.parse("2026-12-15T14:00:00Z")));assertNull(SessionSchedule.slot(Instant.parse("2026-12-14T15:00:00Z")));}
    @Test public void proseThatChangesMeaningIsNotNormalizedAway(){assertNotEquals(NativeScene.stableText("Your son, show respect"),NativeScene.stableText("Unlike your son, show respect"));assertTrue(CommandPolicy.warning("Action blocked"));assertTrue(CommandPolicy.warning("Temporarily blocked. Complete a security check."));}
}
