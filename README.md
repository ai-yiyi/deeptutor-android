# DeepTutor Android

DeepTutor 的安卓客户端（Expo / React Native），作为**远程客户端**连接本机或服务器上的 DeepTutor 后端，复用 Web 端同一套 `/ws` turn 协议（v2.0）。不包含 Python 核心代码。

## 前置条件

- Node.js 20+
- 一个正在运行的 DeepTutor 后端（`deeptutor serve --port 8000`）
- 安卓真机 + [Expo Go](https://expo.dev/go) App，或 Android 模拟器

> 本机无需 Android Studio / Java / SDK：用 Expo Go 扫码即可运行；打 APK 用 EAS 云端构建。

## 运行

```bash
npm install
npm start
```

终端会打印一个二维码：
- 真机：用 Expo Go 扫码（手机与电脑需在同一局域网）
- 模拟器：按 `a` 在 Android 模拟器打开
- 没有模拟器也没有真机：按 `w` 用浏览器预览 UI

## 连接后端

打开 App → **设置**：

| 项 | 说明 |
| --- | --- |
| 服务器地址 | 后端地址，如 `http://192.168.1.10:8000`；安卓模拟器填 `http://10.0.2.2:8000`；真机请填电脑局域网 IP，不能用 `localhost` |
| 访问 Token | 后端开启鉴权时，填 Web 端登录后拿到的 JWT；留空时若后端要求鉴权会被拒绝（4001） |
| 默认能力 | `chat` / `deep_solve` / `deep_research` / `deep_question` |

设置持久化在设备本地 `AsyncStorage`。

## 已实现功能

- 与后端建立 WebSocket 连接，自动重连（指数退避 250ms→8s）
- `start_turn` 发起对话，`content` 事件流式渲染，`done` 收尾
- 按 `seq` 排序与去重，缺失帧触发 `resume_from` 回放
- 会话保持（沿用 `session_id` 追问）、新对话重置
- 停止生成（`cancel_turn`）、心跳保活（30s `ping`）
- 协议错误 / 命令拒绝的提示

## 项目结构

```
App.tsx                     主界面：聊天 + 设置切换、消息状态
src/protocol/
  types.ts                  协议类型（对齐 web/contracts/generated/turn-protocol.ts）
  commands.ts               start_turn / resume_from / cancel_turn / ping 构造
  parse.ts                  服务端事件解析与校验
  parse.test.ts             协议层冒烟测试
src/services/
  TurnClient.ts             WebSocket 客户端（精简版 TurnRuntimeClient）
  config.ts                 连接配置持久化
src/components/
  ChatMessage.tsx           消息气泡
  SettingsView.tsx          设置页
```

## 打包 APK（云端 EAS，无需本地 SDK）

```bash
npm install -g eas-cli
eas login            # 用 ai-yiyi 账号
eas build -p android --profile preview
```

构建完成后下载 APK 安装即可；也可在 EAS 控制台得到安装二维码。

## 与 Web 端的差异（已知限制）

当前版本是核心对话 MVP，尚未移植：附件上传、知识库/技能/记忆引用、音频、可视化等能力专属 UI。这些能力在后端已支持，可通过 `config` 扩展逐步补齐。

## 分支

- 仓库：`ai-yiyi/deeptutor-android`（独立仓库，不修改上游 HKUDS/DeepTutor）
- 当前开发分支：`feature/android-app`
