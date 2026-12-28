import fs from "node:fs"
import path from "node:path"
import WebSocket from "ws"
import YAML from "yaml"
import Config from "../config/config.js"

const TIMEOUT = 8000
const NAPCAT_CFG = path.join(process.cwd(), "plugins/napcat-adapter/config/config/cfg.yaml")

/** 被监控 QQ 的 OneBot 地址：优先用本插件配置，留空则读 napcat-adapter 的 */
export function endpoint() {
  const { url, token } = Config.get("onebot")
  if (url) return { url, token }
  if (!fs.existsSync(NAPCAT_CFG)) return null
  const c = YAML.parse(fs.readFileSync(NAPCAT_CFG, "utf8")) || {}
  return c.baseUrl ? { url: c.baseUrl, token: c.accessToken } : null
}

/**
 * 直接问 OneBot 端 QQ 在不在线。不看云崽里的账号状态，因为登录失效后云崽仍会显示在线。
 * 连不上、超时、令牌错误都算不在线。
 * @returns {Promise<{online: boolean, uin?: number|string, why?: string, unconfigured?: boolean}>}
 */
export function probe() {
  return new Promise(resolve => {
    let ws, timer
    const done = r => {
      clearTimeout(timer)
      try { ws?.terminate() } catch {}
      resolve(r)
    }
    try {
      const ep = endpoint()
      if (!ep) return done({ online: false, unconfigured: true, why: "没有配置 OneBot 地址" })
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
          if (!Array.from(Bot.uin).map(String).includes(String(uin))) {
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
