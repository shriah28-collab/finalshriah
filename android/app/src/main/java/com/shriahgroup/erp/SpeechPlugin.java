package com.shriahgroup.erp;

import android.app.Activity;
import android.content.Intent;
import android.speech.RecognizerIntent;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;

/**
 * The phone's own Google speech recogniser (same as the keyboard 🎤).
 * Returns up to 5 guesses of what was said; the web page matches them to products.
 */
@CapacitorPlugin(name = "Speech")
public class SpeechPlugin extends Plugin {
  private ActivityResultLauncher<Intent> launcher;
  private PluginCall pending;

  @Override
  public void load() {
    launcher = getActivity().registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), result -> {
      PluginCall call = pending; pending = null;
      if (call == null) return;
      if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) { call.reject("cancelled", "CANCELLED"); return; }
      ArrayList<String> list = result.getData().getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
      JSArray arr = new JSArray();
      if (list != null) for (String s : list) arr.put(s);
      JSObject out = new JSObject();
      out.put("matches", arr);
      call.resolve(out);
    });
  }

  @PluginMethod
  public void listen(PluginCall call) {
    Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
    i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
    i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 5);
    i.putExtra(RecognizerIntent.EXTRA_PROMPT, call.getString("prompt", "Say the product name"));
    String lang = call.getString("lang");
    if (lang != null && !lang.isEmpty()) i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang);
    try {
      pending = call;
      launcher.launch(i);
    } catch (Exception e) {
      pending = null;
      call.reject("Speech recognition is not available on this phone", "UNAVAILABLE");
    }
  }
}
