<p align="center">
  <img src="docs/images/icon.png" width="108" alt="">
</p>

<h1 align="center">Janus-WebOTA</h1>

<p align="center">
  用蓝牙给智能手表安装、更新和修复 <a href="https://github.com/JanusOS-Project/JanusOS">JanusOS</a> 的网页。
</p>

<p align="center">
  <a href="https://github.com/JanusOS-Project/Janus-WebOTA/actions/workflows/pages.yml"><img src="https://github.com/JanusOS-Project/Janus-WebOTA/actions/workflows/pages.yml/badge.svg?branch=main" alt="Pages"></a>
  <a href="https://github.com/JanusOS-Project/JanusOS/releases/latest"><img src="https://img.shields.io/github/v/release/JanusOS-Project/JanusOS?label=JanusOS" alt="JanusOS 的最新版本"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-GPL--3.0--only-blue" alt="许可：GPL-3.0-only"></a>
</p>

<p align="center">
  <a href="README.md">English</a> · <b>简体中文</b>
</p>

<p align="center">
  <a href="https://janusos-project.github.io/Janus-WebOTA/"><b>打开网页</b></a> ·
  <a href="#没有手表也能试">没有手表也能试</a> ·
  <a href="#工作原理">工作原理</a> ·
  <a href="#文档">文档</a> ·
  <a href="https://github.com/JanusOS-Project/JanusOS/blob/main/docs/known-issues.md">已知问题</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/page-zh-dark.png">
    <img src="docs/images/page-zh-light.png" width="880" alt="第一次安装时的网页：左边是步骤，中间是六位数字，右边的手表显示同样的数字，并询问是否允许连接">
  </picture>
</p>

用 Chrome 或 Edge 打开网页，选好手表，跟着步骤做就行。电脑和手机上都不用装软件，手表也不用拆。

> [!WARNING]
> **装好以后，不拆开手表就换不回原来的系统。** 第一次安装会清掉原来的系统和数据。请先看[装之前要知道的事](#装之前要知道)。

## 功能

- **第一次安装、更新和修复**都在这一个网页里。手表已经有 JanusOS 的话，该更新还是该修复，网页自己会判断。
- **你不同意，谁也连不上。** 网页和手表显示同样的六位数字，你点允许以后，传输的内容都是[加密](docs/design.md#the-number)的。
- **断了会接着来。** 连接断开后，网页会自己重连，把安装包从头再发一遍。
- **每次写入前都先检查。** 手表或安装包只要有一点[没有确认清楚](docs/design.md#nothing-is-written-while-something-is-unknown)，就什么都不写。
- **可以先备份**，备份存在你自己的电脑或手机上。
- **保护隐私。** 从手表读到的东西只留在你的浏览器里。不用注册，也不收集任何信息。
- **代码容易读。** 只有普通的 HTML、CSS 和 JavaScript，没有依赖，也不用编译。
- **中文和英文**，电脑和手机都能用，有浅色和深色。

## 支持的手表

| 手表 | 状态 |
| --- | --- |
| HK10 Pro Max+ | **支持** |
| HK10 Pro Max | 网页认得它，但 JanusOS 还没有给它的版本 |
| HK10 ULTRA3 | 网页认得它，但 JanusOS 还没有给它的版本。在那之前，可以用网页[把它的系统备份下来](docs/design.md#a-watch-the-page-does-not-know) |
| 其他用 SF32LB52 芯片的手表 | 还没有 JanusOS。可以用网页[把它的系统备份下来](docs/design.md#a-watch-the-page-does-not-know)，适配一款手表就从这一步开始 |

看手表的蓝牙名字就能分清是哪款 HK10：末尾有加号的是 Pro Max+。

## 安装 JanusOS

要准备手表、充电器，还有电脑或安卓手机上的 Chrome 或 Edge。iPhone 和 iPad 的浏览器没有网页蓝牙，用不了。

1. 把手表放上充电器，电量至少 50%，并断开它和手机的连接。
2. 打开 **[janusos-project.github.io/Janus-WebOTA](https://janusos-project.github.io/Janus-WebOTA/)**，跟着步骤做。不备份的话大约 10 分钟。
3. 网页和手表都显示数字时，两边一样才在手表上点允许。

以后更新也用这个网页。它会分别列出 JanusOS 和引导器（Janus Boot Manager）的新版本，点一次就都更新。JanusOS 打不开时，按住表冠和下键，让手表进入引导器，再在网页上选**更新或修复**。

### 装之前要知道

- **备份只能拆开手表、接上线才能放回去。** 做一份备份要半个多小时。
- **装完之前，手表别离开充电器，网页别关。**
- **JanusOS 还很新**，功能比原来的系统少。还缺什么，见它的[已知问题](https://github.com/JanusOS-Project/JanusOS/blob/main/docs/known-issues.md)（英文）。
- **不提供任何担保**，风险自己承担。

JanusOS 还不支持的手表，什么都不会清掉：备份完，由你决定要不要放回原来的系统。

## 没有手表也能试

演示页就是同一个网页，连的是一块假手表。旁边有个面板，可以让连接断开、让电量不足，等等：

```sh
git clone https://github.com/JanusOS-Project/Janus-WebOTA.git
cd Janus-WebOTA
python3 -m http.server 8000
```

然后打开 <http://localhost:8000/test/demo/>。

想在自己电脑上运行真正的网页，用 JanusOS 公开发布的版本，需要 Node 26 或更新的版本：

```sh
.github/ci.sh site                  # 下载发布的版本，生成网站
node tools/serve.mjs 8080 out/site
```

然后打开 <http://localhost:8080/>。

## 工作原理

手表上有两个程序，每次运行其中一个：**JanusOS**，和引导器 **Janus Boot Manager**（JBM）。第一次安装时，网页先把 JBM 发到手表上。之后每次装 JanusOS，都由 JBM 接收、检查和启动。所以 JanusOS 打不开时，手表也能修。

- **库只管手表，网页只管用户。** [`lib/`](lib/) 负责协议和各种规则，不用浏览器的任何功能，所以 [Janus-App](https://github.com/JanusOS-Project/Janus-App) 用的也是这几个文件。
- **下一步显示什么，只由一处决定**，各个画面只负责显示。
- **网页只访问自己的网址。** 固件就放在网页旁边，每个安装包发出去之前都要核对 SHA-256。
- **每条消息都可能出错。** [测试](AGENTS.md#test)会在每一条消息上制造故障，再检查手表最后是什么状态。

| 目录 | 内容 |
| --- | --- |
| [`lib/`](lib/) | 协议、加密的会话、安装的顺序和规则 |
| [`page/`](page/) | 网页：流程、画面，还有两种语言的文字 |
| [`tools/`](tools/) | 下载发布的版本、检查，再生成网站 |
| [`test/`](test/) | 假手表、测试和[演示页](test/demo/) |
| [`docs/`](docs/) | 为什么这样做 |

## 文档

这几份文档是英文的。

| 你想 | 看这份 |
| --- | --- |
| 了解网页怎么工作，为什么这样做 | [How the page works](docs/design.md) |
| 在自己的 App 里安装 JanusOS | [Using the library](docs/library.md) |
| 自己发布这个网页 | [Publishing the page](docs/publishing.md) |
| 修改代码 | [Working on the page](AGENTS.md) |

## 参与

欢迎报告问题、改进翻译、提交代码，也欢迎告诉我们别的手表的情况。

- 遇到问题，请提一个 [issue](https://github.com/JanusOS-Project/Janus-WebOTA/issues)，写上网页显示的代码，还有页面底部的版本号。
- 有别的 SF32LB52 芯片的手表？用网页把它的系统备份下来。最后网页会给你一段文字，可以直接用来提 issue。备份文件本身不要上传，里面有个人数据。
- 提交 pull request 之前，请先看[规矩](AGENTS.md)，并跑一遍测试：

  ```sh
  .github/ci.sh test    # 库、流程和工具
  .github/ci.sh page    # 在无界面的 Chrome 里走遍所有画面
  .github/ci.sh demo    # 演示页，也在 Chrome 里
  ```

- 提交时用 `git commit -s` 签名。

## Janus 的几个项目

| 项目 | 是什么 |
| --- | --- |
| [JanusOS](https://github.com/JanusOS-Project/JanusOS) | 手表的系统，和它的引导器 |
| [Janus-App](https://github.com/JanusOS-Project/Janus-App) | 安卓 App |
| **Janus-WebOTA** | 给手表安装、更新和修复系统的网页 |

## 许可

Janus-WebOTA 是自由软件，使用 [GPL-3.0-only](LICENSE) 许可。[`page/fonts/`](page/fonts/) 里的字体各有自己的许可，放在旁边。
