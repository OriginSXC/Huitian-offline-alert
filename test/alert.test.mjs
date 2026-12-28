// 用假的 OneBot 服务和假的云崽环境跑一遍掉线、恢复、重试；不会碰真实账号
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { createRequire } from "node:module"
import { EventEmitter } from "node:events"
import { fileURLToPath, pathToFileURL } from "node:url"

const src = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const require = createRequire(path.join(src, "index.js"))
const { WebSocketServer } = require("ws")
const modules = require.resolve("ws").replace(/([\\/]node_modules)[\\/].*$/, "$1")

// 搭一个临时云崽目录
const root = fs.mkdtempSync(path.join(os.tmpdir(), "huitian-offline-alert-"))
process.on("exit", () => fs.rmSync(root, { recursive: true, force: true }))
const dir = path.join(root, "plugins/Huitian-offline-alert")
for (const f of ["index.js", "guoba.support.js", "package.json", "apps", "model"]) fs.cpSync(path.join(src, f), path.join(dir, f), { recursive: true })
for (const f of ["config.js", "default.yaml"]) fs.cpSync(path.join(src, "config", f), path.join(dir, "config", f))
fs.symlinkSync(modules, path.join(root, "node_modules"), "dir")
fs.mkdirSync(path.join(root, "lib/config"), { recursive: true })
fs.writeFileSync(path.join(root, "lib/config/config.js"), 'export default { master: { official: ["qg_1", "owner"], 111: ["qq-owner"], 222: ["qq-owner2"], kook: ["k-owner"] } }\n')
fs.writeFileSync(path.join(root, "package.json"), '{"type":"module"}')
process.chdir(root)

const napcat = path.join(root, "plugins/napcat-adapter/config/config/cfg.yaml")
const PORT = 39817
const QQ = 111
let wss, mode, sent, sendOk, store, now
const start = () => new Promise(ok => {
  wss = new WebSocketServer({ port: PORT, host: "127.0.0.1", verifyClient: i => i.req.headers.authorization === "Bearer tk" }, ok)
  wss.on("connection", w => {
    w.send(JSON.stringify({ post_type: "meta_event" }))
    w.on("message", m => {
      const d = JSON.parse(m)
      w.send(JSON.stringify({ echo: d.echo, data: d.action === "get_status" ? { online: mode !== "kicked" } : { user_id: QQ } }))
    })
  })
})
const stop = () => new Promise(ok => { for (const c of wss.clients) c.terminate(); wss.close(ok) })

const log = []
globalThis.plugin = class { constructor(o) { Object.assign(this, o) } }
globalThis.logger = Object.fromEntries(["info", "mark", "warn", "error"].map(k => [k, m => log.push(`${k} ${m}`)]))
globalThis.redis = { get: async k => store[k] ?? null, set: async (k, v) => { store[k] = v } }
const official = {
  adapter: { id: "QQBot" },
  pickFriend: id => ({ sendMsg: async t => { sent.push([id, t]); return { message_id: sendOk ? ["x"] : [] } } }),
}

const { apps } = await import(pathToFileURL(path.join(dir, "index.js")).href)
const { default: Config } = await import(pathToFileURL(path.join(dir, "config/config.js")).href)
const { planUpdate } = await import(pathToFileURL(path.join(dir, "guoba.support.js")).href)
const p = new apps.HuitianOfflineAlert()
const tick = async n => { while (n--) { await p.check(now); now += 120e3 } }
const say = async (fnc, msg = "") => { let r; await p[fnc]({ msg, reply: m => { r = m } }); return r }
const clean = fs.readFileSync(path.join(dir, "config/config.yaml"), "utf8")

let count = 0
const T = async (name, f) => {
  sent = []; store = {}; sendOk = true; mode = "up"; now = 1.8e12; log.length = 0
  fs.writeFileSync(path.join(dir, "config/config.yaml"), clean)
  fs.mkdirSync(path.dirname(napcat), { recursive: true })
  fs.writeFileSync(napcat, `baseUrl: ws://127.0.0.1:${PORT}\naccessToken: tk\n`)
  globalThis.Bot = { uin: [QQ, "official"], official }
  await start()
  try { await f() } finally { await stop().catch(() => {}) }
  console.log(`PASS ${++count} ${name}`)
}

await T("在线不提醒", async () => { await tick(5); assert.equal(sent.length, 0) })
await T("短暂离线不提醒", async () => { await tick(1); await stop(); await tick(2); await start(); await tick(3); assert.equal(sent.length, 0) })
await T("满 5 分钟提醒一次，恢复后通知一次，跳过频道主人", async () => {
  await tick(1); await stop(); await tick(3); assert.equal(sent.length, 0)
  await tick(10); assert.equal(sent.length, 1); assert.equal(sent[0][0], "owner"); assert.match(sent[0][1], /QQ 号 111 掉线了.*约 6 分钟/)
  await start(); await tick(3); assert.equal(sent.length, 2); assert.match(sent[1][1], /已恢复在线，共离线约 26 分钟/)
})
await T("6 小时后重复提醒", async () => { mode = "kicked"; await tick(190); assert.equal(sent.length, 2) })
await T("repeat_hours 为 0 只提醒一次", async () => { Config.update([[["check", "repeat_hours"], 0]]); mode = "kicked"; await tick(400); assert.equal(sent.length, 1) })
await T("登录失效", async () => { mode = "kicked"; await tick(5); assert.match(sent[0][1], /登录已失效/) })
await T("在线但云崽没连上", async () => { Bot.uin = ["official"]; await tick(5); assert.match(sent[0][1], /云崽没有连上/) })
await T("令牌不对", async () => { Config.update([[["onebot", "url"], `ws://127.0.0.1:${PORT}`], [["onebot", "token"], "bad"]]); await tick(5); assert.match(sent[0][1], /令牌不对/) })
await T("自填地址优先", async () => { fs.rmSync(napcat); Config.update([[["onebot", "url"], `ws://127.0.0.1:${PORT}`], [["onebot", "token"], "tk"]]); await tick(5); assert.equal(sent.length, 0); assert.equal(JSON.parse(store["Yz:Huitian-offline-alert:state"]).uin, QQ) })
await T("没配置时不提醒，只警告一次", async () => { fs.rmSync(napcat); Config.update([[["accounts", "enable"], false]]); await tick(5); assert.equal(sent.length, 0); assert.equal(log.filter(l => l.startsWith("warn")).length, 1) })
await T("发送失败隔 10 分钟重试", async () => { mode = "kicked"; sendOk = false; await tick(9); assert.equal(sent.length, 2); sendOk = true; await tick(4); assert.equal(sent.length, 2); await tick(6); assert.equal(sent.length, 3) })
await T("恢复通知失败会重试，时长不变", async () => { mode = "kicked"; await tick(5); mode = "up"; sendOk = false; await tick(2); sendOk = true; await tick(8); assert.equal(sent.length, 3); assert.equal(sent[1][1], sent[2][1]) })
await T("关闭恢复通知", async () => { Config.update([[["check", "recover_notice"], false]]); mode = "kicked"; await tick(5); mode = "up"; await tick(3); assert.equal(sent.length, 1) })
await T("云崽停过后重新计时", async () => { mode = "kicked"; await tick(1); now += 3600e3; await tick(2); assert.equal(sent.length, 0) })
await T("指定账号和多个接收人", async () => { Bot.other = official; Config.update([[["notify", "bot"], "other"], [["notify", "users"], ["a", "b"]]]); await say("test"); assert.deepEqual(sent.map(i => i[0]), ["a", "b"]) })
await T("指令", async () => {
  assert.match(await say("status"), /QQ 号 111：在线\nQQ 官方机器人 official：在线\n提醒方式：账号 official 私聊 1 人/)
  assert.match(await say("test"), /已发出/); sendOk = false; assert.match(await say("test"), /没发出去/)
  Bot.uin = [QQ]; assert.match(await say("test"), /没有可用的提醒账号/)
  assert.ok(p.rule.every(r => r.permission === "master"))
})
await T("总开关和检查间隔", async () => {
  mode = "kicked"; const real = Date.now
  try {
    Config.update([[["enable"], false]]); Date.now = () => now; await p.tick(); assert.deepEqual(store, {})
    Config.update([[["enable"], true]]); let n = 0; const check = p.check; p.check = async () => { n++ }
    for (let i = 0; i < 6; i++) { await p.tick(); now += 60e3 }
    delete p.check; assert.equal(check, p.check); assert.equal(n, 3)
  } finally { Date.now = real }
})
await T("锅巴保存：只写改动、拒绝错误值、保留注释", async () => {
  assert.deepEqual(planUpdate(Config.get()), { entries: [], errors: [] })
  assert.equal(planUpdate({ "check.interval_min": 0, "onebot.url": "http://x" }).errors.length, 2)
  const { entries } = planUpdate({ "check.interval_min": 3, "notify.users": [" a ", "a"], enable: true }); assert.equal(entries.length, 2)
  Config.update(entries); assert.equal(Config.get("check").interval_min, 3); assert.deepEqual(Config.get("notify").users, ["a"])
  assert.match(fs.readFileSync(path.join(dir, "config/config.yaml"), "utf8"), /# 每隔几分钟检查一次/)
})

/* ---------------- Miao-Yunzai：Bot 本身就是 icqq 客户端 ---------------- */
const notice = path.join(root, "config/config/notice.yaml")
fs.mkdirSync(path.dirname(notice), { recursive: true })
let calls, reply
const realFetch = globalThis.fetch
globalThis.fetch = async (url, o = {}) => {
  calls.push([String(url), o.body ? JSON.parse(o.body) : null])
  const r = typeof reply === "function" ? reply(String(url)) : reply
  if (r instanceof Error) throw r
  return new Response(JSON.stringify(r), { status: 200 })
}
const M = (name, yaml, f) => T(name, async () => {
  fs.rmSync(napcat)
  fs.writeFileSync(notice, yaml)
  calls = []; reply = { code: 0 }
  const bot = Object.assign(new EventEmitter(), { uin: QQ, online: true, terminate() {}, isOnline() { return this.online } })
  bot[QQ] = bot
  bot.pickFriend = () => { throw new Error("掉线的 QQ 不能用来发消息") }
  globalThis.Bot = bot
  bot.drop = message => { bot.online = false; bot.emit("system.offline", { message }) }
  bot.back = () => { bot.online = true; bot.emit("system.online") }
  try { await f(bot) } finally { fs.rmSync(notice) }
})

await M("icqq：掉线推送并写明原因，恢复后通知，密钥沿用 notice.yaml", "sct: SCT1key\niyuu:\nfeishu_webhook:\n", async bot => {
  p.init(); await tick(2); assert.equal(calls.length, 0)
  bot.drop("你的账号在别处登录。\n如非本人操作请改密"); await tick(5); assert.equal(calls.length, 1)
  assert.equal(calls[0][0], "https://sctapi.ftqq.com/SCT1key.send")
  assert.match(calls[0][1].desp, /QQ 号 111 掉线了[\s\S]*原因：你的账号在别处登录。 如非本人操作请改密。/)
  bot.back(); await tick(2); assert.equal(calls.length, 2); assert.match(calls[1][1].desp, /已恢复在线/)
  bot.online = false; await tick(5); assert.match(calls[2][1].desp, /原因：icqq 已断开/)
  assert.equal(bot.listenerCount("system.offline"), 1)
})
await M("icqq：短暂断网重连不提醒", "sct: SCT1key\n", async bot => { bot.drop("server is busy"); await tick(2); bot.back(); await tick(5); assert.equal(calls.length, 0) })
await M("icqq：三种推送同时发，格式正确", "sct: sctp12tabc\niyuu: IYUU1\nfeishu_webhook: https://open.feishu.cn/hook/x\n", async () => {
  assert.match(await say("status"), /QQ 号 111：在线\n提醒方式：Server酱、IYUU、飞书/)
  assert.match(await say("test"), /已发出/); assert.equal(calls.length, 3)
  assert.equal(calls[0][0], "https://12.push.ft07.com/send/sctp12tabc.send")
  assert.match(calls[1][0], /^https:\/\/iyuu\.cn\/IYUU1\.send\?text=.+&desp=.+/)
  assert.equal(calls[2][1].msg_type, "text"); assert.match(calls[2][1].content.text, /测试消息/)
})
await M("icqq：自己填的密钥优先；推送失败会重试且日志不带密钥", "sct: SCTmiao\n", async bot => {
  Config.update([[["notify", "sct"], "SCTmine"]])
  reply = u => u.includes("SCTmine") ? { code: 40001, message: "错误的Key SCTmine" } : { code: 0 }
  bot.drop("x"); await tick(9); assert.equal(calls.length, 2)
  reply = Object.assign(new TypeError("fetch failed https://x/SCTmine"), { cause: { code: "ECONNRESET" } }); await tick(5); assert.equal(calls.length, 3)
  assert.ok(log.some(l => l.includes("错误的Key ***")) && log.some(l => l.includes("ECONNRESET"))); assert.ok(!log.some(l => l.includes("SCTmine")))
})
await M("icqq：没有推送渠道时说明原因，掉线的 QQ 不能当提醒账号", "sct:\n", async () => {
  assert.match(await say("test"), /请填写 Server酱、IYUU 或飞书/)
  Config.update([[["notify", "bot"], String(QQ)], [["notify", "users"], ["1"]], [["notify", "sct"], "k"]])
  assert.match(await say("status"), /提醒方式：Server酱\n注意：提醒账号 111 自己掉线时发不出提醒/)
})
await M("icqq：skip_login 不误报；强制方式不匹配时不检查", "sct: k\n", async bot => {
  bot.uin = 88888; bot.online = false; await tick(9); assert.equal(calls.length, 0)
  bot.uin = QQ; Config.update([[["monitor"], "onebot"]]); await tick(9); assert.equal(calls.length, 0)
  Config.update([[["monitor"], "icqq"]]); await tick(5); assert.equal(calls.length, 1)
})
await T("TRSS：推送和私聊同时用，提醒账号掉线时仍能推送", async () => {
  calls = []; reply = { code: 0 }; Config.update([[["notify", "sct"], "k"]]); mode = "kicked"
  await tick(5); assert.equal(sent.length, 1); assert.equal(calls.length, 1)
  assert.match(await say("status"), /提醒方式：账号 official 私聊 1 人、Server酱/)
  Bot.uin = [QQ]; delete Bot.official; assert.match(await say("test"), /已发出/); assert.equal(calls.length, 2)
  assert.equal(planUpdate({ monitor: "x", "notify.feishu_webhook": "http://x" }).errors.length, 2)
})

/* ---------------- TRSS-Yunzai 上的其他账号 ---------------- */
const make = (id, adapter, extra = {}) => ({ adapter, pickFriend: to => ({ sendMsg: async t => { sent.push([to, t, id]); return { message_id: sendOk ? 1 : undefined } } }), ...extra })
const accounts = () => JSON.parse(store["Yz:Huitian-offline-alert:accounts"] || "{}")
const N = (name, f) => T(name, async () => {
  calls = []; const ws = { readyState: 1 }
  Bot[QQ] = make(QQ, "OneBotv11") // napcat-adapter 的账号，adapter 是字符串
  Bot.official = make("official", { id: "QQBot", name: "QQBot" }, { sdk: { sessionManager: { receiver: { handler: { ws } } } } })
  await f(ws)
})

await N("官方机器人掉线：改用 QQ 号私聊它的主人，恢复后换回来", async ws => {
  await tick(1); assert.deepEqual(Object.keys(accounts()), ["official"])
  ws.readyState = 3; await tick(5); assert.equal(sent.length, 1)
  assert.deepEqual([sent[0][0], sent[0][2]], ["qq-owner", QQ])
  assert.match(sent[0][1], /^QQ 官方机器人 official 掉线了，从 .*原因：和平台的连接已断开。$/s); assert.doesNotMatch(sent[0][1], /重新登录 QQ/)
  ws.readyState = 1; await tick(2); assert.equal(sent.length, 2); assert.equal(sent[1][2], "official"); assert.match(sent[1][1], /官方机器人 official 已恢复在线/)
})
await N("原版 QQBot-Plugin 的连接位置也能识别，短暂重连不提醒", async () => {
  const ws = { readyState: 3 }; Bot.official.sdk = { ws }; await tick(2); ws.readyState = 1; await tick(4); assert.equal(sent.length, 0)
  ws.readyState = 2; await tick(5); assert.equal(sent.length, 1)
})
await N("改版 QQBot-Plugin 主动断开后没有 ws，也能识别", async () => {
  const receiver = { isClosed: false, handler: { ws: { readyState: 1 } } }; Bot.official.sdk = { sessionManager: { receiver } }; await tick(2)
  receiver.isClosed = true; delete receiver.handler.ws; await tick(5); assert.equal(sent.length, 1); receiver.isClosed = false; await tick(1); assert.equal(sent.length, 2)
})
await N("webhook 模式没有连接可查，只看账号在不在", async () => { Bot.official.sdk = { sessionManager: { receiver: { handler: {} } } }; await tick(6); assert.equal(sent.length, 0) })
const reverse = send => make("222", { id: "QQ", name: "OneBotv11" }, { sendApi: send, ws: { readyState: 1 } })
await N("反向 WebSocket：登录失效、不支持 get_status、断开连接", async () => {
  let reply2 = async () => ({ data: { online: true } }); Bot[222] = reverse(a => { assert.equal(a, "get_status"); return reply2() }); Bot.uin.push(222)
  await tick(6); assert.equal(sent.length, 0)
  reply2 = async () => { throw new Error("不支持的 API") }; await tick(6); assert.equal(sent.length, 0)
  reply2 = async () => ({ data: { online: false } }); await tick(5); assert.equal(sent.length, 1)
  assert.equal(sent[0][2], "official"); assert.match(sent[0][1], /^QQ 号 222 掉线了.*QQ 登录已失效.*请重新登录 QQ。$/s)
  reply2 = async () => ({ data: { online: true } }); await tick(1); assert.match(sent[1][1], /QQ 号 222 已恢复/)
  Bot.uin.pop(); delete Bot[222]; await tick(5); assert.equal(sent.length, 3)
  assert.match(sent[2][1], /^QQ 号 222 掉线了.*没有连上云崽.*#掉线提醒移除 222$/s)
})
await N("移除账号：没连的才能移除，重连后恢复监控", async () => {
  Bot[222] = reverse(async () => ({})); Bot.uin.push(222); await tick(1)
  assert.match(await say("remove", "#掉线提醒移除 222"), /还连着云崽/)
  Bot.uin.pop(); delete Bot[222]; await tick(1)
  assert.match(await say("status"), /QQ 号 222：离线（没有连上云崽），从 /)
  assert.match(await say("remove", "#掉线提醒移除 222"), /已移除 222/); await tick(9); assert.equal(sent.length, 0); assert.equal(accounts()[222], undefined)
  assert.match(await say("remove", "#掉线提醒移除 999"), /没有在监控/)
  Bot[222] = reverse(async () => ({})); Bot.uin.push(222); await tick(1); assert.ok(accounts()[222])
})
await N("提醒期间被移除的账号不会又写回来", async () => {
  Bot[222] = reverse(async () => ({})); Bot.uin.push(222); await tick(1); Bot.uin.pop(); delete Bot[222]; await tick(3)
  Bot.official.pickFriend = () => ({ sendMsg: async () => { sent.push(1); await say("remove", "#掉线提醒移除 222"); return { message_id: 1 } } })
  await tick(1); assert.equal(sent.length, 1); assert.equal(accounts()[222], undefined)
})
await N("多个账号同时掉线合并成一条", async ws => {
  Bot.kook = make("kook", { id: "KOOK", name: "KOOK" }); Bot.uin.push("kook"); await tick(1)
  mode = "kicked"; ws.readyState = 3; await tick(5); assert.equal(sent.length, 1); assert.equal(sent[0][2], "kook"); assert.equal(sent[0][0], "k-owner")
  assert.match(sent[0][1], /^QQ 号 111 掉线了[\s\S]*\n\nQQ 官方机器人 official 掉线了/)
})
await N("KOOK 的连接断开能识别", async () => {
  const websocket = { Socket: { readyState: 1 } }; Bot.kook = make("kook", { id: "KOOK", name: "KOOK" }, { sdk: { websocket } }); Bot.uin.push("kook")
  await tick(3); assert.equal(sent.length, 0); websocket.Socket.readyState = 3; await tick(5); assert.equal(sent.length, 1); assert.match(sent[0][1], /^KOOK 账号 kook 掉线了/)
})
await N("首选账号发不出去时换下一个", async () => {
  Bot.kook = make("kook", { id: "KOOK", name: "KOOK" }); Bot.uin.push("kook")
  Bot.official.pickFriend = () => ({ sendMsg: async () => ({ message_id: [] }) }); mode = "kicked"; await tick(5); assert.equal(sent.length, 1); assert.equal(sent[0][2], "kook")
})
await N("不监控：主 QQ 不重复、标准输入和早柚核心、ignore、总开关", async () => {
  Bot.stdin = make("stdin", { id: "stdin", name: "标准输入" }); Bot.core = make("core", { id: "GSUIDCore", name: "早柚核心" }); Bot.uin.push("stdin", "core")
  await tick(1); assert.deepEqual(Object.keys(accounts()), ["official"])
  Config.update([[["accounts", "ignore"], ["official"]]]); await tick(1); assert.deepEqual(accounts(), {})
  Config.update([[["accounts", "ignore"], []], [["accounts", "enable"], false]]); await tick(1); assert.deepEqual(accounts(), {})
})
await N("状态会说明首选账号掉线时改用谁", async () => { await tick(1); assert.match(await say("status"), /QQ 号 111：在线\nQQ 官方机器人 official：在线\n提醒方式：账号 official 私聊 1 人\nofficial 掉线时改用：账号 111 私聊 1 人/)
  Bot.uin.pop(); delete Bot.official; store = {}; assert.match(await say("status"), /提醒方式：账号 111 私聊 1 人\n注意：QQ 号 111 自己掉线时，没有别的方式能提醒你/)
})
globalThis.fetch = realFetch
console.log(`全部通过：${count} 项`)
process.exit(0)
