<div align="center">

# Huitian-offline-alert

**TRSS-Yunzai / Miao-Yunzai** QQ 掉线提醒插件  
**私聊或推送提醒 · 重复提醒 · 恢复通知 · 锅巴面板**

[![license](https://img.shields.io/github/license/OriginSXC/Huitian-offline-alert)](./LICENSE)
![node](https://img.shields.io/badge/node-%3E%3D18-brightgreen)
[![stars](https://img.shields.io/github/stars/OriginSXC/Huitian-offline-alert?style=flat)](https://github.com/OriginSXC/Huitian-offline-alert/stargazers)
[![issues](https://img.shields.io/github/issues/OriginSXC/Huitian-offline-alert)](https://github.com/OriginSXC/Huitian-offline-alert/issues)
[![gitee](https://img.shields.io/badge/Gitee-%E9%95%9C%E5%83%8F-C71D23?logo=gitee)](https://gitee.com/OriginSXC/Huitian-offline-alert)

**GitHub**：<https://github.com/OriginSXC/Huitian-offline-alert> ｜ **Gitee 镜像**：<https://gitee.com/OriginSXC/Huitian-offline-alert>（更新可能不及时）

</div>

## 描述

**Huitian-offline-alert** 会在云崽上的账号掉线时提醒主人，两种云崽都能用：

- **TRSS-Yunzai**：监控连着的**所有账号**，哪个掉线就用还在线的账号私聊你，也可以同时用推送。
- **Miao-Yunzai**：监控 **icqq** 登录的 QQ。它只有这一个账号，掉线后没有别的账号能私聊你，所以用 **Server酱 / IYUU / 飞书** 推送。

QQ 登录失效后，云崽进程往往仍在运行，过很久才会被发现。本插件直接检查 QQ 本身是否在线，不看云崽进程。

提醒效果：

```text
QQ 号 123456789 掉线了，从 12/28 03:02 起已离线约 6 分钟。
原因：连不上 OneBot，QQ 可能没有登录。
请重新登录 QQ。
```

```text
QQ 号 123456789 已恢复在线，共离线约 26 分钟。
```

## 功能一览

- ✅ **多账号监控**：TRSS-Yunzai 上连过的账号会自动加入，不用逐个填写；几个账号同时掉线会合并成一条
- ✅ **自动换账号**：优先用 QQ 官方机器人提醒，它自己掉线时换成其他在线账号
- ✅ **掉线提醒**：连续离线满 5 分钟才提醒，重启和短暂断线不会误报
- ✅ **说明原因**：OneBot 会区分登录失效、接口没有响应、令牌不对、云崽没有连上等；icqq 会附上 QQ 给出的下线原因
- ✅ **多种提醒方式**：账号私聊、Server酱、IYUU、飞书可以同时用，有一个送达就算成功
- ✅ **重复提醒**：一直没恢复时，每 6 小时再提醒一次
- ✅ **恢复通知**：重新上线后告诉你一共离线了多久
- ✅ **失败重试**：提醒没发出去时，每 10 分钟重试一次
- ✅ **开箱即用**：TRSS-Yunzai 用 napcat-adapter 加 QQ 官方机器人，或 Miao-Yunzai 已填过 `notice.yaml` 时，通常不用改配置
- ✅ **锅巴面板**：全部配置可在 [锅巴](https://github.com/guoba-yunzai/guoba-plugin) 网页里改，保存即生效，无需重启

## 适用条件

| | TRSS-Yunzai | Miao-Yunzai |
|---|---|---|
| **监控哪些账号** | 连着的所有账号，见下表 | 用 **icqq** 登录的 QQ |
| **怎么提醒** | 另一个在线账号私聊（推荐 [QQ 官方机器人](https://bot.q.qq.com/wiki/)），或推送 | Server酱 / IYUU / 飞书推送 |

TRSS-Yunzai 上不同账号能发现的情况不一样：

| 账号 | 登录失效 | 和平台断开连接 | 没有连上云崽 |
|---|:-:|:-:|:-:|
| OneBot v11 正向 WebSocket（napcat-adapter，或填 `onebot.url`） | ✅ | ✅ | ✅ |
| OneBot v11 反向 WebSocket（云崽自带） | ✅ | — | ✅ |
| ICQQ-Plugin | ✅ | ✅ | ✅ |
| QQ 官方机器人 | — | ✅ | ✅ |
| KOOK | — | ✅ | ✅ |
| Milky | — | ✅ | ✅ |
| Satori、微信等其他适配器 | — | — | ✅ |

> - 正向 WebSocket 只能监控一个 QQ，其余登录方式不限数量。
> - 有些适配器断线后，云崽里仍显示账号在线（如 Telegram），这种情况发现不了。

## 指令列表（仅主人）

| 指令 | 简述 |
|---|---|
| `#掉线提醒状态` | 查看各账号是否在线、用哪些方式提醒 |
| `#掉线提醒测试` | 每种提醒方式各发一条测试消息，确认配置正确 |
| `#掉线提醒移除 账号ID` | 不再使用的账号，移除后不再提醒 |

---

## 安装

在 **云崽根目录** 执行：

```bash
# GitHub（推荐，更新最及时）
git clone --depth=1 https://github.com/OriginSXC/Huitian-offline-alert.git ./plugins/Huitian-offline-alert

# GitHub 加速（连不上 GitHub 时用，内容与 GitHub 同步）
git clone --depth=1 https://gh-proxy.com/https://github.com/OriginSXC/Huitian-offline-alert.git ./plugins/Huitian-offline-alert

# Gitee 镜像（备用，更新可能不及时）
git clone --depth=1 https://gitee.com/OriginSXC/Huitian-offline-alert.git ./plugins/Huitian-offline-alert
```

> **⚠️ Gitee 镜像更新不及时**：Gitee 由 GitHub 自动同步，可能比 GitHub 晚几天，新功能和修复请以 GitHub 为准。网络不好时，建议用上面的 GitHub 加速地址。
>
> 已经从 Gitee 安装的，在云崽根目录执行下面的命令就能换成加速地址，不用重装，配置也不会丢：
>
> ```bash
> git -C ./plugins/Huitian-offline-alert remote set-url origin https://gh-proxy.com/https://github.com/OriginSXC/Huitian-offline-alert.git
> ```
>
> 之后照常更新即可。加速地址由第三方提供，如果失效，可以把 `gh-proxy.com` 换成 `gh-proxy.org`，或换回 GitHub 原地址。

### 安装依赖

依赖 `ws`、`yaml`、`lodash` 由云崽自带，一般不用另装。如果启动时提示缺少依赖，再执行：

```bash
pnpm install --filter=huitian-offline-alert
```

### 重启

重启 Bot 后即可使用。首次启动会自动从 `config/default.yaml` 复制出 `config/config.yaml`。

装好后建议先发 `#掉线提醒测试`，确认能收到提醒。

---

## 配置说明（YAML）

为了防止 `git pull` 更新代码时产生冲突，并保护您的隐私数据（如令牌和账号），本插件采用 **YAML 配置文件**，**请勿直接修改 JS 源码**！

### 如何修改配置？

1. **查看默认配置**：所有默认参数位于 `config/default.yaml`。**（⚠️ 请勿直接修改此文件，以免后续更新产生代码冲突）**
2. **自定义覆盖**：打开 `config/config.yaml`，修改需要的字段即可，没写的字段沿用 `default.yaml`。该文件已加入 `.gitignore`，不会随代码上传。
3. **即时生效**：配置每次检查时实时读取，改完不用重启。
4. **也可以不手改**：装了锅巴面板的话，直接在网页里改，见下方 [锅巴面板](#锅巴面板可选)。

### `config.yaml` 配置示例

```yaml
# 总开关
enable: true

# 检查
check:
  interval_min: 2                   # 每隔几分钟检查一次
  alert_after_min: 5                # 连续离线满几分钟才提醒
  repeat_hours: 6                   # 没恢复时每隔几小时再提醒，0 = 只提醒一次
  recover_notice: true              # 恢复在线后也发一条

# 检查方式：auto 自动判断 / icqq（Miao-Yunzai）/ onebot
monitor: auto

# OneBot 接口，icqq 登录的不用填
onebot:
  url: 'ws://127.0.0.1:3001'        # 留空则自动读取 napcat-adapter 的地址和令牌
  token: 'your-token'               # 填了 url 才会用到

# TRSS-Yunzai 上的其他账号，连过云崽就会自动监控
accounts:
  enable: true
  ignore: []                        # 不想监控的账号 ID

# 怎么提醒，至少要有一种
notify:
  bot: ''                           # 发提醒的账号；留空自动选，QQ 官方机器人优先
  users: []                         # 接收人 ID；留空则发给账号的主人
  sct: ''                           # Server酱 SendKey
  iyuu: ''                          # IYUU 令牌
  feishu_webhook: ''                # 飞书自定义机器人 Webhook
  login_hint: '请重新登录 QQ。'     # 提醒末尾附带的话
```

> **常见配置项说明**：
> * **提醒账号**：`notify.bot` 填的账号掉线时，会自动换成其他设置了主人的在线账号
> * **不监控某个账号**：填进 `accounts.ignore`；已经不用、也不会再连的账号，发 `#掉线提醒移除 账号ID` 即可
> * **接收人**：`notify.users` 填该账号下的用户 ID；QQ 官方机器人用的是 openid，不是 QQ 号。换成别的账号提醒时，会发给那个账号自己的主人
> * **推送**：`notify.sct` / `notify.iyuu` / `notify.feishu_webhook` 留空时，沿用 Miao-Yunzai 的 `config/config/notice.yaml`；飞书机器人开了关键词校验的话，请加上「掉线提醒」
> * **附加说明**：`notify.login_hint` 可以写上你的登录方式；官方机器人可能拦截网址，建议不写链接

### 锅巴面板（可选）

已安装 [锅巴插件 (Guoba-Plugin)](https://github.com/guoba-yunzai/guoba-plugin) 时，可在锅巴面板 →「插件」→「QQ 掉线提醒」里查看和修改上面全部配置项。

- **保存只写 `config.yaml`**，且只写入你改过的字段，`default.yaml` 永远不动，原有注释会保留。
- 填错会直接拒绝保存并提示原因，不会写坏配置文件。
- 安装或更新本插件后，锅巴需重启（或发送 `#锅巴重启`）才会识别到 `guoba.support.js`。

## 常见问题

* **提示「没有可用的提醒方式」**：Miao-Yunzai 至少要填一种推送。
* **提示「没有可用的提醒账号」**：除了掉线的账号，没有别的在线账号设置过主人。请给另一个账号设置主人，或填写一种推送。
* **Miao-Yunzai 掉线时收到两次推送**：填了 `notice.yaml` 时，Miao-Yunzai 自己会在掉线瞬间推一次；本插件在满 5 分钟后再推，并负责重复提醒和恢复通知。只想收本插件的，把密钥从 `notice.yaml` 移到本插件的配置里。
* **测试消息没发出去**：看云崽日志里 `[Huitian-offline-alert]` 开头的原因。QQ 官方机器人的私聊主动消息可能被用户关闭，或受平台限额影响。
* **QQ 掉线了却没有提醒**：云崽自己停了，或者所有提醒方式都不可用时，发不出提醒。只有一个账号时，请填写一种推送。Miao-Yunzai 在登录失败时会直接退出进程，这种情况插件也无法运行。

## 免责声明

* **开源性质**：Huitian-offline-alert 为永久免费项目，基于 **MIT License** 协议向公众开放。
* **项目定位**：本项目主要面向 Yunzai-Bot 用户群体，旨在促进内部技术交流与学习。用户在使用过程中应严格遵守 MIT License 及当地法律法规。
* **使用风险**：提醒依赖云崽、提醒账号、推送服务和平台接口正常工作，不保证每次掉线都能送达。
