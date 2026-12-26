const paths = {
  bars: 'M4 20V11M12 20V4M20 20v-6',
  save: 'M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
  star: 'm12 2 3 6.5 7 1-5 5 1.2 7L12 18l-6.2 3.5 1.2-7-5-5 7-1z',
  mix: 'M3 6h3c5 0 7 12 12 12h3m-4-4 4 4-4 4M3 18h3c1.6 0 3-1.3 4.1-3.2M14 9c1.4-1.9 2.4-3 4-3h3m-4-4 4 4-4 4',
  search: 'M16.5 16.5 21 21M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0',
  next: 'M9 5l7 7-7 7',
  prev: 'M15 5l-7 7 7 7',
  filter: 'M3 6h18M6 12h12m-9 6h6',
  check: 'm5 12 4 4L19 6',
  local: 'M4 4h16v12H4zM8 20h8M12 16v4',
}
export function Icon({ name }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  )
}
export function Logo() {
  return (
    <svg className="logo" viewBox="0 0 28 28" aria-hidden="true">
      <path d="M6 20 13 8M15 8l7 12M9 22h10" />
      <circle cx="14" cy="6" r="3.5" />
      <circle cx="5" cy="22" r="3.5" />
      <circle cx="23" cy="22" r="3.5" />
      <circle cx="14" cy="16" r="1" fill="currentColor" />
    </svg>
  )
}
export function Orbit() {
  return (
    <svg className="orbit" viewBox="0 0 260 230" aria-hidden="true">
      <g transform="translate(137 114)">
        <circle r="91" />
        <ellipse rx="65" ry="91" />
        <ellipse rx="30" ry="91" />
        <ellipse rx="91" ry="30" />
        <ellipse rx="91" ry="61" />
        <ellipse rx="128" ry="45" transform="rotate(-20)" />
        <path d="M-91 0H91M0-91V91" />
        <g fill="#a1f7e2">
          <circle cx="-65" r="3" />
          <circle cy="61" r="3" />
          <circle cx="-28" cy="-28" r="3" />
          <circle cx="-85" cy="33" r="3" />
          <circle cx="65" r="3" />
        </g>
      </g>
    </svg>
  )
}
