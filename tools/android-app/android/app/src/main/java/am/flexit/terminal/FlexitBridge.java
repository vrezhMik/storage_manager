package am.flexit.terminal;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;
import android.util.Base64;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import org.json.JSONObject;

/**
 * Device requests for the terminal page:
 *   FlexitAndroid.print() opens the system print dialog;
 *   FlexitAndroid.request(id, '{"url","method","headers","body","timeoutMs"}')
 * answers by calling window.__flexitAndroidDone(id, '{"status","headers","body"}'
 * or '{"error"}'). Only the terminal (https://terminal.flexit.am) may use it.
 *   FlexitAndroid.hdm(id, '{"action","ip","port","password","cashier","pin",...}')
 * talks to a physical cash register (ՀԴՄ) in the same network (see HdmClient)
 * and answers the same way with '{"code","body"}' or '{"error"}'.
 */
public class FlexitBridge {

    private static final String TRUSTED_HOST = "terminal.flexit.am";

    private final WebView webView;

    FlexitBridge(WebView webView) {
        this.webView = webView;
    }

    @JavascriptInterface
    public void request(final String id, final String specJson) {
        // The page URL can only be read on the UI thread.
        webView.post(() -> {
            Uri page = Uri.parse(String.valueOf(webView.getUrl()));
            if (!"https".equals(page.getScheme()) || !TRUSTED_HOST.equals(page.getHost())) {
                reply(id, error("This page may not make device requests"));
                return;
            }
            new Thread(() -> reply(id, perform(specJson))).start();
        });
    }

    @JavascriptInterface
    public void hdm(final String id, final String specJson) {
        webView.post(() -> {
            Uri page = Uri.parse(String.valueOf(webView.getUrl()));
            if (!"https".equals(page.getScheme()) || !TRUSTED_HOST.equals(page.getHost())) {
                reply(id, error("This page may not use the cash register"));
                return;
            }
            new Thread(() -> reply(id, hdmPerform(specJson))).start();
        });
    }

    /**
     * actions:
     *   "check"  - operators and departments (password only; proves the IP and password);
     *   "print"  - login, the receipt ("body", without seq), logout;
     *   "copy"   - login, copy of the last receipt, logout;
     *   "report" - login, X (reportType 1) or Z (2) report, logout;
     *   "call"   - login, operation "operation" (3..16) with "body" (without seq), logout.
     */
    private String hdmPerform(String specJson) {
        try {
            JSONObject spec = new JSONObject(specJson);
            String ip = spec.getString("ip");
            int port = spec.getInt("port");
            String password = spec.getString("password");
            String action = spec.optString("action", "check");
            HdmClient client = new HdmClient(ip, port, 60000);
            byte[] passwordKey = HdmClient.passwordKey(password);

            if ("check".equals(action)) {
                return answer(client.call(HdmClient.OP_OPERATORS_AND_DEPS, passwordKey, new JSONObject().put("password", password).toString()));
            }

            JSONObject login = new JSONObject()
                .put("password", password)
                .put("cashier", spec.getInt("cashier"))
                .put("pin", spec.getString("pin"));
            HdmClient.Answer logged = client.call(HdmClient.OP_LOGIN, passwordKey, login.toString());
            if (logged.code != HdmClient.CODE_OK) {
                return answer(logged);
            }
            byte[] sessionKey = Base64.decode(new JSONObject(logged.json).getString("key"), Base64.DEFAULT);

            int operation;
            JSONObject body;
            if ("print".equals(action)) {
                operation = HdmClient.OP_PRINT_RECEIPT;
                body = spec.getJSONObject("body");
            } else if ("copy".equals(action)) {
                operation = HdmClient.OP_PRINT_LAST_COPY;
                body = new JSONObject();
            } else if ("report".equals(action)) {
                operation = HdmClient.OP_FISCAL_REPORT;
                body = new JSONObject().put("reportType", spec.optInt("reportType", 1));
            } else if ("call".equals(action)) {
                // Any session operation the page names (return, receipt lookup,
                // cash in/out, ...), so new features need no app update.
                operation = spec.getInt("operation");
                if (operation < 3 || operation > 16) {
                    return error("Operation not allowed: " + operation);
                }
                body = spec.has("body") ? spec.getJSONObject("body") : new JSONObject();
            } else {
                return error("Unknown action " + action);
            }

            HdmClient.Answer result = withSeq(client, ip, operation, sessionKey, body);
            try {
                withSeq(client, ip, HdmClient.OP_LOGOUT, sessionKey, new JSONObject());
            } catch (Exception ignored) {
                // The operation is done; a failed logout does not change that.
            }
            return answer(result);
        } catch (Exception e) {
            return error(e.getClass().getSimpleName() + ": " + e.getMessage());
        }
    }

    /**
     * Each request after login carries "seq", larger than the register's last
     * one (else code 104). It is kept per register; after a 104 (e.g. another
     * program used the register) it jumps ahead, at last to the Unix time.
     */
    private HdmClient.Answer withSeq(HdmClient client, String ip, int operation, byte[] key, JSONObject body) throws Exception {
        SharedPreferences prefs = webView.getContext().getSharedPreferences("flexit_hdm", Context.MODE_PRIVATE);
        String name = "seq_" + ip;
        long seq = prefs.getLong(name, 0);
        HdmClient.Answer a = null;
        for (int attempt = 0; attempt < 4; attempt++) {
            seq = attempt == 0 ? seq + 1 : attempt == 1 ? seq + 1000 : attempt == 2 ? seq + 100000 : Math.max(seq + 1, System.currentTimeMillis() / 1000);
            prefs.edit().putLong(name, seq).apply();
            a = client.call(operation, key, new JSONObject(body.toString()).put("seq", seq).toString());
            if (a.code != 104) {
                break;
            }
        }
        return a;
    }

    private static String answer(HdmClient.Answer a) {
        try {
            return new JSONObject().put("code", a.code).put("body", a.json).toString();
        } catch (Exception e) {
            return error("Bad answer");
        }
    }

    /**
     * FlexitAndroid.print(): the WebView ignores window.print(), so the page
     * asks for the system print dialog (printers, "Save as PDF"). The page's
     * print CSS decides what is printed (e.g. only the ՀԴՄ receipt).
     */
    @JavascriptInterface
    public void print() {
        webView.post(() -> {
            Uri page = Uri.parse(String.valueOf(webView.getUrl()));
            if (!"https".equals(page.getScheme()) || !TRUSTED_HOST.equals(page.getHost())) {
                return;
            }
            PrintManager printManager = (PrintManager) webView.getContext().getSystemService(Context.PRINT_SERVICE);
            if (printManager == null) {
                return;
            }
            String name = "Flexit";
            printManager.print(name, webView.createPrintDocumentAdapter(name), new PrintAttributes.Builder().build());
        });
    }

    private String perform(String specJson) {
        HttpURLConnection conn = null;
        try {
            JSONObject spec = new JSONObject(specJson);
            URL url = new URL(spec.getString("url"));
            String protocol = url.getProtocol();
            if (!"https".equals(protocol) && !"http".equals(protocol)) {
                return error("Not allowed: " + protocol);
            }

            int timeout = Math.min(spec.optInt("timeoutMs", 30000), 120000);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod(spec.optString("method", "GET"));
            conn.setConnectTimeout(timeout);
            conn.setReadTimeout(timeout);
            conn.setUseCaches(false);

            JSONObject headers = spec.optJSONObject("headers");
            if (headers != null) {
                Iterator<String> keys = headers.keys();
                while (keys.hasNext()) {
                    String key = keys.next();
                    conn.setRequestProperty(key, headers.getString(key));
                }
            }

            if (spec.has("body") && !spec.isNull("body")) {
                byte[] body = spec.getString("body").getBytes(StandardCharsets.UTF_8);
                conn.setDoOutput(true);
                try (OutputStream out = conn.getOutputStream()) {
                    out.write(body);
                }
            }

            int status = conn.getResponseCode();
            InputStream in = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
            String text = "";
            if (in != null) {
                try (InputStream stream = in; ByteArrayOutputStream buf = new ByteArrayOutputStream()) {
                    byte[] chunk = new byte[8192];
                    int n;
                    while ((n = stream.read(chunk)) != -1) {
                        buf.write(chunk, 0, n);
                    }
                    text = buf.toString("UTF-8");
                }
            }

            JSONObject outHeaders = new JSONObject();
            for (Map.Entry<String, List<String>> h : conn.getHeaderFields().entrySet()) {
                if (h.getKey() != null && !h.getValue().isEmpty()) {
                    outHeaders.put(h.getKey().toLowerCase(), h.getValue().get(0));
                }
            }

            JSONObject result = new JSONObject();
            result.put("status", status);
            result.put("headers", outHeaders);
            result.put("body", text);
            return result.toString();
        } catch (Exception e) {
            return error(e.getClass().getSimpleName() + ": " + e.getMessage());
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
    }

    private static String error(String message) {
        try {
            return new JSONObject().put("error", message).toString();
        } catch (Exception e) {
            return "{\"error\":\"failed\"}";
        }
    }

    private void reply(String id, String resultJson) {
        String js = "window.__flexitAndroidDone && window.__flexitAndroidDone("
            + JSONObject.quote(id) + "," + JSONObject.quote(resultJson) + ")";
        webView.post(() -> webView.evaluateJavascript(js, null));
    }
}
