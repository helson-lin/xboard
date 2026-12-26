# XBoard 移动端客户端（Expo / React Native）

独立于 Web 前端的原生移动端客户端，支持配置多台 XBoard 后端服务地址（局域网 / Tailscale / HTTPS），采用纯白/深色跟随系统的极简画廊风格与竖向跟手滑切（类似刷抖音）浏览设计灵感。

## 功能

- **底部 4 Tab 导航**：`刷设计`（全屏竖滑灵感流）/ `发现`（双列画廊 + 搜索 + 标签横轨）/ `入库`（粘贴 X 链接与任务进度）/ `我的`（多服务器管理 + 主题与静音设置）。
- **多服务器管理**：首次启动填写后端地址（可填 `http://192.168.x.x:8765`、`http://100.x.x.x:8765` 或 HTTPS 域名），支持「测试连接」、延迟显示与 Token 状态校验，多台服务器随时切换。
- **竖滑刷设计**：原生全屏分页滑切，接近末尾自动加载更多；切换底部 Tab 自动暂停视频，返回保持浏览位置；视频滑入自动静音循环播放，点一次开声后跨视频保留偏好。
- **双列发现与筛选**：双列网格快速浏览全部藏品，点击任意卡片直达对应竖滑详情页；支持关键词搜索、媒体类型、主题标签与排序筛选。
- **多图横滑与详情**：多图推文支持左右横滑 + 底部缩略条联动；底部画签展示作者（点击筛选）、主题标签与核心参数，点「展开全文」查看完整文案与快捷操作。
- **快速入库（选填 API Token）**：配置 Token 后可一键粘贴剪贴板 X 链接提交下载、按状态筛选近期任务并重试失败任务；留空则为只读浏览模式。
- **保存素材**：原生端保存原图/视频到系统相册（权限不足时自动回退系统分享），Web 预览端直接触发下载。

## 快速开始

```bash
cd mobile
npm install
npx expo start --lan
```

1. 手机安装 **Expo Go**（iOS App Store / Android Google Play）。
2. 确保手机与电脑处于同一局域网（或已连接 Tailscale）。
3. 扫描终端二维码即可在真机上体验。
4. 在应用内填入你的 XBoard 后端地址（例如 `http://192.168.6.223:8765`），如需在手机端粘贴链接入库，选填后台设置的 **API Token**。

> 注意：若你的机器无法访问 `registry.npmjs.org`，安装依赖前可设置：
>
> - PowerShell: `$env:NPM_CONFIG_REGISTRY = "https://registry.npmmirror.com"`
> - bash: `export NPM_CONFIG_REGISTRY=https://registry.npmmirror.com`

## 打包独立 APK（EAS Cloud Build）

```bash
npm install -g eas-cli
eas login
cd mobile
eas build -p android --profile preview
```

生成的安装包配置位于 [eas.json](eas.json)，Android 已开启 `usesCleartextTraffic` 以直连局域网 / Tailscale `http://` 服务；iOS 已配置 `NSAllowsArbitraryLoads`。
