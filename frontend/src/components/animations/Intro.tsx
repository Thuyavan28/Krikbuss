import { useEffect } from 'react'
import { ChevronRight } from 'lucide-react'
import '../../styles/intro.css'

function Wicket() {
  return (
    <g transform="translate(22 0) skewX(-8)">
      <defs>
        <g id="kb-stump">
          <rect
            x="-12"
            y="108"
            width="24"
            height="194"
            rx="5"
            fill="white"
            stroke="var(--navy)"
            strokeWidth="5"
          />
          <path fill="var(--blue)" d="M-2 111H8V299H-5Z" />
          <path fill="#4988a9" d="M5 111H9V299H3Z" />
          <path fill="var(--navy)" d="M-11 137H11V169H-11zM-11 174H11V178H-11z" />
          <path fill="var(--lemon)" d="M-10 143H10V152H-10zM-10 156H10V161H-10z" />
        </g>
        <g id="kb-bail" stroke="var(--navy)" strokeLinejoin="round">
          <path d="M-27 -4H-16V-8H16V-4H27V4H16V8H-16V4H-27Z" strokeWidth="4" fill="white" />
          <path d="M-14 0H14V6H-14Z" fill="var(--blue)" stroke="none" />
          <path d="M-10 -7V7M10 -7V7" strokeWidth="2" />
        </g>
      </defs>
      {[194, 244, 294].map((x, i) => (
        <g transform={`translate(${x} 0)`} key={x}>
          <g className={`openingStump stump${i}`}>
            <use href="#kb-stump" />
          </g>
        </g>
      ))}
      <g transform="translate(219 102)">
        <g className="openingBail bailLeft">
          <use href="#kb-bail" />
        </g>
      </g>
      <g transform="translate(269 102)">
        <g className="openingBail bailRight">
          <use href="#kb-bail" />
        </g>
      </g>
    </g>
  )
}

// The leather stays lit from the top left as the raised, double-stitched seam spins.
function CricketBall() {
  return (
    <g transform="translate(331 211)">
      <g className="openingBall">
        <circle r="87" fill="var(--navy)" />
        <circle r="81" fill="#a11c39" stroke="white" strokeWidth="5" />
        <path d="M-79 0A79 79 0 0 1 76 -22C86 47 -18 98 -73 28Q-79 15 -79 0" fill="#ec3547" />
        <path d="M-76 -10A77 77 0 0 1 55 -54C25 -65 12 -24 -12 -5S-68 12 -76 -10" fill="#ff574e" />
        <path
          d="M-71 -20Q-56 -70 -5 -73Q-51 -63 -71 -20M18 74Q59 59 73 20Q66 63 18 74"
          fill="#ffb195"
        />
        <g className="ballSeam" fill="none" strokeLinecap="round">
          <path d="M-60 50C-49 -16 18 -62 68 -39" stroke="#9d1834" strokeWidth="16" />
          <path d="M-60 50C-49 -16 18 -62 68 -39" stroke="#ff705c" strokeWidth="13" />
          <path d="M-60 50C-49 -16 18 -62 68 -39" stroke="#861931" strokeWidth="3" />
          <path
            d="M-64 44C-47 -23 17 -66 63 -46M-55 55C-43 -9 20 -58 71 -32"
            stroke="#fff5cf"
            strokeWidth="3.6"
            strokeDasharray="5 5"
          />
          <path
            d="M-69 34C-44 -33 15 -69 54 -53M-47 61C-37 -3 22 -53 74 -23"
            stroke="#ffe5c7"
            strokeWidth="2"
            strokeDasharray="3 6"
          />
        </g>
      </g>
    </g>
  )
}

function Impact() {
  return (
    <svg className="openingArt" viewBox="0 0 560 320" fill="none" aria-hidden="true">
      <defs>
        <pattern
          id="kb-print"
          width="11"
          height="11"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(25)"
        >
          <circle cx="4" cy="4" r="2.5" fill="#37698a" />
        </pattern>
      </defs>
      <g className="openingField">
        <circle cx="276" cy="178" r="132" fill="#173854" />
        <path d="M147 205A132 132 0 0 1 381 98Z" fill="url(#kb-print)" />
        <path
          d="M134 203A144 144 0 0 1 363 64M396 98A144 144 0 0 1 389 268"
          stroke="#37698a"
          strokeWidth="2"
        />
        <path
          d="M112 218A169 169 0 0 1 192 31M386 50A169 169 0 0 1 444 196"
          stroke="#37698a"
          strokeWidth="6"
          strokeDasharray="2 9"
        />
      </g>
      <g className="openingStrike">
        <path
          d="M61 150L174 189L110 141L228 195L157 79L265 174L304 76L308 169L448 47L368 158L515 121L374 210L477 203L332 260L109 288L186 228Z"
          fill="#347da1"
        />
        <path
          d="M71 213L180 211L93 166L235 209L167 109L261 174L405 81L349 157L485 112L376 193L467 175L325 244L137 251L191 231Z"
          fill="var(--blue)"
        />
        <path
          d="M104 126L172 163L119 127ZM398 128L484 57L442 102ZM421 225L504 199L451 224ZM404 76L427 28L410 51Z"
          fill="var(--lemon)"
        />
        <path
          d="M143 100L151 106M457 149L481 138M111 198L89 193M405 249L436 245"
          stroke="white"
          strokeWidth="4"
        />
      </g>
      <Wicket />
      <path d="M71 304L185 289L361 295L471 304Z" fill="#37698a" />
      <path d="M100 305L202 299H396L465 305Z" fill="var(--blue)" />
      <g className="openingTrail">
        <path d="M19 296Q149 203 309 162L326 244Q174 242 19 296" fill="var(--navy)" />
        <path d="M37 284Q137 214 290 172L283 190Q156 218 37 284" fill="white" />
        <path d="M54 286Q161 230 278 205L286 236Q171 235 54 286" fill="var(--lemon)" />
        <path d="M123 274L283 244L275 253Z" fill="var(--blue)" />
      </g>
      <CricketBall />
    </svg>
  )
}

const letters = [
  'M0 0H21V27L40 0H65L38 34L63 72H37L21 44V72H0Z',
  'M67 0H107Q128 0 128 21Q128 38 114 43L130 72H106L93 47H88V72H67ZM88 16V31H99Q107 31 107 23Q107 16 99 16Z',
  'M134 0H155V72H134Z',
  'M161 0H182V27L201 0H226L199 34L224 72H198L182 44V72H161Z',
  'M228 0H267Q288 0 288 18Q288 30 277 34Q290 37 290 51Q290 72 266 72H228ZM249 15V28H260Q267 28 267 21Q267 15 260 15ZM249 42V57H261Q269 57 269 49Q269 42 261 42Z',
  'M295 0H316V44Q316 55 326 55Q336 55 336 44V0H357V45Q357 74 326 74Q295 74 295 45Z',
  'M362 0H420V16L388 54H420V72H360V56L392 18H362Z',
  'M425 0H483V16L451 54H483V72H423V56L455 18H425Z',
]

function Wordmark() {
  return (
    <strong>
      <span className="sr-only">KRIKBUZZ LIVE</span>
      <svg viewBox="0 0 560 146" aria-hidden="true" fill="white">
        <g transform="translate(46 5) skewX(-12)" fillRule="evenodd">
          {letters.map((d, i) => (
            <path
              key={d}
              className="openingLetter"
              d={d}
              style={{ animationDelay: `calc(var(--hit) + ${i * 27}ms)` }}
            />
          ))}
        </g>
        <g className="openingLive">
          <path d="M64 114L192 111L190 117ZM368 111L496 114L366 117Z" fill="var(--blue)" />
          <g transform="translate(216 92) skewX(-12)">
            <path d="M0 0H140V44H0Z" fill="var(--lemon)" />
            <g fill="var(--navy)">
              <circle cx="21" cy="22" r="6" />
              <path d="M39 9H47V29H58V35H39ZM62 9H70V35H62ZM73 9H81L86 27L91 9H99L90 35H82ZM102 9H122V15H110V19H121V25H110V29H122V35H102Z" />
            </g>
          </g>
        </g>
      </svg>
    </strong>
  )
}

export default function Intro({ done }: { done: () => void }) {
  useEffect(() => {
    const skip = (event: KeyboardEvent) => {
      if (event.key === 'Escape') done()
    }
    const timer = window.setTimeout(done, 2100)
    window.addEventListener('keydown', skip)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('keydown', skip)
    }
  }, [done])

  return (
    <div className="cricketSplash">
      <svg className="openingBoundary" viewBox="-600 -600 1200 1200" fill="none" aria-hidden="true">
        <circle r="455" strokeWidth="92" opacity=".36" />
        <circle r="497" strokeWidth="5" strokeDasharray="1 10" />
        <circle r="390" />
        <circle r="525" />
        <path d="M-534 0A534 534 0 0 1 -344 -408M534 0A534 534 0 0 1 344 408" strokeWidth="5" />
      </svg>
      <div className="splashLogo" role="img" aria-label="Krikbuzz Live">
        <Impact />
        <Wordmark />
      </div>
      <button type="button" onClick={done}>
        Skip intro <ChevronRight size={15} aria-hidden="true" />
      </button>
    </div>
  )
}
