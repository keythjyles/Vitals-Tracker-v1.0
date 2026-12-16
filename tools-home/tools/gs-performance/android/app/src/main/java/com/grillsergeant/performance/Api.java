package com.grillsergeant.performance;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONObject;

final class Api {
    static final String BASE = "https://gs-previewlock-api.onrender.com";
    static final String DASHBOARD = BASE + "/tools/gs-performance/";
    static JSONObject get(String query, String token) throws Exception { return request("GET", "/api/gs-performance/widget" + query, null, token); }
    static JSONObject refresh(String token) throws Exception { return request("POST", "/api/gs-performance/widget/refresh", new JSONObject(), token); }
    static JSONObject exchange(String code, String verifier) throws Exception {
        JSONObject body = new JSONObject(); body.put("code", code); body.put("verifier", verifier);
        return request("POST", "/api/gs-performance/widget/exchange", body, null);
    }
    private static JSONObject request(String method, String path, JSONObject body, String token) throws Exception {
        HttpsURLConnection connection = (HttpsURLConnection) new URL(BASE + path).openConnection();
        connection.setConnectTimeout(15000); connection.setReadTimeout(path.endsWith("/refresh")?90000:20000);
        connection.setInstanceFollowRedirects(false); connection.setRequestMethod(method);
        connection.setRequestProperty("Accept", "application/json");
        connection.setRequestProperty("User-Agent", "GS-Performance/3.2 (Android; manual cockpit)");
        if (token != null) connection.setRequestProperty("Authorization", "Bearer " + token);
        try {
            if (body != null) {
                connection.setDoOutput(true); connection.setRequestProperty("Content-Type", "application/json");
                byte[] bytes = body.toString().getBytes(StandardCharsets.UTF_8);
                connection.setFixedLengthStreamingMode(bytes.length);
                try (OutputStream stream = connection.getOutputStream()) { stream.write(bytes); }
            }
            int status = connection.getResponseCode();
            if(status==403&&path.endsWith("/refresh"))throw new IllegalStateException("Connect app again to enable direct API Refresh. Saved readings retained.");
            if (status == 401 || status == 403) throw new SecurityException("Pairing expired. Open GS Floating Monitor and pair again.");
            if (status != 200 && status != 201) throw new IllegalStateException("Dashboard unavailable (" + status + "). Last observation retained.");
            try (InputStream stream = connection.getInputStream(); ByteArrayOutputStream bytes = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[8192]; int count;
                while ((count = stream.read(buffer)) != -1) {
                    if (bytes.size() + count > 1024 * 1024) throw new IllegalStateException("Response too large");
                    bytes.write(buffer, 0, count);
                }
                return new JSONObject(new String(bytes.toByteArray(), StandardCharsets.UTF_8));
            }
        } finally { connection.disconnect(); }
    }
}
