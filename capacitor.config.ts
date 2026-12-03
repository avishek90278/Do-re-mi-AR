/**
 * Capacitor configuration for packaging PitchRoll as a 100% free native Android APK.
 * Used automatically by `.github/workflows/build-android-apk.yml` or local `npx cap add android`.
 */
const config = {
  appId: 'app.pitchroll.doremi',
  appName: 'PitchRoll',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
    backgroundColor: '#1a1512',
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  server: {
    androidScheme: 'https',
  },
};

export default config;
