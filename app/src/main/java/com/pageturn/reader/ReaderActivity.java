package com.pageturn.reader;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.Dialog;
import android.content.ClipData;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewTreeObserver;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

public class ReaderActivity extends Activity {

    private static final String START_URL = "https://reading.baicizhan.com/h5/moon-reading.html";
    private static final String V2_HOST = "appassets.androidplatform.net";
    private static final String V2_ASSET_ROOT = "web-v2";
    private static final String V2_START_URL = "https://appassets.androidplatform.net/web-v2/index.html";
    private static final String DEFAULT_API_BASE = "http://193.112.22.24:8787";
    private static final String LEGACY_API_BASE = "http://10.0.2.2:8787";
    private static final String LOCAL_HOST = "reading.baicizhan.com";
    private static final String CDN_HOST = "ali.bczcdn.com";
    private static final String CDN_ASSET_PREFIX = "/moon-reading/assets/";
    private static final String FONT_PREFIX = "/mint-reading/yzy/";
    private static final String MINT_NATIVE_SHIM_SCRIPT = """
            <script>(function(){
              try{var ua=navigator.userAgent||'';Object.defineProperty(navigator,'userAgent',{get:function(){return ua+' bcz_ma_android_ireading/7990000';},configurable:true});}catch(e){}
              function noop(){}
              var sys={getStatusBarHeight:function(){return 0;},back:function(){try{window.history.back();}catch(e){}},exit:function(){try{window.history.back();}catch(e){}},openInWebView:function(p){try{var o=typeof p==='string'?JSON.parse(p):p;if(o&&o.url)window.location.href=o.url;}catch(e){}},setNavigationBar:noop,setCloseButtonVisibility:noop,shareEx:noop};
              try{if(!window.bcz_system)window.bcz_system=sys;else{for(var k in sys){if(!window.bcz_system[k])window.bcz_system[k]=sys[k];}}}catch(e){window.bcz_system=sys;}
              try{var base=window.bcz_system;window.bcz_system=new Proxy(base,{get:function(t,p){if(p in t)return t[p];if(typeof p==='string'&&p.charAt(0)!=='_')return function(){return undefined;};return undefined;},set:function(t,p,v){t[p]=v;return true;}});}catch(e){}
            })();</script>
            """;
    private static final String BACK_BUTTON_SCRIPT = """
            <script>(function(){
              var HIDDEN=['/','/home','/my','/my-reading','/free-read','/free-read/recommend','/free-read/articles','/free-read/interactive-fiction','/free-read/books','/free-read/college','/free-read/junior'];
              var btn=null;
              function route(){var h=location.hash||'';var p=h.indexOf('#')===0?h.slice(1):h;p=p.split('?')[0];if(!p)p='/';if(p.length>1&&p.charAt(p.length-1)==='/')p=p.slice(0,-1);return p;}
              function isBackEl(el){try{var a=(el.getAttribute&&el.getAttribute('aria-label'))||'';if(a.indexOf('返回')>=0||a.toLowerCase()==='back')return true;var c=(typeof el.className==='string'?el.className:'');var toks=c.split(' ');for(var j=0;j<toks.length;j++){var t=toks[j];if(t==='back'||t==='_back'||t.indexOf('_back_')===0||t.indexOf('_backBar_')===0||t.indexOf('_backIcon_')===0||t.indexOf('_backBtn_')===0||t.indexOf('backIcon')>=0||t.indexOf('_spanIcon_')===0)return true;}}catch(e){}return false;}
              function hasOwnBack(){var els=document.querySelectorAll('[aria-label],[class*="back" i],[class*="_spanIcon_"]');for(var i=0;i<els.length;i++){var el=els[i];if(el.id==='mint-back-btn'||!isBackEl(el))continue;var r=el.getBoundingClientRect();if(r.width<1||r.height<1||r.top>180||r.left>150)continue;var cs=getComputedStyle(el);if(cs.display==='none'||cs.visibility==='hidden'||parseFloat(cs.opacity)===0)continue;return true;}return false;}
              function update(){if(!document.body)return;var p=route();var show=HIDDEN.indexOf(p)===-1;if(show&&hasOwnBack())show=false;if(!btn){btn=document.createElement('div');btn.id='mint-back-btn';btn.setAttribute('role','button');btn.setAttribute('aria-label','返回');btn.style.cssText='position:fixed;top:8px;left:10px;width:38px;height:38px;border-radius:50%;background:rgba(255,255,255,.94);box-shadow:0 2px 10px rgba(0,0,0,.14);border:1px solid rgba(0,0,0,.06);display:none;align-items:center;justify-content:center;z-index:45;-webkit-tap-highlight-color:transparent;cursor:pointer;';btn.innerHTML='<svg width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M12.5 4.2L6.7 10L12.5 15.8" stroke="#333333" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>';btn.addEventListener('click',function(e){e.preventDefault();e.stopPropagation();if(history.length>1){history.back();}else{location.hash='#/free-read/recommend';}});}
                if(!btn.parentNode)document.body.appendChild(btn);var disp=show?'flex':'none';if(btn.style.display!==disp)btn.style.display=disp;}
              function start(){update();setInterval(update,250);window.addEventListener('hashchange',update);window.addEventListener('popstate',update);}
              if(document.readyState==='loading'){document.addEventListener('DOMContentLoaded',start);}else{start();}
            })();</script>
            """;
    private WebView webView;
    private ProgressBar progressBar;
    private String apiBase;
    private boolean useV2;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private long lastUpdateCheck = 0L;
    private long dismissedVersionCode = 0L;
    private long promptedVersionCode = 0L;
    private boolean updateDialogShowing = false;
    private boolean updateDownloading = false;
    private File pendingApk;
    private final Runnable updateCheckRunnable = new Runnable() {
        @Override
        public void run() {
            maybeCheckForUpdate();
            mainHandler.postDelayed(this, 30000L);
        }
    };

    private void resolveApiBase() {
        String fromIntent = getIntent() != null ? getIntent().getStringExtra("api_base") : null;
        if (fromIntent != null && !fromIntent.trim().isEmpty()) {
            apiBase = fromIntent.trim();
            getSharedPreferences("reader", MODE_PRIVATE).edit().putString("api_base", apiBase).apply();
        } else {
            android.content.SharedPreferences prefs = getSharedPreferences("reader", MODE_PRIVATE);
            apiBase = prefs.getString("api_base", DEFAULT_API_BASE);
            if (LEGACY_API_BASE.equals(apiBase)) {
                apiBase = DEFAULT_API_BASE;
                prefs.edit().putString("api_base", apiBase).apply();
            }
        }
        while (apiBase.endsWith("/")) {
            apiBase = apiBase.substring(0, apiBase.length() - 1);
        }
    }

    private void resolveUiVersion() {
        SharedPreferences prefs = getSharedPreferences("reader", MODE_PRIVATE);
        String fromIntent = getIntent() != null ? getIntent().getStringExtra("ui") : null;
        if (fromIntent != null) {
            fromIntent = fromIntent.trim().toLowerCase(Locale.ROOT);
            if ("v2".equals(fromIntent) || "legacy".equals(fromIntent)) {
                prefs.edit().putString("ui_version", fromIntent).apply();
            }
        }
        // 切换完成前默认走旧版，只有显式 --es ui v2 才启用新版
        String saved = prefs.getString("ui_version", "legacy");
        useV2 = "v2".equals(saved);
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        resolveApiBase();
        resolveUiVersion();

        Window window = getWindow();
        window.setStatusBarColor(Color.WHITE);
        window.setNavigationBarColor(Color.WHITE);
        int flags = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        }
        window.getDecorView().setSystemUiVisibility(flags);

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.WHITE);
        root.setLayoutParams(new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        webView = new WebView(this);
        webView.setBackgroundColor(Color.WHITE);
        webView.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        progressBar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progressBar.setIndeterminate(true);
        progressBar.setIndeterminateTintList(ColorStateList.valueOf(0xFF00B4AA));
        FrameLayout.LayoutParams progressParams = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(4));
        progressParams.gravity = Gravity.TOP;
        progressBar.setLayoutParams(progressParams);
        progressBar.setVisibility(View.GONE);

        root.addView(webView);
        root.addView(progressBar);
        setContentView(root);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setSupportMultipleWindows(false);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setTextZoom(100);

        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(webView, true);

        WebView.setWebContentsDebuggingEnabled(true);

        webView.addJavascriptInterface(new LocalSiteBridge(), "ReaderBridge");
        webView.setWebChromeClient(new WebChromeClient());
        webView.setWebViewClient(new AssetClient());

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
        } else {
            webView.loadUrl(startUrl());
        }
    }

    private String startUrl() {
        String base = useV2 ? V2_START_URL : START_URL;
        String hash = getIntent() != null ? getIntent().getStringExtra("start_hash") : null;
        if (hash != null && !hash.trim().isEmpty()) {
            hash = hash.trim();
            if (!hash.startsWith("#")) {
                hash = "#" + hash;
            }
            return base + hash;
        }
        return base;
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private class AssetClient extends WebViewClient {

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            String scheme = uri.getScheme();
            if ("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme)) {
                return false;
            }
            try {
                Intent intent = new Intent(Intent.ACTION_VIEW, uri);
                startActivity(intent);
            } catch (Exception ignored) {
                // Ignore unsupported external schemes
            }
            return true;
        }

        @Override
        public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
            super.onPageStarted(view, url, favicon);
            progressBar.setVisibility(View.VISIBLE);
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            super.onPageFinished(view, url);
            progressBar.setVisibility(View.GONE);
            CookieManager.getInstance().flush();
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            super.onReceivedError(view, request, error);
            if (request.isForMainFrame()) {
                String url = request.getUrl() == null ? "" : request.getUrl().toString();
                if (url.startsWith("https://" + LOCAL_HOST + "/") || url.startsWith("http://" + LOCAL_HOST + "/")
                        || url.startsWith("https://" + V2_HOST + "/")) {
                    showOfflinePage();
                }
            }
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (uri == null) {
                return null;
            }
            String host = uri.getHost();
            String path = uri.getPath();
            if (host == null || path == null) {
                return null;
            }
            if (V2_HOST.equalsIgnoreCase(host)) {
                if (path.startsWith("/static/")) {
                    String qs = uri.getEncodedQuery();
                    WebResourceResponse proxied = proxyGet(apiBase + path + (qs != null ? "?" + qs : ""));
                    return proxied != null ? proxied : notFoundResponse();
                }
                if (path.startsWith("/web-v2/")) {
                    String rel = path.substring("/web-v2/".length());
                    WebResourceResponse response = serveAsset(V2_ASSET_ROOT, rel, false);
                    if (response != null) {
                        return response;
                    }
                }
                return notFoundResponse();
            }
            if (LOCAL_HOST.equalsIgnoreCase(host) && path.startsWith("/h5/static/")) {
                String rest = path.substring("/h5/static/".length());
                String qs = uri.getEncodedQuery();
                String target = apiBase + "/static/" + rest + (qs != null ? "?" + qs : "");
                return proxyGet(target);
            }
            if (LOCAL_HOST.equalsIgnoreCase(host) && path.startsWith("/h5/")) {
                String rel = path.substring("/h5/".length());
                return serveAsset(rel, true);
            }
            if (CDN_HOST.equalsIgnoreCase(host)) {
                if (path.startsWith(CDN_ASSET_PREFIX)) {
                    String rel = "assets/" + path.substring(CDN_ASSET_PREFIX.length());
                    return serveAsset(rel, false);
                }
                if (path.startsWith(FONT_PREFIX)) {
                    String rel = "assets/fonts/" + path.substring(FONT_PREFIX.length());
                    return serveAsset(rel, false);
                }
                if (path.startsWith("//")) {
                    String stem = path.substring(2);
                    WebResourceResponse response = serveAsset("assets/images/" + stem + ".png", false);
                    if (response != null) {
                        return response;
                    }
                    return serveAsset("assets/images/" + stem + ".jpg", false);
                }
            }
            if ("ali.baicizhan.com".equalsIgnoreCase(host) && path.startsWith("/readin/images/")) {
                return serveAsset("assets/images/" + path.substring("/readin/images/".length()), false);
            }
            return null;
        }
    }

    private WebResourceResponse notFoundResponse() {
        Map<String, String> headers = new HashMap<>();
        headers.put("Cache-Control", "no-store");
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", headers,
                new ByteArrayInputStream("not found".getBytes(StandardCharsets.UTF_8)));
    }

    private WebResourceResponse serveAsset(String relPath, boolean html) {
        return serveAsset("web", relPath, true);
    }

    private WebResourceResponse serveAsset(String rootDir, String relPath, boolean legacyInject) {
        if (relPath == null || relPath.isEmpty()) {
            return null;
        }
        if (relPath.contains("..") || relPath.startsWith("/") || relPath.contains("\\")) {
            return null;
        }
        try {
            InputStream stream = getAssets().open(rootDir + "/" + relPath);
            String mime = mimeType(relPath);
            if ("text/html".equals(mime)) {
                byte[] raw = readAllBytes(stream);
                stream.close();
                String page = new String(raw, StandardCharsets.UTF_8);
                String inject = "<script>window.__READER_API_BASE__=" + jsString(apiBase)
                        + ";window.__MINT_APP_VERSION__=" + jsString(appVersionName()) + ";</script>";
                if (legacyInject) {
                    inject += MINT_NATIVE_SHIM_SCRIPT
                        + "<style id=\"reader-clean-style\">"
                        + "[class*=\"vip\" i],[class*=\"membership\" i],[class*=\"purchase\" i],[class*=\"payAlert\" i],[class*=\"paywall\" i],[class*=\"groupBuy\" i],[class*=\"tryVip\" i],[class*=\"login\" i],[class*=\"Login\" i],[class*=\"price\" i],.custom-bottom-bar{display:none!important}"
                        + "button[class*=\"_buyButton_\"]{display:block!important}"
                        + "[class*=\"_headerBar_lase1_\"]{transform:none!important}"
                        + "[class*=\"_bottomNav_1gt4o_\"]{height:1.6rem!important}"
                        + "</style>"
                        + "<script>(function(){"
                        + "var re=/(会员|VIP|开通|续费|立即领取|立即开通|试用|买单本|去支付|确认支付|微信支付|支付宝|登录|注册|购买|支付|兑换码|带读营|实体书|书票|助教|客服|¥|优惠|折扣|特价)/i;"
                        + "function clean(){try{var all=document.querySelectorAll('body *');for(var i=0;i<all.length;i++){var el=all[i];if(el.children.length>0)continue;var t=(el.textContent||'').trim();if(!t||t.length>40)continue;if(re.test(t)){var box=el.closest('button,a,[role=\"tab\"],[class*=\"banner\" i],[class*=\"vip\" i],[class*=\"member\" i],[class*=\"purchase\" i],[class*=\"pay\" i],[class*=\"bar\" i],[class*=\"tab\" i],[class*=\"menu\" i]');(box||el).style.setProperty('display','none','important');}}}catch(e){}}"
                        + "function start(){clean();try{new MutationObserver(function(){if(window.__readerCleanPending)return;window.__readerCleanPending=true;setTimeout(function(){window.__readerCleanPending=false;clean();},150);}).observe(document.body,{childList:true,subtree:true});}catch(e){}setTimeout(clean,600);setTimeout(clean,1800);setTimeout(clean,3500);}"
                        + "if(document.readyState==='loading'){document.addEventListener('DOMContentLoaded',start);}else{start();}"
                        + "})();</script>"
                        + BACK_BUTTON_SCRIPT;
                }
                if (page.contains("<head>")) {
                    page = page.replace("<head>", "<head>" + inject);
                } else {
                    page = inject + page;
                }
                stream = new ByteArrayInputStream(page.getBytes(StandardCharsets.UTF_8));
            }
            String encoding = isTextMime(mime) ? "utf-8" : null;
            WebResourceResponse response = new WebResourceResponse(mime, encoding, stream);
            Map<String, String> headers = new HashMap<>();
            headers.put("Access-Control-Allow-Origin", "*");
            boolean refreshable = "text/html".equals(mime) || "application/javascript".equals(mime) || "text/css".equals(mime) || "application/json".equals(mime);
            headers.put("Cache-Control", refreshable ? "no-cache" : "public, max-age=31536000");
            response.setResponseHeaders(headers);
            return response;
        } catch (IOException e) {
            return null;
        }
    }

    private String appVersionName() {
        try {
            PackageInfo info = getPackageManager().getPackageInfo(getPackageName(), 0);
            return info.versionName == null ? "" : info.versionName;
        } catch (Exception e) {
            return "";
        }
    }

    private WebResourceResponse proxyGet(String targetUrl) {
        java.net.HttpURLConnection conn = null;
        try {
            conn = (java.net.HttpURLConnection) new java.net.URL(targetUrl).openConnection();
            conn.setConnectTimeout(5000);
            conn.setReadTimeout(10000);
            conn.setRequestMethod("GET");
            int code = conn.getResponseCode();
            InputStream stream = (code >= 200 && code < 300) ? conn.getInputStream() : conn.getErrorStream();
            if (stream == null) {
                return null;
            }
            String contentType = conn.getContentType();
            String mime = "application/octet-stream";
            if (contentType != null) {
                int semi = contentType.indexOf(';');
                mime = (semi >= 0 ? contentType.substring(0, semi) : contentType).trim();
            }
            String encoding = isTextMime(mime) ? "utf-8" : null;
            WebResourceResponse response = new WebResourceResponse(mime, encoding, stream);
            Map<String, String> headers = new HashMap<>();
            headers.put("Access-Control-Allow-Origin", "*");
            headers.put("Cache-Control", "public, max-age=3600");
            response.setResponseHeaders(headers);
            return response;
        } catch (IOException e) {
            if (conn != null) {
                conn.disconnect();
            }
            return null;
        }
    }

    private static byte[] readAllBytes(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buffer = new byte[8192];
        int n;
        while ((n = in.read(buffer)) != -1) {
            out.write(buffer, 0, n);
        }
        return out.toByteArray();
    }

    private static String jsString(String value) {
        return "\"" + value.replace("\\", "\\\\").replace("\"", "\\\"") + "\"";
    }

    private static boolean isTextMime(String mime) {
        return mime.startsWith("text/")
                || mime.equals("application/javascript")
                || mime.equals("application/json")
                || mime.equals("image/svg+xml");
    }

    private static String mimeType(String path) {
        String lower = path.toLowerCase();
        if (lower.endsWith(".html") || lower.endsWith(".htm")) return "text/html";
        if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "application/javascript";
        if (lower.endsWith(".css")) return "text/css";
        if (lower.endsWith(".json")) return "application/json";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".gif")) return "image/gif";
        if (lower.endsWith(".ttf")) return "font/ttf";
        if (lower.endsWith(".otf")) return "font/otf";
        if (lower.endsWith(".woff")) return "font/woff";
        if (lower.endsWith(".woff2")) return "font/woff2";
        if (lower.endsWith(".mp3")) return "audio/mpeg";
        if (lower.endsWith(".wav")) return "audio/wav";
        if (lower.endsWith(".ogg")) return "audio/ogg";
        if (lower.endsWith(".mp4")) return "video/mp4";
        if (lower.endsWith(".wasm")) return "application/wasm";
        return "application/octet-stream";
    }

    private void showOfflinePage() {
        progressBar.setVisibility(View.GONE);
        String html = "<!doctype html><html><head><meta charset='utf-8'>"
                + "<meta name='viewport' content='width=device-width,initial-scale=1'>"
                + "<style>body{margin:0;font-family:-apple-system,'PingFang SC',sans-serif;background:#fff;color:#333;"
                + "display:flex;align-items:center;justify-content:center;min-height:100vh;text-align:center}"
                + ".box{padding:32px 24px}.logo{width:72px;height:72px;border-radius:18px;background:#e5f7f6;"
                + "display:flex;align-items:center;justify-content:center;margin:0 auto 18px;font-size:32px;color:#00b4aa}"
                + "h1{font-size:18px;margin:0 0 8px;color:#282828}p{font-size:14px;color:#808080;line-height:22px;margin:0 0 22px}"
                + "button{border:0;background:#00b4aa;color:#fff;font-size:15px;padding:11px 28px;border-radius:999px}"
                + "</style></head><body><div class='box'><div class='logo'>M</div>"
                + "<h1>网络不可用</h1><p>请检查网络连接后重试</p>"
                + "<button onclick='ReaderBridge.retry()'>重新加载</button></div></body></html>";
        webView.loadDataWithBaseURL(useV2 ? V2_START_URL : START_URL, html, "text/html", "utf-8", null);
    }

    private class LocalSiteBridge {
        @JavascriptInterface
        public void retry() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    progressBar.setVisibility(View.VISIBLE);
                    webView.loadUrl(startUrl());
                }
            });
        }
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) {
            webView.saveState(outState);
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            webView.onResume();
        }
        if (pendingApk != null && canInstallPackages()) {
            File apk = pendingApk;
            pendingApk = null;
            doInstallApk(apk);
            return;
        }
        mainHandler.removeCallbacks(updateCheckRunnable);
        mainHandler.postDelayed(updateCheckRunnable, 1000L);
    }

    private void maybeCheckForUpdate() {
        if (updateDialogShowing || updateDownloading) {
            return;
        }
        long now = System.currentTimeMillis();
        if (now - lastUpdateCheck < 5000L) {
            return;
        }
        lastUpdateCheck = now;
        checkForUpdate();
    }

    private void checkForUpdate() {
        new Thread(new Runnable() {
            @Override
            public void run() {
                HttpURLConnection conn = null;
                try {
                    URL url = new URL(apiBase + "/api/app/version");
                    conn = (HttpURLConnection) url.openConnection();
                    conn.setConnectTimeout(5000);
                    conn.setReadTimeout(5000);
                    if (conn.getResponseCode() != 200) {
                        return;
                    }
                    String raw = new String(readAllBytes(conn.getInputStream()), StandardCharsets.UTF_8);
                    JSONObject root = new JSONObject(raw);
                    JSONObject data = root.optJSONObject("data");
                    if (data == null) {
                        return;
                    }
                    final long remoteCode = data.optLong("versionCode", 0L);
                    final String remoteName = data.optString("versionName", "");
                    final String notes = data.optString("notes", "");
                    final String apkUrl = data.optString("apkUrl", "/apk");
                    final long expectedSize = data.optLong("size", 0L);
                    PackageInfo info = getPackageManager().getPackageInfo(getPackageName(), 0);
                    long currentCode = Build.VERSION.SDK_INT >= 28 ? info.getLongVersionCode() : info.versionCode;
                    if (remoteCode > currentCode && remoteCode != dismissedVersionCode && remoteCode != promptedVersionCode) {
                        runOnUiThread(new Runnable() {
                            @Override
                            public void run() {
                                showUpdateDialog(remoteCode, remoteName, notes, apkUrl, expectedSize);
                            }
                        });
                    }
                } catch (Exception ignored) {
                } finally {
                    if (conn != null) {
                        conn.disconnect();
                    }
                }
            }
        }).start();
    }

    private void styleUpdateDialogWindow(Dialog dialog, float widthRatio) {
        Window window = dialog.getWindow();
        if (window == null) {
            return;
        }
        window.setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
        window.addFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND);
        window.setDimAmount(0.55f);
    }

    private void resizeUpdateDialogWindow(Dialog dialog, float widthRatio) {
        Window window = dialog.getWindow();
        if (window == null) {
            return;
        }
        int width = (int) (getResources().getDisplayMetrics().widthPixels * widthRatio);
        window.setLayout(width, ViewGroup.LayoutParams.WRAP_CONTENT);
    }

    private String formatUpdateBytes(long bytes) {
        if (bytes <= 0) {
            return "0 MB";
        }
        double mb = bytes / 1048576.0;
        if (mb >= 1.0) {
            return String.format(Locale.US, "%.1f MB", mb);
        }
        return String.format(Locale.US, "%.0f KB", bytes / 1024.0);
    }

    private void showUpdateDialog(final long remoteCode, final String remoteName, final String notes,
                                  final String apkUrl, final long expectedSize) {
        if (isFinishing() || updateDialogShowing || updateDownloading) {
            return;
        }
        promptedVersionCode = remoteCode;
        updateDialogShowing = true;
        String message = notes == null || notes.trim().isEmpty() ? "发现新版本，是否立即更新？" : notes.trim();

        final Dialog dialog = new Dialog(this);
        View content = getLayoutInflater().inflate(R.layout.dialog_update, null);
        dialog.setContentView(content);
        dialog.setCancelable(true);
        styleUpdateDialogWindow(dialog, 0.88f);

        TextView versionView = content.findViewById(R.id.update_version);
        TextView currentView = content.findViewById(R.id.update_current_version);
        final TextView notesView = content.findViewById(R.id.update_notes);
        final ScrollView notesScroll = content.findViewById(R.id.update_notes_scroll);
        View laterButton = content.findViewById(R.id.update_later);
        View updateButton = content.findViewById(R.id.update_now);

        versionView.setText("新版本 v" + remoteName);
        String currentVersion = appVersionName();
        if (currentVersion != null && !currentVersion.trim().isEmpty()) {
            currentView.setText("当前版本 v" + currentVersion);
        } else {
            currentView.setVisibility(View.GONE);
        }
        notesView.setText(message);

        notesScroll.getViewTreeObserver().addOnGlobalLayoutListener(new ViewTreeObserver.OnGlobalLayoutListener() {
            @Override
            public void onGlobalLayout() {
                notesScroll.getViewTreeObserver().removeOnGlobalLayoutListener(this);
                int maxHeight = dp(150);
                if (notesScroll.getHeight() > maxHeight) {
                    ViewGroup.LayoutParams lp = notesScroll.getLayoutParams();
                    lp.height = maxHeight;
                    notesScroll.setLayoutParams(lp);
                }
            }
        });

        dialog.setOnCancelListener(new DialogInterface.OnCancelListener() {
            @Override
            public void onCancel(DialogInterface dialogInterface) {
                dismissedVersionCode = remoteCode;
                promptedVersionCode = remoteCode;
                updateDialogShowing = false;
            }
        });
        laterButton.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                dismissedVersionCode = remoteCode;
                promptedVersionCode = remoteCode;
                updateDialogShowing = false;
                dialog.dismiss();
            }
        });
        updateButton.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                updateDialogShowing = false;
                updateDownloading = true;
                dialog.dismiss();
                downloadAndInstall(apkUrl, expectedSize, remoteName);
            }
        });

        dialog.show();
        resizeUpdateDialogWindow(dialog, 0.88f);
    }

    private void downloadAndInstall(final String apkUrl, final long expectedSize, final String remoteName) {
        final Dialog progress = new Dialog(this);
        View content = getLayoutInflater().inflate(R.layout.dialog_update_progress, null);
        progress.setContentView(content);
        progress.setCancelable(false);
        styleUpdateDialogWindow(progress, 0.82f);

        TextView versionView = content.findViewById(R.id.progress_version);
        final ProgressBar bar = content.findViewById(R.id.progress_bar);
        final TextView percent = content.findViewById(R.id.progress_percent);
        final TextView sizeText = content.findViewById(R.id.progress_size);

        versionView.setText(remoteName == null || remoteName.trim().isEmpty() ? "彗星英语" : "v" + remoteName);
        bar.setIndeterminate(false);
        bar.setMax(100);
        bar.setProgress(0);

        progress.show();
        resizeUpdateDialogWindow(progress, 0.82f);

        new Thread(new Runnable() {
            @Override
            public void run() {
                HttpURLConnection conn = null;
                try {
                    String fullUrl = apkUrl;
                    if (!fullUrl.startsWith("http://") && !fullUrl.startsWith("https://")) {
                        fullUrl = apiBase + (fullUrl.startsWith("/") ? fullUrl : "/" + fullUrl);
                    }
                    conn = (HttpURLConnection) new URL(fullUrl).openConnection();
                    conn.setConnectTimeout(10000);
                    conn.setReadTimeout(30000);
                    if (conn.getResponseCode() != 200) {
                        throw new IOException("HTTP " + conn.getResponseCode());
                    }
                    long total = conn.getContentLength();
                    if (total <= 0 && expectedSize > 0) {
                        total = expectedSize;
                    }
                    File dir = new File(getCacheDir(), "update");
                    if (!dir.exists()) {
                        dir.mkdirs();
                    }
                    File apkFile = new File(dir, "update.apk");
                    InputStream in = conn.getInputStream();
                    FileOutputStream out = new FileOutputStream(apkFile);
                    byte[] buffer = new byte[8192];
                    int n;
                    long read = 0;
                    long lastTick = 0;
                    while ((n = in.read(buffer)) != -1) {
                        out.write(buffer, 0, n);
                        read += n;
                        long now = System.currentTimeMillis();
                        if (now - lastTick > 200 || (total > 0 && read >= total)) {
                            lastTick = now;
                            final int pct = total > 0 ? (int) Math.min(100, read * 100 / total) : 0;
                            final long currentRead = read;
                            final long currentTotal = total;
                            runOnUiThread(new Runnable() {
                                @Override
                                public void run() {
                                    bar.setProgress(pct, true);
                                    percent.setText(pct + "%");
                                    if (currentTotal > 0) {
                                        sizeText.setText(formatUpdateBytes(currentRead) + " / " + formatUpdateBytes(currentTotal));
                                    } else {
                                        sizeText.setText("已下载 " + formatUpdateBytes(currentRead));
                                    }
                                }
                            });
                        }
                    }
                    out.flush();
                    out.close();
                    in.close();
                    conn.disconnect();
                    if (expectedSize > 0 && apkFile.length() != expectedSize) {
                        throw new IOException("文件大小不一致");
                    }
                    runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            updateDownloading = false;
                            progress.dismiss();
                            installApk(apkFile);
                        }
                    });
                } catch (final Exception e) {
                    if (conn != null) {
                        conn.disconnect();
                    }
                    runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            updateDownloading = false;
                            promptedVersionCode = 0L;
                            progress.dismiss();
                            Toast.makeText(ReaderActivity.this, "更新下载失败：" + e.getMessage(), Toast.LENGTH_LONG).show();
                        }
                    });
                }
            }
        }).start();
    }

    private boolean canInstallPackages() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            return getPackageManager().canRequestPackageInstalls();
        }
        return true;
    }

    private void installApk(File apkFile) {
        if (!canInstallPackages()) {
            pendingApk = apkFile;
            try {
                Intent intent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + getPackageName()));
                startActivity(intent);
                Toast.makeText(this, "请允许安装未知应用，返回后将自动安装", Toast.LENGTH_LONG).show();
            } catch (Exception e) {
                Toast.makeText(this, "请到系统设置中允许安装未知应用", Toast.LENGTH_LONG).show();
            }
            return;
        }
        doInstallApk(apkFile);
    }

    private void doInstallApk(File apkFile) {
        try {
            Uri uri = ApkProvider.uriFor(apkFile);
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(uri, "application/vnd.android.package-archive");
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            intent.setClipData(ClipData.newRawUri("apk", uri));
            startActivity(intent);
        } catch (Exception e) {
            Toast.makeText(this, "无法启动安装器：" + e.getMessage(), Toast.LENGTH_LONG).show();
        }
    }

    @Override
    protected void onPause() {
        mainHandler.removeCallbacks(updateCheckRunnable);
        if (webView != null) {
            webView.onPause();
        }
        CookieManager.getInstance().flush();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.stopLoading();
            webView.setWebViewClient(new WebViewClient());
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
