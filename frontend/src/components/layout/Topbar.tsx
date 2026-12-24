import { memo } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { motion } from 'motion/react'
import { Bell, Menu, UserRound } from 'lucide-react'
import { useLive, sheet } from '../../stores/live'
import { Avatar } from '../common/Avatar'
import { Logo } from '../common/Logo'
import { top, destinations } from '../../routes/navigation'
export const Topbar = memo(function Topbar() {
  const user = useLive((s) => s.session?.user),
    alertDot = useLive((s) => s.alertDot),
    unread = useLive((s) => s.unread)
  const path = useLocation().pathname
  const profile = useLive(
    (s) => s.sheet === 'Profile' || s.sheet === 'Sign in' || s.sheet === 'My Profile',
  )
  const active = (href: string) =>
    href === '/matches'
      ? top.some((t) => t[0] === path) ||
        path.startsWith('/archive/') ||
        path.startsWith('/matches') ||
        path.startsWith('/fixture/')
      : path === href
  return (
    <header
      className={path.startsWith('/matches') || path.startsWith('/fixture/') ? 'directoryHeader' : ''}
    >
      <div className="wrap bar">
        <Logo />
        <nav className="desktop">
          {destinations.map(([href, label, I]) => (
            <Link className={active(href) ? 'active' : ''} key={href} to={href}>
              {active(href) && <motion.i layoutId="navLine" className="navMark" />}
              {href === '/matches' && <i className="redDot" />}
              {label}
              {href === '/fans' && !!unread && <small>{unread}</small>}
            </Link>
          ))}
        </nav>
        <div className="tools">
          <button
            className="ask"
            title="Ask about the live match"
            aria-label="Match AI"
            onClick={() => sheet('Ask the Match')}
          >
            <svg
              width="24"
              height="24"
              viewBox="0 0 28 28"
              aria-hidden="true"
              fill="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                d="M9 3h10a6.5 6.5 0 0 1 6.5 6.5v6a6.5 6.5 0 0 1-6.5 6.5h-7.5L5 25.5v-5A6.5 6.5 0 0 1 2.5 15.4V9.5A6.5 6.5 0 0 1 9 3Z"
              />
              <g transform="rotate(45 13 12.5)">
                <rect x="11.8" y="4" width="2.4" height="5.3" rx="1" />
                <rect x="10.3" y="9.8" width="5.4" height="10.2" rx="1.3" />
              </g>
              <circle className="aiBall" cx="18.8" cy="16.2" r="2.4" />
            </svg>
            <span>Match AI</span>
          </button>
          <button className="icon" aria-label="Notifications" onClick={() => sheet('Notifications')}>
            <Bell />
            {alertDot && <i className="bellDot" />}
          </button>
          <button
            className={user ? 'userButton' : 'login'}
            aria-label={user ? 'Profile' : 'Sign in'}
            onClick={() => sheet(user ? 'Profile' : 'Sign in')}
          >
            {user ? (
              <Avatar user={user} />
            ) : (
              <>
                <UserRound size={17} />
                Sign in
              </>
            )}
          </button>
          <button className="icon hamburger" aria-label="Menu" onClick={() => sheet('Menu')}>
            <Menu />
          </button>
        </div>
      </div>
      <nav aria-label="Bottom navigation" className="bottom">
        {[destinations[0], destinations[1], destinations[2], destinations[4]].map(
          ([href, label, I]) => (
            <Link key={href} to={href} className={active(href) && !profile ? 'active' : ''}>
              {active(href) && !profile && <motion.i className="currentNav" layoutId="bottomActive" />}
              <I />
              {href === '/predictions' ? 'Predict' : label}
              {href === '/fans' && !!unread && <small>{unread}</small>}
            </Link>
          ),
        )}
        <button
          aria-label="Profile"
          className={profile ? 'active' : ''}
          onClick={() => sheet(user ? 'Profile' : 'Sign in')}
        >
          {profile && <motion.i className="currentNav" layoutId="bottomActive" />}
          {user ? (
            <Avatar user={user} fallback={user.email?.trim().charAt(0).toUpperCase()} />
          ) : (
            <UserRound />
          )}
          Profile
        </button>
      </nav>
    </header>
  )
})
