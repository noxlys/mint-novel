package com.pageturn.reader;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.Dialog;
import android.content.ClipData;
import android.content.DialogInterface;
import android.content.Intent;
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
import android.webkit.RenderProcessGoneDetail;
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

import com.pageturn.reader.app.MainActivity;
import com.pageturn.reader.app.ReaderApp;
import com.pageturn.reader.core.network.WebReaderBridge;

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

public class WebShellActivity extends Activity {

    private static final String APP_HOST = "appassets.androidplatform.net";
    private static final String ASSET_ROOT = "web-v2";
    private static final String START_URL = "https://appassets.androidplatform.net/web-v2/index.html";
    private WebView webView;
    private WebReaderBridge readerApi;
    private String lastRoute;
    private boolean resumed;
    private ProgressBar progressBar;
    private String apiBase;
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
        String fromIntent = getIntent() == null ? null : getIntent().getStringExtra("api_base");
        apiBase = ((ReaderApp) getApplication()).getGraph().resolveApiBase(fromIntent);
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        resolveApiBase();
        lastRoute = getIntent() == null ? null : getIntent().getStringExtra("start_hash");

        android.content.SharedPreferences readerPrefs = getSharedPreferences("reader", MODE_PRIVATE);
        String uiExtra = getIntent() != null ? getIntent().getStringExtra("ui") : null;
        boolean forceWeb = getIntent() != null && getIntent().getBooleanExtra("force_web", false);
        if (!forceWeb && uiExtra != null && !uiExtra.trim().isEmpty()) {
            String ui = uiExtra.trim().toLowerCase(Locale.US);
            if ("native".equals(ui) || "web".equals(ui)) {
                readerPrefs.edit().putString("ui", ui).apply();
            }
        }
        if (!forceWeb && "native".equals(readerPrefs.getString("ui", "web"))) {
            openNative();
            return;
        }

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
        webView.setId(R.id.reader_web_view);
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
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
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
        cookieManager.setAcceptThirdPartyCookies(webView, false);

        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);

        readerApi = new WebReaderBridge(((ReaderApp) getApplication()).getGraph(), apiBase);
        webView.addJavascriptInterface(new LocalSiteBridge(), "ReaderBridge");
        webView.setWebChromeClient(new WebChromeClient());
        webView.setWebViewClient(new AssetClient());

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
        } else {
            webView.loadUrl(startUrl());
        }
    }

    private void openNative() {
        Intent nativeIntent = new Intent(this, MainActivity.class);
        nativeIntent.putExtra("api_base", apiBase);
        if (lastRoute != null && !lastRoute.trim().isEmpty()) {
            nativeIntent.putExtra("start_hash", lastRoute.trim());
        }
        startActivity(nativeIntent);
        finish();
    }

    private String startUrl() {
        String base = START_URL;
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
            if (START_URL.equals(uri.buildUpon().fragment(null).build().toString())) return false;
            if (!request.isForMainFrame() || !("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme))) {
                return true;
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
            if (view != webView) return;
            readerApi.detach();
            progressBar.setVisibility(View.VISIBLE);
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            super.onPageFinished(view, url);
            if (view != webView) return;
            readerApi.attach(view, url);
            progressBar.setVisibility(View.GONE);
            CookieManager.getInstance().flush();
        }

        @Override
        public void doUpdateVisitedHistory(WebView view, String url, boolean isReload) {
            if (view == webView && url != null && url.startsWith(START_URL + "#")) {
                lastRoute = url.substring(START_URL.length() + 1);
            }
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            if (view != webView) return true;
            // Discard the dead renderer and its message port. Loading the same page
            // in a new WebView can crash again. No pending writes are replayed.
            // A system dialog can take window focus while this Activity remains resumed.
            boolean visible = resumed && !isFinishing() && !isDestroyed();
            disposeWebView();
            if (visible) {
                Toast.makeText(WebShellActivity.this, "网页已关闭，切换到原生界面", Toast.LENGTH_SHORT).show();
                openNative();
            } else {
                finish();
            }
            return true;
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            super.onReceivedError(view, request, error);
            if (view == webView && request.isForMainFrame()) {
                String url = request.getUrl() == null ? "" : request.getUrl().toString();
                if (url.startsWith("https://" + APP_HOST + "/")) {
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
            if (APP_HOST.equalsIgnoreCase(host)) {
                if (path.startsWith("/static/")) {
                    String qs = uri.getEncodedQuery();
                    WebResourceResponse proxied = proxyGet(apiBase + path + (qs != null ? "?" + qs : ""));
                    return proxied != null ? proxied : notFoundResponse();
                }
                if (path.startsWith("/web-v2/")) {
                    String rel = path.substring("/web-v2/".length());
                    WebResourceResponse response = serveAsset(rel);
                    if (response != null) {
                        return response;
                    }
                }
                return notFoundResponse();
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

    private WebResourceResponse serveAsset(String relPath) {
        if (relPath == null || relPath.isEmpty()) {
            return null;
        }
        if (relPath.contains("..") || relPath.startsWith("/") || relPath.contains("\\")) {
            return null;
        }
        try {
            InputStream stream = getAssets().open(ASSET_ROOT + "/" + relPath);
            String mime = mimeType(relPath);
            String nonce = "text/html".equals(mime) ? java.util.UUID.randomUUID().toString() : null;
            if ("text/html".equals(mime)) {
                byte[] raw = readAllBytes(stream);
                stream.close();
                String page = new String(raw, StandardCharsets.UTF_8);
                String inject = "<script>window.__MINT_NATIVE_API__=true;window.__READER_API_BASE__=" + jsString(apiBase)
                        + ";window.__MINT_APP_VERSION__=" + jsString(appVersionName()) + ";</script>";
                if (page.contains("<head>")) {
                    page = page.replace("<head>", "<head>" + inject);
                } else {
                    page = inject + page;
                }
                page = page.replace("<script>", "<script nonce=\"" + nonce + "\">");
                stream = new ByteArrayInputStream(page.getBytes(StandardCharsets.UTF_8));
            }
            String encoding = isTextMime(mime) ? "utf-8" : null;
            WebResourceResponse response = new WebResourceResponse(mime, encoding, stream);
            Map<String, String> headers = new HashMap<>();
            headers.put("Access-Control-Allow-Origin", "*");
            if ("text/html".equals(mime)) {
                headers.put("Content-Security-Policy", "script-src 'self' 'nonce-" + nonce
                        + "'; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'");
            }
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
        return org.json.JSONObject.quote(value).replace("<", "\\u003c");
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
        webView.loadDataWithBaseURL(START_URL, html, "text/html", "utf-8", null);
    }

    private class LocalSiteBridge {
        @JavascriptInterface
        public void retry() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (webView == null) return;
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
        resumed = true;
        if (webView != null) {
            webView.onResume();
        }
        // release 包由原生 MainActivity 的 UpdateManager 负责应用内更新；
        // 网页外壳只作为调试/兜底入口，不再独立检查或下载安装 APK。
        if (!BuildConfig.DEBUG) {
            return;
        }
        if (pendingApk != null && canInstallPackages()) {
            File apk = pendingApk;
            pendingApk = null;
            doInstallApk(apk);
            return;
        }
        mainHandler.removeCallbacks(updateCheckRunnable);
        if (!BuildConfig.READER_PREVIEW) mainHandler.postDelayed(updateCheckRunnable, 1000L);
    }

    private void maybeCheckForUpdate() {
        if (!BuildConfig.DEBUG) {
            return;
        }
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
                            Toast.makeText(WebShellActivity.this, "更新下载失败：" + e.getMessage(), Toast.LENGTH_LONG).show();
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
        resumed = false;
        mainHandler.removeCallbacks(updateCheckRunnable);
        if (webView != null) {
            webView.onPause();
        }
        CookieManager.getInstance().flush();
        super.onPause();
    }

    private void disposeWebView() {
        if (readerApi != null) {
            readerApi.destroy();
            readerApi = null;
        }
        WebView view = webView;
        webView = null;
        if (view == null) return;
        if (view.getParent() instanceof ViewGroup) {
            ((ViewGroup) view.getParent()).removeView(view);
        }
        view.destroy();
    }

    @Override
    protected void onDestroy() {
        disposeWebView();
        super.onDestroy();
    }
}
