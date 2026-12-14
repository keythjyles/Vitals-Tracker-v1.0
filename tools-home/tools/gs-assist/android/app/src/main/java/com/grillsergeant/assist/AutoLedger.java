package com.grillsergeant.assist;

import android.content.*;
import android.database.Cursor;
import android.database.sqlite.*;
import org.json.*;
import java.time.*;

/** Durable at-most-one attempted dispatch. PENDING/UNKNOWN attempts count against caps. */
public final class AutoLedger extends SQLiteOpenHelper {
    public AutoLedger(Context c){super(c,"gs-engagement.db",null,1);}
    @Override public void onCreate(SQLiteDatabase db){db.execSQL("CREATE TABLE actions(k TEXT PRIMARY KEY,actor TEXT NOT NULL,platform TEXT NOT NULL,kind TEXT NOT NULL,uri TEXT NOT NULL,state TEXT NOT NULL,at INTEGER NOT NULL,updated INTEGER NOT NULL,reason TEXT,reciprocal INTEGER NOT NULL DEFAULT 0)");db.execSQL("CREATE INDEX actions_time ON actions(at)");db.execSQL("CREATE TABLE runs(id TEXT PRIMARY KEY,started INTEGER NOT NULL,ended INTEGER,state TEXT,detail TEXT)");}
    @Override public void onUpgrade(SQLiteDatabase db,int a,int b){throw new IllegalStateException("Explicit migration required");}
    static String key(String actor,String platform,String action,String uri){return CommandPolicy.hash(actor+"|"+platform+"|"+action+"|"+AutopilotPolicy.entityKey(platform,uri,action.equals("like")?"post":"profile"));}
    public boolean exists(String actor,String platform,String action,String uri){try(Cursor c=getReadableDatabase().rawQuery("SELECT 1 FROM actions WHERE k=?",new String[]{key(actor,platform,action,uri)})){return c.moveToFirst();}}
    public int attempts(String actor,String action,long since){try(Cursor c=getReadableDatabase().rawQuery("SELECT count(*) FROM actions WHERE actor=? AND kind=? AND at>=?",new String[]{actor,action,String.valueOf(since)})){c.moveToFirst();return c.getInt(0);}}
    public synchronized boolean reserve(String actor,String platform,String action,String uri,String reason,int rollingCap){
        SQLiteDatabase db=getWritableDatabase();db.beginTransaction();try{
            if(AutopilotPolicy.entityKey(platform,uri,action.equals("like")?"post":"profile").isEmpty())return false;
            long now=System.currentTimeMillis();int n;try(Cursor c=db.rawQuery("SELECT count(*) FROM actions WHERE actor=? AND kind=? AND at>=?",new String[]{actor,action,String.valueOf(now-86400000L)})){c.moveToFirst();n=c.getInt(0);}
            if(n>=rollingCap)return false;
            ContentValues v=new ContentValues();v.put("k",key(actor,platform,action,uri));v.put("actor",actor);v.put("platform",platform);v.put("kind",action);v.put("uri",uri);v.put("state","PENDING_NO_RETRY");v.put("at",now);v.put("updated",now);v.put("reciprocal",-1);v.put("reason",reason.substring(0,Math.min(220,reason.length())));
            if(db.insertWithOnConflict("actions",null,v,SQLiteDatabase.CONFLICT_IGNORE)==-1)return false;db.setTransactionSuccessful();return true;
        }finally{db.endTransaction();}
    }
    public void outcome(String actor,String platform,String action,String uri,String state){ContentValues v=new ContentValues();v.put("state",state);v.put("updated",System.currentTimeMillis());if(getWritableDatabase().update("actions",v,"k=?",new String[]{key(actor,platform,action,uri)})!=1)throw new IllegalStateException("Missing reserved action");}
    public void reciprocal(String actor,String platform,String uri){ContentValues v=new ContentValues();v.put("reciprocal",1);v.put("updated",System.currentTimeMillis());getWritableDatabase().update("actions",v,"k=?",new String[]{key(actor,platform,"follow",uri)});}
    public void runStart(String id){ContentValues v=new ContentValues();v.put("id",id);v.put("started",System.currentTimeMillis());v.put("state","RUNNING");getWritableDatabase().insertOrThrow("runs",null,v);}
    public void runEnd(String id,String detail){ContentValues v=new ContentValues();v.put("ended",System.currentTimeMillis());v.put("state","STOPPED");v.put("detail",detail);getWritableDatabase().update("runs",v,"id=?",new String[]{id});}
    public JSONObject totals(long since)throws JSONException{JSONObject r=new JSONObject();try(Cursor c=getReadableDatabase().rawQuery("SELECT kind,state,count(*) FROM actions WHERE at>=? GROUP BY kind,state",new String[]{String.valueOf(since)})){while(c.moveToNext())r.put(c.getString(0)+":"+c.getString(1),c.getInt(2));}try(Cursor c=getReadableDatabase().rawQuery("SELECT count(*) FROM actions WHERE kind='follow' AND reciprocal=1 AND at>=?",new String[]{String.valueOf(since)})){c.moveToFirst();r.put("observedReciprocal",c.getInt(0));}return r;}
    public String report(){try{JSONObject r=new JSONObject();long now=System.currentTimeMillis();r.put("todayCentral",totals(ZonedDateTime.now(ZoneId.of("America/Chicago")).toLocalDate().atStartOfDay(ZoneId.of("America/Chicago")).toInstant().toEpochMilli()));for(int days:new int[]{7,14,28})r.put(days+"days",totals(now-days*86400000L));r.put("grandTotal",totals(0));r.put("limits","Attempts are local records; UI confirmations are not server receipts. Organic attribution and subsequent engagement are unknown unless separately measured. Cost per follower is unknown; no paid API key is used.");return r.toString(2);}catch(Exception e){return "Report unavailable: "+e.getClass().getSimpleName();}}
    public String readableReport(){try{long now=System.currentTimeMillis();StringBuilder out=new StringBuilder();long today=ZonedDateTime.now(ZoneId.of("America/Chicago")).toLocalDate().atStartOfDay(ZoneId.of("America/Chicago")).toInstant().toEpochMilli();out.append(readable("Today, Central time",totals(today)));for(int days:new int[]{7,14,28})out.append(readable("Last "+days+" days",totals(now-days*86400000L)));out.append(readable("All time",totals(0)));out.append("These are app records and screen confirmations. A follow request is not an accepted request or a new follower. Mutual status is recorded only when observed. Follower conversion, organic versus outreach growth, later engagement and cost per acquired follower are not yet measured. No paid AI API key is used.");return out.toString();}catch(Exception e){return "Engagement report could not be read.";}}
    private String readable(String title,JSONObject j){int pending=j.optInt("like:PENDING_NO_RETRY")+j.optInt("follow:PENDING_NO_RETRY")+j.optInt("like:UNKNOWN_NO_RETRY")+j.optInt("follow:UNKNOWN_NO_RETRY");return title+"\nLikes: "+j.optInt("like:UI_LIKED")+". Follow requests: "+j.optInt("follow:UI_REQUESTED")+". Immediate follows: "+j.optInt("follow:UI_FOLLOWING")+". Unconfirmed attempts: "+pending+". Mutual status observed: "+j.optInt("observedReciprocal")+".\n\n";}
}
