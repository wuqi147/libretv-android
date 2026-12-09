#!/usr/bin/env bash
# 一次性准备 Android 构建链（Linux）：JDK 17 / Gradle 8.14.5 / Android SDK 35。
# 优先复用本机已有（~/sdk 的 JDK、~/.gradle 缓存的 Gradle、~/Android/Sdk），
# 缺失才下载到 /tmp/libretv-apk-tools。幂等，不需要 sudo，不修改系统目录。
set -euo pipefail

TOOLS="${LIBRETV_TOOLS:-/tmp/libretv-apk-tools}"
GRADLE_VER="8.14.5"
if [ -n "${ANDROID_HOME:-}" ] && [ -f "${ANDROID_HOME}/platforms/android-35/android.jar" ]; then
  SDK="$ANDROID_HOME"
elif [ -f "$HOME/Android/Sdk/platforms/android-35/android.jar" ]; then
  SDK="$HOME/Android/Sdk"
else
  SDK="/tmp/androidsdk"
fi
JDK_URL="https://corretto.aws/downloads/latest/amazon-corretto-17-x64-linux-jdk.tar.gz"
CT_URL="https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip"
GRADLE_URL="https://mirrors.cloud.tencent.com/gradle/gradle-${GRADLE_VER}-bin.zip"

mkdir -p "$TOOLS" "$SDK/cmdline-tools"

dl() { # dl <url> <dest>：短连接超时 + 多次重试，适配时断时续的网络
  local url="$1" dest="$2" i
  for i in $(seq 1 12); do
    if curl -fsSL --connect-timeout 15 --retry 2 -m 1800 -o "$dest" "$url"; then return 0; fi
    echo "下载失败（第 $i 次），5 秒后重试：$url" >&2; sleep 5
  done
  return 1
}

find_jdk_home() {
  local d
  if [ -n "${JAVA_HOME:-}" ] && [ -x "${JAVA_HOME}/bin/java" ]; then echo "$JAVA_HOME"; return 0; fi
  for d in "$HOME"/sdk/jdk-17 "$HOME"/sdk/zulu17* "$HOME"/sdk/jdk17* \
           "$TOOLS"/jdk-* "$TOOLS"/amazon-corretto-*; do
    [ -x "$d/bin/java" ] && { echo "$d"; return 0; }
  done
  return 1
}

find_gradle() {
  local g
  if [ -n "${GRADLE_BIN:-}" ] && [ -x "${GRADLE_BIN}" ]; then echo "$GRADLE_BIN"; return 0; fi
  for g in "$TOOLS/gradle-${GRADLE_VER}/bin/gradle" \
           "$HOME"/.gradle/wrapper/dists/gradle-${GRADLE_VER}-all/*/gradle-${GRADLE_VER}/bin/gradle \
           "$TOOLS"/gradle-*/bin/gradle; do
    [ -x "$g" ] && { echo "$g"; return 0; }
  done
  return 1
}

# 1) JDK 17
if ! JAVA_HOME="$(find_jdk_home)"; then
  echo "[1/3] 下载 JDK 17（Corretto）..."
  dl "$JDK_URL" "$TOOLS/jdk17.tar.gz"
  tar -xzf "$TOOLS/jdk17.tar.gz" -C "$TOOLS"
  JAVA_HOME="$(find_jdk_home)"
fi
export JAVA_HOME
export PATH="$JAVA_HOME/bin:$PATH"
java -version 2>&1 | head -2

# 2) Android SDK 35（已有则复用，缺 build-tools;35.0.0 时补装）
if [ ! -x "$SDK/cmdline-tools/latest/bin/sdkmanager" ]; then
  echo "[2/3] 下载 Android commandlinetools ..."
  dl "$CT_URL" "$TOOLS/ct.zip"
  rm -rf "$SDK/tmp_extract"
  unzip -q -o "$TOOLS/ct.zip" -d "$SDK/tmp_extract"
  mkdir -p "$SDK/cmdline-tools/latest"
  mv "$SDK/tmp_extract/cmdline-tools/"* "$SDK/cmdline-tools/latest/"
  rm -rf "$SDK/tmp_extract"
fi
if [ ! -f "$SDK/platforms/android-35/android.jar" ] || [ ! -f "$SDK/build-tools/35.0.0/aapt2" ]; then
  echo "[2/3] 安装 platforms;android-35 / build-tools;35.0.0 ..."
  ( yes 2>/dev/null || true ) | "$SDK/cmdline-tools/latest/bin/sdkmanager" \
      --sdk_root="$SDK" --licenses > "$TOOLS/licenses.log" 2>&1 || true
  "$SDK/cmdline-tools/latest/bin/sdkmanager" --sdk_root="$SDK" \
      "platform-tools" "build-tools;35.0.0" "platforms;android-35" \
      > "$TOOLS/sdkmanager.log" 2>&1
  tail -12 "$TOOLS/sdkmanager.log"
else
  echo "[2/3] Android SDK 已就绪（$SDK）"
fi

# 3) Gradle 8.14.5（优先 ~/.gradle 缓存）
if ! GRADLE_BIN="$(find_gradle)"; then
  echo "[3/3] 下载 Gradle ${GRADLE_VER}（腾讯镜像）..."
  dl "$GRADLE_URL" "$TOOLS/gradle-bin.zip"
  unzip -q -o "$TOOLS/gradle-bin.zip" -d "$TOOLS"
  GRADLE_BIN="$(find_gradle)"
fi

echo "=== 工具链就绪 ==="
echo "JAVA_HOME=$JAVA_HOME"
echo "ANDROID_HOME=$SDK"
echo "GRADLE_BIN=$GRADLE_BIN"
ls -l "$SDK/build-tools/35.0.0/aapt2" "$SDK/platforms/android-35/android.jar" "$GRADLE_BIN"
