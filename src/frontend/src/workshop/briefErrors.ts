/** 生成失败的错误文案映射：缺密钥 / 引擎不可用 / 口径不过，均明确文案不白屏。 */
export function briefErrorMessage(status: number, detail: string): string {
  if (detail.includes('MAAS_API_KEY') || detail.includes('密钥')) {
    return '请配置密钥：后端未设置 MAAS_API_KEY（请在 .env 配置后重启后端）'
  }
  if (status === 503) {
    return '生成服务暂不可用：外部生成引擎当前不可达，存量稿件仍可查看与编辑'
  }
  return `生成失败：${detail}`
}
