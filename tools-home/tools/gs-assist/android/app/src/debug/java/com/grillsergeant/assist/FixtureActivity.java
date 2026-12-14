package com.grillsergeant.assist;

import android.app.Activity;
import android.content.*;
import android.os.Bundle;
import android.view.*;
import android.widget.*;
import com.grillsergeant.assist.R;

/** Separate signed test APK only. Contains no real account or Meta connection. */
public final class FixtureActivity extends Activity {
    public static volatile FixtureActivity active;
    public static volatile int likeClicks,followClicks;
    public static volatile int identityVariant;
    public static volatile boolean wrongAccount,noFollowChange;
    private String platform,screen="own",beforeMenu="own";
    private boolean liked,followed;private LinearLayout box;
    static final String EVIDENCE="Tell your son you love him before it is too late.";
    @Override public void onCreate(Bundle b){super.onCreate(b);active=this;platform=getIntent().getStringExtra("GS_ACCEPTANCE_PLATFORM");if(getIntent().getData()!=null){String uri=getIntent().getData().toString();screen=uri.contains("/p/")||uri.contains("/posts/")?"feed":"candidate";}render();}
    @Override public void onNewIntent(Intent i){super.onNewIntent(i);setIntent(i);platform=i.getStringExtra("GS_ACCEPTANCE_PLATFORM");screen="own";liked=false;followed=false;render();}
    private boolean ig(){return AutopilotPolicy.IG.equals(platform);}
    private void text(LinearLayout parent,String label,int id){TextView t=new TextView(this);t.setText(label);t.setTextSize(18);if(id!=0)t.setId(id);parent.addView(t);}
    private Button button(LinearLayout parent,String label,int id,Runnable click){Button b=new Button(this);b.setText(label);b.setAllCaps(false);b.setTextSize(16);if(id!=0)b.setId(id);b.setOnClickListener(v->click.run());parent.addView(b,new LinearLayout.LayoutParams(-1,56));return b;}
    private void go(String s){screen=s;render();}
    private String profileUri(){return screen.equals("own")?(ig()?"https://www.instagram.com/sergeant_grill/":"https://www.facebook.com/profile.php?id=61595288664671"):(ig()?"https://www.instagram.com/fatherhood_fixture"+(identityVariant==0?"":identityVariant)+"/":"https://www.facebook.com/profile.php?id=123456789012345"+(identityVariant==0?"":identityVariant));}
    private void menu(){beforeMenu=screen;new android.app.AlertDialog.Builder(this).setTitle("Public target link").setPositiveButton("Copy link",(d,w)->{String uri=beforeMenu.equals("feed")?(ig()?"https://www.instagram.com/p/TEST123V"+identityVariant+"/":"https://www.facebook.com/gs.fixture/posts/1234"+identityVariant+"/"):profileUriFor(beforeMenu);((ClipboardManager)getSystemService(CLIPBOARD_SERVICE)).setPrimaryClip(ClipData.newPlainText("Public Meta fixture link",uri));}).setNegativeButton("Cancel",null).show();}
    private void render(){
        box=new LinearLayout(this);box.setOrientation(1);box.setPadding(8,8,8,8);setContentView(box);
        if(screen.equals("menu")){button(box,"Copy link",0,()->{String uri=beforeMenu.equals("feed")?(ig()?"https://www.instagram.com/p/TEST123V"+identityVariant+"/":"https://www.facebook.com/gs.fixture/posts/1234"+identityVariant+"/"):profileUriFor(beforeMenu);((ClipboardManager)getSystemService(CLIPBOARD_SERVICE)).setPrimaryClip(ClipData.newPlainText("Public Meta fixture link",uri));go(beforeMenu);});return;}
        LinearLayout nav=new LinearLayout(this);box.addView(nav);Button home=new Button(this);home.setText("Home");home.setOnClickListener(v->go("feed"));nav.addView(home);Button search=new Button(this);search.setText("Search");search.setOnClickListener(v->go("search"));nav.addView(search);
        if(screen.equals("own")||screen.equals("candidate")){
            boolean own=screen.equals("own");String handle=own?(wrongAccount?"wrong_account":"sergeant_grill"):"fatherhood_fixture"+(identityVariant==0?"":identityVariant);
            text(box,ig()?"@"+handle:own?(wrongAccount?"Wrong Account":"Grill Sergeant"):"Fatherhood Fixture",ig()?R.id.profile_header_username:R.id.profile_name);
            if(own&&!ig()){Button actor=button(box,wrongAccount?"Wrong Account":"Grill Sergeant",R.id.selected_profile,()->{});actor.setSelected(true);}
            text(box,"12 posts · 100 followers · 42 following",0);
            text(box,"Fatherhood lessons and encouragement. "+EVIDENCE,R.id.profile_bio);
            // Ordinary Following statistic MUST NOT establish completed Follow action.
            text(box,"Following",R.id.following_count);
            if(own){button(box,"Edit profile",0,()->{});button(box,"Professional dashboard",0,()->{});}else{button(box,followed?"Requested":"Follow",R.id.profile_follow_button,()->{followClicks++;if(!noFollowChange){followed=true;((Button)findViewById(R.id.profile_follow_button)).setText("Requested");}});}
            button(box,"More options",0,this::menu);
        }else if(screen.equals("feed")){
            ScrollView scroll=new ScrollView(this);box.addView(scroll,new LinearLayout.LayoutParams(-1,0,1));LinearLayout card=new LinearLayout(this);card.setOrientation(1);scroll.addView(card);
            text(card,"Fatherhood Fixture",0);text(card,EVIDENCE,R.id.post_body);
            button(card,liked?"Unlike":"Like",R.id.post_like_button,()->{likeClicks++;liked=true;((Button)findViewById(R.id.post_like_button)).setText("Unlike");});button(card,"More options",0,this::menu);button(card,"Share",0,this::menu);
            text(card,"End of fixture feed",0);
        }else if(screen.equals("search")){
            EditText query=new EditText(this);query.setId(R.id.search_input);query.setHint("Search");box.addView(query);
            button(box,"@fatherhood_fixture",R.id.search_result_title,()->go("candidate"));
        }
        if(!screen.equals("feed")){Space space=new Space(this);box.addView(space,new LinearLayout.LayoutParams(-1,0,1));}
        Button own=button(box,"Profile",R.id.profile_tab,()->go("own"));own.setSelected(screen.equals("own"));
    }
    private String profileUriFor(String target){String previous=screen;screen=target;String uri=profileUri();screen=previous;return uri;}
    @Override public void onBackPressed(){go(screen.equals("candidate")?"search":"feed");}
}
