package com.shriahgroup.erp;

import android.os.Bundle;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
  @Override
  public void onCreate(Bundle savedInstanceState) {
    registerPlugin(WaSharePlugin.class);
    registerPlugin(DocScanPlugin.class);
    registerPlugin(SpeechPlugin.class);
    registerPlugin(AppUpdatePlugin.class);
    super.onCreate(savedInstanceState);
    getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
      @Override
      public void handleOnBackPressed() {
        if (getBridge() == null || getBridge().getWebView() == null) { exitApp(); return; }
        getBridge().getWebView().evaluateJavascript(
          "(function(){try{return window.__erpBack?window.__erpBack():'exit'}catch(e){return 'exit'}})()",
          value -> { if (value != null && value.contains("handled")) return; exitApp(); });
      }
    });
  }

  // Send the app to the background. The Back handler stays on, so Back still works when the app is opened again.
  private void exitApp() {
    moveTaskToBack(true);
  }
}
