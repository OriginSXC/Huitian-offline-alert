import Config from "../config/config.js"
import { probe, watchIcqq } from "../model/probe.js"
import { notify, target } from "../model/notify.js"

const KEY = "Yz:Huitian-offline-alert:state"
const MIN = 60e3
const RETRY = 10 * MIN // 提醒没发出去时，隔多久重试
let lastCheck = 0
let warned = false

const num = (v, def, min = 0) => (Number.isFinite(Number(v)) && v !== null && v !== "" ? Math.max(min, Number(v)) : def)

const clock = t => new Date(t).toLocaleString("zh-CN", {
  month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false,
})

const span = ms => {
  const m = Math.round(ms / MIN)
  return m < 60 ? `${m} 分钟` : `${Math.floor(m / 60)} 小时 ${m % 60} 分钟`
}

const load = async () => {
  try { return JSON.parse((await redis.get(KEY)) || "{}") } catch { return {} }
}
const save = s => redis.set(KEY, JSON.stringify(s))

export class HuitianOfflineAlert extends plugin {
  constructor() {
    super({
      name: "QQ掉线提醒",
      dsc: "QQ 号掉线时私聊或推送提醒主人",
      event: "message",
      priority: 500,
      rule: [
        { reg: "^#掉线提醒状态$", fnc: "status", permission: "master" },
        { reg: "^#掉线提醒测试$", fnc: "test", permission: "master" },
      ],
    })
    // 每分钟醒一次，真正的间隔由 check.interval_min 决定，所以改配置不用重排任务
    this.task = { name: "QQ掉线提醒", cron: "20 * * * * *", fnc: () => this.tick(), log: false }
  }

  /** 尽早开始记录 icqq 的掉线原因，不等第一次检查 */
  init() {
    watchIcqq()
  }

  async tick() {
    if (Config.get("enable") === false) return
    const now = Date.now()
    const every = num(Config.get("check").interval_min, 2, 1) * MIN
    if (now - lastCheck < every - 5e3) return // 留 5 秒余量，避免定时抖动少查一次
    lastCheck = now
    await this.check(now)
  }

  async check(now = Date.now()) {
    const c = Config.get("check")
    const { online, uin, why, unconfigured } = await probe()
    if (unconfigured) {
      if (!warned) logger.warn("[Huitian-offline-alert] 没有找到可以检查的 QQ（icqq、napcat-adapter 或 onebot.url），掉线检查没有运行")
      warned = true
      return
    }
    const s = await load()

    if (online) {
      if (s.alertedAt && c.recover_notice !== false) {
        const recoveredAt = s.recoveredAt || now
        if (s.recoveredAt && now - s.triedAt < RETRY) return
        const ok = await notify(`QQ 号 ${uin} 已恢复在线，共离线约 ${span(recoveredAt - s.since)}。`)
        if (!ok) return save({ ...s, recoveredAt, triedAt: now })
      }
      return save({ uin })
    }

    delete s.recoveredAt
    // 离线计时中断过（比如云崽停了一阵），重新计时
    const stale = Math.max(10, num(c.interval_min, 2, 1) * 3) * MIN
    if (!s.since || (!s.alertedAt && now - s.last > stale)) s.since = now
    s.last = now
    s.uin = uin || s.uin

    const repeat = num(c.repeat_hours, 6) * 60 * MIN
    const due = s.alertedAt
      ? repeat > 0 && now - s.alertedAt >= repeat
      : now - s.since >= num(c.alert_after_min, 5) * MIN
    if (due && now - (s.triedAt || 0) >= RETRY) {
      s.triedAt = now
      const ok = await notify([
        `QQ 号${s.uin ? ` ${s.uin} ` : ""}掉线了，从 ${clock(s.since)} 起已离线约 ${span(now - s.since)}。`,
        `原因：${why}。`,
        Config.get("notify").login_hint,
      ].filter(Boolean).join("\n"))
      if (ok) s.alertedAt = now
    }
    return save(s)
  }

  /** #掉线提醒状态 */
  async status(e) {
    const { online, uin, why } = await probe()
    const s = await load()
    const t = target()
    const lines = [
      `掉线提醒：${Config.get("enable") === false ? "已关闭" : "已开启"}`,
      `QQ 号${uin || s.uin ? ` ${uin || s.uin}` : ""}：${online ? "在线" : `离线（${why}）`}`,
      `提醒方式：${t.error || t.names.join("、")}`,
    ]
    if (t.warn) lines.push(`注意：${t.warn}`)
    if (!online && s.since) lines.push(`离线开始：${clock(s.since)}`)
    return e.reply(lines.join("\n"))
  }

  /** #掉线提醒测试 */
  async test(e) {
    const t = target()
    if (t.error) return e.reply(`测试失败：${t.error}`)
    const ok = await notify("这是一条掉线提醒测试消息，收到说明配置正确。")
    return e.reply(ok ? "测试消息已发出，请查收。" : "测试消息没发出去，原因见云崽日志。")
  }
}
