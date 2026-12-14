package com.grillsergeant.assist;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Locale;

/** Exact grammar. Screen text never enters this parser as a command. */
public final class CommandPolicy {
    public static String normalize(String s) { return s == null ? "" : s.toLowerCase(Locale.US).trim().replaceAll("[.!?]+$", "").replaceAll("\\s+", " "); }
    public static String parse(String s) {
        String v = normalize(s);
        if(v.equals("start session")||v.equals("start scanning")||v.equals("scan this page"))return "scan";
        if(v.equals("stop session")||v.equals("stop scanning"))return "scan-stop";
        if(v.equals("results")||v.equals("session summary"))return "results";
        String[] numberWords={"one","two","three","four","five","six","seven","eight","nine"};
        for(int i=0;i<numberWords.length;i++)if(v.equals("like "+numberWords[i])||v.equals("follow "+numberWords[i]))v=v.split(" ")[0]+" "+(i+1);
        if (v.equals("read") || v.equals("read screen") || v.equals("describe this")) return "read";
        if (v.equals("next") || v.equals("next post") || v.equals("scroll down") || v.equals("next reel")) return "next";
        if (v.equals("previous") || v.equals("scroll up") || v.equals("previous post")) return "previous";
        if (v.equals("back") || v.equals("go back")) return "back";
        if (v.equals("open instagram")) return "instagram";
        if (v.equals("open facebook")) return "facebook";
        if (v.equals("like") || v.equals("like this") || v.equals("like this post")) return "like";
        if (v.equals("follow") || v.equals("follow this account")) return "follow";
        if (v.matches("(like|follow) [1-9]")) return v;
        if (v.equals("brand check") || v.equals("does this fit our brand")) return "brand";
        if (v.equals("draft reply")) return "draft";
        if (v.equals("stop") || v.equals("pause") || v.equals("stop actions")) return "pause";
        if (v.equals("resume") || v.equals("resume actions")) return "resume";
        if (v.equals("quiet") || v.equals("stop speaking")) return "quiet";
        if (v.equals("hide overlay")) return "hide";
        if (v.equals("help") || v.equals("commands")) return "help";
        return "unknown";
    }
    public static String action(String label) {
        String v = normalize(label);
        if (v.equals("like") || v.equals("like button")) return "like";
        if (v.equals("follow") || v.equals("follow back") || v.equals("follow button")) return "follow";
        return "";
    }
    public static boolean completed(String action, String label) {
        String v=normalize(label);
        return action.equals("like") ? v.equals("unlike") || v.equals("liked") || v.equals("liked button") || v.equals("unlike button")
            : v.equals("following") || v.equals("requested") || v.equals("requested button") || v.equals("following button");
    }
    public static boolean eligible(String action, String text, String description, boolean selected, boolean checkable, boolean checked) {
        if(selected || (checkable && checked) || completed(action,text) || completed(action,description))return false;
        return action.equals(action(text)) || action.equals(action(description));
    }
    public static boolean stateConfirmed(String action,String text,String description) {
        return !action.equals(action(text)) && !action.equals(action(description)) && (completed(action,text)||completed(action,description));
    }
    public static boolean warning(String text) {
        String v=normalize(text);
        return v.contains("try again later") || v.contains("we restrict certain activity") || v.contains("account suspended")
            || v.contains("confirm it's you") || v.contains("confirm it’s you") || v.contains("automated behavior")
            || v.contains("account has been restricted") || v.contains("your account is restricted") || v.contains("temporarily blocked") || v.contains("action blocked") || v.contains("security check required") || v.contains("complete a security check") || v.contains("checkpoint required") || v.contains("suspicious login") || v.contains("confirm your identity") || v.contains("account locked");
    }
    public static String hash(String value) {
        try { byte[] b=MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8)); StringBuilder out=new StringBuilder(); for(byte x:b) out.append(String.format(Locale.US,"%02x", x & 255)); return out.toString(); }
        catch(Exception e) { throw new IllegalStateException(e); }
    }
    public static String brand(String text) {
        String v=normalize(text); StringBuilder hits=new StringBuilder();
        String[] cues={"father", "son", "dad", "veteran", "courage", "respect", "encouragement", "life lessons", "affirmation", "family", "faith"};
        for (String cue:cues) if (v.matches("(?s).*\\b"+cue+"s?\\b.*")) { if(hits.length()>0) hits.append(", "); hits.append(cue); }
        return hits.length()==0 ? "The accessible text gives me no clear brand connection. I cannot judge the video, images or speaker's meaning from this text alone."
            : "The accessible text mentions "+hits+". Those are possible connections to Grill Sergeant: say what matters before it is too late. This is a text cue check, not an AI review of the video or an endorsement.";
    }
    public static final String HELP="Say start scanning for a quiet session, stop scanning to stop it, or results for a short summary. Optional manual commands are read screen, next, previous, like this, follow this account, brand check, draft reply, pause, resume, quiet, or hide overlay. Multiple manual targets need a number. Open Setup for optional voice input.";
}
