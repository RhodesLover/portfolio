/* ============================================================
   BRAND MANUAL — A4 landscape contain (NO flip 3D / NO revista)
   Desktop: pliego 2-up. Mobile/compact: 1-up legible + zoom UI.
   ============================================================ */
(function () {
  'use strict';

  var root = document.getElementById('brandManual');
  if (!root) return;

  var backdrop = document.getElementById('brandManualBackdrop');
  var closeBtn = document.getElementById('brandManualClose');
  var titleEl = document.getElementById('brandManualTitle');
  var counterEl = document.getElementById('brandManualCounter');
  var stage = document.getElementById('brandManualStage');
  var frame = document.getElementById('brandManualFrame');
  var zoomStage = document.getElementById('brandManualZoomStage');
  var zoomControls = document.getElementById('brandManualZoomControls');
  var zoomLevel = document.getElementById('brandManualZoomLevel');
  var spreadEl = document.getElementById('brandManualSpread');
  var imgLeft = document.getElementById('brandManualImgLeft');
  var imgRight = document.getElementById('brandManualImgRight');
  var prevBtn = document.getElementById('brandManualPrev');
  var nextBtn = document.getElementById('brandManualNext');
  var railEl = document.getElementById('brandManualRail');
  var progressEl = document.getElementById('brandManualProgress');

  /* Single A4 landscape page ratio 297:210 ≈ 1.4142857
     Spread (two pages side by side) ≈ 2.828571 */
  var PAGE_AR = 297 / 210;
  var SPREAD_AR = PAGE_AR * 2;

  var open = false;
  var pages = [];
  var unitIndex = 0; /* page index in single mode; spread index in dual */
  var unitCount = 0;
  var singleMode = false;
  var touchX = null;
  var preloadDone = {};
  var fitRaf = 0;
  var mqCompact =
    window.matchMedia &&
    window.matchMedia(
      '(max-width: 900px), ((max-width: 1024px) and (hover: none) and (pointer: coarse))'
    );

  var mediaZoom =
    typeof window.createMediaZoom === 'function' && zoomStage && spreadEl
      ? window.createMediaZoom({
          stage: zoomStage,
          target: spreadEl,
          controls: zoomControls,
          levelEl: zoomLevel,
          min: 1,
          max: 4,
          step: 0.25,
          enableWheel: true
        })
      : null;

  function isZoomed() {
    return !!(mediaZoom && mediaZoom.isZoomed && mediaZoom.isZoomed());
  }

  function resetZoom() {
    if (mediaZoom) mediaZoom.reset();
  }

  function setZoomEnabled(on) {
    if (mediaZoom) mediaZoom.setEnabled(!!on);
  }

  function computeSingleMode() {
    return !!(mqCompact && mqCompact.matches);
  }

  function withJpgFallback(img) {
    if (!img || img._jpgFb) return;
    img._jpgFb = true;
    img.addEventListener('error', function () {
      var s = img.getAttribute('src') || '';
      if (/\.webp(\?|$)/i.test(s)) {
        img.src = s.replace(/\.webp(\?|$)/i, '.jpg$1');
      }
    });
  }

  function normalizePages(input, pageCount) {
    var n = parseInt(pageCount, 10) || 0;
    var dir = String(input || '').replace(/\/+$/, '');
    if (!dir || n < 1) return [];
    // Prefer the smaller on-disk format per page (optimize pass).
    // Pages where webp lost to jpg stay on jpg; others use webp.
    var preferJpg = { '18': 1 };
    var list = [];
    for (var i = 1; i <= n; i++) {
      var num = i < 10 ? '0' + i : String(i);
      var ext = preferJpg[num] ? '.jpg' : '.webp';
      list.push(dir + '/page-' + num + ext);
    }
    return list;
  }

  function unitCountFrom(len, single) {
    if (single) return len;
    return Math.ceil(len / 2);
  }

  /* Map current unit → page sources */
  function unitPair(ui) {
    if (singleMode) {
      var src = pages[ui] || '';
      return {
        left: src,
        right: '',
        leftNum: ui + 1,
        rightNum: ui + 1,
        hasRight: false,
        pageStart: ui
      };
    }
    var a = ui * 2;
    var b = a + 1;
    return {
      left: pages[a] || '',
      right: pages[b] || '',
      leftNum: a + 1,
      rightNum: b + 1,
      hasRight: !!pages[b],
      pageStart: a
    };
  }

  function pageIndexFromUnit(ui, single) {
    if (single) return ui;
    return ui * 2;
  }

  function unitFromPageIndex(pi, single) {
    if (single) return Math.max(0, Math.min(pages.length - 1, pi));
    return Math.floor(Math.max(0, pi) / 2);
  }

  function preloadAround(ui) {
    var idxs = [ui - 1, ui, ui + 1];
    idxs.forEach(function (s) {
      if (s < 0 || s >= unitCount) return;
      var pair = unitPair(s);
      [pair.left, pair.right].forEach(function (src) {
        if (!src || preloadDone[src]) return;
        preloadDone[src] = true;
        var im = new Image();
        im.decoding = 'async';
        im.src = src;
      });
    });
  }

  function syncModeClass() {
    if (!root) return;
    root.classList.toggle('is-single-mode', singleMode);
    if (stage) stage.classList.toggle('is-single-mode', singleMode);
  }

  /* Fit logical A4 container into available viewport WITHOUT cropping pages. */
  function fitFrame() {
    if (!frame || !stage || !open) return;
    var workspace = stage.querySelector('.brand-manual__workspace') || stage;
    var box = workspace.getBoundingClientRect();
    var compact = singleMode || (window.innerWidth || 0) <= 900;
    /* side nav columns take space; measure center column when possible */
    var centerCol = frame.parentElement;
    var padX = compact ? 8 : 108;
    var padY = compact ? 4 : 6;
    var availW = Math.max(160, box.width - padX);
    var availH = Math.max(120, box.height - padY);
    if (centerCol && centerCol !== workspace) {
      var cr = centerCol.getBoundingClientRect();
      if (cr.width > 40) availW = Math.max(120, cr.width - (compact ? 4 : 8));
      if (cr.height > 40) availH = Math.max(100, cr.height - padY);
    }

    var pair = unitPair(unitIndex);
    var ar = pair.hasRight ? SPREAD_AR : PAGE_AR;

    var w = availW;
    var h = w / ar;
    if (h > availH) {
      h = availH;
      w = h * ar;
    }

    var W = Math.max(120, Math.floor(w));
    var H = Math.max(90, Math.floor(h));
    frame.style.width = W + 'px';
    frame.style.height = H + 'px';
    frame.style.maxWidth = '100%';
    frame.style.maxHeight = '100%';
    frame.style.aspectRatio = String(ar);
    frame.classList.toggle('is-single', !pair.hasRight);

    if (zoomStage) {
      zoomStage.style.width = '100%';
      zoomStage.style.height = '100%';
    }
    if (spreadEl) {
      spreadEl.style.width = '100%';
      spreadEl.style.height = '100%';
    }
  }

  function scheduleFit() {
    if (fitRaf) cancelAnimationFrame(fitRaf);
    fitRaf = requestAnimationFrame(function () {
      fitRaf = 0;
      fitFrame();
    });
  }

  function setOpen(on) {
    open = !!on;
    root.classList.toggle('is-open', open);
    root.setAttribute('aria-hidden', open ? 'false' : 'true');
    document.body.classList.toggle('brand-manual-open', open);
    syncModeClass();
    if (open) {
      document.body.style.overflow = 'hidden';
      document.documentElement.style.overflow = 'hidden';
      scheduleFit();
    } else {
      if (
        !document.body.classList.contains('pg-viewer-open') &&
        !document.body.classList.contains('modal-open') &&
        !document.body.classList.contains('carta-revista-open') &&
        !document.body.classList.contains('figma-proto-open')
      ) {
        document.body.style.overflow = '';
        document.documentElement.style.overflow = '';
      }
    }
  }

  function updateChrome() {
    var pair = unitPair(unitIndex);
    if (counterEl) {
      if (singleMode) {
        counterEl.textContent = pair.leftNum + ' / ' + pages.length;
      } else if (pair.hasRight) {
        counterEl.textContent =
          'Págs. ' + pair.leftNum + '–' + pair.rightNum + ' · ' + pages.length;
      } else {
        counterEl.textContent = 'Pág. ' + pair.leftNum + ' · ' + pages.length;
      }
    }
    if (prevBtn) {
      prevBtn.disabled = unitIndex <= 0;
      prevBtn.setAttribute(
        'aria-label',
        singleMode ? 'Página anterior' : 'Pliego anterior'
      );
    }
    if (nextBtn) {
      nextBtn.disabled = unitIndex >= unitCount - 1;
      nextBtn.setAttribute(
        'aria-label',
        singleMode ? 'Página siguiente' : 'Pliego siguiente'
      );
    }

    if (progressEl) {
      var pct = unitCount <= 1 ? 100 : (unitIndex / (unitCount - 1)) * 100;
      progressEl.style.width = pct + '%';
      progressEl.setAttribute('aria-valuenow', String(unitIndex + 1));
      progressEl.setAttribute('aria-valuemax', String(unitCount));
    }

    if (railEl) {
      var thumbs = railEl.querySelectorAll('.brand-manual__thumb');
      for (var t = 0; t < thumbs.length; t++) {
        thumbs[t].classList.toggle('is-active', t === unitIndex);
      }
      hydrateRailWindow(unitIndex);
      var active = railEl.querySelector('.brand-manual__thumb.is-active');
      if (active && active.scrollIntoView) {
        active.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
      }
    }

    /* chrome dim while zoomed — more stage feel without removing tools */
    if (root) root.classList.toggle('is-zoomed', isZoomed());
  }

  function paintSpread(ui, animate) {
    var pair = unitPair(ui);
    if (!imgLeft) return;

    function apply() {
      withJpgFallback(imgLeft);

      imgLeft.src = pair.left;
      imgLeft.alt = 'Página ' + pair.leftNum + ' del manual';
      if (imgRight) {
        if (pair.hasRight) {
          imgRight.hidden = false;
          imgRight.removeAttribute('hidden');
          withJpgFallback(imgRight);

          imgRight.src = pair.right;
          imgRight.alt = 'Página ' + pair.rightNum + ' del manual';
        } else {
          imgRight.removeAttribute('src');
          imgRight.alt = '';
          imgRight.hidden = true;
        }
      }
      if (spreadEl) spreadEl.classList.toggle('is-single', !pair.hasRight);
      if (frame) frame.classList.toggle('is-single', !pair.hasRight);
      scheduleFit();
    }

    function onReady() {
      var pending = 1 + (pair.hasRight ? 1 : 0);
      var done = 0;
      function tick() {
        done++;
        if (done >= pending) scheduleFit();
      }
      if (imgLeft.complete && imgLeft.naturalWidth) tick();
      else imgLeft.addEventListener('load', tick, { once: true });
      if (pair.hasRight && imgRight) {
        if (imgRight.complete && imgRight.naturalWidth) tick();
        else imgRight.addEventListener('load', tick, { once: true });
      }
    }

    if (animate && spreadEl) {
      spreadEl.classList.add('is-fading');
      window.setTimeout(function () {
        apply();
        onReady();
        spreadEl.classList.remove('is-fading');
      }, 120);
    } else {
      apply();
      onReady();
    }
    preloadAround(ui);
    updateChrome();
  }

  function hydrateRailWindow(center) {
    if (!railEl) return;
    var thumbs = railEl.querySelectorAll('.brand-manual__thumb');
    var radius = singleMode ? 4 : 3;
    for (var i = 0; i < thumbs.length; i++) {
      var img = thumbs[i].querySelector('img');
      if (!img) continue;
      var src = img.getAttribute('data-src') || '';
      if (!src) continue;
      if (Math.abs(i - center) <= radius) {
        if (img.getAttribute('src') !== src) img.src = src;
      }
    }
  }

  function buildRail() {
    if (!railEl) return;
    railEl.innerHTML = '';
    railEl.setAttribute(
      'aria-label',
      singleMode ? 'Páginas del manual' : 'Pliegos del manual'
    );
    for (var i = 0; i < unitCount; i++) {
      (function (idx) {
        var pair = unitPair(idx);
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'brand-manual__thumb';
        btn.setAttribute(
          'aria-label',
          singleMode
            ? 'Página ' + pair.leftNum
            : pair.hasRight
              ? 'Pliego ' + (idx + 1) + ': páginas ' + pair.leftNum + ' y ' + pair.rightNum
              : 'Pliego ' + (idx + 1) + ': página ' + pair.leftNum
        );
        var mark = document.createElement('span');
        mark.className = 'brand-manual__thumb-mark';
        mark.textContent = singleMode
          ? String(pair.leftNum)
          : pair.hasRight
            ? pair.leftNum + '–' + pair.rightNum
            : String(pair.leftNum);
        var img = document.createElement('img');
        img.alt = '';
        img.decoding = 'async';
        img.setAttribute('data-src', pair.left);
        /* first window loads immediately */
        if (idx <= 4) {
          img.src = pair.left;
          img.loading = 'eager';
        } else {
          img.loading = 'lazy';
        }
        btn.appendChild(img);
        btn.appendChild(mark);
        btn.addEventListener('click', function (e) {
          e.preventDefault();
          e.stopPropagation();
          goTo(idx);
        });
        railEl.appendChild(btn);
      })(i);
    }
    hydrateRailWindow(unitIndex);
  }

  function goTo(ui) {
    if (!pages.length) return;
    var next = Math.max(0, Math.min(unitCount - 1, ui));
    if (next === unitIndex && open) {
      updateChrome();
      scheduleFit();
      return;
    }
    if (isZoomed()) resetZoom();
    var animate = open && next !== unitIndex;
    unitIndex = next;
    paintSpread(unitIndex, animate);
  }

  function nextUnit() {
    goTo(unitIndex + 1);
  }
  function prevUnit() {
    goTo(unitIndex - 1);
  }

  function reflowMode(keepPage) {
    var wasSingle = singleMode;
    var pagePi = pageIndexFromUnit(unitIndex, wasSingle);
    singleMode = computeSingleMode();
    unitCount = unitCountFrom(pages.length, singleMode);
    unitIndex = unitFromPageIndex(typeof keepPage === 'number' ? keepPage : pagePi, singleMode);
    unitIndex = Math.max(0, Math.min(unitCount - 1, unitIndex));
    syncModeClass();
    if (open) {
      buildRail();
      paintSpread(unitIndex, false);
      scheduleFit();
    }
  }

  function openBrandManual(input, title, pageCount) {
    pages = normalizePages(input, pageCount);
    if (!pages.length) return;
    preloadDone = {};
    singleMode = computeSingleMode();
    unitCount = unitCountFrom(pages.length, singleMode);
    unitIndex = 0;

    if (titleEl) titleEl.textContent = title || 'Manual de marca';
    syncModeClass();
    buildRail();
    paintSpread(0, false);
    setOpen(true);
    resetZoom();
    setZoomEnabled(true);
    scheduleFit();
    window.setTimeout(scheduleFit, 40);
    window.setTimeout(scheduleFit, 200);
    if (closeBtn) closeBtn.focus({ preventScroll: true });
  }

  function closeBrandManual() {
    if (!open) return;
    setOpen(false);
    resetZoom();
    setZoomEnabled(false);
    if (imgLeft) imgLeft.removeAttribute('src');
    if (imgRight) {
      imgRight.removeAttribute('src');
      imgRight.hidden = false;
    }
  }

  if (closeBtn) closeBtn.addEventListener('click', closeBrandManual);
  if (backdrop) backdrop.addEventListener('click', closeBrandManual);
  if (prevBtn)
    prevBtn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      prevUnit();
    });
  if (nextBtn)
    nextBtn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      nextUnit();
    });

  /* Side hit zones on frame only when not zoomed */
  if (frame) {
    frame.addEventListener('click', function (e) {
      if (!open || isZoomed()) return;
      if (
        e.target.closest &&
        e.target.closest(
          '.zoom-controls, .brand-manual__nav, .brand-manual__rail, .brand-manual__top, button, a'
        )
      ) {
        return;
      }
      var r = frame.getBoundingClientRect();
      var x = e.clientX - r.left;
      if (x < r.width * 0.18) prevUnit();
      else if (x > r.width * 0.82) nextUnit();
    });
  }

  if (zoomStage) {
    zoomStage.addEventListener(
      'touchstart',
      function (e) {
        if (!open || isZoomed()) return;
        if (!e.changedTouches || !e.changedTouches[0]) return;
        touchX = e.changedTouches[0].clientX;
      },
      { passive: true }
    );
    zoomStage.addEventListener(
      'touchend',
      function (e) {
        if (touchX == null || !open || isZoomed()) return;
        if (!e.changedTouches || !e.changedTouches[0]) return;
        var dx = e.changedTouches[0].clientX - touchX;
        touchX = null;
        if (Math.abs(dx) < 48) return;
        if (dx < 0) nextUnit();
        else prevUnit();
      },
      { passive: true }
    );
  }

  /* track zoom class for chrome dimming */
  if (zoomStage) {
    var zoomMo =
      typeof MutationObserver !== 'undefined'
        ? new MutationObserver(function () {
            if (open) root.classList.toggle('is-zoomed', isZoomed());
          })
        : null;
    if (zoomMo) zoomMo.observe(zoomStage, { attributes: true, attributeFilter: ['class'] });
  }

  document.addEventListener(
    'keydown',
    function (e) {
      if (!open) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (isZoomed()) {
          resetZoom();
          root.classList.remove('is-zoomed');
          return;
        }
        closeBrandManual();
        return;
      }
      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        if (!isZoomed()) nextUnit();
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        if (!isZoomed()) prevUnit();
      } else if (e.key === 'Home') {
        e.preventDefault();
        goTo(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        goTo(unitCount - 1);
      } else if (e.key === '+' || e.key === '=') {
        if (mediaZoom && mediaZoom.zoomBy) mediaZoom.zoomBy(1);
      } else if (e.key === '-' || e.key === '_') {
        if (mediaZoom && mediaZoom.zoomBy) mediaZoom.zoomBy(-1);
      }
    },
    true
  );

  function onViewportChange() {
    if (!open) {
      singleMode = computeSingleMode();
      return;
    }
    var nextSingle = computeSingleMode();
    if (nextSingle !== singleMode) {
      reflowMode();
    } else {
      scheduleFit();
      updateChrome();
    }
  }

  window.addEventListener('resize', onViewportChange);
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', function () {
      if (open) scheduleFit();
    });
  }
  if (mqCompact) {
    if (mqCompact.addEventListener) mqCompact.addEventListener('change', onViewportChange);
    else if (mqCompact.addListener) mqCompact.addListener(onViewportChange);
  }

  window.openBrandManual = openBrandManual;
  window.closeBrandManual = closeBrandManual;
})();
