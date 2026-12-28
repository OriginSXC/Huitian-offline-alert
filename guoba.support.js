/** 锅巴面板支持：只把改动过的字段写进 config.yaml，其余继续跟随 default.yaml */
import _ from "lodash"
import Config from "./config/config.js"

const num = (field, label, bottomHelpMessage, props) => ({
  field, label, bottomHelpMessage, component: "InputNumber", componentProps: props,
})
const text = (field, label, bottomHelpMessage, placeholder, component = "Input") => ({
  field, label, bottomHelpMessage, component, componentProps: { placeholder },
})
const sw = (field, label, bottomHelpMessage) => ({ field, label, bottomHelpMessage, component: "Switch" })
const divider = label => ({ component: "Divider", label })

const SCHEMAS = [
  sw("enable", "启用掉线提醒", "所有选项保存后即时生效，不用重启"),
  divider("检查"),
  num("check.interval_min", "检查间隔(分钟)", "每隔几分钟检查一次 QQ 是否在线", { min: 1, max: 60 }),
  num("check.alert_after_min", "离线多久提醒(分钟)", "连续离线满这么久才提醒，避开重启后的正常登录时间", { min: 0, max: 1440 }),
  num("check.repeat_hours", "重复提醒(小时)", "一直没恢复时隔多久再提醒，0 = 只提醒一次", { min: 0, max: 168 }),
  sw("check.recover_notice", "恢复后通知", "QQ 恢复在线后也发一条"),
  divider("被监控的 QQ"),
  {
    field: "monitor",
    label: "检查方式",
    bottomHelpMessage: "自动：填了 OneBot 地址用 OneBot，否则 Miao-Yunzai 看 icqq，其余看 napcat-adapter",
    component: "Select",
    componentProps: {
      options: [
        { label: "自动判断（推荐）", value: "auto" },
        { label: "icqq（Miao-Yunzai）", value: "icqq" },
        { label: "OneBot 正向 WebSocket", value: "onebot" },
      ],
    },
  },
  text("onebot.url", "OneBot 地址", "OneBot v11 正向 WebSocket；留空自动读取 napcat-adapter 的地址和令牌", "ws://127.0.0.1:3001"),
  text("onebot.token", "OneBot 令牌", "填了地址才会用到", "可留空", "InputPassword"),
  divider("其他账号（仅 TRSS-Yunzai）"),
  sw("accounts.enable", "监控其他账号", "QQ 官方机器人、反向 WebSocket 的 QQ、KOOK 等，连过云崽就会自动监控"),
  {
    field: "accounts.ignore",
    label: "不监控的账号",
    bottomHelpMessage: "填账号 ID",
    component: "GTags",
    componentProps: {
      placeholder: "请输入账号 ID",
      allowAdd: true,
      allowDel: true,
      showPrompt: true,
      promptProps: { content: "添加账号", okText: "添加", rules: [{ required: true, message: "账号 ID 不能为空" }] },
    },
  },
  divider("提醒"),
  text("notify.bot", "提醒账号", "用哪个账号发提醒；留空自动选，QQ 官方机器人优先；它掉线时会换成其他在线账号", "可留空"),
  {
    field: "notify.users",
    label: "接收人",
    bottomHelpMessage: "用户 ID，官方机器人是 openid；只对提醒账号有效；留空则发给账号的主人",
    component: "GTags",
    componentProps: {
      placeholder: "请输入用户 ID",
      allowAdd: true,
      allowDel: true,
      showPrompt: true,
      promptProps: { content: "添加接收人", okText: "添加", rules: [{ required: true, message: "用户 ID 不能为空" }] },
    },
  },
  text("notify.sct", "Server酱 SendKey", "Miao-Yunzai 只有一个 QQ，要用推送提醒；留空沿用 notice.yaml 里的", "可留空", "InputPassword"),
  text("notify.iyuu", "IYUU 令牌", "留空沿用 notice.yaml 里的", "可留空", "InputPassword"),
  text("notify.feishu_webhook", "飞书 Webhook", "飞书自定义机器人的地址；留空沿用 notice.yaml 里的", "可留空", "InputPassword"),
  text("notify.login_hint", "附加说明", "掉线提醒末尾附带的话。官方机器人可能拦截网址，建议不写链接", "请重新登录 QQ。"),
]
const BY_FIELD = new Map(SCHEMAS.filter(s => s.field).map(s => [s.field, s]))

export function planUpdate(data = {}) {
  const def = Config.defaults()
  const user = Config.raw()
  const entries = []
  const errors = []
  for (const [f, s] of BY_FIELD) {
    let v = Object.hasOwn(data, f) ? data[f] : _.get(data, f)
    if (v === undefined) continue
    if (s.component === "InputNumber") {
      const { min, max } = s.componentProps
      if (v === null || v === "" || !(Number(v) >= min && Number(v) <= max)) {
        errors.push(`${s.label} 只能填 ${min}~${max}`)
        continue
      }
      v = Number(v)
    } else if (s.component === "Switch") v = v === true || v === "true"
    else if (s.component === "GTags") v = [...new Set([].concat(v ?? []).map(i => String(i).trim()).filter(Boolean))]
    else v = String(v ?? "").trim()
    if (f === "monitor" && !["auto", "icqq", "onebot"].includes(v)) {
      errors.push("检查方式只能选自动、icqq 或 OneBot")
      continue
    }
    if (f === "notify.feishu_webhook" && v && !/^https:\/\/\S+$/i.test(v)) {
      errors.push("飞书 Webhook 必须以 https:// 开头")
      continue
    }
    if (f === "onebot.url" && v && !/^wss?:\/\/\S+$/i.test(v)) {
      errors.push("OneBot 地址必须以 ws:// 或 wss:// 开头")
      continue
    }
    if (_.isEqual(_.has(user, f) ? _.get(user, f) : _.get(def, f), v)) continue
    entries.push([f.split("."), v])
  }
  return { entries, errors }
}

export function supportGuoba() {
  return {
    pluginInfo: {
      name: "Huitian-offline-alert",
      title: "QQ 掉线提醒",
      author: "@OriginSXC",
      authorLink: "https://github.com/OriginSXC",
      link: "https://github.com/OriginSXC/Huitian-offline-alert",
      isV3: true,
      isV2: false,
      showInMenu: "auto",
      description: "QQ 号登录失效时，私聊或推送提醒主人",
      icon: "mdi:bell-alert-outline",
      iconColor: "#d9534f",
    },
    configInfo: {
      schemas: SCHEMAS,
      getConfigData: () => Config.get(),
      setConfigData(data, { Result }) {
        try {
          const { entries, errors } = planUpdate(data)
          if (errors.length) return Result.error(`保存失败：${errors.join("；")}`)
          if (entries.length) Config.update(entries)
          return Result.ok({}, entries.length ? "保存成功，已生效" : "配置无变化")
        } catch (err) {
          return Result.error(`保存失败：${err.message}`)
        }
      },
    },
  }
}
