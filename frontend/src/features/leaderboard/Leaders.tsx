import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { motion } from 'motion/react'
import { ChevronRight, Trophy } from 'lucide-react'
import { api } from '../../services/api'
import { useLive } from '../../stores/live'
export function Leaders({ compact = false }: { compact?: boolean }) {
  const { data, isLoading, isPaused, error } = useQuery({
    queryKey: ['leaders'],
    queryFn: () => api('/leaderboard'),
  })
  const id = useLive((s) => s.session?.user.id)
  return (
    <section className="panel">
      <div className="panelTitle">
        <h2>
          <Trophy />
          Leaderboard
        </h2>
        {compact && (
          <Link to="/leaderboard">
            View all <ChevronRight />
          </Link>
        )}
      </div>
      {data?.length ? (
        data.slice(0, compact ? 5 : data.length).map((r: any, k: number) => (
          <motion.div layout="position" className="item" key={r.userId}>
            <span>
              {k + 1}. {r.name} {r.userId === id ? '(you)' : ''}
              {!compact && (
                <small>
                  {r.exact} exact · {r.accuracy}% accuracy · {r.streak} streak
                </small>
              )}
            </span>
            <b>{r.points} pts</b>
          </motion.div>
        ))
      ) : (
        <p className="pad">
          {isPaused ? 'Reconnect to load rankings.' : error?.message ||
            (isLoading ? 'Loading rankings…' : 'Rankings appear after the first prediction settles.')}
        </p>
      )}
    </section>
  )
}
