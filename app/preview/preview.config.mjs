// 预览的配置：这个应用是谁、用哪几个端口、预览里别的应用在哪。
export const previewConfig = {
  app: 'knowbase',
  port: 3120,
  nextPort: 3121,
  apps: {
    knowfeed: 'http://localhost:3110',
    knowbase: 'http://localhost:3120',
    knowbench: 'http://localhost:3100',
  },
  targets: [],
  // 刚打开预览时用哪个情景
  defaultScenario: 'signed-in',
}
