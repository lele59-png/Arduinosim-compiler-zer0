import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const androidDir = path.join(root, 'android');

if (!fs.existsSync(androidDir)) {
  console.log('[sync-android-native] No android/ directory present yet; skipping.');
  process.exit(0);
}

const kotlinSrcDir = path.join(root, 'assets', 'android-native', 'java', 'com', 'zer0', 'arduinosimdroid');
const kotlinDstDir = path.join(androidDir, 'app', 'src', 'main', 'java', 'com', 'zer0', 'arduinosimdroid');

fs.mkdirSync(kotlinDstDir, { recursive: true });
for (const file of fs.readdirSync(kotlinSrcDir)) {
  if (file.endsWith('.kt') || file.endsWith('.java')) {
    fs.copyFileSync(path.join(kotlinSrcDir, file), path.join(kotlinDstDir, file));
    console.log(`[sync-android-native] Copied ${file} -> android/app/src/main/java/com/zer0/arduinosimdroid/${file}`);
  }
}

// Remove Capacitor's default Java MainActivity so MainActivity.kt does not collide
const legacyJavaMain = path.join(kotlinDstDir, 'MainActivity.java');
if (fs.existsSync(legacyJavaMain)) {
  fs.unlinkSync(legacyJavaMain);
  console.log('[sync-android-native] Removed legacy MainActivity.java in favor of MainActivity.kt');
}

// Inject Kotlin Gradle plugin into android/build.gradle if missing
const rootGradlePath = path.join(androidDir, 'build.gradle');
if (fs.existsSync(rootGradlePath)) {
  let rootGradle = fs.readFileSync(rootGradlePath, 'utf8');
  if (!rootGradle.includes('kotlin-gradle-plugin')) {
    rootGradle = rootGradle.replace(
      /(classpath\s+['"]com\.android\.tools\.build:gradle:[^'"]+['"])/,
      `$1\n        classpath "org.jetbrains.kotlin:kotlin-gradle-plugin:2.0.21"`
    );
    fs.writeFileSync(rootGradlePath, rootGradle, 'utf8');
    console.log('[sync-android-native] Added kotlin-gradle-plugin to android/build.gradle');
  }
}

// Enable kotlin-android plugin + stdlib + Java 21 jvmTarget in android/app/build.gradle
const appGradlePath = path.join(androidDir, 'app', 'build.gradle');
if (fs.existsSync(appGradlePath)) {
  let appGradle = fs.readFileSync(appGradlePath, 'utf8');
  if (!appGradle.includes("apply plugin: 'kotlin-android'") && !appGradle.includes('id \'kotlin-android\'')) {
    appGradle = appGradle.replace(
      "apply plugin: 'com.android.application'",
      "apply plugin: 'com.android.application'\napply plugin: 'kotlin-android'"
    );
  }
  if (!appGradle.includes('kotlinOptions')) {
    appGradle = appGradle.replace(
      /(compileSdk\s+[^\n]+\n)/,
      `$1    compileOptions {\n        sourceCompatibility JavaVersion.VERSION_21\n        targetCompatibility JavaVersion.VERSION_21\n    }\n    kotlinOptions {\n        jvmTarget = '21'\n    }\n`
    );
  }
  if (!appGradle.includes('kotlin-stdlib')) {
    appGradle = appGradle.replace(
      /dependencies\s*\{/,
      `dependencies {\n    implementation "org.jetbrains.kotlin:kotlin-stdlib:2.0.21"`
    );
  }
  fs.writeFileSync(appGradlePath, appGradle, 'utf8');
  console.log('[sync-android-native] Configured kotlin-android in android/app/build.gradle');
}

// Inject Bluetooth Classic + BLE + Sensor + Audio permissions into AndroidManifest.xml
const manifestPath = path.join(androidDir, 'app', 'src', 'main', 'AndroidManifest.xml');
if (fs.existsSync(manifestPath)) {
  let manifest = fs.readFileSync(manifestPath, 'utf8');
  const entries = [
    '<uses-permission android:name="android.permission.BLUETOOTH" android:maxSdkVersion="30" />',
    '<uses-permission android:name="android.permission.BLUETOOTH_ADMIN" android:maxSdkVersion="30" />',
    '<uses-permission android:name="android.permission.BLUETOOTH_SCAN" />',
    '<uses-permission android:name="android.permission.BLUETOOTH_CONNECT" />',
    '<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />',
    '<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />',
    '<uses-permission android:name="android.permission.ACCESS_WIFI_STATE" />',
    '<uses-permission android:name="android.permission.RECORD_AUDIO" />',
    '<uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />',
    '<uses-feature android:name="android.hardware.bluetooth" android:required="false" />',
    '<uses-feature android:name="android.hardware.bluetooth_le" android:required="false" />',
  ];
  const missing = entries.filter((line) => {
    const nameMatch = line.match(/android:name="([^"]+)"/);
    return nameMatch && !manifest.includes(nameMatch[1]);
  });
  if (missing.length > 0) {
    manifest = manifest.replace(
      '</manifest>',
      `    ${missing.join('\n    ')}\n</manifest>`
    );
    fs.writeFileSync(manifestPath, manifest, 'utf8');
    console.log(`[sync-android-native] Added ${missing.length} Bluetooth/sensor/updater permissions to AndroidManifest.xml`);
  }
}

// Ensure FileProvider file_paths.xml exposes external-files-path for in-app APK installer
const filePathsPath = path.join(androidDir, 'app', 'src', 'main', 'res', 'xml', 'file_paths.xml');
if (fs.existsSync(filePathsPath)) {
  let xml = fs.readFileSync(filePathsPath, 'utf8');
  if (!xml.includes('external-files-path')) {
    xml = xml.replace(
      '</paths>',
      '    <external-files-path name="my_external_files" path="." />\n    <files-path name="my_files" path="." />\n    <cache-path name="my_cache" path="." />\n</paths>'
    );
    fs.writeFileSync(filePathsPath, xml, 'utf8');
    console.log('[sync-android-native] Added external-files-path to file_paths.xml');
  }
}

