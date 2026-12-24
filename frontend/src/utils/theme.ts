export function applyTheme(value: string) {
  localStorage.theme = value
  ;(window as any).setTheme()
}
