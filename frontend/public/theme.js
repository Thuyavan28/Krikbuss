function setTheme() {
  const t = localStorage.theme || 'system'
  document.documentElement.dataset.theme =
    t === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : t
  document.documentElement.dataset.reduce = String(
    localStorage.reduce === 'true' || matchMedia('(prefers-reduced-motion: reduce)').matches,
  )
}
setTheme()
for (const q of ['(prefers-color-scheme: dark)', '(prefers-reduced-motion: reduce)'])
  matchMedia(q).addEventListener('change', setTheme)
