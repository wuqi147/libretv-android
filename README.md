# LibreTV Android（本机服务版）

把 [LibreTV](https://github.com/LibreSpark/LibreTV) 封装成一个 Android App：手机本地内置 Node.js 运行时，
App 首次启动在本机 `127.0.0.1:8899` 拉起官方 LibreTV standalone 服务，再用 WebView 打开它。
**不需要任何外部服务器**，装上即可使用（搜索/播放目标源时需要手机能联网）。

- 包名：`com.wuqi.libretv`
- 版本：`1.2.3`（自有版本号，与内置上游版本分开管理）
- 内置上游：LibreTV **2.24.3** standalone（见 `libretv-install/`，SHA256 以官方 `SHA256SUMS` 为准）
- 最低系统：Android 5.0（API 21），目标 35；**仅 arm64-v8a**（Node 运行时为 aarch64 ELF）
- 许可：AGPL-3.0-or-later

> 壳层（含触屏播放改造、自动登录、DLNA 投屏、日志等）改编自开源参考实现
> [hzl790209/libretv-android-oss](https://github.com/hzl790209/libretv-android-oss)（AGPL-3.0-or-later）；
> 上游网页与服务端为 [LibreSpark/LibreTV](https://github.com/LibreSpark/LibreTV)（AGPL-3.0-or-later）；
> Node 运行时取自 Termux 的 `nodejs-lts` aarch64 构建（MIT）及其依赖库。
> 本项目不包含、不托管、不分发任何影视内容或采集接口，源由使用者自行配置。

## 首次使用

1. 把 `dist/LibreTV-1.2.3-release.apk` 拷到手机点击安装（侧载需允许「未知来源应用」）。
2. 首次启动会解压内置运行包（约数十 MB，十几秒），随后自动打开主界面，**无需输入密码**
   （客户端随机生成本机密码注入 Node 进程并自动登录，密码只在本机流转）。
3. 配置数据源：底部栏「设置」→「源管理（列表 / 测活 / 增删改）」里添加、启停、测活，
   或「订阅导入」粘贴源列表地址；也可以在设置里导入 JSON 文件
   （数组，每条含 `name`/`url`/`isAdult`）。零源首次进入时会主动引导一次。
4. 搜片看片即可。观看历史与续播进度保存在本机 WebView 数据中，覆盖安装同签名新版不会丢。
5. 可选：设置里可关闭本地服务、改填远程 LibreTV 地址（有电脑/NAS 时更省电）；
   也可在设置里自设访问密码（重启服务后生效）。

## 播放器操作（1.2.3）

进入播放后会自动亮一次控制面板，播放中 5 秒自动收起；暂停时显示紧凑条（工具可展开）。
空闲全屏不显示任何按钮或进度条（网页控制栏、粗蓝进度条、退出全屏 / 投屏、右上「⋯」全部隐藏），点一下画面才会唤出。
底部导航为内容型：首页 / 直播 / 历史 / 设置。「历史」是原生页（直读观看记录，点任意一条继续播放）。
「更多」里可重新加载本集、切清晰度/字幕、小窗播放（PiP）、锁定触控、定时关闭。

| 操作 | 效果 |
| --- | --- |
| 单击画面 | 显示 / 收起控制面板（不再误触暂停） |
| 双击画面左侧 / 右侧 | 快退 / 快进 10 秒 |
| 双击画面中间 | 播放 / 暂停 |
| 左右滑动 | 拖动进度，实时预览时间 |
| 左半屏上下滑 / 右半屏上下滑 | 亮度 / 音量 |
| 长按画面 | 按住 2 倍速，松手还原（暂停时长按唤出面板） |
| 面板播放行 | 上一集 / −10s / 播放暂停 / +10s / 下一集 |
| 面板工具行 | 选集（原生数字网格）/ 倍速（点按循环，长按更多档位）/ 画面比例 / 投屏 / 更多（网页控制栏、亮度、横竖屏、退出） |

「选集 / 上一集 / 下一集 / 倍速」直接驱动网页播放器，不整页刷新；倍速会记住并自动套用到下一集。

## 构建

环境：Linux + JDK 17 + Android SDK 35 + Gradle 8.14.5。`prepare-tools.sh` 会优先复用
本机已有工具链（`~/sdk` 的 JDK、`~/.gradle` 缓存的 Gradle、`~/Android/Sdk`），
缺失才下载到 `/tmp/libretv-apk-tools`（Corretto / 腾讯镜像 / Google）。

```bash
# 1) 准备上游 standalone 包：把官方 Release 的
#    libretv-<版本>-standalone.tar.gz 放进 libretv-install/（目录不入库）
# 2) 准备工具链（幂等）
./prepare-tools.sh
# 3) 构建 APK（有 keystore.properties 时出正式签名 release，否则回退 debug）
./build-apk.sh release        # 或 ./build-apk.sh debug
# 产物：dist/LibreTV-1.2.3-release.apk（附 SHA256）
```

构建期自动完成：下载 Termux Node 运行时并裁剪成 APK 内 `.so`、把 standalone 包打进
assets 生成 `node-runtime.json`（含 SHA256，App 靠它判断解压缓存是否失效）。

### 升级内置 LibreTV

把新版 `libretv-<版本>-standalone.tar.gz` 放进 `libretv-install/`（脚本取文件名排序最靠后的一个，
或用环境变量 `LIBRETV_STANDALONE_TAR` 指定），校验 `SHA256SUMS` 后重新构建即可。
App 端首次启动检测到运行包 SHA 变化会自动重新解压。

### 签名（重要）

- `keystore.properties` 与 `signing/libretv-release.jks` 已在本机生成，**均不入库（.gitignore）**。
- 覆盖升级必须使用同一签名，否则需卸载重装且数据清空。**请离线备份这两个文件及其密码。**

## 目录

```
libre-tv/
├─ app/src/main/
│  ├─ java/com/wuqi/libretv/         # WebView 宿主、本地服务管理、DLNA、日志
│  ├─ assets/                        # 触屏播放注入、自动登录、源导入导出、node-boot.js
│  ├─ jniLibs/arm64-v8a/             # Node ELF（构建期生成，不入库）
│  └─ assets/libretv-standalone.bin  # 官方 standalone（构建期生成，不入库）
├─ tools/prepare-node.py             # 下载并裁剪 Node 运行时与 standalone 包
├─ libretv-install/                  # 上游 standalone 原始包（不入库）
├─ prepare-tools.sh / build-apk.sh   # 工具链准备 / 一键构建
└─ dist/                             # 构建产物（不入库）
```

## 已知限制

- **仅 arm64-v8a**：32 位与 x86 设备装不上或起不来。
- 首次启动需解压运行包，耗时数十秒；之后走缓存。
- 本机服务让上游预置源（`default-sources.json`，构建期可选放入 assets）通过环境变量下发，
  但本发行版默认**不含任何预置源**，首次使用前需按上文配置一次。
- 后台运行：国产 ROM 需允许「后台运行 / 自启动」，否则切后台 Node 进程可能被回收。
- 触屏播放层（悬浮控制条等）按上游前端结构注入，上游改版后可能部分失效，
  但核心搜索/播放/直播功能不受影响（网页原生控件仍可用）。

## 许可

AGPL-3.0-or-later（见 `LICENSE`）。分发本 APK 时须附带许可证与源码获取方式；
通过网络向他人提供修改后的服务时，须按 AGPL 公开完整对应源码。
