import { useEffect, useLayoutEffect, useRef } from 'react'
import { useSwipeable } from 'react-swipeable'
import { dockPosition, horizontal, insidePage, offset, pageStep } from './movement.js'

function motion() {
  return (
    !document.documentElement.classList.contains('lite') &&
    !matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}
function settle(node) {
  const transform = node.style.transform
  node.style.removeProperty('transform')
  if (transform && motion())
    node.animate?.([{ transform }, { transform: 'none' }], {
      duration: 245,
      easing: 'cubic-bezier(.2,.95,.35,1.12)',
    })
}

// Lock the initial direction and update only transforms while dragging.
// Suppress Chromium's post-fling tap delay only for a confirmed app gesture.
function useDrag({ vertical = false, start, move, end, reset, identity }) {
  const active = useRef(null)
  const ignore = useRef(0)
  function cancel() {
    const current = active.current
    active.current = null
    if (current?.dragging) reset(current)
  }
  useLayoutEffect(() => cancel, [identity])
  useEffect(() => {
    window.addEventListener('blur', cancel)
    return () => window.removeEventListener('blur', cancel)
  }, [])
  const swipe = useSwipeable({
    delta: 9,
    touchEventOptions: { passive: false },
    onTouchStartOrOnMouseDown({ event }) {
      cancel()
      ignore.current = 0
      const { clientX: x, clientY: y } = event.touches[0]
      if (!insidePage(x, innerWidth) || (window.visualViewport?.scale || 1) > 1.01) return
      const extra = start(event.currentTarget, event.target)
      if (extra) active.current = { x, y, time: event.timeStamp, motion: motion(), ...extra }
    },
    onSwiping({ event, deltaX, deltaY }) {
      const current = active.current
      if (!current) return
      if (!current.dragging) {
        if (vertical ? !horizontal(deltaY, deltaX) : !horizontal(deltaX, deltaY)) return cancel()
        current.dragging = true
      }
      if (event.cancelable) event.preventDefault()
      move(current, deltaX, deltaY)
    },
    onTouchEndOrOnMouseUp({ event }) {
      const current = active.current
      active.current = null
      if (!current?.dragging) return
      // Some Android browsers synthesize a click at the end of a short drag.
      // A fresh touch clears this guard, as do keyboard activations (detail=0).
      ignore.current = performance.now() + 380
      const touch = event.changedTouches[0]
      const x = touch.clientX - current.x,
        y = touch.clientY - current.y
      end(current, x, y, event.timeStamp - current.time)
    },
  })
  return {
    ...swipe,
    onTouchStartCapture(event) {
      if (event.touches.length > 1) cancel()
    },
    onTouchCancel: cancel,
    onClickCapture(event) {
      if (event.detail && performance.now() < ignore.current) {
        event.preventDefault()
        event.stopPropagation()
      }
    },
  }
}

export function usePageSwipe(at, count, jump, enabled = true) {
  return useDrag({
    identity: enabled ? at : -1,
    start(node, target) {
      if (
        !enabled ||
        !count ||
        target.closest(
          'input,textarea,select,label,figure,button:not(.choice),summary,.cmd,a,[contenteditable]',
        ) ||
        !window.getSelection()?.isCollapsed
      )
        return
      return { node, width: node.clientWidth }
    },
    move({ node, width, motion }, x) {
      if (!motion) return
      const blocked = x > 0 ? at <= 0 : at >= count - 1
      node.style.transform = 'translate3d(' + offset(x, width, blocked) + 'px,0,0)'
    },
    end({ node, width }, x, y, time) {
      const next = at + pageStep(x, y, time, width)
      if (next === at || next < 0 || next >= count) return settle(node)
      node.style.removeProperty('transform')
      jump(next)
    },
    reset: ({ node }) => settle(node),
  })
}

export function useDirection(index) {
  const last = useRef({ index, direction: 0 })
  const change = Math.sign(index - last.current.index)
  const direction = change || last.current.direction
  useLayoutEffect(() => {
    last.current = { index, direction }
  }, [index, direction])
  return direction
}

export function useDockSlide(index, choose) {
  function reset({ node, selected }) {
    node.classList.remove('scrubbing')
    node.style.removeProperty('--drag-offset')
    selected?.removeAttribute('data-hover')
  }
  return useDrag({
    identity: index,
    start(node) {
      if (!matchMedia('(max-width:850px)').matches) return
      const first = node.firstElementChild.getBoundingClientRect()
      return { node, left: first.left, width: first.width, count: node.childElementCount }
    },
    move(current, x, y) {
      const { node, left, width, count } = current
      const position = dockPosition(current.x + x, left, width, count)
      const selected = node.children[Math.abs(y) > 62 ? index : Math.round(position)]
      if (current.selected !== selected) {
        current.selected?.removeAttribute('data-hover')
        current.selected = selected
        selected.setAttribute('data-hover', '')
      }
      node.classList.add('scrubbing')
      const value = Math.abs(y) > 62 ? index : current.motion ? position : Math.round(position)
      node.style.setProperty('--drag-offset', value * 100 + '%')
    },
    end(current, x, y) {
      reset(current)
      const position = dockPosition(current.x + x, current.left, current.width, current.count)
      const target = Math.round(position)
      if (Math.abs(y) <= 62 && target !== index) choose(target)
    },
    reset,
  })
}

export function useSheetDrag(dialog, close) {
  const leaving = useRef(null)
  useLayoutEffect(
    () => () => {
      leaving.current?.cancel()
      leaving.current = null
    },
    [dialog],
  )
  return useDrag({
    identity: dialog,
    vertical: true,
    start(cap, target) {
      if (!leaving.current && !target.closest('button') && matchMedia('(max-width:850px)').matches)
        return { node: cap.closest('dialog') }
    },
    move({ node, motion }, x, y) {
      if (motion) node.style.transform = 'translate3d(0,' + Math.max(0, y) + 'px,0)'
    },
    end({ node, motion }, x, y, time) {
      if (horizontal(y, x) && (y > 80 || (y > 33 && y / Math.max(1, time) > 0.48))) {
        if (!motion || !node.animate) return close()
        const exit = node.animate(
          [{ transform: node.style.transform }, { transform: 'translateY(100%)' }],
          { duration: 155, easing: 'cubic-bezier(.3,0,.7,.45)', fill: 'forwards' },
        )
        node.style.removeProperty('transform')
        leaving.current = exit
        exit.onfinish = () => {
          if (leaving.current === exit && node.open) close()
        }
      } else settle(node)
    },
    reset: ({ node }) => settle(node),
  })
}
