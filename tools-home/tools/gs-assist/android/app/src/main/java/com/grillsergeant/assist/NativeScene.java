package com.grillsergeant.assist;

import android.graphics.Rect;
import android.os.Build;
import android.view.accessibility.AccessibilityNodeInfo;
import java.util.*;
import java.util.regex.*;

/** Fresh bounded snapshot of visible semantic nodes. UI paths are never durable entity IDs. */
final class NativeScene {
    static final class Node {
        String path,text,description,id,klass,unique;int instance;Rect bounds;boolean click,edit,scroll,selected,checked,enabled;
        String label(){return description.isEmpty()?text:description;}
    }
    final List<Node> nodes=new ArrayList<>();String pkg,text;int window;boolean warning;
    static NativeScene capture(AccessibilityNodeInfo root){
        NativeScene s=new NativeScene();s.pkg=String.valueOf(root.getPackageName());s.window=root.getWindowId();s.walk(root,"",0,new int[]{1500});
        LinkedHashSet<String> values=new LinkedHashSet<>();for(Node n:s.nodes){if(!n.text.isEmpty())values.add(n.text);if(!n.description.isEmpty())values.add(n.description);}s.text=String.join(". ",values);s.warning=CommandPolicy.warning(s.text);return s;
    }
    private void walk(AccessibilityNodeInfo n,String path,int depth,int[] budget){
        if(depth>38||--budget[0]<0||n.isPassword()||!n.isVisibleToUser())return;
        Rect r=new Rect();n.getBoundsInScreen(r);if(r.isEmpty())return;
        Node x=new Node();x.instance=n.hashCode();x.path=path;x.text=n.getText()==null?"":n.getText().toString().trim();x.description=n.getContentDescription()==null?"":n.getContentDescription().toString().trim();x.id=n.getViewIdResourceName()==null?"":n.getViewIdResourceName();x.klass=String.valueOf(n.getClassName());x.unique=Build.VERSION.SDK_INT>=33?n.getUniqueId():null;x.bounds=r;x.click=n.isClickable();x.edit=n.isEditable();x.scroll=n.isScrollable();x.selected=n.isSelected();x.checked=n.isCheckable()&&n.isChecked();x.enabled=n.isEnabled();nodes.add(x);
        for(int i=0;i<n.getChildCount();i++){AccessibilityNodeInfo c=n.getChild(i);if(c!=null)try{walk(c,path+"/"+i,depth+1,budget);}finally{c.recycle();}}
    }
    Node path(String path){for(Node n:nodes)if(n.path.equals(path))return n;return null;}
    static String navigationLabel(String label){return AutopilotPolicy.normal(label).replaceAll(", (tab|button|selected)( .*)?$","");}
    List<Node> exact(String... labels){List<Node> out=new ArrayList<>();for(Node n:nodes)if(n.enabled&&n.click)for(String l:labels)if(navigationLabel(n.label()).equals(navigationLabel(l))){out.add(n);break;}return out;}
    Node unique(String... labels){List<Node> out=exact(labels);return out.size()==1?out.get(0):null;}
    Node scroll(){Node best=null;for(Node n:nodes)if(n.scroll&&n.enabled&&(best==null||(long)n.bounds.width()*n.bounds.height()>(long)best.bounds.width()*best.bounds.height()))best=n;return best;}
    String in(String parent){LinkedHashSet<String> words=new LinkedHashSet<>();for(Node n:nodes)if(n.path.equals(parent)||n.path.startsWith(parent+"/")){if(!n.text.isEmpty())words.add(n.text);if(!n.description.isEmpty())words.add(n.description);}return String.join("; ",words);}
    static String parent(String path){int slash=path.lastIndexOf('/');return slash<0?"":path.substring(0,slash);}
    String profileHandle(){
        for(Node n:nodes)if(n.id.matches(".*(title_view|profile_header_username|username|profile_username)$")){String h=AutopilotPolicy.handle(n.text);if(!h.isEmpty()&&!Arrays.asList("search","profile","instagram","facebook","home","reels").contains(h))return h;}
        for(Node n:nodes)if(n.text.startsWith("@")&&!AutopilotPolicy.handle(n.text).isEmpty())return AutopilotPolicy.handle(n.text);
        return "";
    }
    boolean profile(){String s=AutopilotPolicy.normal(text);return (s.contains("followers")&&(s.contains("following")||s.contains("posts")))||(s.contains("about")&&s.contains("posts")&&(s.contains("follow")||s.contains("professional dashboard")));}
    boolean ownProfile(String expected){
        if(!profile())return false;
        boolean own=unique("edit profile","edit public details")!=null;
        boolean professional=unique("professional dashboard","view tools","manage posts")!=null;
        if(pkg.equals(AutopilotPolicy.IG))return own&&expected.equals(profileHandle());
        boolean title=false;for(Node n:nodes)if(AutopilotPolicy.normal(n.text).equals(AutopilotPolicy.normal(expected))&&(n.id.contains("profile_name")||n.id.contains("profile_header")||n.id.endsWith("/title_view")||n.id.contains("profile_title")))title=true;
        boolean selected=false;for(Node n:nodes)if((n.selected||n.checked)&&(AutopilotPolicy.normal(n.label()).contains("profile")||AutopilotPolicy.normal(n.label()).contains(AutopilotPolicy.normal(expected))))selected=true;
        return title&&own&&professional&&selected;
    }
    Node currentActorRow(String expected){for(Node n:nodes){String id=n.id.toLowerCase(Locale.US),label=AutopilotPolicy.normal(n.label());if(n.click&&n.enabled&&(n.selected||n.checked)&&id.matches(".*(current_actor|current_profile|selected_profile|profile_switcher_current|active_profile).*")&&(label.equals(AutopilotPolicy.normal(expected))||label.equals("currently selected "+AutopilotPolicy.normal(expected))))return n;}return null;}
    boolean differentSelectedActor(String expected){for(Node n:nodes){String id=n.id.toLowerCase(Locale.US),label=AutopilotPolicy.normal(n.label());if(n.click&&n.enabled&&(n.selected||n.checked)&&id.matches(".*(current_actor|current_profile|selected_profile|profile_switcher_current|active_profile).*")&&!label.equals(AutopilotPolicy.normal(expected))&&!label.equals("currently selected "+AutopilotPolicy.normal(expected)))return true;}return false;}
    Node profileTab(){Node result=null;for(Node n:nodes)if(n.enabled&&n.click&&(n.id.matches(".*/(profile_tab|tab_profile|navigation_profile)$")||n.label().toLowerCase(Locale.US).contains("profile, tab"))&&AutopilotPolicy.normal(n.label()).matches("(profile|your profile|.* profile tab.*|.* profile picture,.*)")&&n.bounds.top>400){if(result!=null)return null;result=n;}return result;}
    Node searchTab(){return unique("search","search and explore","search facebook","search instagram");}
    Node searchField(){Node result=null;for(Node n:nodes)if(n.enabled&&n.edit&&(AutopilotPolicy.normal(n.label()+" "+n.text+" "+n.id).contains("search"))){if(result!=null)return null;result=n;}return result;}
    Node followControl(){if(!profile())return null;Node result=null;for(Node n:nodes)if(followActionRole(n)&&CommandPolicy.eligible("follow",n.text,n.description,n.selected,n.enabled,n.checked)){if(result!=null)return null;result=n;}return result;}
    private boolean followActionRole(Node n){String id=n.id.toLowerCase(Locale.US);if(!n.enabled||!n.click||n.bounds.top>=1200||id.matches(".*(count|statistic|recommend|suggest|tab|following_list).*"))return false;if(id.matches(".*/(profile_header_follow_button|profile_follow_button|profile_main_follow_button|profile_follow_action)$"))return true;if(!id.matches(".*/(follow_button|button_follow)$"))return false;for(Node parent:nodes)if(n.path.startsWith(parent.path+"/")&&parent.id.matches(".*/(profile_header_container|profile_header_root|profile_main_actions)$"))return true;return false;}
    Node completedFollow(){if(!profile())return null;Node result=null;for(Node n:nodes)if(followActionRole(n)&&CommandPolicy.stateConfirmed("follow",n.text,n.description)){if(result!=null)return null;result=n;}return result;}
    Node completedFollow(Node original){if(original==null||!profile())return null;Node n=path(original.path);return n!=null&&n.id.equals(original.id)&&n.bounds.equals(original.bounds)&&followActionRole(n)&&CommandPolicy.stateConfirmed("follow",n.text,n.description)?n:null;}
    static String stableText(String value){return AutopilotPolicy.normal(value);}
    String anchor(String parent){LinkedHashSet<String> values=new LinkedHashSet<>();for(Node n:nodes)if(n.path.equals(parent)||n.path.startsWith(parent+"/")){
        String value=n.text.isEmpty()?n.description:n.text;if(value.isEmpty())continue;String id=n.id.toLowerCase(Locale.US),normal=AutopilotPolicy.normal(value);
        if(id.matches(".*/(timestamp|post_time|creation_time|created_time|like_count|view_count|comment_count|share_count|followers_count|following_count)$"))continue;
        boolean control=!CommandPolicy.action(value).isEmpty()||CommandPolicy.completed("like",value)||CommandPolicy.completed("follow",value)||Arrays.asList("message","contact","share","more","more options","subscribe","send message").contains(normal);
        if(n.click&&control)continue;values.add(value);
    }return stableText(String.join("; ",values));}
    String profileAnchor(){LinkedHashSet<String> parts=new LinkedHashSet<>();String h=profileHandle();if(!h.isEmpty())parts.add(h);for(Node n:nodes)if(!n.text.isEmpty()&&n.id.matches(".*/(title_view|profile_header_username|profile_username|profile_name|profile_bio|profile_header_bio|profile_header_name|profile_title)$"))parts.add(n.text);return stableText(String.join("|",parts));}
    boolean relationshipBadge(){for(Node n:nodes)if(AutopilotPolicy.normal(n.text).equals("follows you")&&(n.id.contains("relationship")||n.id.contains("profile_header")))return true;return false;}
    static final class Card {Node like,more,share,author;String parent,text,object;Rect bounds;}
    List<Card> cards(){
        List<Card> out=new ArrayList<>();Set<String> seen=new HashSet<>();
        for(Node n:nodes){if(!n.enabled||!n.click||!(CommandPolicy.action(n.label()).equals("like")||CommandPolicy.completed("like",n.label())))continue;
            String p=parent(n.path);for(int level=0;level<5;level++,p=parent(p)){
                if(p.isEmpty())break;boolean comment=n.id.contains("comment");int likes=0;for(Node x:nodes)if(x.path.equals(p)||x.path.startsWith(p+"/")){if(x.click&&(CommandPolicy.action(x.label()).equals("like")||CommandPolicy.completed("like",x.label())))likes++;if(x.click&&AutopilotPolicy.normal(x.label()).equals("reply"))comment=true;}
                if(comment)break;
                if(likes>1)break;String content=in(p);if(content.length()<35)continue;
                Card c=new Card();c.like=n;c.parent=p;String semantic=anchor(p);c.text=semantic.substring(0,Math.min(2200,semantic.length()));Node container=path(p);c.bounds=container==null?n.bounds:container.bounds;
                for(Node x:nodes)if(x.path.startsWith(p+"/")&&x.enabled&&x.click){String label=navigationLabel(x.label());if(label.equals("more options")||label.equals("options")||label.equals("more"))c.more=x;if(label.equals("share")||label.equals("send post"))c.share=x;if(x.id.matches(".*(profile_name|username|actor_name|author_name)$")||label.startsWith("profile picture of "))c.author=x;}
                if(c.more!=null||c.share!=null){c.object=CommandPolicy.hash(pkg+"|"+anchor(p));out.add(c);break;}
            }
        }
        return out;
    }
    Node profileResult(Set<String> visited){for(Node n:nodes)if(n.enabled&&n.click&&(n.id.matches(".*(username|profile_name|actor_name|search_result_title|result_name)$")||n.label().startsWith("@"))){String key=CommandPolicy.hash(pkg+"|"+n.label());if(!visited.contains(key)){visited.add(key);return n;}}return null;}
}
