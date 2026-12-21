import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "io.github.uricorn.nursingtracker",
  appName: "Nursing Tracker",
  webDir: "dist",
  android: { allowMixedContent: false },
};

export default config;
