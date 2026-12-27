// Touch distances are CSS pixels. Leave both system back-gesture edges free.
export function insidePage(x, width) {
  return x >= 30 && x <= width - 30
}
export function horizontal(x, y) {
  return Math.abs(x) >= Math.max(9, Math.abs(y) * 1.55)
}
export function pageStep(x, y, duration, width) {
  if (!horizontal(x, y)) return 0
  const distance = Math.abs(x)
  const flick = distance >= 32 && distance / Math.max(duration, 1) >= 0.52
  return flick || distance >= Math.min(76, width * 0.19) ? -Math.sign(x) : 0
}
// Ease into resistance, especially at the first and last question.
export function offset(x, width, blocked) {
  const limit = blocked ? 25 : Math.min(158, width * 0.43)
  const d = Math.abs(x) * (blocked ? 0.36 : 0.95)
  return Math.sign(x) * limit * (1 - Math.exp(-d / limit))
}
export function dockPosition(x, first, width, count) {
  return Math.min(count - 1, Math.max(0, (x - first) / width - 0.5))
}
