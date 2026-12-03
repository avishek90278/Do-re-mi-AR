/**
 * Patches the generated Capacitor `android/` project so the native Android APK has:
 * 1. Camera, Microphone, and Audio Settings permissions + portrait orientation lock
 * 2. Proper `BridgeWebChromeClient` subclass that requests Android runtime CAMERA &
 *    RECORD_AUDIO permissions before granting WebRTC `getUserMedia` inside WebView
 * 3. `AndroidVideoSaver` JavaScript bridge saving recorded `.webm` videos directly to
 *    Android's public Movies/PitchRoll folder via MediaStore (API 29+) or Downloads
 * 4. Custom PitchRoll app launcher icons (`public/pwa-512x512.png` & `pwa-192x192.png`)
 *
 * Run automatically by `.github/workflows/build-android-apk.yml` or locally after `npx cap add android`.
 */

import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const androidRoot = process.argv[2]
  ? path.resolve(rootDir, process.argv[2])
  : path.join(rootDir, 'android');

const appResDir = path.join(androidRoot, 'app', 'src', 'main', 'res');
const manifestPath = path.join(androidRoot, 'app', 'src', 'main', 'AndroidManifest.xml');
const mainActivityPath = path.join(
  androidRoot,
  'app',
  'src',
  'main',
  'java',
  'app',
  'pitchroll',
  'doremi',
  'MainActivity.java',
);

if (!fs.existsSync(manifestPath)) {
  console.error(`AndroidManifest.xml not found at ${manifestPath}. Run "npx cap add android" first.`);
  process.exit(1);
}

// 1. Patch AndroidManifest.xml with camera, microphone, storage & portrait AR flags
function patchAndroidManifest() {
  let xml = fs.readFileSync(manifestPath, 'utf8');

  const requiredEntries = [
    '<uses-permission android:name="android.permission.INTERNET" />',
    '<uses-permission android:name="android.permission.CAMERA" />',
    '<uses-permission android:name="android.permission.RECORD_AUDIO" />',
    '<uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />',
    '<uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="28" />',
    '<uses-feature android:name="android.hardware.camera" android:required="false" />',
    '<uses-feature android:name="android.hardware.camera.front" android:required="false" />',
    '<uses-feature android:name="android.hardware.microphone" android:required="false" />',
  ];

  for (const entry of requiredEntries) {
    if (!xml.includes(entry)) {
      xml = xml.replace('<application', `    ${entry}\n\n    <application`);
    }
  }

  if (!xml.includes('android:screenOrientation=')) {
    xml = xml.replace(
      'android:name=".MainActivity"',
      'android:name=".MainActivity"\n            android:screenOrientation="portrait"',
    );
  }

  if (!xml.includes('android:hardwareAccelerated=')) {
    xml = xml.replace(
      '<application',
      '<application\n        android:hardwareAccelerated="true"',
    );
  }

  fs.writeFileSync(manifestPath, xml, 'utf8');
  console.log('✓ Patched AndroidManifest.xml with camera, microphone & portrait settings.');
}

// 2. Write MainActivity.java with BridgeWebChromeClient runtime permission handling & MediaStore video saver
function writeMainActivity() {
  fs.mkdirSync(path.dirname(mainActivityPath), { recursive: true });

  const javaSource = `package app.pitchroll.doremi;

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.Toast;

import androidx.annotation.NonNull;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;

public class MainActivity extends BridgeActivity {
    private static final int MEDIA_PERMISSION_REQUEST_CODE = 2048;
    private PermissionRequest pendingWebPermissionRequest = null;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebView webView = this.bridge.getWebView();
            WebSettings settings = webView.getSettings();
            settings.setMediaPlaybackRequiresUserGesture(false);
            settings.setJavaScriptEnabled(true);
            settings.setDomStorageEnabled(true);

            // Expose native gallery/Movies saver so recorded PitchRoll videos save cleanly on Android
            webView.addJavascriptInterface(new AndroidVideoSaver(), "AndroidVideoSaver");

            // Subclass Capacitor's BridgeWebChromeClient so WebRTC camera/mic work seamlessly
            webView.setWebChromeClient(new BridgeWebChromeClient(this.bridge) {
                @Override
                public void onPermissionRequest(final PermissionRequest request) {
                    runOnUiThread(() -> handleWebPermissionRequest(request));
                }
            });
        }
    }

    private void handleWebPermissionRequest(PermissionRequest request) {
        List<String> missingPermissions = new ArrayList<>();
        for (String resource : request.getResources()) {
            if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)
                    && ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA)
                    != PackageManager.PERMISSION_GRANTED) {
                missingPermissions.add(Manifest.permission.CAMERA);
            }
            if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)
                    && ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO)
                    != PackageManager.PERMISSION_GRANTED) {
                missingPermissions.add(Manifest.permission.RECORD_AUDIO);
            }
        }

        if (missingPermissions.isEmpty()) {
            request.grant(request.getResources());
            return;
        }

        if (pendingWebPermissionRequest != null) {
            pendingWebPermissionRequest.deny();
        }
        pendingWebPermissionRequest = request;
        ActivityCompat.requestPermissions(
                this,
                missingPermissions.toArray(new String[0]),
                MEDIA_PERMISSION_REQUEST_CODE
        );
    }

    @Override
    public void onRequestPermissionsResult(
            int requestCode,
            @NonNull String[] permissions,
            @NonNull int[] grantResults
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == MEDIA_PERMISSION_REQUEST_CODE && pendingWebPermissionRequest != null) {
            PermissionRequest req = pendingWebPermissionRequest;
            pendingWebPermissionRequest = null;

            List<String> grantedResources = new ArrayList<>();
            for (String resource : req.getResources()) {
                if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)
                        && ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA)
                        == PackageManager.PERMISSION_GRANTED) {
                    grantedResources.add(resource);
                } else if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)
                        && ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO)
                        == PackageManager.PERMISSION_GRANTED) {
                    grantedResources.add(resource);
                }
            }

            if (!grantedResources.isEmpty()) {
                req.grant(grantedResources.toArray(new String[0]));
            } else {
                req.deny();
            }
        }
    }

    private class AndroidVideoSaver {
        @JavascriptInterface
        public boolean saveBase64Video(String base64Data, String fileName, String mimeType) {
            try {
                byte[] videoBytes = Base64.decode(base64Data, Base64.DEFAULT);
                String safeName = (fileName != null && !fileName.isEmpty())
                        ? fileName
                        : "pitchroll-video-" + System.currentTimeMillis() + ".webm";
                String safeMime = (mimeType != null && !mimeType.isEmpty())
                        ? mimeType.split(";")[0]
                        : "video/webm";

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.MediaColumns.DISPLAY_NAME, safeName);
                    values.put(MediaStore.MediaColumns.MIME_TYPE, safeMime);
                    values.put(
                            MediaStore.MediaColumns.RELATIVE_PATH,
                            Environment.DIRECTORY_MOVIES + "/PitchRoll"
                    );
                    ContentResolver resolver = getContentResolver();
                    Uri uri = resolver.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values);
                    if (uri == null) return false;
                    try (OutputStream out = resolver.openOutputStream(uri)) {
                        if (out == null) return false;
                        out.write(videoBytes);
                    }
                } else {
                    File moviesDir = new File(
                            Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MOVIES),
                            "PitchRoll"
                    );
                    if (!moviesDir.exists()) moviesDir.mkdirs();
                    File outFile = new File(moviesDir, safeName);
                    try (FileOutputStream fos = new FileOutputStream(outFile)) {
                        fos.write(videoBytes);
                    }
                }

                runOnUiThread(() -> Toast.makeText(
                        MainActivity.this,
                        "Saved to Movies/PitchRoll!",
                        Toast.LENGTH_LONG
                ).show());
                return true;
            } catch (Exception e) {
                runOnUiThread(() -> Toast.makeText(
                        MainActivity.this,
                        "Could not save video: " + e.getMessage(),
                        Toast.LENGTH_SHORT
                ).show());
                return false;
            }
        }
    }
}
`;

  fs.writeFileSync(mainActivityPath, javaSource, 'utf8');
  console.log('✓ Wrote MainActivity.java with WebRTC permission handler and MediaStore video saver.');
}

// 3. Copy custom PitchRoll icons into Android mipmap folders so APK shows our icon
function installAppIcons() {
  const icon512 = path.join(rootDir, 'public', 'pwa-512x512.png');
  const icon192 = path.join(rootDir, 'public', 'pwa-192x192.png');
  if (!fs.existsSync(icon512)) {
    console.warn('! Skipping icon copy: public/pwa-512x512.png not found.');
    return;
  }

  const mipmapDirs = [
    { dir: 'mipmap-mdpi', src: icon192 },
    { dir: 'mipmap-hdpi', src: icon192 },
    { dir: 'mipmap-xhdpi', src: icon192 },
    { dir: 'mipmap-xxhdpi', src: icon512 },
    { dir: 'mipmap-xxxhdpi', src: icon512 },
  ];

  for (const { dir, src } of mipmapDirs) {
    const targetDir = path.join(appResDir, dir);
    const chosenSrc = fs.existsSync(src) ? src : icon512;
    if (fs.existsSync(targetDir)) {
      for (const fileName of ['ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png']) {
        fs.copyFileSync(chosenSrc, path.join(targetDir, fileName));
      }
    }
  }

  // Set dark warm background color for adaptive launcher icon
  const bgXmlPath = path.join(appResDir, 'values', 'ic_launcher_background.xml');
  if (fs.existsSync(path.dirname(bgXmlPath))) {
    fs.writeFileSync(
      bgXmlPath,
      `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#1a130e</color>\n</resources>\n`,
      'utf8',
    );
  }
  console.log('✓ Installed custom PitchRoll launcher icons into Android mipmap resources.');
}

patchAndroidManifest();
writeMainActivity();
installAppIcons();
