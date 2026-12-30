# Janus Setup

[中文](#janus-安装)

The web page that installs [JanusOS](https://github.com/JanusOS-Project/JanusOS) on a smartwatch over Bluetooth. It
does the first install, updates JanusOS, and repairs a watch whose JanusOS does not start. It speaks English and
Chinese.

## Your watch

| Watch | |
| --- | --- |
| HK10 Pro Max+ | Yes |
| HK10 Pro Max | The page knows it, but there is no release for it yet |
| Another watch with an SF32LB52 chip | No JanusOS yet. The page can back its system up, so that you can help to add it |

The Bluetooth name of the watch tells which one it is: the plus sign is at its end.

You need Chrome or Edge on a computer or an Android phone, the charger, and at least 50% battery in the watch.
iPhones and iPads do not have Web Bluetooth.

## Before you install

- **There is no way back without opening the watch.** The original system and its data are erased. The page offers a
  backup first, but the backup can only be put back by wire. For another watch nothing is erased: you decide after the
  backup whether the original system goes back.
- Leave the watch on its charger and the page open until it is done.
- JanusOS is young and does less than the original system. It has watch faces, an app launcher, settings, a power
  menu, and panels for the battery and the phone.
- It comes with no warranty. You do this at your own risk.

If the connection breaks, the page connects again and sends the package from its start. If JanusOS does not start, hold
the crown and the lower key to open the setup helper on the watch, and choose the repair on the page.

The first time, the watch and the page show the same six digits. Allow the connection on the watch only if they match.

## Run it yourself

You need Node 26 and the files of a JanusOS release. There is nothing to install or build.

```sh
node tools/firmware.mjs /path/to/release
node tools/serve.mjs 8080
```

Open <http://localhost:8080/>.

```sh
.github/ci.sh test    # the library, the flow and the tools
.github/ci.sh page    # the page in a headless Chrome, at a made-up watch
.github/ci.sh demo    # the page to try without a watch, in Chrome too
```

- [How it works, and why](docs/design.md)
- [Use the library in an app](docs/library.md)
- [Publish the page](docs/publishing.md)
- [Rules for changes](AGENTS.md)

## License

[GPL-3.0-only](LICENSE). The fonts in `page/fonts/` have their own licenses beside them.

---

# Janus 安装

用蓝牙给智能手表装 [JanusOS](https://github.com/JanusOS-Project/JanusOS) 的网页。第一次安装、更新、JanusOS 打不开时的修复，都在这里做。有中文和英文。

## 哪些手表能装

| 手表 | |
| --- | --- |
| HK10 Pro Max+ | 能装 |
| HK10 Pro Max | 网页认得它，但还没有给它的版本 |
| 其他用 SF32LB52 芯片的手表 | 还没有 JanusOS。可以用网页把它的系统备份下来，帮我们适配 |

看手表的蓝牙名字就能分清：末尾有加号的是 Pro Max+。

要用电脑或安卓手机上的 Chrome 或 Edge，手表要有 50% 以上的电，充电器放在手边。iPhone 和 iPad 没有网页蓝牙，用不了。

## 装之前要知道

- **装好以后，不拆开手表就换不回原来的系统。** 原来的系统和数据都会清掉。网页可以先做一份备份，但备份要拆开手表、接上线才能放回去。其他型号的手表什么都不会清掉：备份完，由你决定要不要放回原来的系统。
- 装完之前，手表别离开充电器，网页别关。
- JanusOS 还很新，功能比原来的系统少。现在有表盘、应用列表、设置、电源菜单、电池和手机面板。
- 不提供任何担保，风险自己承担。

连接断了，网页会自己重连，从头再发。JanusOS 打不开时，按住表冠和下键打开手表里的安装助手，再到网页上选修复。

第一次连接时，手表和网页会显示同样的六位数字。一样才在手表上点允许。

## 在自己电脑上运行

要有 Node 26 和一份 JanusOS 发布的文件。不用安装依赖，也不用编译。

```sh
node tools/firmware.mjs /path/to/release
node tools/serve.mjs 8080
```

打开 <http://localhost:8080/>。

```sh
.github/ci.sh test    # 测试库、流程和工具
.github/ci.sh page    # 在无界面的 Chrome 里，对着假手表测试网页
.github/ci.sh demo    # 同样在 Chrome 里，测试不用手表就能试的演示页
```

下面几份说明是英文的：

- [怎么工作的，为什么这样做](docs/design.md)
- [在 App 里用这个库](docs/library.md)
- [发布网页](docs/publishing.md)
- [修改代码的规矩](AGENTS.md)

## 许可

[GPL-3.0-only](LICENSE)。`page/fonts/` 里的字体各有自己的许可，放在旁边。
