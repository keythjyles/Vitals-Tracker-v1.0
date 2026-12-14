package com.grillsergeant.assist;
import java.time.*;
/** Local workload windows. No jitter, wake/unlock mechanism, worker, or platform allowance. */
public final class SessionSchedule {
    private static final ZoneId CENTRAL=ZoneId.of("America/Chicago");
    public static String slot(Instant now){ZonedDateTime t=now.atZone(CENTRAL);int h=t.getHour();return (h==8||h==12||h==16||h==20)&&t.getMinute()<30?t.toLocalDate()+"/"+h:null;}
    public static boolean within(String slot,Instant now){return slot!=null&&slot.equals(slot(now));}
}
