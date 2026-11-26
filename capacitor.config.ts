import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.shriahgroup.erp",
  appName: "ShRiAh ERP",
  webDir: "www",
  server: {
    url: "https://shriah-erp.sh-ri-ah28.workers.dev",
    cleartext: false,
  },
  android: {
    buildOptions: {
      releaseType: "APK",
    },
  },
  plugins: {
    LocalNotifications: { smallIcon: "ic_stat_notify", iconColor: "#1F6F78" },
  },
};

export default config;
