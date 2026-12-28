# Huitian-offline-alert

TRSS-Yunzai 的 **QQ 掉线提醒**插件：QQ 号登录失效时，由另一个账号（如 QQ 官方机器人）私聊主人。

QQ 登录失效后，云崽进程仍显示在线，日志里的推送也可能照常显示成功，往往过很久才被发现。本插件绕过云崽，直接问 OneBot 端 QQ 是否在线。

## 适用条件

- TRSS-Yunzai
- 被监控的 QQ 通过 **OneBot v11 正向 WebSocket** 提供接口（NapCat、Snowluma、LLOneBot 等）
- 云崽上还连着**另一个账号**用来发提醒，推荐 [QQ 官方机器人](https://github.com/TimeRainStarSky/Yunzai-QQBot-Plugin)

## 安装

在云崽根目录执行，然后重启云崽：

```bash
git clone --depth=1 https://github.com/OriginSXC/Huitian-offline-alert.git ./plugins/Huitian-offline-alert
```

依赖 `ws`、`yaml`、`lodash` 云崽自带，一般不用另装。

## 配置

首次启动会生成 `plugins/Huitian-offline-alert/config/config.yaml`，也可以在锅巴面板里改。改完即时生效。

如果你用的是 napcat-adapter 加 QQ 官方机器人，并且已经给官方机器人设了主人，可以不改任何配置。

| 选项 | 默认 | 说明 |
|---|---|---|
| `enable` | `true` | 总开关 |
| `check.interval_min` | `2` | 每隔几分钟检查一次 |
| `check.alert_after_min` | `5` | 连续离线满几分钟才提醒 |
| `check.repeat_hours` | `6` | 没恢复时隔几小时再提醒，`0` 为只提醒一次 |
| `check.recover_notice` | `true` | 恢复后也发一条 |
| `onebot.url` / `onebot.token` | 空 | OneBot 地址和令牌，留空自动读取 napcat-adapter 的 |
| `notify.bot` | 空 | 发提醒的账号，留空自动用 QQ 官方机器人 |
| `notify.users` | 空 | 接收人 ID（官方机器人是 openid），留空发给该账号的主人 |
| `notify.login_hint` | `请重新登录 QQ。` | 提醒末尾附带的话，建议不写网址 |

## 指令（仅主人）

| 指令 | 作用 |
|---|---|
| `#掉线提醒状态` | 查看 QQ 是否在线、提醒发给谁 |
| `#掉线提醒测试` | 发一条测试私聊，确认配置正确 |

## 限制

- 云崽自己停了，或者发提醒的账号也掉线时，发不出提醒。
- 官方机器人的私聊主动消息可能被用户关闭或受平台限额影响，装好后请先用 `#掉线提醒测试` 试一次。

## 开源协议

[MIT](./LICENSE)
