import cfg from "../../../lib/config/config.js"
import Config from "../config/config.js"
import { senders } from "./accounts.js"
import { mode, pushKeys } from "./bot.js"

const LABEL = { sct: "Server酱", iyuu: "IYUU", feishu_webhook: "飞书" }
const TITLE = "QQ 掉线提醒"
const TIMEOUT = 15e3

/** 频道私信的 ID（qg_ 开头）不能主动发消息，自动取主人时跳过 */
const masters = id => (cfg.master?.[id] || []).map(String).filter(i => !i.startsWith("qg_"))

/**
 * 按优先顺序列出能私聊主人的账号：先是 notify.bot，再是 QQ 官方机器人，最后是其他账号
 * @param offline  已经掉线的账号 ID，不能用来发
 */
function accounts(offline) {
  const { bot, users } = Config.get("notify")
  const chosen = String(bot || "")
  const auto = senders(offline)
  // notify.users 只对首选账号有效，换成别的账号时 ID 对不上，要发给那个账号自己的主人
  const first = chosen || auto.find(id => Bot[id].adapter?.id === "QQBot")
  const usersOf = id => (id === first && users?.length ? users.map(String) : masters(id))
  let warn = ""
  if (chosen && offline.has(chosen)) warn = `提醒账号 ${chosen} 自己掉线时发不出提醒，请换一个账号`
  else if (chosen && !Bot[chosen]) warn = `提醒账号 ${chosen} 没有连接`
  else if (chosen && !usersOf(chosen).length) warn = `账号 ${chosen} 没有主人，请在 notify.users 填写接收人`
  const ids = [...new Set([...(chosen && !warn ? [chosen] : []), ...auto])]
  return { warn, list: ids.map(id => ({ id, users: usersOf(id) })).filter(a => a.users.length) }
}

/** 汇总可用的提醒方式：账号私聊 + 推送渠道；一个都没有时返回 error */
export function target(offline = new Set()) {
  const push = Object.entries(pushKeys()).filter(([, key]) => key)
  const { list, warn } = accounts(offline)
  if (!list.length && !push.length) {
    return { error: warn || (mode() === "icqq" ? "没有可用的提醒方式，请填写 Server酱、IYUU 或飞书推送" : "没有可用的提醒账号，请给另一个账号设置主人，或填写推送") }
  }
  const names = [
    ...(list.length ? [`账号 ${list[0].id} 私聊 ${list[0].users.length} 人`] : []),
    ...push.map(([k]) => LABEL[k]),
  ]
  return { accounts: list, push, names, warn }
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

/** 依次换账号，直到有一个发出去 */
async function sendAccounts(list, text) {
  for (const a of list) if (await sendPrivate(a, text)) return true
  return false
}

/** 账号私聊和推送同时发，至少一个送出就算成功 */
export async function notify(text, offline) {
  const t = target(offline)
  if (t.error) {
    logger.error(`[Huitian-offline-alert] 提醒没发出去：${t.error}`)
    return false
  }
  if (t.warn) logger.warn(`[Huitian-offline-alert] ${t.warn}`)
  const results = await Promise.all([sendAccounts(t.accounts, text), ...t.push.map(p => sendPush(p, text))])
  const ok = results.some(Boolean)
  if (ok) logger.mark(`[Huitian-offline-alert] 已提醒主人：${text.split("\n")[0]}`)
  return ok
}
