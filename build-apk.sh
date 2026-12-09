#!/usr/bin/env bash
# 构建 LibreTV 安卓客户端 APK（Linux）。
# 默认构建 release：存在 keystore.properties 时用其签名，否则回退 debug 签名；
# 两种产物都拷到 dist/LibreTV-<版本>-<类型>.apk 并打印 SHA256。
# 用法：./build-apk.sh [debug|release]   （默认 release，release 无签名时自动回退 debug）
set -euo pipefail

ROOT="$(cd -P "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TOOLS="${LIBRETV_TOOLS:-/tmp/libretv-apk-tools}"
BUILD_TYPE="${1:-release}"
case "$BUILD_TYPE" in debug|release) ;; *) echo "用法: $0 [debug|release]" >&2; exit 1;; esac

GRADLE_VER="8.14.5"
if [ -n "${ANDROID_HOME:-}" ] && [ -f "${ANDROID_HOME}/platforms/android-35/android.jar" ]; then
  SDK="$ANDROID_HOME"
elif [ -f "$HOME/Android/Sdk/platforms/android-35/android.jar" ]; then
  SDK="$HOME/Android/Sdk"
else
  SDK="/tmp/androidsdk"
fi

JAVA_HOME=""
if [ -n "${JAVA_HOME:-}" ] && [ -x "${JAVA_HOME}/bin/java" ]; then :; else
  for d in "$HOME"/sdk/jdk-17 "$HOME"/sdk/zulu17* "$TOOLS"/jdk-* "$TOOLS"/amazon-corretto-*; do
    if [ -x "$d/bin/java" ]; then JAVA_HOME="$d"; break; fi
  done
fi
if [ -z "$JAVA_HOME" ]; then
  echo "缺少 JDK 17，请先执行 ./prepare-tools.sh" >&2; exit 1
fi
if [ ! -f "$SDK/platforms/android-35/android.jar" ]; then
  echo "缺少 Android SDK 35（$SDK），请先执行 ./prepare-tools.sh" >&2; exit 1
fi
GRADLE_BIN=""
if [ -n "${GRADLE_BIN:-}" ] && [ -x "${GRADLE_BIN}" ]; then :; else
  for g in "$TOOLS/gradle-${GRADLE_VER}/bin/gradle" \
           "$HOME"/.gradle/wrapper/dists/gradle-${GRADLE_VER}-all/*/gradle-${GRADLE_VER}/bin/gradle \
           "$TOOLS"/gradle-*/bin/gradle; do
    if [ -x "$g" ]; then GRADLE_BIN="$g"; break; fi
  done
fi
if [ -z "$GRADLE_BIN" ]; then
  echo "缺少 Gradle ${GRADLE_VER}，请先执行 ./prepare-tools.sh" >&2; exit 1
fi
if [ "$BUILD_TYPE" = "release" ] && [ ! -f "$ROOT/keystore.properties" ]; then
  echo "[签名] 无 keystore.properties，本次 release 回退为 debug 构建产物（自签侧载可用）"
  BUILD_TYPE="debug"
fi

export JAVA_HOME ANDROID_HOME="$SDK"
export PATH="$JAVA_HOME/bin:$PATH"
printf 'sdk.dir=%s\n' "$SDK" > "$ROOT/local.properties"

# 开源版约定：构建期移开任何本机源资产，确保 APK 不含预置源（trap 保证还原）
SOURCE_ASSETS="libretv-settings.json sources.json default-sources.json"
MOVED_ASSETS=""
restore_source_assets() {
  for f in $MOVED_ASSETS; do
    if [ -f "$ROOT/.oss-bak-$f" ]; then
      mv "$ROOT/.oss-bak-$f" "$ROOT/app/src/main/assets/$f" || true
    fi
  done
}
trap restore_source_assets EXIT INT TERM

for f in $SOURCE_ASSETS; do
  if [ -f "$ROOT/app/src/main/assets/$f" ]; then
    mv "$ROOT/app/src/main/assets/$f" "$ROOT/.oss-bak-$f"
    MOVED_ASSETS="$MOVED_ASSETS $f"
    echo "[源] 构建期移开 ${f}（开源版不含内置源）"
  fi
done
echo "[源] APK 不含任何预置源，首次启动后请在「设置 → 源管理 / 导入源」里自行配置"

# 手机本地运行时：Node ELF + 官方 standalone 包（构建期下载/准备，带缓存）
PY="${PY:-python3}"
NODE_LIB="$ROOT/app/src/main/jniLibs/arm64-v8a/libnode.so"
NODE_TAR="$ROOT/app/src/main/assets/libretv-standalone.bin"
if [ "${LIBRETV_NODE_REFRESH:-0}" = "1" ] || [ ! -f "$NODE_LIB" ] || [ ! -f "$NODE_TAR" ]; then
  echo "[Node] 准备手机本地服务运行时 ..."
  "$PY" "$ROOT/tools/prepare-node.py" || { echo "[Node] 运行时准备失败" >&2; exit 1; }
else
  echo "[Node] 运行时已缓存，跳过（LIBRETV_NODE_REFRESH=1 可强制刷新）"
fi

cd "$ROOT"
TASK="assembleDebug"
[ "$BUILD_TYPE" = "release" ] && TASK="assembleRelease"
# 用 SDK 自带 aapt2（prepare-tools 已确保 build-tools;35.0.0），避免额外拉取 AGP 的 aapt2 工件
"$GRADLE_BIN" "$TASK" --no-daemon --console=plain \
  -Pandroid.aapt2FromMavenOverride="$SDK/build-tools/35.0.0/aapt2"

APK="$ROOT/app/build/outputs/apk/$BUILD_TYPE/app-$BUILD_TYPE.apk"
if [ ! -f "$APK" ]; then
  echo "构建结束但未找到 APK：$APK" >&2; exit 1
fi
VER="$(sed -n "s/^[[:space:]]*versionName[[:space:]]*'\([^']*\)'.*/\1/p" "$ROOT/app/build.gradle" | head -1)"
[ -n "$VER" ] || VER="unknown"
mkdir -p "$ROOT/dist"
OUT="$ROOT/dist/LibreTV-${VER}-${BUILD_TYPE}.apk"
cp "$APK" "$OUT"
echo "=== 产物 ==="
ls -lh "$OUT"
sha256sum "$OUT"
