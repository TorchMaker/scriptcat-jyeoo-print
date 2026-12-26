# B站广告去除（ScriptCat / Tampermonkey 油猴脚本）

一个用于净化 B 站（bilibili.com）页面的油猴脚本：隐藏右侧推荐、推广视频、直播卡片、播放页广告，
并在隐藏广告后**连同外层栅格单元一起收起**，避免页面上留下空白占位。

- 脚本文件：[`bilibili-ad-overlay.js`](./bilibili-ad-overlay.js)
- 当前版本：1.4.0
- 许可：MIT（见 [LICENSE](./LICENSE)）

## 功能

- 隐藏首页右侧推荐卡片
- 隐藏直播卡片
- 隐藏推广视频（封面右下角小火箭 / `cm.bilibili.com` 中转链接）
- 隐藏统计区标有「广告 / 推广 / 赞助 / AD」的视频卡片（含搜索页封面遮罩 `--stats--ad` 的新版广告卡）
- 隐藏课堂 / 课程推广卡片（底栏课堂图标 +「共 xx 课时」，链接跳转 `/cheese/play/`）
- 隐藏播放页横幅、浮动广告、右下推广与活动横幅
- 隐藏广告时连带收起外层栅格单元与空壳容器，不留空白（搜索页 `.col_3`、首页 `.feed-card` 等）
- 滚动到底部时自动补加载视频，等待骨架屏渲染完成后再计数
- 内置配置面板，所有开关可即时生效、即时恢复

## 安装

1. 安装脚本管理器：[ScriptCat](https://scriptcat.org/) 或 [篡改猴 Tampermonkey](https://www.tampermonkey.net/)
2. 安装脚本，任选其一：
   - 打开仓库中的 `bilibili-ad-overlay.js` 原始文件地址，由脚本管理器接管安装：
     `https://raw.githubusercontent.com/TorchMaker/scriptcat-jyeoo-print/main/bilibili-ad-overlay.js`
   - 或复制 `bilibili-ad-overlay.js` 全文，在脚本管理器中新建脚本粘贴保存
3. 打开 / 刷新 B 站页面即可生效

脚本头部已声明 `@updateURL` / `@downloadURL`，脚本管理器会按仓库 `main` 分支的该文件检查更新。

## 配置

在脚本管理器的脚本菜单中点击「B站广告去除 - 配置」打开配置面板：

| 配置项 | 说明 |
| --- | --- |
| 隐藏右侧推荐（直播、赛事、番剧等） | 隐藏首页右侧推荐类卡片 |
| 隐藏直播卡片 | 隐藏直播卡片 |
| 隐藏推广视频（封面右下角小火箭） | 按小火箭图标 / 推广中转链接识别 |
| 隐藏标有「广告/推广/赞助」的视频卡片 | 按统计区文案、`--stats--ad` 类、`ad-feedback-entry` 识别 |
| 隐藏课堂/课程推广卡片（底部「课程·共 xx 课时」） | 按课堂图标、课时文案、`/cheese/play/` 链接识别 |
| 隐藏播放页横幅、浮动和推荐流广告 | 播放页相关广告位 |
| 到底后额外加载视频数（0=关闭） | 默认 10，滚动到底补偿加载数量 |
| 输出调试日志（控制台） | 默认关闭，排查问题时打开 |

关闭任意开关会立即恢复对应内容，无需刷新页面。

## 实现要点

- 统一调度：DOM 变化（MutationObserver）、滚动、定时检查共用一个防抖队列，避免多套监测互相打架。
- 隐藏标记：命中元素写入 `data-bili-ad-helper` 记录来源（`sidebar` / `live` / `player` / `ad-text` / `course` / `promotion` / `empty`），支持按功能单独恢复。
- 精准隐藏层级：`getCardHideTarget()` 从卡片内层向上找到「最多只包含 1 个视频卡片」的最外层容器，
  搜索页因此命中 `.col_3` 栅格单元而不是 `.bili-video-card`，隐藏后不留空位。
- 课程卡识别：只认课堂图标、课时文案与 `/cheese/play/` 链接，标题里出现「课程」二字的普通视频不会被误删。
- 空白兜底：广告隐藏后若外层容器已无可见内容（`innerText` 为空且无可见图片/视频，骨架屏除外），
  连同容器一起收起，最多向上 2 层；每轮清理前先恢复上一轮的空容器再重新判断。
- 评论区保护：所有清理逻辑都不会进入评论区。
- 骨架屏识别：封面真实地址与标题都存在才视为「已渲染」，避免误伤加载中的占位卡片。

## 已知说明

- 页面选择器基于 2026 年 B 站现有结构实测（如搜索页 `.video-list.row > .col_3 > .bili-video-card`），
  B 站改版后可能需要在 `SIDEBAR_SELECTOR` / `CARD_CELL_SELECTOR` / `PLAYER_AD_SELECTOR` 等处补充选择器。
- 新版首页右侧推荐为 `.recommended-swipe > .bili-video-card`，与旧的 `.floor-single-card` / `.bili-card` 选择器不同，
  当前不会被隐藏（属漏删，不会造成留白）。

## 文件结构

```
bilibili-ad-overlay.js   油猴脚本主文件
LICENSE                  MIT 许可证
README.md                说明文档
```

## 许可

[MIT](./LICENSE) © TorchMaker
