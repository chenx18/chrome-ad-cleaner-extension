# Ad Cleaner Lite

一个可直接加载到 Chrome 的 `Manifest V3` 去广告插件原型，包含两层能力：

- `declarativeNetRequest` 静态规则：拦截常见广告域名请求
- `content script` 页面清理：隐藏通用广告元素和指定站点广告容器

当前默认策略是 `低误判优先`：

- 通用页面规则只保留低风险、强指向性的广告标记
- 模糊匹配被收敛到“激进模式”，默认关闭
- 支持页面白名单，误判敏感站点可直接跳过 DOM 隐藏

## 目录

- `manifest.json`: 插件清单
- `background.js`: 初始化默认配置，并同步网络规则开关
- `content.js`: 页面广告元素隐藏与动态节点清理
- `popup.html` / `popup.js`: 全局开关与状态面板
- `options.html` / `options.js`: 自定义通用选择器、页面白名单和指定站点规则
- `rules/base-rules.json`: 通用广告域名拦截规则

## 本地加载

1. 打开 `chrome://extensions`
2. 开启右上角“开发者模式”
3. 选择“加载已解压的扩展程序”
4. 选择目录 `e:\npm-packages\chrome-ad-cleaner-extension`

## 当前内置站点增强

- `youtube.com`
- `google.com`
- `bing.com`
- `baidu.com`
- `zhihu.com`
- `bilibili.com`
- `csdn.net`

## 低误判模式说明

- 默认只启用低风险通用选择器
- `激进模式` 关闭时，不会使用 `class*='advertisement'` 这类模糊规则
- 页面白名单只跳过页面元素隐藏，不影响网络层广告域名拦截

## 自定义站点规则格式

在高级配置里填写 JSON，例如：

```json
{
  "example.com": [
    ".sidebar-ad",
    "#sponsored"
  ],
  "news.example.com": [
    ".banner-slot"
  ]
}
```

## 校验

在目录内运行：

```powershell
npm run check
```
