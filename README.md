# 门店创作台

面向本地商家的营销文本 Demo，支持活动促销、朋友圈 / 社群、短视频口播、商品 / 服务卖点、标题 / 封面和自定义文本。可以体验生成两份候选稿、编辑改写、版本记录和内容预检。

## 离线演示

下载并解压 [离线演示 ZIP](docs/merchant-content-demo-offline.zip)，在 Edge 或 Chrome 中打开 `index.html`。下载整个仓库时，也可以直接双击 `docs/index.html`。演示使用样稿模板和虚构数据。无需 Node.js、VS Code 或 API Key。

## 在本地运行完整 Demo

在 GitHub 点 **Code → Download ZIP**，下载后解压，安装 Node.js 24 或更高版本。Windows 双击 `demo/start-demo.cmd`，浏览器会自动打开。也可以在 `demo` 文件夹打开终端。

```powershell
npm.cmd start
```

macOS 和 Linux 使用 `npm start`。浏览器打开 http://127.0.0.1:3000/ 即可。样稿模式无需密钥。需要真实生成时，在页面「模型设置」选择服务商，填自己的 API Key。

[完整 Demo 的运行说明](demo/README.md)
