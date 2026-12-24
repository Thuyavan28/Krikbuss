import { useSyncExternalStore } from 'react'

function subscribe(update: () => void) {
  window.addEventListener('online', update)
  window.addEventListener('offline', update)
  return () => {
    window.removeEventListener('online', update)
    window.removeEventListener('offline', update)
  }
}

export const useOnline = () => useSyncExternalStore(subscribe, () => navigator.onLine)
