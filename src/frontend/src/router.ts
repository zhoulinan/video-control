/** 极简路径路由（V-001 同栈不引入新依赖）：/ 看板，/workshop 工作台。 */

export function getPathname(): string {
  const path = window.location.pathname.replace(/\/+$/, '')
  return path === '' ? '/' : path
}

export function navigate(path: string): void {
  window.history.pushState({}, '', path)
  window.dispatchEvent(new PopStateEvent('popstate'))
}
