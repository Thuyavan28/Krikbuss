import { useState } from 'react'
import type { User } from '../../../../shared/model'
export function Avatar({ user, fallback }: { user: User; fallback?: string }) {
  const [bad, fail] = useState('')
  return (
    <span className="fanFace">
      {user.avatarUrl && user.avatarUrl !== bad ? (
        <img
          alt=""
          referrerPolicy="no-referrer"
          src={user.avatarUrl}
          onError={() => fail(user.avatarUrl!)}
        />
      ) : (
        fallback ||
        user.name
          .trim()
          .split(/\s+/)
          .slice(0, 2)
          .map((x) => x[0])
          .join('')
          .toUpperCase()
      )}
    </span>
  )
}
