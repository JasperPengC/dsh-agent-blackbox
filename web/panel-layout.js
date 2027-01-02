const STORAGE_KEY = 'bb-panel-layout'

const DEFAULT_TRANSPORT = 148

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

export function defaultPanelLayout({ width, height }) {
  const rail = width <= 1180
    ? clamp(width * 0.15, 160, 196)
    : width <= 1240
      ? 196
      : clamp(width * 0.15, 176, 216)
  const inspector = width <= 1180 ? 304 : width <= 1240 ? 328 : 372
  const railHeight = clamp(height * 0.24, 140, 240)
  return { rail, inspector, railHeight, transport: Math.min(DEFAULT_TRANSPORT, height - 280) }
}

export function normalizePanelLayout(layout, { width, height }) {
  const defaults = defaultPanelLayout({ width, height })
  const rail = clamp(Number(layout?.rail) || defaults.rail, 160, 320)
  const inspectorMin = Math.min(280, width * 0.88)
  const inspectorMax = Math.max(inspectorMin, width <= 1120
    ? Math.min(480, width * 0.88)
    : Math.min(480, width - rail - 420))
  return {
    rail,
    inspector: clamp(Number(layout?.inspector) || defaults.inspector, inspectorMin, inspectorMax),
    railHeight: clamp(Number(layout?.railHeight) || defaults.railHeight, 140, Math.max(140, Math.min(420, height - 200))),
    transport: clamp(Number(layout?.transport) || defaults.transport, 112, Math.max(112, Math.min(360, height - 240))),
  }
}

function readLayout() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null')
  } catch {
    return null
  }
}

function saveLayout(layout) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(layout))
  } catch {
    // Private browsing can block localStorage; resizing still works for this page.
  }
}

function installSplitter({ main, key, className = key, label, orientation, position, readValue, valueFromPointer, setValue, defaultValue }) {
  const handle = document.createElement('div')
  handle.className = `panel-splitter panel-splitter-${className}`
  handle.setAttribute('role', 'separator')
  handle.setAttribute('aria-orientation', orientation)
  handle.setAttribute('aria-label', label)
  handle.setAttribute('aria-controls', key === 'transport' ? 'timeline' : 'main')
  handle.setAttribute('tabindex', '0')
  handle.dataset.tip = `拖动调整${label}；方向键微调，Home 恢复默认`
  handle.dataset.tipPos = key === 'transport' || key === 'railHeight' ? 'top' : 'right'
  main.appendChild(handle)

  const updateA11y = () => {
    const value = readValue()
    handle.setAttribute('aria-valuenow', String(Math.round(value)))
    handle.setAttribute('aria-valuetext', `${Math.round(value)} 像素`)
  }

  let pointerId = null
  const endDrag = (event) => {
    if (pointerId === null || event.pointerId !== pointerId) return
    pointerId = null
    document.body.classList.remove('panel-resizing')
    delete document.body.dataset.resizeAxis
    saveLayout(window.__bbPanelLayout)
  }

  handle.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || !event.isPrimary) return
    pointerId = event.pointerId
    handle.setPointerCapture(pointerId)
    document.body.classList.add('panel-resizing')
    document.body.dataset.resizeAxis = orientation === 'vertical' ? 'col' : 'row'
    event.preventDefault()
  })
  handle.addEventListener('pointermove', (event) => {
    if (pointerId === null || event.pointerId !== pointerId) return
    setValue(valueFromPointer(event))
    updateA11y()
  })
  handle.addEventListener('pointerup', endDrag)
  handle.addEventListener('pointercancel', endDrag)
  handle.addEventListener('lostpointercapture', endDrag)

  handle.addEventListener('keydown', (event) => {
    const step = event.shiftKey ? 48 : 16
    const increase = orientation === 'vertical'
      ? event.key === (key === 'inspector' ? 'ArrowLeft' : 'ArrowRight')
      : event.key === (key === 'railHeight' ? 'ArrowDown' : 'ArrowUp')
    const decrease = orientation === 'vertical'
      ? event.key === (key === 'inspector' ? 'ArrowRight' : 'ArrowLeft')
      : event.key === (key === 'railHeight' ? 'ArrowUp' : 'ArrowDown')
    if (event.key === 'Home') {
      setValue(defaultValue())
    } else if (event.key === 'End') {
      setValue(position().max)
    } else if (increase) {
      setValue(readValue() + step)
    } else if (decrease) {
      setValue(readValue() - step)
    } else {
      return
    }
    event.preventDefault()
    event.stopPropagation()
    updateA11y()
    saveLayout(window.__bbPanelLayout)
  })

  const updateBounds = () => {
    const bounds = position()
    handle.setAttribute('aria-valuemin', String(bounds.min))
    handle.setAttribute('aria-valuemax', String(bounds.max))
    setValue(readValue())
    updateA11y()
  }
  updateBounds()
  return updateBounds
}

export function installPanelResize() {
  const main = document.querySelector('#main')
  if (!main || main.dataset.panelResizeReady) return
  main.dataset.panelResizeReady = 'true'

  let layout = normalizePanelLayout(readLayout(), { width: window.innerWidth, height: window.innerHeight })
  window.__bbPanelLayout = layout

  const setValue = (key, value) => {
    layout = normalizePanelLayout({ ...layout, [key]: value }, { width: window.innerWidth, height: window.innerHeight })
    window.__bbPanelLayout = layout
    if (key === 'transport') document.documentElement.style.setProperty('--transport-height', `${layout.transport}px`)
    else main.style.setProperty(key === 'railHeight' ? '--rail-height' : `--${key}-size`, `${layout[key]}px`)
  }

  const boundsFor = (key) => {
    if (key === 'rail') return { min: 160, max: 320 }
    if (key === 'railHeight') return { min: 140, max: Math.max(140, Math.min(420, window.innerHeight - 200)) }
    if (key === 'inspector') {
      const min = Math.min(280, window.innerWidth * 0.88)
      return { min, max: Math.max(min, window.innerWidth <= 1120
        ? Math.min(480, window.innerWidth * 0.88)
        : Math.min(480, window.innerWidth - layout.rail - 420)) }
    }
    return { min: 112, max: Math.max(112, Math.min(360, window.innerHeight - 240)) }
  }

  let refreshBounds = () => {}
  const setAndClamp = (key, value) => {
    const { min, max } = boundsFor(key)
    setValue(key, clamp(value, min, max))
    refreshBounds()
  }

  const applyLayout = () => {
    setValue('rail', layout.rail)
    setValue('inspector', layout.inspector)
    setValue('railHeight', layout.railHeight)
    setValue('transport', layout.transport)
  }
  applyLayout()

  const splitters = [
    installSplitter({
      main, key: 'rail', label: '调整左侧指标面板宽度', orientation: 'vertical',
      position: () => boundsFor('rail'), readValue: () => layout.rail,
      valueFromPointer: (event) => event.clientX - main.getBoundingClientRect().left,
      setValue: (value) => setAndClamp('rail', value), defaultValue: () => defaultPanelLayout({ width: window.innerWidth, height: window.innerHeight }).rail,
    }),
    installSplitter({
      main, key: 'inspector', label: '调整右侧事件面板宽度', orientation: 'vertical',
      position: () => boundsFor('inspector'), readValue: () => layout.inspector,
      valueFromPointer: (event) => main.getBoundingClientRect().right - event.clientX,
      setValue: (value) => setAndClamp('inspector', value), defaultValue: () => defaultPanelLayout({ width: window.innerWidth, height: window.innerHeight }).inspector,
    }),
    installSplitter({
      main, key: 'railHeight', className: 'rail-mobile', label: '调整顶部指标面板高度', orientation: 'horizontal',
      position: () => boundsFor('railHeight'), readValue: () => layout.railHeight,
      valueFromPointer: (event) => event.clientY - main.getBoundingClientRect().top,
      setValue: (value) => setAndClamp('railHeight', value), defaultValue: () => defaultPanelLayout({ width: window.innerWidth, height: window.innerHeight }).railHeight,
    }),
    installSplitter({
      main, key: 'transport', label: '调整下方时间线高度', orientation: 'horizontal',
      position: () => boundsFor('transport'), readValue: () => layout.transport,
      valueFromPointer: (event) => window.innerHeight - event.clientY,
      setValue: (value) => setAndClamp('transport', value), defaultValue: () => defaultPanelLayout({ width: window.innerWidth, height: window.innerHeight }).transport,
    }),
  ]
  refreshBounds = () => {
    for (const updateBounds of splitters) updateBounds()
  }

  window.addEventListener('resize', () => {
    layout = normalizePanelLayout(layout, { width: window.innerWidth, height: window.innerHeight })
    window.__bbPanelLayout = layout
    applyLayout()
    refreshBounds()
  }, { passive: true })
}
