import { Check, Lock, CircleAlert } from 'lucide-react'
import type { ButtonHTMLAttributes } from 'react'
type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  busy?: boolean
  pending?: string
  variant?: 'seam' | 'chomper' | 'trace'
  success?: boolean
  locked?: boolean
  failed?: boolean
}
export function Action({
  busy,
  pending,
  variant = 'seam',
  success,
  locked,
  failed,
  children,
  className = '',
  disabled,
  ...props
}: Props) {
  return (
    <button
      {...props}
      className={'primary action ' + className + (success ? ' success' : '')}
      aria-busy={!!busy}
      disabled={busy || disabled || locked}
    >
      {busy ? (
        <>
          {variant === 'trace' ? (
            <svg className="edgeLoad" aria-hidden>
              <rect x="1" y="1" width="99%" height="94%" rx="9" pathLength="100" />
            </svg>
          ) : (
            <i aria-hidden className={'loadingBall load-' + variant} />
          )}{' '}
          {pending}
        </>
      ) : (
        <>
          {locked ? (
            <Lock size={16} />
          ) : success ? (
            <Check size={16} />
          ) : failed ? (
            <CircleAlert size={16} />
          ) : null}
          {children}
        </>
      )}
    </button>
  )
}
