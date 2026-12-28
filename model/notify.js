import cfg from "../../../lib/config/config.js"
import Config from "../config/config.js"
import { mode, pushKeys, uins } from "./bot.js"

const LABEL = { sct: "Server酱", iyuu: "IYUU", feishu_webhook: "飞书" }
const TITLE = "QQ 掉线提醒"
const TIMEOUT = 15e3

/** 用哪个账号私聊、发给谁；没有可用账号时返回 error */
function account() {
  const { bot, users } = Config.get("notify")
  const id = String(bot || "") || uins().find(i => Bot[i]?.adapter?.id === "QQBot")
  if (!id) return { error: "没有可用的提醒账号，请在 notify.bot 填写" }
  if (mode() === "icqq" && id === String(Bot.uin)) return { error: "notify.bot 不能填被监控的 QQ，它掉线后发不出消息" }
  if (!Bot[id]) return { error: `提醒账号 ${id} 没有连接` }
  // 频道私信的 ID（qg_ 开头）不能主动发消息，自动取主人时跳过
  const list = (users?.length ? users : (cfg.master?.[id] || []).filter(i => !String(i).startsWith("qg_"))).map(String)
  if (!list.length) return { error: `账号 ${id} 没有主人，请在 notify.users 填写接收人` }
  return { id, users: list }
}

/** 汇总可用的提醒方式：账号私聊 + 推送渠道；一个都没有时返回 error */
export function target() {
  const push = Object.entries(pushKeys()).filter(([, key]) => key)
  const acc = account()
  // 只用推送渠道时，没有提醒账号不算错；但明确填了 notify.bot 却用不了，要说出来
  const warn = acc.error && Config.get("notify").bot ? acc.error : ""
  if (acc.error && !push.length) {
    return { error: mode() === "icqq" ? "没有可用的提醒方式，请填写 Server酱、IYUU 或飞书推送" : acc.error }
  }
  const names = [
    ...(acc.error ? [] : [`账号 ${acc.id} 私聊 ${acc.users.length} 人`]),
    ...push.map(([k]) => LABEL[k]),
  ]
  return { account: acc.error ? null : acc, push, names, warn }
}

/** 部分适配器发送失败不抛异常，要看有没有 message_id */
async function sendPrivate({ id, users }, text) {
  let ok = false
  for (const user of users) {
    try {
      const r = await Bot[id].pickFriend(user).sendMsg(text)
      const sent = Array.isArray(r?.message_id) ? r.message_id.length > 0 : !!r?.message_id
      if (sent) ok = true
      else logger.error("[Huitian-offline-alert] 私聊没发出去：适配器没有返回消息编号")
    } catch (err) {
      logger.error(`[Huitian-offline-alert] 私聊没发出去：${err?.message || err}`)
    }
  }
  return ok
}

function request(kind, key, text) {
  const json = (url, body) => [url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }]
  if (kind === "feishu_webhook") return json(key, { msg_type: "text", content: { text: `${TITLE}\n${text}` } })
  if (kind === "iyuu") return [`https://iyuu.cn/${key}.send?${new URLSearchParams({ text: TITLE, desp: text })}`, {}]
  // sctp 开头的是 Server酱³ 的 SendKey，地址不一样
  const uid = key.match(/^sctp(\d+)t/)?.[1]
  const url = uid ? `https://${uid}.push.ft07.com/send/${key}.send` : `https://sctapi.ftqq.com/${key}.send`
  return json(url, { title: TITLE, desp: text.replace(/\n/g, "\n\n") })
}

/** 地址里带密钥，日志只写渠道名和对方返回的说明 */
async function sendPush([kind, key], text) {
  try {
    const [url, options] = request(kind, key, text)
    const res = await fetch(url, { ...options, signal: AbortSignal.timeout(TIMEOUT) })
    const d = await res.json().catch(() => ({}))
    const code = d.errcode ?? d.code ?? d.StatusCode
    if (res.ok && Number(code) === 0) return true
    const reason = String(d.errmsg || d.message || d.msg || `HTTP ${res.status}`).replaceAll(key, "***")
    logger.error(`[Huitian-offline-alert] ${LABEL[kind]}推送失败：${reason}`)
  } catch (err) {
    logger.error(`[Huitian-offline-alert] ${LABEL[kind]}推送失败：${err?.cause?.code || err?.name || "网络错误"}`)
  }
  return false
}

/** 所有提醒方式都发一遍，至少一个送出就算成功 */
export async function notify(text) {
  const t = target()
  if (t.error) {
    logger.error(`[Huitian-offline-alert] 提醒没发出去：${t.error}`)
    return false
  }
  if (t.warn) logger.warn(`[Huitian-offline-alert] ${t.warn}`)
  const results = await Promise.all([
    ...(t.account ? [sendPrivate(t.account, text)] : []),
    ...t.push.map(p => sendPush(p, text)),
  ])
  const ok = results.some(Boolean)
  if (ok) logger.mark(`[Huitian-offline-alert] 已提醒主人：${text.split("\n")[0]}`)
  return ok
}
