import fs from "node:fs"
import { HuitianOfflineAlert } from "./apps/alert.js"

const { version } = JSON.parse(fs.readFileSync(new URL("./package.json", import.meta.url), "utf8"))

logger.info(`QQ 掉线提醒 (Huitian-offline-alert) v${version} 已加载`)

export const apps = { HuitianOfflineAlert }
