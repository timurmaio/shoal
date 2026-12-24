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

export function IconAlert(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="m12 3 9 16H3l9-16Z" />
      <path d="M12 9v4" />
      <path d="M12 16h.01" />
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

export function IconFolder(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M3 6a2 2 0 0 1 2-2h4.5l2 2H19a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6Z" />
    </svg>
  )
}

export function IconFolderMove(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M3 6a2 2 0 0 1 2-2h4.5l2 2H19a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6Z" />
      <path d="M9 13h6" />
      <path d="m12.5 10.5 2.5 2.5-2.5 2.5" />
    </svg>
  )
}

export function IconTag(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M12.5 3H5a2 2 0 0 0-2 2v7.5l8.8 8.8a2 2 0 0 0 2.8 0l6.7-6.7a2 2 0 0 0 0-2.8L12.5 3Z" />
      <circle cx="7.5" cy="7.5" r="1.2" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function IconSettings(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.08a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
    </svg>
  )
}

export function IconMore(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <circle cx="12" cy="5" r="1.25" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.25" fill="currentColor" stroke="none" />
      <circle cx="12" cy="19" r="1.25" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function IconTrash(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M3 6h18" />
      <path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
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

export function IconCopy(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <rect x="9" y="9" width="12" height="12" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  )
}

export function IconMagnet(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M6 15V7a6 6 0 0 1 12 0v8" />
      <path d="M6 15h4v-8a2 2 0 0 1 4 0v8h4" />
      <path d="M6 12h4" />
      <path d="M14 12h4" />
    </svg>
  )
}

export function IconUsers(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <circle cx="9" cy="8" r="3" />
      <path d="M3 20a6 6 0 0 1 12 0" />
      <circle cx="17" cy="9" r="2.5" />
      <path d="M21 20a4.5 4.5 0 0 0-4-4.5" />
    </svg>
  )
}

export function IconGauge(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M12 14l4-4" />
      <path d="M4.6 17A9 9 0 1 1 19.4 17" />
    </svg>
  )
}

export function IconArrowUpDown(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="m7 15 5 5 5-5" />
      <path d="m7 9 5-5 5 5" />
    </svg>
  )
}

export function IconFile(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8l6 6v12a2 2 0 0 1-2 2H6Z" />
      <path d="M14 2v6h6" />
    </svg>
  )
}

export function IconSun(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2" />
      <path d="M12 20v2" />
      <path d="m4.9 4.9 1.4 1.4" />
      <path d="m17.7 17.7 1.4 1.4" />
      <path d="M2 12h2" />
      <path d="M20 12h2" />
      <path d="m6.3 17.7-1.4 1.4" />
      <path d="m19.1 4.9-1.4 1.4" />
    </svg>
  )
}

export function IconMoon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11Z" />
    </svg>
  )
}

export function IconMonitor(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <rect x="2" y="3" width="20" height="14" rx="2" />
      <path d="M8 21h8" />
      <path d="M12 17v4" />
    </svg>
  )
}

export function IconSparkleMove(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M5 12h12" />
      <path d="m13 8 4 4-4 4" />
      <path d="M19 5v14" />
    </svg>
  )
}

export function IconLoader(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M12 2v4" />
      <path d="M12 18v4" />
      <path d="m4.9 4.9 2.8 2.8" />
      <path d="m16.3 16.3 2.8 2.8" />
      <path d="M2 12h4" />
      <path d="M18 12h4" />
      <path d="m4.9 19.1 2.8-2.8" />
      <path d="m16.3 7.7 2.8-2.8" />
    </svg>
  )
}

export function IconExternal(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M15 3h6v6" />
      <path d="M10 14 21 3" />
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
    </svg>
  )
}

export function IconEdit(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5Z" />
    </svg>
  )
}

export function IconSliders(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <line x1="4" y1="7" x2="20" y2="7" />
      <circle cx="9" cy="7" r="2" fill="var(--ui-background)" />
      <line x1="4" y1="17" x2="20" y2="17" />
      <circle cx="15" cy="17" r="2" fill="var(--ui-background)" />
    </svg>
  )
}

export function IconLayoutCards(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <rect x="3" y="4" width="18" height="6" rx="1.5" />
      <rect x="3" y="14" width="18" height="6" rx="1.5" />
    </svg>
  )
}

export function IconLayoutTable(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <line x1="3" y1="6" x2="21" y2="6" />
      <line x1="3" y1="12" x2="21" y2="12" />
      <line x1="3" y1="18" x2="21" y2="18" />
    </svg>
  )
}

export function IconDrive(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M22 12H2" />
      <path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11Z" />
      <path d="M6 16h.01" />
      <path d="M10 16h.01" />
    </svg>
  )
}

export function IconArrowUp(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M12 19V5" />
      <path d="m6 11 6-6 6 6" />
    </svg>
  )
}
