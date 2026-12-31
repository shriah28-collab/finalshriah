package com.shriahgroup.erp;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;

/** Sends a file (invoice picture / PDF) straight into a WhatsApp chat, attached. */
@CapacitorPlugin(name = "WaShare")
public class WaSharePlugin extends Plugin {

  @PluginMethod
  public void share(PluginCall call) {
    String data = call.getString("data");
    String fileName = call.getString("fileName", "invoice");
    String mime = call.getString("mime", "application/octet-stream");
    String text = call.getString("text", "");
    String phone = call.getString("phone", "");
    if (data == null) { call.reject("No file"); return; }
    try {
      File dir = new File(getContext().getCacheDir(), "wa-share");
      if (!dir.exists()) dir.mkdirs();
      File f = new File(dir, fileName.replaceAll("[^\\w.\\-]", "_"));
      try (FileOutputStream out = new FileOutputStream(f)) { out.write(Base64.decode(data, Base64.DEFAULT)); }
      Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", f);

      // chooser = true: skip WhatsApp and let the user pick any app (Drive, Files, ...).
      boolean chooserOnly = Boolean.TRUE.equals(call.getBoolean("chooser", false));
      String used = null;
      for (String pkg : chooserOnly ? new String[0] : new String[] { "com.whatsapp", "com.whatsapp.w4b" }) {
        Intent i = base(uri, mime, text);
        i.setPackage(pkg);
        if (phone != null && !phone.isEmpty()) i.putExtra("jid", phone + "@s.whatsapp.net");
        try { getActivity().startActivity(i); used = pkg; break; } catch (ActivityNotFoundException ignored) { }
      }
      if (used == null) {
        Intent chooser = Intent.createChooser(base(uri, mime, text), chooserOnly ? "Share file" : "Share invoice");
        chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getActivity().startActivity(chooser);
        used = "chooser";
      }
      JSObject ret = new JSObject();
      ret.put("app", used);
      call.resolve(ret);
    } catch (Exception e) {
      call.reject(e.getMessage() != null ? e.getMessage() : "Share failed");
    }
  }

  private Intent base(Uri uri, String mime, String text) {
    Intent i = new Intent(Intent.ACTION_SEND);
    i.setType(mime);
    i.putExtra(Intent.EXTRA_STREAM, uri);
    if (text != null && !text.isEmpty()) i.putExtra(Intent.EXTRA_TEXT, text);
    i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
    return i;
  }
}
