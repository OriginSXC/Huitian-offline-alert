import Config from "../config/config.js"
import { isIcqq, uins } from "./bot.js"

const TIMEOUT = 8000
const OPEN = 1 // WebSocket.OPEN
const NOT_CHAT = ["stdin", "GSUIDCore"] // 不是聊天账号，不监控也不用来提醒
const KIND = { QQBot: "QQ 官方机器人", QQ: "QQ 号", ICQQ: "QQ 号", KOOK: "KOOK 账号", WeChat: "微信" }

/** 能不能当成聊天账号。napcat-adapter 的账号 adapter 是字符串，由主检查负责，不在这里管 */
const isChat = id => typeof Bot[id]?.adapter === "object" && !NOT_CHAT.includes(Bot[id].adapter.id)

export const label = id => `${KIND[Bot[id]?.adapter?.id] || `${Bot[id]?.adapter?.name || "账号"} 账号`} ${id}`
const isQQ = id => ["QQ", "ICQQ"].includes(Bot[id]?.adapter?.id)

/**
 * 列出 TRSS-Yunzai 上要监控的其他账号：现在连着的，加上以前连过、现在不见了的
 * @param known  上次保存的账号状态，键是账号 ID
 * @param main   主检查已经在管的 QQ，不重复监控
 */
export function listAccounts(known, main) {
  const { enable, ignore } = Config.get("accounts")
  if (enable === false || isIcqq()) return []
  const skip = new Set([main, ...(ignore || [])].map(String))
  return [...new Set([...uins().filter(isChat), ...Object.keys(known)])].filter(id => !skip.has(id))
}

/** 和平台之间的 WebSocket 是不是断了；不同适配器放的位置不一样，找不到就当没断 */
function disconnected(bot) {
  // qq-official-bot（QQBot-Plugin 的改版）主动断开后会丢掉 ws，只能看 isClosed
  const receiver = bot.sdk?.sessionManager?.receiver
  if (receiver?.isClosed === true) return true
  const kook = bot.sdk?.websocket // KOOK-Plugin 用的 kasumi.js
  const ws = [receiver?.handler?.ws, bot.sdk?.ws, kook?.Socket, kook?.socket, bot.ws].find(ws => typeof ws?.readyState === "number")
  return !!ws && ws.readyState !== OPEN
}

/** 反向 WebSocket 连上来的 QQ：连接还在，但登录可能已经失效，要再问一次 */
async function askOnebot(bot) {
  let timer
  const timeout = new Promise(resolve => { timer = setTimeout(resolve, TIMEOUT, "timeout") })
  try {
    // 有的 OneBot 端不支持 get_status，会报错；能回话就说明连接正常
    const r = await Promise.race([Promise.resolve(bot.sendApi("get_status")).catch(() => null), timeout])
    if (r === "timeout") return "OneBot 接口没有响应"
    return (r?.data ?? r)?.online === false ? "QQ 登录已失效" : ""
  } catch {
    return "OneBot 连接已断开"
  } finally {
    clearTimeout(timer)
  }
}

/** 检查一个账号，返回格式和主检查一致 */
export async function probeAccount(id) {
  const bot = Bot[id]
  if (!bot || !uins().includes(id)) return { online: false, why: "没有连上云崽", gone: true }
  const info = { uin: id, name: label(id), qq: isQQ(id) }
  if (disconnected(bot)) return { ...info, online: false, why: "和平台的连接已断开" }
  if (typeof bot.sdk?.isOnline === "function" && !bot.sdk.isOnline()) return { ...info, online: false, why: "QQ 已下线" }
  const why = bot.adapter?.name === "OneBotv11" && typeof bot.sendApi === "function" ? await askOnebot(bot) : ""
  return { ...info, online: !why, why }
}

/** 可以用来发提醒的账号，QQ 官方机器人优先；掉线的排除 */
export function senders(offline) {
  const list = uins().filter(id => !offline.has(id) && !NOT_CHAT.includes(Bot[id]?.adapter?.id) && typeof Bot[id]?.pickFriend === "function")
  const official = id => Bot[id].adapter?.id === "QQBot"
  return [...list.filter(official), ...list.filter(id => !official(id))]
}
