package com.shriahgroup.erp;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/** In-app update: tells the installed version, downloads a new APK inside the app and opens Android's installer. */
@CapacitorPlugin(name = "AppUpdate")
public class AppUpdatePlugin extends Plugin {

  @PluginMethod
  public void info(PluginCall call) {
    try {
      PackageInfo p = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
      long code = Build.VERSION.SDK_INT >= 28 ? p.getLongVersionCode() : p.versionCode;
      JSObject o = new JSObject();
      o.put("versionCode", code);
      o.put("versionName", p.versionName);
      call.resolve(o);
    } catch (Exception e) { call.reject(e.getMessage()); }
  }

  @PluginMethod
  public void canInstall(PluginCall call) {
    boolean ok = Build.VERSION.SDK_INT < 26 || getContext().getPackageManager().canRequestPackageInstalls();
    call.resolve(new JSObject().put("ok", ok));
  }

  @PluginMethod
  public void openInstallSetting(PluginCall call) {
    if (Build.VERSION.SDK_INT >= 26) {
      Intent i = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getContext().getPackageName()));
      i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
      getContext().startActivity(i);
    }
    call.resolve();
  }

  @PluginMethod
  public void install(PluginCall call) {
    String url = call.getString("url");
    if (url == null || !url.startsWith("https://")) { call.reject("Bad update link"); return; }
    new Thread(() -> {
      try {
        File f = new File(getContext().getCacheDir(), "shriah-update.apk");
        HttpURLConnection c = open(url);
        long total = c.getContentLengthLong(), done = 0; int lastPct = -1;
        try (InputStream in = c.getInputStream(); FileOutputStream out = new FileOutputStream(f)) {
          byte[] b = new byte[65536]; int n;
          while ((n = in.read(b)) > 0) {
            out.write(b, 0, n); done += n;
            int pct = total > 0 ? (int) (done * 100 / total) : -1;
            if (pct != lastPct) { lastPct = pct; notifyListeners("progress", new JSObject().put("pct", pct).put("bytes", done)); }
          }
        }
        if (Build.VERSION.SDK_INT >= 26 && !getContext().getPackageManager().canRequestPackageInstalls()) { call.reject("Allow installing updates for this app first", "PERMISSION"); return; }
        Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", f);
        Intent i = new Intent(Intent.ACTION_VIEW);
        i.setDataAndType(uri, "application/vnd.android.package-archive");
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
        call.resolve();
      } catch (Exception e) {
        call.reject("Download failed: " + e.getMessage());
      }
    }).start();
  }

  /** Follows GitHub's redirects (github.com → objects.githubusercontent.com). */
  private HttpURLConnection open(String url) throws Exception {
    for (int i = 0; i < 6; i++) {
      HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
      c.setInstanceFollowRedirects(false);
      c.setConnectTimeout(20000); c.setReadTimeout(60000);
      c.setRequestProperty("User-Agent", "ShRiAh-ERP");
      int code = c.getResponseCode();
      if (code >= 300 && code < 400) { url = c.getHeaderField("Location"); c.disconnect(); continue; }
      if (code != 200) throw new Exception("HTTP " + code);
      return c;
    }
    throw new Exception("Too many redirects");
  }
}
