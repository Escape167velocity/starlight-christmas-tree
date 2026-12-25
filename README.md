# 星愿圣诞

[打开互动圣诞树](https://escape167velocity.github.io/starlight-christmas-tree/)

轻点画面让星光散开，再点一次聚成圣诞树。左右滑动或拖动可以旋转树身。也可以按空格切换聚散、按左右方向键旋转，或选择「播放演示」。

## 微信分享

[打开竖版贺卡](https://escape167velocity.github.io/starlight-christmas-tree/wechat.jpg)，将图片保存到手机后发给好友。长按图中的二维码即可进入互动页面。也可以通过网页右上角的分享按钮复制网址。

<a href="docs/wechat.jpg"><img src="docs/wechat.jpg" alt="星愿圣诞微信贺卡" width="300"></a>

## 手势控制

选择「开启手势控制」并允许浏览器访问摄像头。放下手约一秒，让相机拍到静止背景，然后在脸侧举起一只手。

| 动作 | 效果 |
| --- | --- |
| 张开五指 | 星光散开 |
| 握拳 | 粒子成树 |
| 左右移动 | 旋转树身 |

识别使用背景差分和手掌轮廓分析。尽量保持光线稳定，让手与背景形成色差。跟踪不稳时，放下手并在预览框中重新校准。相机只在用户主动开启后使用。画面由浏览器即时处理，不保存、不上传，不请求麦克风权限。

内置浏览器限制相机时，可以在手机系统浏览器中打开，也可以直接用触屏。页面加载后无需连接外部资源。

## 本地运行与维护

双击 `docs/index.html` 即可运行。文件已经包含样式、脚本和分享二维码。浏览器优先使用 WebGL，无法使用时退回 Canvas 2D。

修改 `src/` 后，在仓库根目录使用 Node.js 运行以下命令。无需安装 npm 包。

```sh
node tests/hand.cjs
node build.cjs
node build.cjs --check
```

第一条命令用合成画面测试手掌位置、张手与握拳、肤色和遮挡干扰。第二条生成单文件网页。第三条核验发布文件和源码一致。将改动和生成的 `docs/index.html` 一起提交并推送到主分支。GitHub Pages 发布 `main` 分支的 `/docs` 目录。

分享地址保存在 `src/site.json`，对应二维码是 `src/share-qr.png`。更换域名时请同时更新地址、二维码和带码贺卡 `docs/wechat.jpg`，重新生成网页并扫码验证。
