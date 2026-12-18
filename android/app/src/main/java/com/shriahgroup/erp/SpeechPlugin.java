package com.shriahgroup.erp;

import android.Manifest;
import android.content.Intent;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.ArrayList;

/**
 * The phone's own Google speech recogniser WITHOUT any popup: the mic just turns on inside our page.
 * Sends "level" events (0..1) while listening; resolves with up to 5 guesses.
 */
@CapacitorPlugin(name = "Speech", permissions = { @Permission(strings = { Manifest.permission.RECORD_AUDIO }, alias = "mic") })
public class SpeechPlugin extends Plugin {
  private SpeechRecognizer rec;
  private PluginCall pending;
  private final Handler main = new Handler(Looper.getMainLooper());

  @PluginMethod
  public void listen(PluginCall call) {
    if (getPermissionState("mic") != PermissionState.GRANTED) { requestPermissionForAlias("mic", call, "micDone"); return; }
    start(call);
  }

  @PermissionCallback
  private void micDone(PluginCall call) {
    if (getPermissionState("mic") == PermissionState.GRANTED) start(call);
    else call.reject("Microphone permission denied", "PERMISSION");
  }

  @PluginMethod
  public void stop(PluginCall call) {
    main.post(() -> { if (rec != null) rec.stopListening(); });
    call.resolve();
  }

  private void start(PluginCall call) {
    main.post(() -> {
      if (!SpeechRecognizer.isRecognitionAvailable(getContext())) { call.reject("Speech recognition is not available on this phone", "UNAVAILABLE"); return; }
      cleanup();
      pending = call;
      rec = SpeechRecognizer.createSpeechRecognizer(getContext());
      rec.setRecognitionListener(new RecognitionListener() {
        public void onReadyForSpeech(Bundle b) { notifyListeners("state", new JSObject().put("v", "ready")); }
        public void onBeginningOfSpeech() {}
        public void onRmsChanged(float db) {
          float v = Math.max(0f, Math.min(1f, (db + 2f) / 12f));
          JSObject lv = new JSObject(); lv.put("v", (Object) Float.valueOf(v)); notifyListeners("level", lv);
        }
        public void onBufferReceived(byte[] b) {}
        public void onEndOfSpeech() { notifyListeners("state", new JSObject().put("v", "thinking")); }
        public void onError(int err) {
          PluginCall c = pending; pending = null; cleanup();
          if (c == null) return;
          if (err == SpeechRecognizer.ERROR_NO_MATCH || err == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) { c.resolve(new JSObject().put("matches", new JSArray())); return; }
          c.reject("Speech error " + err, "ERR_" + err);
        }
        public void onResults(Bundle r) {
          PluginCall c = pending; pending = null;
          ArrayList<String> list = r.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
          JSArray arr = new JSArray();
          if (list != null) for (String s : list) arr.put(s);
          cleanup();
          if (c != null) c.resolve(new JSObject().put("matches", arr));
        }
        public void onPartialResults(Bundle r) {
          ArrayList<String> list = r.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
          if (list != null && !list.isEmpty()) notifyListeners("partial", new JSObject().put("text", list.get(0)));
        }
        public void onEvent(int t, Bundle b) {}
      });
      Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
      i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
      i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 5);
      i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
      i.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getContext().getPackageName());
      String lang = call.getString("lang");
      if (lang != null && !lang.isEmpty()) i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang);
      try { rec.startListening(i); } catch (Exception e) { pending = null; cleanup(); call.reject("Could not start the microphone", "START"); }
    });
  }

  private void cleanup() {
    if (rec != null) { try { rec.destroy(); } catch (Exception ignored) {} rec = null; }
  }

  @Override
  protected void handleOnDestroy() { main.post(this::cleanup); }
}
