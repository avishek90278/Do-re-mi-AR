# Build & Host Your Free Native Android APK (GitHub Actions + Capacitor)

Everything is pre-configured so you can build a **100% free standalone native Android `.apk`** with zero local Android Studio installation, zero paid services, and unlimited free downloads via GitHub Releases.

## What Is Already Built Into Your Native APK
- **Offline-ready Android app** bundled with your 3D Three.js AR game (`capacitor.config.json`).
- **Automatic Android Camera & Microphone permission prompts** inside WebView (`scripts/configure-android-native.mjs`).
- **Native Gallery Video Saving**: tapping **Save Video** after recording saves your clip straight into **Movies/PitchRoll** on Android.
- **Custom PitchRoll Launcher Icon** automatically installed into Android's `mipmap-*` folders.

---

## Step-by-Step: Generate Your Free `.apk` Link in 3 Minutes

### Step 1 — Push this project to a free GitHub repository
1. Export or push this project to a public GitHub repository (e.g., `https://github.com/YOUR_USERNAME/pitchroll-ar`).
   *(Make sure it is a **Public** repository so anyone visiting your website can download the APK without logging in!)*

### Step 2 — Click "Run workflow" once in GitHub Actions
1. Open your GitHub repository → click the **Actions** tab.
2. Click **Build Free Android APK** on the left sidebar.
3. Click **Run workflow** → leave **Publish PitchRoll-Android.apk to GitHub Releases** checked → click the green **Run workflow** button.
4. Wait ~3–4 minutes for the green checkmark.

### Step 3 — Connect the Free Permanent Download Link to Your Website
Once the workflow finishes, your permanent direct free APK download link is live at:
```
https://github.com/YOUR_USERNAME/YOUR_REPO/releases/latest/download/PitchRoll-Android.apk
```

Connect it to your website using **either** option:
- **Option A (Recommended):** Set `VITE_ANDROID_APK_URL` to that URL in your hosting environment variables and redeploy.
- **Option B:** Download `PitchRoll-Android.apk` from your GitHub Releases page, rename it to `pitchroll-android.apk`, and place it in `public/downloads/pitchroll-android.apk`.

As soon as either is set, the **Download for Android** modal on your website automatically enables the green **Download Android APK (Free)** button with simple 3-step Android install instructions!
