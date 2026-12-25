import type { JSX } from "@solidjs/web"

type IconProps = JSX.SvgSVGAttributes<SVGSVGElement>

const base: IconProps = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  "stroke-width": "1.85",
  "stroke-linecap": "round",
  "stroke-linejoin": "round",
  "aria-hidden": "true",
}

export function ShoalMark(props: IconProps) {
  return (
    <svg viewBox="11 10 78 78" fill="none" aria-hidden="true" {...props}>
      <g class="shoal-fish-mini">
        <path
          d="M25.5 34.2C22.4 31.1 18.8 29.4 16.5 29.2C15.5 29.1 15.1 29.8 15.5 30.8C16.3 32.8 17.5 34.8 18.7 36.5C17.5 38.2 16.3 40.3 15.5 42.3C15.1 43.3 15.5 44 16.5 43.9C18.8 43.6 22.4 41.8 25.5 38.8Z"
          fill="var(--shoal-logo-coral, #e26449)"
        />
        <path
          d="M32.8 28.8C32.7 26.8 32.3 25.2 32.6 24.3C33 23.4 34.5 23.3 36.6 23.7C39.2 24.1 41.8 25.2 43.8 26.8L32.8 28.8Z"
          fill="var(--shoal-logo-coral, #e26449)"
        />
        <path
          d="M24.2 33.9C27.2 33.5 31.2 29.6 35.8 27.6C40.5 25.7 46.5 26.6 51.6 29.4C54.6 31.1 56.8 33.4 57.7 35.2C58.2 36.1 58.1 37 57.5 37.8C56.8 38.7 56.1 39.5 55.2 39.8C50.6 40.3 44.6 42.2 39.6 45.2C39 45.6 38.3 45.6 37.5 45.4C33.4 44.3 29.6 42.2 27.2 40.2C26.1 39.3 25.2 39.1 24.2 39.1C23.4 37.6 23.4 35.4 24.2 33.9Z"
          fill="var(--shoal-logo-teal, #1a5d69)"
        />
        <path
          d="M46.6 31.6C44.7 34.3 44.7 37.9 46.5 40.4"
          stroke="var(--shoal-logo-detail, #f7f6f2)"
          stroke-width="1.5"
          stroke-linecap="round"
        />
        <circle cx="50.6" cy="34.9" r="2.1" fill="var(--shoal-logo-detail, #f7f6f2)" />
        <circle cx="50.6" cy="34.9" r="0.95" fill="var(--shoal-logo-pupil, #1a5d69)" />
      </g>
      <g class="shoal-fish-big">
        <path
          d="M30.5 54.4C26.2 50 20.6 47.3 16.9 46.9C15.6 46.8 15 47.7 15.5 49.1C16.7 52.3 18.6 55.7 20.6 58.5C18.6 61.3 16.7 64.7 15.5 67.9C15 69.3 15.6 70.2 16.9 70.1C20.6 69.7 26.2 66.8 30.5 62.4Z"
          fill="var(--shoal-logo-teal, #1a5d69)"
        />
        <path
          d="M58.1 42.6C59.3 40.8 60.1 39.1 60.8 38.1C61.6 37.1 63 37.2 64.8 38.1C67.4 39.4 69.7 41.8 71.2 45.2L58.1 42.6Z"
          fill="var(--shoal-logo-teal, #1a5d69)"
        />
        <path
          d="M29.4 53.9C32.4 53.8 35.6 51.3 39.8 48.2C45.4 44.2 52.2 42.2 59.2 42.4C67.4 42.7 75.8 46.8 81.6 53.2C83.1 54.9 84.3 56.5 84.3 57.8C84.3 59.1 83.1 60.7 81.6 62.4C75.8 68.8 67.4 72.9 59.2 73.2C52.2 73.4 45.4 71.4 39.8 67.4C35.6 64.3 32.4 62.4 29.4 62.3C27.4 60.1 27.4 56.1 29.4 53.9Z"
          fill="var(--shoal-logo-coral, #e26449)"
        />
        <path
          d="M66.2 50.4C63.1 54.8 63.1 61.3 66.8 65.8"
          stroke="var(--shoal-logo-detail, #f7f6f2)"
          stroke-width="2.1"
          stroke-linecap="round"
        />
        <circle cx="72.4" cy="55.4" r="2.85" fill="var(--shoal-logo-detail, #f7f6f2)" />
        <circle cx="72.4" cy="55.4" r="1.32" fill="var(--shoal-logo-pupil, #1a5d69)" />
      </g>
    </svg>
  )
}

export function IconDownload(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M12 3v12" />
      <path d="m7 10 5 5 5-5" />
      <path d="M5 20h14" />
    </svg>
  )
}

export function IconUpload(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M12 15V3" />
      <path d="m7 8 5-5 5 5" />
      <path d="M5 20h14" />
    </svg>
  )
}

export function IconPlay(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <polygon points="6 4 20 12 6 20 6 4" />
    </svg>
  )
}

export function IconPause(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <rect x="6" y="4" width="4" height="16" rx="1" />
      <rect x="14" y="4" width="4" height="16" rx="1" />
    </svg>
  )
}

export function IconPlus(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M5 12h14" />
      <path d="M12 5v14" />
    </svg>
  )
}

export function IconSearch(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  )
}

export function IconLayers(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="m12 3 9 4.5-9 4.5-9-4.5L12 3Z" />
      <path d="m3 12 9 4.5 9-4.5" />
      <path d="m3 16.5 9 4.5 9-4.5" />
    </svg>
  )
}

export function IconCheck(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M20 6 9 17l-5-5" />
    </svg>
  )
}

export function IconCheckCircle(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  )
}

export function IconSparkleMove(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M5 12h11" />
      <path d="m12 7 5 5-5 5" />
      <path d="M19 5v3" />
      <path d="M17.5 6.5h3" />
    </svg>
  )
}

export function IconFolder(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" />
    </svg>
  )
}

export function IconHardDrive(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M22 12H2" />
      <path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" />
      <line x1="6" x2="6.01" y1="16" y2="16" />
      <line x1="10" x2="10.01" y1="16" y2="16" />
    </svg>
  )
}

export function IconTerminal(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <polyline points="4 17 10 11 4 5" />
      <line x1="12" x2="20" y1="19" y2="19" />
    </svg>
  )
}

export function IconCopy(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <rect width="13" height="13" x="9" y="9" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  )
}

export function IconSun(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2" />
      <path d="M12 20v2" />
      <path d="m4.93 4.93 1.41 1.41" />
      <path d="m17.66 17.66 1.41 1.41" />
      <path d="M2 12h2" />
      <path d="M20 12h2" />
      <path d="m6.34 17.66-1.41 1.41" />
      <path d="m19.07 4.93-1.41 1.41" />
    </svg>
  )
}

export function IconMoon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
    </svg>
  )
}

export function IconCommand(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M15 6v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3V6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3" />
    </svg>
  )
}

export function IconShield(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  )
}

export function IconClock(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  )
}

export function IconWifi(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M5 12.55a11 11 0 0 1 14.08 0" />
      <path d="M1.42 9a16 16 0 0 1 21.16 0" />
      <path d="M8.53 16.11a6 6 0 0 1 6.95 0" />
      <circle cx="12" cy="20" r="1" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function IconSmartphone(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <rect width="12" height="20" x="6" y="2" rx="2.5" />
      <path d="M12 18h.01" />
    </svg>
  )
}

export function IconServer(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <rect width="20" height="8" x="2" y="3" rx="2" />
      <rect width="20" height="8" x="2" y="13" rx="2" />
      <line x1="6" x2="6.01" y1="7" y2="7" />
      <line x1="6" x2="6.01" y1="17" y2="17" />
    </svg>
  )
}

export function IconArrowRight(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M5 12h14" />
      <path d="m13 6 6 6-6 6" />
    </svg>
  )
}

export function IconClose(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  )
}

export function IconTag(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M12 2H2v10l9.29 9.29a1 1 0 0 0 1.41 0l6.59-6.59a1 1 0 0 0 0-1.41L12 2Z" />
      <circle cx="7" cy="7" r="1.2" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function IconGitHub(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...props}>
      <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z" />
    </svg>
  )
}

export function IconHeart(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
    </svg>
  )
}

export function ShoalAmbientSchool(props: IconProps) {
  return (
    <svg viewBox="0 0 420 140" fill="none" aria-hidden="true" {...props}>
      <g class="shoal-drift" opacity="0.22">
        <path
          d="M52 46C64 38 80 37 94 45C80 53 64 54 52 46Z"
          fill="var(--shoal-logo-teal)"
        />
        <path d="M54 46L42 39L45 46L42 53Z" fill="var(--shoal-logo-coral)" />
      </g>
      <g class="shoal-drift-slow" opacity="0.18">
        <path
          d="M118 28C127 22 139 21 150 27C139 33 127 34 118 28Z"
          fill="var(--shoal-logo-coral)"
        />
        <path d="M120 28L111 23L113 28L111 33Z" fill="var(--shoal-logo-teal)" />
      </g>
      <g class="shoal-drift" opacity="0.16">
        <path
          d="M286 92C298 84 316 83 332 91C316 99 298 100 286 92Z"
          fill="var(--shoal-logo-coral)"
        />
        <path d="M288 92L276 85L279 92L276 99Z" fill="var(--shoal-logo-teal)" />
      </g>
      <g class="shoal-drift-slow" opacity="0.2">
        <path
          d="M342 52C351 46 364 45 375 51C364 57 351 58 342 52Z"
          fill="var(--shoal-logo-teal)"
        />
        <path d="M344 52L335 47L337 52L335 57Z" fill="var(--shoal-logo-coral)" />
      </g>
    </svg>
  )
}

