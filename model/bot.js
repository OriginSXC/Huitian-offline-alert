import fs from "node:fs"
import path from "node:path"
import YAML from "yaml"
import Config from "../config/config.js"

const root = process.cwd()
const NAPCAT_CFG = path.join(root, "plugins/napcat-adapter/config/config/cfg.yaml")
const NOTICE_CFG = path.join(root, "config/config/notice.yaml")
const SKIP_LOGIN_UIN = "88888" // Miao-Yunzai 开了 skip_login 时的占位账号

const readYaml = file => {
  try { return YAML.parse(fs.readFileSync(file, "utf8")) || {} } catch { return {} }
}

/** 云崽当前登录的账号。TRSS-Yunzai 是数组，Miao-Yunzai 是单个数字 */
export const uins = () => [].concat(Bot.uin ?? []).map(String)

/** 全局 Bot 本身就是 icqq 客户端（Miao-Yunzai），而不是 TRSS-Yunzai 的多账号容器 */
export const isIcqq = () => typeof Bot.isOnline === "function" && typeof Bot.terminate === "function"

/** 被监控 QQ 的 OneBot 地址：优先用本插件配置，留空则读 napcat-adapter 的 */
export function endpoint() {
  const { url, token } = Config.get("onebot")
  if (url) return { url, token }
  const c = readYaml(NAPCAT_CFG)
  return c.baseUrl ? { url: c.baseUrl, token: c.accessToken } : null
}

/** 用哪种方式检查：onebot / icqq；都不适用时返回 null */
export function mode() {
  const m = Config.get("monitor")
  const icqq = isIcqq() && String(Bot.uin) !== SKIP_LOGIN_UIN
  if (m === "icqq") return icqq ? "icqq" : null
  if (m === "onebot") return endpoint() ? "onebot" : null
  // 自动：填了地址就按 OneBot；否则 Miao-Yunzai 看 icqq，其余看 napcat-adapter
  if (Config.get("onebot").url) return "onebot"
  if (icqq) return "icqq"
  return endpoint() ? "onebot" : null
}

/** 推送渠道：本插件没填时，沿用 Miao-Yunzai 的 config/config/notice.yaml */
export function pushKeys() {
  const own = Config.get("notify")
  const miao = readYaml(NOTICE_CFG)
  return Object.fromEntries(["sct", "iyuu", "feishu_webhook"].map(k => [k, String(own[k] || miao[k] || "").trim()]))
}
