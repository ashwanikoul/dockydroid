#!/usr/bin/env bash
set -euo pipefail

# ============================================================================
# DockyDroid — Reproducible Android Release APK Builder (Zero Gradle Download!)
# Uses Android SDK build-tools (aapt2, d8, zipalign, apksigner) + JDK 17.
# Output: dist/dockydroid-v1.0.0-release.apk
# ============================================================================

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
ANDROID_DIR="${ROOT_DIR}/android"
APP_DIR="${ANDROID_DIR}/app/src/main"
BUILD_DIR="${ANDROID_DIR}/build"
DIST_DIR="${ROOT_DIR}/dist"

# Auto-detect JDK 17+ and Android SDK
export JAVA_HOME="${JAVA_HOME:-/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home}"
export ANDROID_SDK_ROOT="${ANDROID_SDK_ROOT:-/opt/homebrew/share/android-commandlinetools}"
BUILD_TOOLS="${ANDROID_SDK_ROOT}/build-tools/34.0.0"
PLATFORM_JAR="${ANDROID_SDK_ROOT}/platforms/android-34/android.jar"

JAVAC="${JAVA_HOME}/bin/javac"
KEYTOOL="${JAVA_HOME}/bin/keytool"
AAPT2="${BUILD_TOOLS}/aapt2"
D8="${BUILD_TOOLS}/d8"
ZIPALIGN="${BUILD_TOOLS}/zipalign"
APKSIGNER="${BUILD_TOOLS}/apksigner"

KEYSTORE="${DOCKY_KEYSTORE:-${ANDROID_DIR}/dockydroid-release.jks}"
KEY_ALIAS="${DOCKY_KEY_ALIAS:-dockydroid}"
KEY_PASS="${DOCKY_KEY_PASS:-dockydroid-release-2026}"

echo "[1/7] Refreshing single-file web bundle and PNG icons..."
python3 "${ROOT_DIR}/scripts/build_singlefile.py"
python3 "${ROOT_DIR}/scripts/generate_icons.py"
cp "${DIST_DIR}/dockydroid-standalone.html" "${APP_DIR}/assets/dockydroid.html"

echo "[2/7] Preparing clean build workspace..."
rm -rf "${BUILD_DIR}"
mkdir -p "${BUILD_DIR}/res_flat" "${BUILD_DIR}/gen" "${BUILD_DIR}/classes" "${BUILD_DIR}/dex" "${DIST_DIR}"

echo "[3/7] Compiling Android resources with aapt2..."
"${AAPT2}" compile --dir "${APP_DIR}/res" -o "${BUILD_DIR}/res_flat/resources.zip"

"${AAPT2}" link \
  -I "${PLATFORM_JAR}" \
  --manifest "${APP_DIR}/AndroidManifest.xml" \
  -A "${APP_DIR}/assets" \
  --java "${BUILD_DIR}/gen" \
  --min-sdk-version 24 \
  --target-sdk-version 34 \
  --version-code 3 \
  --version-name "1.0.2" \
  -o "${BUILD_DIR}/app-unaligned.apk" \
  "${BUILD_DIR}/res_flat/resources.zip"

echo "[4/7] Compiling Java sources (JDK 17 -> Java 8 bytecode)..."
"${JAVAC}" --release 8 \
  -classpath "${PLATFORM_JAR}" \
  -d "${BUILD_DIR}/classes" \
  "${BUILD_DIR}/gen/com/dockydroid/hub/R.java" \
  "${APP_DIR}/java/com/dockydroid/hub/MainActivity.java"

echo "[5/7] Converting bytecode to Android DEX with d8..."
"${D8}" --release --min-api 24 \
  --lib "${PLATFORM_JAR}" \
  --output "${BUILD_DIR}/dex" \
  $(find "${BUILD_DIR}/classes" -name "*.class")

echo "[6/7] Packaging classes.dex & zipaligning APK..."
python3 -c "
import zipfile, pathlib
apk = pathlib.Path('${BUILD_DIR}/app-unaligned.apk')
dex = pathlib.Path('${BUILD_DIR}/dex/classes.dex')
with zipfile.ZipFile(apk, 'a', compression=zipfile.ZIP_DEFLATED) as zf:
    zf.write(dex, 'classes.dex')
"

"${ZIPALIGN}" -f -p 4 \
  "${BUILD_DIR}/app-unaligned.apk" \
  "${BUILD_DIR}/app-aligned.apk"

echo "[7/7] Signing distributable release APK (v1 + v2 + v3 signatures)..."
if [ ! -f "${KEYSTORE}" ]; then
  "${KEYTOOL}" -genkeypair -v \
    -keystore "${KEYSTORE}" \
    -alias "${KEY_ALIAS}" \
    -keyalg RSA \
    -keysize 2048 \
    -validity 10000 \
    -storepass "${KEY_PASS}" \
    -keypass "${KEY_PASS}" \
    -dname "CN=DockyDroid, OU=FamilyHub, O=DockyDroid, L=Local, ST=CA, C=US"
fi

FINAL_APK="${DIST_DIR}/dockydroid-v1.0.2-release.apk"
"${APKSIGNER}" sign \
  --ks "${KEYSTORE}" \
  --ks-key-alias "${KEY_ALIAS}" \
  --ks-pass "pass:${KEY_PASS}" \
  --key-pass "pass:${KEY_PASS}" \
  --out "${FINAL_APK}" \
  "${BUILD_DIR}/app-aligned.apk"

echo "Verifying APK signature..."
"${APKSIGNER}" verify --print-certs "${FINAL_APK}"

echo "SUCCESS: Distributable APK built at ${FINAL_APK}"
ls -lh "${FINAL_APK}"
