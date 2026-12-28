import cfg from "../../../lib/config/config.js"
import Config from "../config/config.js"

/** 算出用哪个账号、发给谁；配不出来时返回 error */
export function target() {
  const { bot, users } = Config.get("notify")
  const id = String(bot || "") || Array.from(Bot.uin).map(String).find(i => Bot[i]?.adapter?.id === "QQBot")
  if (!id) return { error: "没有可用的提醒账号，请在 notify.bot 填写" }
  if (!Bot[id]) return { id, error: `提醒账号 ${id} 没有连接` }
  // 频道私信的 ID（qg_ 开头）不能主动发消息，自动取主人时跳过
  const list = (users?.length ? users : (cfg.master?.[id] || []).filter(i => !String(i).startsWith("qg_"))).map(String)
  if (!list.length) return { id, error: `账号 ${id} 没有主人，请在 notify.users 填写接收人` }
  return { id, users: list }
}

/** 私聊所有接收人，至少一个送出就算成功。部分适配器发送失败不抛异常，要看有没有 message_id */
export async function notify(text) {
  const t = target()
  if (t.error) {
    logger.error(`[Huitian-offline-alert] 提醒没发出去：${t.error}`)
    return false
  }
  let ok = false
  for (const user of t.users) {
    try {
      const r = await Bot[t.id].pickFriend(user).sendMsg(text)
      const sent = Array.isArray(r?.message_id) ? r.message_id.length > 0 : !!r?.message_id
      if (sent) ok = true
      else logger.error("[Huitian-offline-alert] 提醒没发出去：适配器没有返回消息编号")
    } catch (err) {
      logger.error(`[Huitian-offline-alert] 提醒没发出去：${err?.message || err}`)
    }
  }
  if (ok) logger.mark(`[Huitian-offline-alert] 已私聊主人：${text.split("\n")[0]}`)
  return ok
}
