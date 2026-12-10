package com.grillsergeant.performance;

import org.json.JSONObject;
import java.text.NumberFormat;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Locale;

final class MonitorData {
    private static final NumberFormat INTEGERS = NumberFormat.getIntegerInstance(Locale.US);
    static String number(JSONObject data, String name, int decimals) {
        Object value = data.opt(name);
        if (!(value instanceof Number)) return "—";
        double n = ((Number) value).doubleValue();
        if (!Double.isFinite(n)) return "—";
        if (decimals == 0) return INTEGERS.format(n);
        return String.format(Locale.US, "%,." + decimals + "f", n).trim();
    }
    static boolean knownWholeSigned(JSONObject data, String name) {
        Object value = data.opt(name);
        if (!(value instanceof Number)) return false;
        double n = ((Number)value).doubleValue();
        return Double.isFinite(n) && Math.abs(n) <= 9007199254740991d && Math.floor(n) == n;
    }
    static boolean knownWholeNonnegative(JSONObject data, String name) {
        return knownWholeSigned(data, name) && ((Number)data.opt(name)).doubleValue() >= 0;
    }
    static String moneyCents(JSONObject data, String name) {
        if (!knownWholeNonnegative(data, name)) return "—";
        return NumberFormat.getCurrencyInstance(Locale.US).format(((Number)data.opt(name)).doubleValue() / 100d);
    }
    static String moneyDeltaCents(JSONObject data, String name) {
        if (!knownWholeSigned(data, name)) return "—";
        return NumberFormat.getCurrencyInstance(Locale.US).format(((Number)data.opt(name)).doubleValue() / 100d);
    }
    static String signed(JSONObject data, String name) {
        Object value = data.opt(name);
        return value instanceof Number && ((Number)value).doubleValue() >= 0 ? "+" + number(data, name, 0) : number(data, name, 0);
    }
    static boolean stale(JSONObject data, long now) {
        if (data.optBoolean("stale", true)) return true;
        try { return now - Instant.parse(data.getString("observedAtUtc")).toEpochMilli() > Math.max(120000L, data.optLong("staleAfterSeconds", 900) * 1000); }
        catch (Exception missing) { return true; }
    }
    static String updated(JSONObject data) {
        try {
            return DateTimeFormatter.ofPattern("MMM d, h:mm a 'CT'", Locale.US).withZone(ZoneId.of("America/Chicago"))
                .format(Instant.parse(data.getString("observedAtUtc")));
        } catch (Exception missing) { return "No observations"; }
    }
    static String hottest(JSONObject data) {
        JSONObject video = data.optJSONObject("hottestVideo");
        return video == null ? "Unavailable" : video.optString("title", "Unavailable");
    }
}
