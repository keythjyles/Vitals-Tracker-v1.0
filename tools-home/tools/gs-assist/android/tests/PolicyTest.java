package com.grillsergeant.assist;
public final class PolicyTest {
    private static int count;
    static void equal(Object expected,Object actual){count++;if(!expected.equals(actual))throw new AssertionError("Expected "+expected+" got "+actual);}
    public static void main(String[] args){
        equal("like",CommandPolicy.parse("Like this."));equal("follow 2",CommandPolicy.parse("follow two"));equal("like 9",CommandPolicy.parse("like nine"));
        equal("unknown",CommandPolicy.parse("don't like this"));equal("unknown",CommandPolicy.parse("I like this"));equal("unknown",CommandPolicy.parse("like everything"));
        equal("unknown",CommandPolicy.parse("like and follow"));equal("unknown",CommandPolicy.parse("like 0"));equal("unknown",CommandPolicy.parse("follow 10"));
        equal("unknown",CommandPolicy.parse("if you like this then follow him"));equal("pause",CommandPolicy.parse("STOP"));
        equal("like",CommandPolicy.action("Like"));equal("",CommandPolicy.action("Unlike"));equal("",CommandPolicy.action("Liked"));equal("",CommandPolicy.action("26 likes"));
        equal("",CommandPolicy.action("Following"));equal("",CommandPolicy.action("Requested"));equal("follow",CommandPolicy.action("Follow back"));
        equal(true,CommandPolicy.completed("follow","Requested"));equal(false,CommandPolicy.completed("like","Like"));
        equal(true,CommandPolicy.warning("Try again later"));equal(true,CommandPolicy.warning("We suspect automated behavior on your account"));
        equal(false,CommandPolicy.warning("A father encourages his son."));equal(true,CommandPolicy.brand("A father's words to his son.").contains("possible connections"));
        equal(true,CommandPolicy.brand("Watch this football game").contains("no clear brand connection"));
        equal(false,CommandPolicy.eligible("like","Liked","Like",false,false,false));
        equal(false,CommandPolicy.eligible("like","Liked button","Like",false,false,false));
        equal(false,CommandPolicy.eligible("like","Like","Unlike",false,false,false));
        equal(false,CommandPolicy.eligible("like","","Like",true,false,false));
        equal(false,CommandPolicy.eligible("like","","Like",false,true,true));
        equal(false,CommandPolicy.eligible("follow","Following","Follow",false,false,false));
        equal(false,CommandPolicy.eligible("follow","Requested","Follow",false,false,false));
        equal(true,CommandPolicy.eligible("like","","Like",false,false,false));
        equal(false,CommandPolicy.stateConfirmed("like","Like","Unlike"));
        equal(true,CommandPolicy.stateConfirmed("like","","Unlike"));
        equal(64,CommandPolicy.hash("example").length());equal(CommandPolicy.hash("example"),CommandPolicy.hash("example"));
        System.out.println("PASS: "+count+" policy assertions. Native/device behavior NOT tested.");
    }
}
