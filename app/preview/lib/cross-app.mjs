// 预览里的跨应用跳转：和后端 app/domain/cross_app.py 同一套规则。
export function linksAnswer(config) {
  const targets = {}
  for (const name of config.targets) {
    if (config.apps[name]) targets[name] = { web_base_url: config.apps[name] }
  }
  return { app: config.app, targets }
}
