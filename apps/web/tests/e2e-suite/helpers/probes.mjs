export async function checkOverflow(page, tolerancePx = 0) {
  return page.evaluate((tolerance) => {
    const docEl = document.documentElement
    const scrollWidth = docEl.scrollWidth
    const clientWidth = docEl.clientWidth
    const innerWidth = window.innerWidth
    const overflowPx = Math.max(
      0,
      scrollWidth - clientWidth,
      scrollWidth - innerWidth,
    )
    return {
      scrollWidth,
      clientWidth,
      innerWidth,
      overflowPx,
      ok: overflowPx <= tolerance,
    }
  }, tolerancePx)
}

export async function checkTouchTargets(page, options = {}) {
  const minSize = options.minSize ?? 44
  const scopeSelector = options.scopeSelector ?? null
  return page.evaluate(
    ({ min, scope }) => {
      const selector =
        'button, a[href], input, select, textarea, summary, [role="button"], [role="tab"], [role="menuitem"], [role="switch"]'
      const roots = scope
        ? Array.from(document.querySelectorAll(scope))
        : [document]
      const vw = window.innerWidth
      const violations = []
      const clipped = []
      const unlabeled = []
      const seen = new Set()

      for (const root of roots) {
        for (const el of root.querySelectorAll(selector)) {
          if (seen.has(el)) continue
          seen.add(el)
          if (el.tagName === 'INPUT' && el.getAttribute('type') === 'hidden') {
            continue
          }
          if (el.closest('[inert], [aria-hidden="true"]')) continue
          const style = getComputedStyle(el)
          if (
            style.display === 'none' ||
            style.visibility === 'hidden' ||
            style.opacity === '0'
          ) {
            continue
          }
          const rect = el.getBoundingClientRect()
          if (rect.width === 0 || rect.height === 0) continue

          let label = (
            el.getAttribute('aria-label') ||
            el.getAttribute('title') ||
            el.getAttribute('placeholder') ||
            ''
          ).trim()
          if (!label) {
            const labelledBy = el.getAttribute('aria-labelledby')
            if (labelledBy) {
              label = labelledBy
                .split(/\s+/)
                .map((id) => document.getElementById(id)?.textContent?.trim())
                .filter(Boolean)
                .join(' ')
            }
          }
          if (!label && el.id) {
            const labelEl = document.querySelector(
              `label[for="${CSS.escape(el.id)}"]`,
            )
            if (labelEl) label = (labelEl.textContent || '').trim()
          }
          if (!label && el.closest('label')) {
            label = (el.closest('label')?.textContent || '').trim()
          }
          if (!label && el.tagName !== 'INPUT' && el.tagName !== 'SELECT') {
            label = (el.textContent || '').trim()
          }

          if (!label) {
            unlabeled.push({
              tag: el.tagName,
              className: (el.className || '').toString().slice(0, 60),
            })
          }

          const width = Math.round(rect.width)
          const height = Math.round(rect.height)
          if (width < min || height < min) {
            violations.push({
              tag: el.tagName,
              text: label.slice(0, 40),
              className: (el.className || '').toString().slice(0, 60),
              width,
              height,
            })
          }

          if (rect.right > vw + 2 || rect.left < -2) {
            clipped.push({
              tag: el.tagName,
              text: label.slice(0, 40),
              left: Math.round(rect.left),
              right: Math.round(rect.right),
              vw,
            })
          }
        }
      }

      return {
        violations,
        clipped,
        unlabeled,
        ok:
          violations.length === 0 &&
          clipped.length === 0 &&
          unlabeled.length === 0,
      }
    },
    { min: minSize, scope: scopeSelector },
  )
}

export async function checkLandmarksAndHeadings(page) {
  return page.evaluate(() => {
    const headings = []
    for (const h of document.querySelectorAll('h1,h2,h3,h4,h5,h6')) {
      const style = getComputedStyle(h)
      if (style.display === 'none' || style.visibility === 'hidden') continue
      if (h.closest('[aria-hidden="true"], [inert]')) continue
      const rect = h.getBoundingClientRect()
      if (rect.width === 0 && rect.height === 0 && !h.closest('.sr-only')) {
        continue
      }
      headings.push({
        level: Number(h.tagName.slice(1)),
        tag: h.tagName,
        text: (h.textContent || '').trim().slice(0, 60),
        fontSize: style.fontSize,
      })
    }

    const h1Count = headings.filter((h) => h.level === 1).length
    const skippedLevels = []
    for (let i = 1; i < headings.length; i += 1) {
      if (headings[i].level > headings[i - 1].level + 1) {
        skippedLevels.push({
          from: headings[i - 1].level,
          to: headings[i].level,
          text: headings[i].text,
        })
      }
    }

    const headerInsideMain = Boolean(
      document.querySelector('main header, [role="main"] [role="banner"]'),
    )
    const footerInsideMain = Boolean(
      document.querySelector('main footer, [role="main"] [role="contentinfo"]'),
    )

    const mains = Array.from(
      document.querySelectorAll('main, [role="main"]'),
    ).filter((el) => {
      const style = getComputedStyle(el)
      return (
        style.display !== 'none' &&
        style.visibility !== 'hidden' &&
        !el.closest('[inert], [aria-hidden="true"]')
      )
    })
    const duplicateMain = mains.length > 1
    const hasSkipLink = Boolean(
      document.querySelector(
        '.skip-link, .home-skip, a[href="#main"], a[href="#home-main"]',
      ),
    )

    return {
      h1Count,
      headings,
      skippedLevels,
      headerInsideMain,
      footerInsideMain,
      duplicateMain,
      hasSkipLink,
      ok:
        h1Count === 1 &&
        skippedLevels.length === 0 &&
        !headerInsideMain &&
        !footerInsideMain &&
        !duplicateMain,
    }
  })
}

export async function checkLightModeAnimations(page) {
  return page.evaluate(() => {
    const activeAnimations = (
      typeof document.getAnimations === 'function'
        ? document.getAnimations({ subtree: true })
        : []
    )
      .filter((anim) => anim.playState === 'running')
      .map((anim) => {
        const effect = anim.effect
        const target = effect && 'target' in effect ? effect.target : null
        const keyframes =
          effect && typeof effect.getKeyframes === 'function'
            ? effect.getKeyframes()
            : []
        const props = new Set()
        for (const kf of keyframes) {
          for (const key of Object.keys(kf)) {
            if (
              !['offset', 'computedOffset', 'easing', 'composite'].includes(key)
            ) {
              props.add(key)
            }
          }
        }
        return {
          animationName: 'animationName' in anim ? anim.animationName : null,
          id: anim.id || null,
          targetTag: target && 'tagName' in target ? target.tagName : null,
          targetClass:
            target && 'className' in target
              ? String(target.className || '').slice(0, 60)
              : null,
          props: Array.from(props),
        }
      })

    const pseudoAnimations = []
    const activeBlurSurfaces = []
    const pseudos = ['::before', '::after', '::backdrop']

    for (const el of document.querySelectorAll('*')) {
      const style = getComputedStyle(el)
      if (style.display === 'none' || style.visibility === 'hidden') continue
      const rect = el.getBoundingClientRect()
      const cls = (el.className || '').toString().slice(0, 60)

      if (
        style.animationName &&
        style.animationName !== 'none' &&
        style.animationDuration !== '0s'
      ) {
        pseudoAnimations.push({
          tag: el.tagName,
          className: cls,
          pseudo: 'self',
          animationName: style.animationName,
        })
      }

      for (const pseudo of pseudos) {
        if (pseudo === '::backdrop' && !el.matches('dialog[open]')) continue
        const pStyle = getComputedStyle(el, pseudo)
        if (
          pseudo !== '::backdrop' &&
          (pStyle.content === 'none' || pStyle.display === 'none')
        ) {
          continue
        }
        if (
          pStyle.animationName &&
          pStyle.animationName !== 'none' &&
          pStyle.animationDuration !== '0s'
        ) {
          pseudoAnimations.push({
            tag: el.tagName,
            className: cls,
            pseudo,
            animationName: pStyle.animationName,
          })
        }
        const pBlur =
          pStyle.backdropFilter || pStyle.webkitBackdropFilter || 'none'
        if (pBlur && pBlur !== 'none' && rect.width > 0 && rect.height > 0) {
          activeBlurSurfaces.push({
            tag: el.tagName,
            className: cls,
            pseudo,
            backdropFilter: pBlur,
          })
        }
      }

      const blur = style.backdropFilter || style.webkitBackdropFilter || 'none'
      if (
        blur &&
        blur !== 'none' &&
        rect.width > 0 &&
        rect.height > 0 &&
        style.opacity !== '0'
      ) {
        activeBlurSurfaces.push({
          tag: el.tagName,
          className: cls,
          pseudo: 'self',
          backdropFilter: blur,
        })
      }
    }

    const activeWebglCanvases = []
    const spyContexts = window.__e2eWebGLSpy?.contexts ?? []
    for (const canvas of document.querySelectorAll('canvas')) {
      const style = getComputedStyle(canvas)
      if (
        style.display === 'none' ||
        style.visibility === 'hidden' ||
        style.opacity === '0'
      ) {
        continue
      }
      const rect = canvas.getBoundingClientRect()
      if (rect.width === 0 || rect.height === 0) continue
      const spyMatch = spyContexts.find((entry) => entry.canvas === canvas)
      const isLost = spyMatch
        ? spyMatch.lost || Boolean(spyMatch.gl && spyMatch.gl.isContextLost?.())
        : false
      if (
        !isLost &&
        (canvas.classList.contains('light-rays__canvas') || spyMatch)
      ) {
        activeWebglCanvases.push({
          className: (canvas.className || '').toString().slice(0, 60),
          width: canvas.width,
          height: canvas.height,
        })
      }
    }

    return {
      activeAnimations,
      pseudoAnimations,
      activeBlurSurfaces,
      activeWebglCanvases,
      ok:
        activeAnimations.length === 0 &&
        pseudoAnimations.length === 0 &&
        activeBlurSurfaces.length === 0 &&
        activeWebglCanvases.length === 0,
    }
  })
}

export async function checkSub10pxText(page) {
  return page.evaluate(() => {
    const violations = []
    for (const el of document.querySelectorAll('*')) {
      if (el.closest('.sr-only, [aria-hidden="true"]')) continue
      const style = getComputedStyle(el)
      if (style.display === 'none' || style.visibility === 'hidden') continue
      const rect = el.getBoundingClientRect()
      if (rect.width <= 1 && rect.height <= 1) continue
      const hasDirectText = Array.from(el.childNodes).some(
        (node) => node.nodeType === 3 && node.textContent.trim().length > 0,
      )
      if (!hasDirectText) continue
      const sizePx = parseFloat(style.fontSize)
      if (sizePx < 10) {
        violations.push({
          tag: el.tagName,
          className: (el.className || '').toString().slice(0, 60),
          text: (el.textContent || '').trim().slice(0, 40),
          fontSize: style.fontSize,
        })
      }
    }
    return {
      violations,
      ok: violations.length === 0,
    }
  })
}

const COLOR_HELPERS_SOURCE = `
  const parseRgba = (str) => {
    if (!str || str === 'transparent') return [0, 0, 0, 0]
    const rgbMatch = str.match(
      /rgba?\\(\\s*([\\d.]+)[,\\s]+([\\d.]+)[,\\s]+([\\d.]+)(?:[,\\s/]+([\\d.]+%?))?\\s*\\)/i,
    )
    if (rgbMatch) {
      let a = 1
      if (rgbMatch[4] !== undefined) {
        a = rgbMatch[4].endsWith('%')
          ? parseFloat(rgbMatch[4]) / 100
          : parseFloat(rgbMatch[4])
      }
      return [
        parseFloat(rgbMatch[1]),
        parseFloat(rgbMatch[2]),
        parseFloat(rgbMatch[3]),
        a,
      ]
    }
    const srgbMatch = str.match(
      /color\\(srgb\\s+([\\d.]+)\\s+([\\d.]+)\\s+([\\d.]+)(?:\\s*\\/\\s*([\\d.]+%?))?\\s*\\)/i,
    )
    if (srgbMatch) {
      let a = 1
      if (srgbMatch[4] !== undefined) {
        a = srgbMatch[4].endsWith('%')
          ? parseFloat(srgbMatch[4]) / 100
          : parseFloat(srgbMatch[4])
      }
      return [
        parseFloat(srgbMatch[1]) * 255,
        parseFloat(srgbMatch[2]) * 255,
        parseFloat(srgbMatch[3]) * 255,
        a,
      ]
    }
    return null
  }
  const compositeOver = (fg, bg) => {
    const a = fg[3]
    return [
      fg[0] * a + bg[0] * (1 - a),
      fg[1] * a + bg[1] * (1 - a),
      fg[2] * a + bg[2] * (1 - a),
      1,
    ]
  }
  const relLum = ([r, g, b]) => {
    const channels = [r, g, b].map((v) => {
      const s = v / 255
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
    })
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]
  }
  const contrastRatio = (c1, c2) => {
    const l1 = relLum(c1)
    const l2 = relLum(c2)
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
  }
  const effectiveBg = (el, baseBg = [8, 15, 27, 1]) => {
    const chain = []
    let cur = el
    while (cur && cur.nodeType === 1) {
      const bg = parseRgba(getComputedStyle(cur).backgroundColor)
      if (bg && bg[3] > 0) chain.push(bg)
      cur = cur.parentElement
    }
    let acc = baseBg
    for (let i = chain.length - 1; i >= 0; i -= 1) {
      acc = compositeOver(chain[i], acc)
    }
    return acc
  }
`

export async function checkContrastRatios(page, options = {}) {
  const minNormal = options.minNormal ?? 4.5
  const minLarge = options.minLarge ?? 3.0
  const scopeSelector = options.scopeSelector ?? null
  return page.evaluate(
    ({ helpersCode, normalMin, largeMin, scope }) => {
      const { parseRgba, compositeOver, contrastRatio, effectiveBg } =
        new Function(
          `${helpersCode}; return { parseRgba, compositeOver, contrastRatio, effectiveBg }`,
        )()
      const root = scope ? document.querySelector(scope) : document
      if (!root) {
        return { violations: [], checkedCount: 0, ok: true }
      }
      const violations = []
      let checkedCount = 0

      for (const el of root.querySelectorAll('*')) {
        if (el.closest('.sr-only, [aria-hidden="true"]')) continue
        const style = getComputedStyle(el)
        if (
          style.display === 'none' ||
          style.visibility === 'hidden' ||
          style.opacity === '0'
        ) {
          continue
        }
        const rect = el.getBoundingClientRect()
        if (rect.width <= 1 || rect.height <= 1) continue

        const hasDirectText = Array.from(el.childNodes).some(
          (node) => node.nodeType === 3 && node.textContent.trim().length > 0,
        )
        if (!hasDirectText) continue

        const fg = parseRgba(style.color)
        if (!fg || fg[3] <= 0) continue

        checkedCount += 1
        const bg = effectiveBg(el)
        const resolvedFg = compositeOver(fg, bg)
        const ratio = contrastRatio(resolvedFg, bg)
        const sizePx = parseFloat(style.fontSize)
        const weight = parseInt(style.fontWeight, 10) || 400
        const isLarge = sizePx >= 24 || (sizePx >= 18.66 && weight >= 700)
        const threshold = isLarge ? largeMin : normalMin
        if (ratio < threshold) {
          violations.push({
            tag: el.tagName,
            className: (el.className || '').toString().slice(0, 60),
            text: (el.textContent || '').trim().slice(0, 40),
            ratio: Number(ratio.toFixed(2)),
            threshold,
            color: style.color,
            bg: `rgb(${bg.slice(0, 3).map(Math.round).join(',')})`,
            fontSize: style.fontSize,
          })
        }
      }

      return {
        violations,
        checkedCount,
        ok: violations.length === 0,
      }
    },
    {
      helpersCode: COLOR_HELPERS_SOURCE,
      normalMin: minNormal,
      largeMin: minLarge,
      scope: scopeSelector,
    },
  )
}

export async function checkNonTextContrast(
  page,
  selectors = [
    'input',
    '.glass-input',
    '.player-timeline-track',
    '.hero-glass',
  ],
  minRatio = 3.0,
) {
  return page.evaluate(
    ({ helpersCode, selectorList, threshold }) => {
      const { parseRgba, compositeOver, contrastRatio, effectiveBg } =
        new Function(
          `${helpersCode}; return { parseRgba, compositeOver, contrastRatio, effectiveBg }`,
        )()

      const results = []
      const violations = []
      const seen = new Set()

      for (const selector of selectorList) {
        for (const el of document.querySelectorAll(selector)) {
          if (seen.has(el)) continue
          seen.add(el)
          const style = getComputedStyle(el)
          if (
            style.display === 'none' ||
            style.visibility === 'hidden' ||
            style.opacity === '0'
          ) {
            continue
          }
          const rect = el.getBoundingClientRect()
          if (rect.width === 0 || rect.height === 0) continue

          const parentBg = effectiveBg(el.parentElement)
          const candidates = []

          const bg = parseRgba(style.backgroundColor)
          if (bg && bg[3] > 0) {
            const compBg = compositeOver(bg, parentBg)
            candidates.push({
              source: 'backgroundColor',
              ratio: contrastRatio(compBg, parentBg),
            })
          }

          const borderWidths = [
            parseFloat(style.borderTopWidth) || 0,
            parseFloat(style.borderRightWidth) || 0,
            parseFloat(style.borderBottomWidth) || 0,
            parseFloat(style.borderLeftWidth) || 0,
          ]
          const borderColors = [
            style.borderTopColor,
            style.borderRightColor,
            style.borderBottomColor,
            style.borderLeftColor,
          ]
          for (let i = 0; i < 4; i += 1) {
            if (borderWidths[i] <= 0) continue
            const parsed = parseRgba(borderColors[i])
            if (!parsed || parsed[3] <= 0) continue
            const compBorder = compositeOver(parsed, parentBg)
            candidates.push({
              source: 'border',
              ratio: contrastRatio(compBorder, parentBg),
            })
          }

          const best = candidates.reduce(
            (acc, item) => (item.ratio > acc.ratio ? item : acc),
            { source: 'none', ratio: 0 },
          )
          const entry = {
            selector,
            tag: el.tagName,
            className: (el.className || '').toString().slice(0, 60),
            source: best.source,
            ratio: Number(best.ratio.toFixed(2)),
            threshold,
          }
          results.push(entry)
          if (best.ratio < threshold) {
            violations.push(entry)
          }
        }
      }

      return {
        results,
        violations,
        ok: violations.length === 0,
      }
    },
    {
      helpersCode: COLOR_HELPERS_SOURCE,
      selectorList: selectors,
      threshold: minRatio,
    },
  )
}

export async function measureTimelineLayoutCount(
  page,
  timelineLocator,
  durationMs = 2000,
) {
  await timelineLocator.waitFor({ state: 'visible' })
  const handle = await timelineLocator.elementHandle()
  if (!handle) {
    throw new Error('Timeline locator did not resolve to an element handle')
  }

  const cdp = await page.context().newCDPSession(page)
  try {
    await cdp.send('Performance.enable')
    const beforeMetrics = Object.fromEntries(
      (await cdp.send('Performance.getMetrics')).metrics.map((m) => [
        m.name,
        m.value,
      ]),
    )

    const sweep = await page.evaluate(
      async ({ element, ms }) => {
        const rect = element.getBoundingClientRect()
        let frames = 0
        let start = null
        await new Promise((resolve) => {
          function tick(now) {
            start ??= now
            frames += 1
            const phase = (now - start) / 1000
            element.dispatchEvent(
              new PointerEvent('pointermove', {
                bubbles: true,
                pointerType: 'mouse',
                clientX:
                  rect.left + rect.width * (0.5 + 0.4 * Math.sin(phase * 4)),
                clientY:
                  rect.top + rect.height * (0.5 + 0.35 * Math.cos(phase * 3)),
              }),
            )
            if (now - start < ms) {
              requestAnimationFrame(tick)
            } else {
              resolve()
            }
          }
          requestAnimationFrame(tick)
        })
        return { frames }
      },
      { element: handle, ms: durationMs },
    )

    const afterMetrics = Object.fromEntries(
      (await cdp.send('Performance.getMetrics')).metrics.map((m) => [
        m.name,
        m.value,
      ]),
    )

    const layoutCount = Math.round(
      (afterMetrics.LayoutCount ?? 0) - (beforeMetrics.LayoutCount ?? 0),
    )
    const recalcStyleCount = Math.round(
      (afterMetrics.RecalcStyleCount ?? 0) -
        (beforeMetrics.RecalcStyleCount ?? 0),
    )
    const scriptDuration = Number(
      (
        (afterMetrics.ScriptDuration ?? 0) - (beforeMetrics.ScriptDuration ?? 0)
      ).toFixed(4),
    )

    return {
      layoutCount,
      recalcStyleCount,
      scriptDuration,
      frames: sweep.frames,
      ok: layoutCount < 10,
    }
  } finally {
    await handle.dispose().catch(() => {})
    await cdp.detach().catch(() => {})
  }
}

export async function measureIntroMountState(page) {
  const mountedCards = await page.locator('.media-tile').count()
  const longTasks = await page.evaluate(() => window.__e2eLongTasks ?? [])
  const longestTaskMs = longTasks.reduce(
    (max, task) => Math.max(max, task.duration ?? 0),
    0,
  )
  return {
    mountedCards,
    longTasks,
    longestTaskMs: Number(longestTaskMs.toFixed(2)),
  }
}
