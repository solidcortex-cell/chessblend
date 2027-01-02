package com.chessblend.app;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * ChessBlend Android shell.
 *
 * The web app lives in the APK assets and is served on the secure local origin
 * https://appassets.androidplatform.net/assets/, so local storage, workers,
 * WebAssembly and shared links behave as they do on the website.
 *
 * When the app opens and has internet, it reads app-version.json from the live
 * website. It downloads only the files whose hashes changed, stores them in the
 * app's private cache, and uses them on the next page load. The app therefore
 * stays on the same version as the website without an app store update, while
 * the APK assets remain as the offline fallback.
 */
public class MainActivity extends Activity {
    private static final String APP_HOST = "appassets.androidplatform.net";
    private static final String START_URL = "https://appassets.androidplatform.net/assets/index.html";
    private static final String SITE_URL = "https://chessblend.vercel.app/";
    private static final String MANIFEST_NAME = "app-version.json";
    private static final String UPDATE_DIR = "webupdate";
    private static final long RESUME_CHECK_INTERVAL_MS = 5 * 60 * 1000L;

    private static class WebFile {
        final String path;
        final long size;
        final String sha256;

        WebFile(String path, long size, String sha256) {
            this.path = path;
            this.size = size;
            this.sha256 = sha256;
        }
    }

    private static class Manifest {
        final String version;
        final Map<String, WebFile> files;

        Manifest(String version, Map<String, WebFile> files) {
            this.version = version;
            this.files = files;
        }
    }

    private WebView webView;
    private final Object manifestLock = new Object();
    private final Map<String, WebFile> activeFiles = new HashMap<>();
    private String activeVersion = "";
    private Map<String, WebFile> bundledFiles = new HashMap<>();
    private boolean updateRunning = false;
    private boolean pendingReload = false;
    private long lastUpdateCheck = 0L;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        int background = Color.parseColor("#080b0a");
        getWindow().setStatusBarColor(background);
        getWindow().setNavigationBarColor(background);

        loadLocalManifests();

        webView = new WebView(this);
        webView.setBackgroundColor(background);
        setContentView(webView);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setMediaPlaybackRequiresUserGesture(false);
        // The landing page reads this token to show the installed state in the app.
        settings.setUserAgentString(settings.getUserAgentString() + " ChessBlendAndroid/1.2");

        webView.setWebChromeClient(new WebChromeClient());
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (APP_HOST.equals(uri.getHost())) {
                    return serveAppFile(uri.getPath());
                }
                return super.shouldInterceptRequest(view, request);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (APP_HOST.equals(uri.getHost())) {
                    return false;
                }
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (Exception ignored) {
                    // No app can open this link; stay on the current page.
                }
                return true;
            }
        });

        if (savedInstanceState == null) {
            webView.loadUrl(START_URL);
        } else {
            webView.restoreState(savedInstanceState);
        }
        // Check the website for a newer build and refresh the WebView once when
        // the app starts. A failed check keeps the current local version.
        checkForUpdates(true);
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (lastUpdateCheck > 0L && System.currentTimeMillis() - lastUpdateCheck > RESUME_CHECK_INTERVAL_MS) {
            // Cache any newer build in the background; it is used on the next launch
            // so a running game is not interrupted.
            checkForUpdates(false);
        }
    }

    /* ----------------------------- Local storage ----------------------------- */

    private File updateDir() {
        File dir = new File(getFilesDir(), UPDATE_DIR);
        if (!dir.exists()) dir.mkdirs();
        return dir;
    }

    private void loadLocalManifests() {
        Manifest bundled = readManifestFromAssets();
        if (bundled != null) {
            bundledFiles = new HashMap<>(bundled.files);
        }
        Manifest local = readManifestFromCache();
        if (local != null) {
            activeVersion = local.version;
            synchronized (manifestLock) {
                activeFiles.clear();
                activeFiles.putAll(local.files);
            }
        } else if (bundled != null) {
            activeVersion = bundled.version;
            synchronized (manifestLock) {
                activeFiles.clear();
                activeFiles.putAll(bundled.files);
            }
        }
    }

    private Manifest readManifestFromAssets() {
        try (InputStream stream = getAssets().open(MANIFEST_NAME)) {
            return parseManifest(readBytes(stream));
        } catch (Exception ignored) {
            return null;
        }
    }

    private Manifest readManifestFromCache() {
        File file = new File(updateDir(), MANIFEST_NAME);
        if (!file.isFile()) return null;
        try (InputStream stream = new FileInputStream(file)) {
            return parseManifest(readBytes(stream));
        } catch (Exception ignored) {
            return null;
        }
    }

    private static Manifest parseManifest(byte[] bytes) throws Exception {
        JSONObject root = new JSONObject(new String(bytes, StandardCharsets.UTF_8));
        String version = root.getString("version");
        if (version.isEmpty()) return null;
        JSONArray array = root.getJSONArray("files");
        Map<String, WebFile> files = new HashMap<>();
        for (int i = 0; i < array.length(); i++) {
            JSONObject item = array.getJSONObject(i);
            String path = normalizePath(item.getString("path"));
            String sha256 = item.getString("sha256");
            long size = item.optLong("size", -1L);
            if (!path.isEmpty() && !sha256.isEmpty()) {
                files.put(path, new WebFile(path, size, sha256));
            }
        }
        return new Manifest(version, files);
    }

    /* ---------------------------- Version updates ---------------------------- */

    private void checkForUpdates(boolean reloadWhenDone) {
        synchronized (this) {
            if (updateRunning) {
                if (reloadWhenDone) pendingReload = true;
                return;
            }
            updateRunning = true;
            lastUpdateCheck = System.currentTimeMillis();
        }
        final boolean reloadOnDone = reloadWhenDone;
        Thread worker = new Thread(new Runnable() {
            @Override
            public void run() {
                boolean updated = syncFromWebsite();
                boolean reload;
                synchronized (MainActivity.this) {
                    updateRunning = false;
                    reload = updated && (reloadOnDone || pendingReload);
                    pendingReload = false;
                }
                if (reload) {
                    final boolean shouldReload = reload;
                    runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            if (shouldReload && webView != null) webView.loadUrl(START_URL);
                        }
                    });
                }
            }
        }, "chessblend-update");
        worker.start();
    }

    private boolean syncFromWebsite() {
        try {
            URL manifestUrl = new URL(SITE_URL + MANIFEST_NAME + "?t=" + System.currentTimeMillis());
            HttpURLConnection connection = (HttpURLConnection) manifestUrl.openConnection();
            connection.setConnectTimeout(4000);
            connection.setReadTimeout(6000);
            connection.setUseCaches(false);
            connection.setRequestProperty("Cache-Control", "no-cache");
            connection.setRequestProperty("User-Agent", "ChessBlendAndroid/1.2");
            if (connection.getResponseCode() != 200) {
                connection.disconnect();
                return false;
            }
            Manifest remote;
            byte[] exactManifest;
            try (InputStream stream = connection.getInputStream()) {
                exactManifest = readBytes(stream);
                remote = parseManifest(exactManifest);
            } finally {
                connection.disconnect();
            }
            if (remote == null || remote.files.isEmpty()) return false;

            Map<String, WebFile> current;
            synchronized (manifestLock) {
                if (remote.version.equals(activeVersion)) return false;
                current = new HashMap<>(activeFiles);
            }

            File cacheDir = updateDir();
            File tempDir = new File(cacheDir, "tmp");
            deleteTree(tempDir);
            if (!tempDir.mkdirs()) return false;

            List<WebFile> downloads = new ArrayList<>();
            Set<String> removeOverrides = new HashSet<>();
            Map<String, WebFile> bundled = bundledFiles;
            for (WebFile remoteFile : remote.files.values()) {
                WebFile active = current.get(remoteFile.path);
                if (active != null && active.sha256.equals(remoteFile.sha256)) {
                    // Already available from the cache or the APK assets.
                    continue;
                }
                WebFile base = bundled.get(remoteFile.path);
                if (base != null && base.sha256.equals(remoteFile.sha256)) {
                    // The new website build uses the file that is already in the APK.
                    removeOverrides.add(remoteFile.path);
                    continue;
                }
                downloads.add(remoteFile);
            }

            // Download all changed files first. Only apply the new manifest when
            // every file completed with the expected hash.
            for (WebFile remoteFile : downloads) {
                File target = new File(tempDir, remoteFile.path);
                File parent = target.getParentFile();
                if (parent != null && !parent.exists() && !parent.mkdirs()) return false;
                if (!downloadFile(SITE_URL + remoteFile.path, target, remoteFile)) {
                    return false;
                }
            }

            // Apply the update: move new files into the cache, remove stale
            // overrides and write the new manifest last.
            for (WebFile remoteFile : downloads) {
                File source = new File(tempDir, remoteFile.path);
                File target = new File(cacheDir, remoteFile.path);
                File parent = target.getParentFile();
                if (parent != null && !parent.exists() && !parent.mkdirs()) return false;
                if (target.exists() && !target.delete()) return false;
                if (!source.renameTo(target)) return false;
            }
            for (String path : removeOverrides) {
                File override = new File(cacheDir, path);
                if (override.exists()) override.delete();
            }

            File manifestFile = new File(cacheDir, MANIFEST_NAME);
            File tempManifest = new File(tempDir, MANIFEST_NAME);
            // Store the exact remote manifest so the cache and its version match.
            try (FileOutputStream out = new FileOutputStream(tempManifest)) {
                out.write(exactManifest);
            }
            if (manifestFile.exists() && !manifestFile.delete()) return false;
            if (!tempManifest.renameTo(manifestFile)) return false;

            synchronized (manifestLock) {
                activeVersion = remote.version;
                activeFiles.clear();
                activeFiles.putAll(remote.files);
            }
            deleteTree(tempDir);
            return true;
        } catch (Exception ignored) {
            return false;
        }
    }

    private boolean downloadFile(String urlString, File target, WebFile meta) {
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(urlString).openConnection();
            connection.setConnectTimeout(8000);
            connection.setReadTimeout(20000);
            connection.setInstanceFollowRedirects(true);
            connection.setUseCaches(false);
            connection.setRequestProperty("User-Agent", "ChessBlendAndroid/1.2");
            if (connection.getResponseCode() != 200) return false;
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            long total = 0L;
            try (InputStream in = connection.getInputStream(); OutputStream out = new FileOutputStream(target)) {
                byte[] buffer = new byte[32768];
                int read;
                while ((read = in.read(buffer)) != -1) {
                    out.write(buffer, 0, read);
                    digest.update(buffer, 0, read);
                    total += read;
                }
            }
            if (meta.size >= 0L && total != meta.size) return false;
            return hex(digest.digest()).equals(meta.sha256);
        } catch (Exception ignored) {
            return false;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    /* --------------------------- Serving local files -------------------------- */

    private WebResourceResponse serveAppFile(String rawPath) {
        String path = normalizePath(rawPath);
        if (path.startsWith("assets/") || path.startsWith("/assets/")) {
            path = path.substring(path.indexOf("assets/") + "assets/".length());
        }
        if (path.isEmpty() || path.equals("/")) {
            path = "index.html";
        }
        if (path.contains("..")) {
            return notFound();
        }

        WebFile entry;
        synchronized (manifestLock) {
            entry = activeFiles.get(path);
        }
        if (entry != null) {
            File cached = new File(updateDir(), path);
            if (cached.isFile() && (entry.size < 0L || cached.length() == entry.size)) {
                try {
                    return fileResponse(cached, mimeFor(path));
                } catch (IOException ignored) {
                    // Fall through to the bundled asset.
                }
            }
        }
        return serveBundledAsset(path);
    }

    private WebResourceResponse fileResponse(File file, String mime) throws IOException {
        Map<String, String> headers = responseHeaders();
        return new WebResourceResponse(mime, "utf-8", 200, "OK", headers, new FileInputStream(file));
    }

    private WebResourceResponse serveBundledAsset(String path) {
        try {
            InputStream stream = getAssets().open(path);
            return new WebResourceResponse(mimeFor(path), "utf-8", 200, "OK", responseHeaders(), stream);
        } catch (IOException error) {
            return notFound();
        }
    }

    private static Map<String, String> responseHeaders() {
        Map<String, String> headers = new HashMap<>();
        headers.put("Cache-Control", "no-cache");
        headers.put("Access-Control-Allow-Origin", "*");
        return headers;
    }

    private WebResourceResponse notFound() {
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", new HashMap<>(), null);
    }

    private static String normalizePath(String raw) {
        if (raw == null) return "";
        String path = raw;
        while (path.startsWith("/")) path = path.substring(1);
        return path;
    }

    private static byte[] readBytes(InputStream stream) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buffer = new byte[16384];
        int read;
        while ((read = stream.read(buffer)) != -1) out.write(buffer, 0, read);
        return out.toByteArray();
    }

    private static String hex(byte[] bytes) {
        StringBuilder sb = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) sb.append(String.format("%02x", b));
        return sb.toString();
    }

    private static void deleteTree(File file) {
        if (file == null || !file.exists()) return;
        if (file.isDirectory()) {
            File[] children = file.listFiles();
            if (children != null) {
                for (File child : children) deleteTree(child);
            }
        }
        file.delete();
    }

    private static String mimeFor(String path) {
        String p = path.toLowerCase();
        if (p.endsWith(".html") || p.endsWith(".htm")) return "text/html";
        if (p.endsWith(".js") || p.endsWith(".mjs")) return "text/javascript";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".json")) return "application/json";
        if (p.endsWith(".webmanifest")) return "application/manifest+json";
        if (p.endsWith(".wasm")) return "application/wasm";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg";
        if (p.endsWith(".webp")) return "image/webp";
        if (p.endsWith(".ico")) return "image/x-icon";
        if (p.endsWith(".mp3")) return "audio/mpeg";
        if (p.endsWith(".mp4")) return "video/mp4";
        if (p.endsWith(".woff2")) return "font/woff2";
        if (p.endsWith(".woff")) return "font/woff";
        if (p.endsWith(".txt")) return "text/plain";
        return "application/octet-stream";
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) {
            webView.saveState(outState);
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
