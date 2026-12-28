import Config from "../config/config.js"
import { uins } from "../model/bot.js"
import { probe, watchIcqq } from "../model/probe.js"
import { listAccounts, probeAccount } from "../model/accounts.js"
import { notify, target } from "../model/notify.js"

const KEY = "Yz:Huitian-offline-alert:state" // 主检查的 QQ
const KEY_ACCOUNTS = "Yz:Huitian-offline-alert:accounts" // 其他账号，按 ID 存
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

const load = async key => {
  try { return JSON.parse((await redis.get(key)) || "{}") } catch { return {} }
}
const save = (key, value) => redis.set(key, JSON.stringify(value))

/**
 * 根据这次检查结果推进一个账号的状态
 * @returns {{ state: object, text?: string, done?: (ok: boolean) => object }}
 *   有 text 表示要提醒；发完后用 done(是否送出) 换成最终状态
 */
function step(old, r, now, c) {
  const s = { ...old }
  const keep = { uin: r.uin ?? s.uin, name: r.name ?? s.name, qq: r.qq ?? s.qq }
  const name = keep.name || `QQ 号${keep.uin ? ` ${keep.uin}` : ""}`

  if (r.online) {
    if (!s.alertedAt || c.recover_notice === false) return { state: keep }
    if (s.recoveredAt && now - s.triedAt < RETRY) return { state: s }
    const recoveredAt = s.recoveredAt || now
    return {
      state: s,
      text: `${name} 已恢复在线，共离线约 ${span(recoveredAt - s.since)}。`,
      done: ok => (ok ? keep : { ...s, recoveredAt, triedAt: now }),
    }
  }

  delete s.recoveredAt
  Object.assign(s, keep)
  // 离线计时中断过（比如云崽停了一阵），重新计时
  const stale = Math.max(10, num(c.interval_min, 2, 1) * 3) * MIN
  if (!s.since || (!s.alertedAt && now - s.last > stale)) s.since = now
  s.last = now

  const repeat = num(c.repeat_hours, 6) * 60 * MIN
  const due = s.alertedAt
    ? repeat > 0 && now - s.alertedAt >= repeat
    : now - s.since >= num(c.alert_after_min, 5) * MIN
  if (!due || now - (s.triedAt || 0) < RETRY) return { state: s }
  s.triedAt = now
  return {
    state: s,
    text: [
      `${name}${/\w$/.test(name) ? " " : ""}掉线了，从 ${clock(s.since)} 起已离线约 ${span(now - s.since)}。`,
      `原因：${r.why}。`,
      s.qq !== false && Config.get("notify").login_hint,
      r.gone && `不再使用这个账号的话，发送 #掉线提醒移除 ${s.uin}`,
    ].filter(Boolean).join("\n"),
    done: ok => (ok ? { ...s, alertedAt: now } : s),
  }
}

/** 检查所有账号：主检查的 QQ，加上 TRSS-Yunzai 上的其他账号 */
async function probeAll() {
  const [main, state, known] = [await probe(), await load(KEY), await load(KEY_ACCOUNTS)]
  const mainUin = main.unconfigured ? "" : main.uin ?? state.uin ?? ""
  const ids = listAccounts(known, mainUin)
  const others = await Promise.all(ids.map(async id => ({ id, old: known[id] || { uin: id }, r: { uin: id, ...(await probeAccount(id)) } })))
  const offline = new Set(others.filter(a => !a.r.online).map(a => a.id))
  if (!main.unconfigured && !main.online) {
    offline.add(String(mainUin))
    // napcat-adapter 掉线后账号仍留在云崽里；刚装好时还不知道 QQ 号，所以把它的账号都排除
    for (const id of uins()) if (typeof Bot[id]?.adapter === "string") offline.add(id)
  }
  return { main, mainUin: String(mainUin), state, others, offline }
}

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
        { reg: "^#掉线提醒移除\\s*\\S+$", fnc: "remove", permission: "master" },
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
    const { main, state, others, offline } = await probeAll()
    if (main.unconfigured && !others.length) {
      if (!warned) logger.warn("[Huitian-offline-alert] 没有找到可以检查的账号，掉线检查没有运行")
      warned = true
      return
    }

    const steps = others.map(a => ({ id: a.id, ...step(a.old, a.r, now, c) }))
    const first = main.unconfigured ? null : step(state, main, now, c)
    // 同时掉线的合并成一条，免得连着弹好几条
    const due = [first, ...steps].filter(i => i?.text)
    if (due.length) {
      const ok = await notify(due.map(i => i.text).join("\n\n"), offline)
      for (const i of due) i.state = i.done(ok)
    }
    if (first) await save(KEY, first.state)
    // 发提醒期间可能有账号被移除，以现在保存的为准
    const latest = await load(KEY_ACCOUNTS)
    const removed = new Set(others.filter(a => a.r.gone && !latest[a.id]).map(a => a.id))
    if (steps.length || Object.keys(latest).length) {
      await save(KEY_ACCOUNTS, Object.fromEntries(steps.filter(i => !removed.has(i.id)).map(i => [i.id, i.state])))
    }
  }

  /** #掉线提醒状态 */
  async status(e) {
    const { main, mainUin, state, others, offline } = await probeAll()
    const line = (name, r, s) => `${name}：${r.online ? "在线" : `离线（${r.why}）${s.since ? `，从 ${clock(s.since)} 起` : ""}`}`
    const lines = [`掉线提醒：${Config.get("enable") === false ? "已关闭" : "已开启"}`]
    if (!main.unconfigured) lines.push(line(`QQ 号${mainUin ? ` ${mainUin}` : ""}`, main, state))
    for (const a of others) lines.push(line(a.r.name || a.old.name || a.id, a.r, a.old))
    if (lines.length === 1) lines.push("没有找到可以检查的账号")
    // 按「主检查的 QQ 掉线」来算会用谁提醒，这才是真正掉线时的情况
    const t = target(new Set([...offline, mainUin]))
    const now = t.error ? target(offline) : t
    lines.push(`提醒方式：${now.error || now.names.join("、")}`)
    if (t.error && !now.error) lines.push(`注意：QQ 号 ${mainUin} 自己掉线时，没有别的方式能提醒你`)
    if (t.warn && !t.error) lines.push(`注意：${t.warn}`)
    const spare = t.accounts?.[0] && target(new Set([...offline, t.accounts[0].id]))
    if (spare) lines.push(`${t.accounts[0].id} 掉线时改用：${spare.error ? "无" : spare.names.join("、")}`)
    return e.reply(lines.join("\n"))
  }

  /** #掉线提醒测试 */
  async test(e) {
    const { mainUin, offline } = await probeAll()
    const exclude = new Set([...offline, mainUin])
    const t = target(exclude)
    if (t.error) return e.reply(`测试失败：${t.error}`)
    const ok = await notify("这是一条掉线提醒测试消息，收到说明配置正确。", exclude)
    return e.reply(ok ? "测试消息已发出，请查收。" : "测试消息没发出去，原因见云崽日志。")
  }

  /** #掉线提醒移除 <账号> */
  async remove(e) {
    const id = e.msg.replace(/^#掉线提醒移除\s*/, "").trim()
    const known = await load(KEY_ACCOUNTS)
    if (!known[id]) return e.reply(`没有在监控账号 ${id}，可以用 #掉线提醒状态 查看`)
    if (uins().includes(id)) return e.reply(`账号 ${id} 还连着云崽，移除后会马上重新加入。不想监控它，请填进 accounts.ignore`)
    delete known[id]
    await save(KEY_ACCOUNTS, known)
    return e.reply(`已移除 ${id}，不再提醒。它重新连上后会自动恢复监控。`)
  }
}
