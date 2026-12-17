package com.shriahgroup.erp;

import android.app.Activity;
import android.net.Uri;
import android.util.Base64;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.mlkit.vision.documentscanner.GmsDocumentScanner;
import com.google.mlkit.vision.documentscanner.GmsDocumentScannerOptions;
import com.google.mlkit.vision.documentscanner.GmsDocumentScanning;
import com.google.mlkit.vision.documentscanner.GmsDocumentScanningResult;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;

/**
 * Google ML Kit Document Scanner (same scanner as Google Drive): finds the page edges,
 * crops away everything around the paper, straightens and cleans it. Returns JPEG pages.
 */
@CapacitorPlugin(name = "DocScan")
public class DocScanPlugin extends Plugin {
  private ActivityResultLauncher<IntentSenderRequest> launcher;
  private PluginCall pending;

  @Override
  public void load() {
    launcher = getActivity().registerForActivityResult(new ActivityResultContracts.StartIntentSenderForResult(), result -> {
      PluginCall call = pending; pending = null;
      if (call == null) return;
      if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) { call.reject("cancelled", "CANCELLED"); return; }
      GmsDocumentScanningResult res = GmsDocumentScanningResult.fromActivityResultIntent(result.getData());
      if (res == null || res.getPages() == null || res.getPages().isEmpty()) { call.reject("No page scanned", "EMPTY"); return; }
      try {
        JSArray pages = new JSArray();
        for (GmsDocumentScanningResult.Page p : res.getPages()) pages.put("data:image/jpeg;base64," + readBase64(p.getImageUri()));
        JSObject out = new JSObject();
        out.put("pages", pages);
        call.resolve(out);
      } catch (Exception e) {
        call.reject("Could not read the scanned page: " + e.getMessage());
      }
    });
  }

  private String readBase64(Uri uri) throws Exception {
    try (InputStream in = getContext().getContentResolver().openInputStream(uri); ByteArrayOutputStream buf = new ByteArrayOutputStream()) {
      byte[] b = new byte[16384]; int n;
      while ((n = in.read(b)) > 0) buf.write(b, 0, n);
      return Base64.encodeToString(buf.toByteArray(), Base64.NO_WRAP);
    }
  }

  @PluginMethod
  public void scan(PluginCall call) {
    if (pending != null) { call.reject("A scan is already open"); return; }
    int limit = Math.max(1, Math.min(10, call.getInt("pageLimit", 6)));
    GmsDocumentScannerOptions options = new GmsDocumentScannerOptions.Builder()
      .setGalleryImportAllowed(call.getBoolean("gallery", true))
      .setPageLimit(limit)
      .setResultFormats(GmsDocumentScannerOptions.RESULT_FORMAT_JPEG)
      .setScannerMode(GmsDocumentScannerOptions.SCANNER_MODE_FULL)
      .build();
    GmsDocumentScanner scanner = GmsDocumentScanning.getClient(options);
    pending = call;
    scanner.getStartScanIntent(getActivity())
      .addOnSuccessListener(sender -> launcher.launch(new IntentSenderRequest.Builder(sender).build()))
      .addOnFailureListener(e -> { PluginCall c = pending; pending = null; if (c != null) c.reject("Scanner not available: " + e.getMessage(), "UNAVAILABLE"); });
  }
}
