import WebSocket from "ws"
import { endpoint, mode, uins } from "./bot.js"

const TIMEOUT = 8000
const HOOK = Symbol.for("Huitian-offline-alert.icqq")

/** 检查被监控的 QQ 是否在线 */
export async function probe() {
  const m = mode()
  if (!m) return { online: false, unconfigured: true, why: "没有找到可以检查的 QQ" }
  return m === "icqq" ? probeIcqq() : probeOnebot()
}

/** icqq 掉线时会给出具体原因（如在别处登录），记下来写进提醒 */
export function watchIcqq() {
  if (mode() !== "icqq" || Bot[HOOK]) return
  Bot[HOOK] = { message: "" }
  Bot.on("system.offline", e => { Bot[HOOK].message = String(e?.message || "").trim() })
  Bot.on("system.online", () => { Bot[HOOK].message = "" })
}

function probeIcqq() {
  watchIcqq()
  const uin = Bot.uin
  if (Bot.isOnline()) return { online: true, uin }
  const message = Bot[HOOK]?.message.replace(/\s+/g, " ").replace(/[。.]+$/, "").slice(0, 100)
  return { online: false, uin, why: message || "icqq 已断开" }
}

/**
 * 直接问 OneBot 端 QQ 在不在线。不看云崽里的账号状态，因为登录失效后云崽仍会显示在线。
 * 连不上、超时、令牌错误都算不在线。
 * @returns {Promise<{online: boolean, uin?: number|string, why?: string}>}
 */
function probeOnebot() {
  return new Promise(resolve => {
    let ws, timer
    const done = r => {
      clearTimeout(timer)
      try { ws?.terminate() } catch {}
      resolve(r)
    }
    try {
      const ep = endpoint()
      timer = setTimeout(() => done({ online: false, why: "OneBot 接口没有响应" }), TIMEOUT)
      ws = new WebSocket(ep.url, ep.token ? { headers: { Authorization: `Bearer ${ep.token}` } } : {})
      ws.on("unexpected-response", (_req, res) => done({
        online: false,
        why: [401, 403].includes(res.statusCode) ? "OneBot 令牌不对" : `OneBot 接口返回 ${res.statusCode}`,
      }))
      ws.on("error", () => done({ online: false, why: "连不上 OneBot，QQ 可能没有登录" }))
      ws.on("close", code => done({ online: false, why: code === 1008 ? "OneBot 令牌不对" : "OneBot 断开，QQ 可能没有登录" }))
      const ask = action => ws.send(JSON.stringify({ action, params: {}, echo: action }))
      ws.on("open", () => ask("get_status"))
      ws.on("message", raw => {
        let d
        try { d = JSON.parse(raw) } catch { return }
        if (d.retcode === 1403 || d.retcode === 1401) return done({ online: false, why: "OneBot 令牌不对" })
        if (d.echo === "get_status") {
          if (d.data?.online !== true) return done({ online: false, why: "QQ 登录已失效" })
          ask("get_login_info")
        } else if (d.echo === "get_login_info") {
          const uin = d.data?.user_id
          // QQ 在线但云崽没接上，对群里来说一样是掉线
          if (!uins().includes(String(uin))) {
            return done({ online: false, uin, why: "QQ 在线，但云崽没有连上" })
          }
          done({ online: true, uin })
        }
      })
    } catch (err) {
      done({ online: false, why: `检查出错：${err.message}` })
    }
  })
}
