(() => {
  'use strict';

  const BATCH_SIZE = 60;
  const SLIDESHOW_MS = 4500;
  const FAV_KEY = 'betty_favorites_v1';
  const THEME_KEY = 'betty_theme';

  const state = {
    allPhotos: [],
    filtered: [],
    renderedCount: 0,
    view: 'grid', // 'grid' | 'masonry'
    onlyFavs: false,
    favorites: loadFavorites(),
    shuffledOrder: null,
    gridEl: null,
    // Lightbox
    lbIndex: -1,
    lbOpen: false,
    playing: false,
    zoomed: false,
    playTimer: null,
  };

  // DOM refs
  const el = {
    heroImg: document.getElementById('heroImg'),
    heroStats: document.getElementById('heroStats'),
    themeToggle: document.getElementById('themeToggle'),
    themeMeta: document.getElementById('theme-color-meta'),
    btnSlideshow: document.getElementById('btnSlideshow'),
    btnRandom: document.getElementById('btnRandom'),
    btnShare: document.getElementById('btnShare'),
    shuffleBtn: document.getElementById('shuffleBtn'),
    viewGrid: document.getElementById('viewGrid'),
    viewMasonry: document.getElementById('viewMasonry'),
    favFilterBtn: document.getElementById('favFilterBtn'),
    favCount: document.getElementById('favCount'),
    activeSummary: document.getElementById('activeSummary'),
    galleryContainer: document.getElementById('galleryContainer'),
    emptyState: document.getElementById('emptyState'),
    emptyStateText: document.getElementById('emptyStateText'),
    btnResetFilters: document.getElementById('btnResetFilters'),
    sentinel: document.getElementById('sentinel'),
    loadingMore: document.getElementById('loadingMore'),
    scrollTopBtn: document.getElementById('scrollTopBtn'),
    toast: document.getElementById('toast'),
    // Lightbox
    lightbox: document.getElementById('lightbox'),
    lbProgressBar: document.getElementById('lbProgressBar'),
    lbCounter: document.getElementById('lbCounter'),
    lbSlideshowBtn: document.getElementById('lbSlideshowBtn'),
    lbZoomBtn: document.getElementById('lbZoomBtn'),
    lbFavBtn: document.getElementById('lbFavBtn'),
    lbDownloadBtn: document.getElementById('lbDownloadBtn'),
    lbCopyLinkBtn: document.getElementById('lbCopyLinkBtn'),
    lbCloseBtn: document.getElementById('lbCloseBtn'),
    lbPrevBtn: document.getElementById('lbPrevBtn'),
    lbNextBtn: document.getElementById('lbNextBtn'),
    lbStage: document.getElementById('lbStage'),
    lbImgWrap: document.getElementById('lbImgWrap'),
    lbImgThumb: document.getElementById('lbImgThumb'),
    lbImgFull: document.getElementById('lbImgFull'),
  };

  let toastTimer = null;
  let observer = null;

  function loadFavorites() {
    try {
      const raw = localStorage.getItem(FAV_KEY);
      if (!raw) return new Set();
      const arr = JSON.parse(raw);
      return new Set(Array.isArray(arr) ? arr : []);
    } catch {
      return new Set();
    }
  }

  function saveFavorites() {
    try {
      localStorage.setItem(FAV_KEY, JSON.stringify([...state.favorites]));
    } catch {
      // Ignore storage quota errors
    }
  }

  function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove('visible'), 2400);
  }

  function formatNumber(n) {
    return n.toLocaleString('es-ES', { useGrouping: 'always' });
  }

  function shuffleIds(list) {
    const arr = list.map((p) => p.id);
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  async function init() {
    bindEvents();
    updateFavBadge();

    try {
      const res = await fetch('data/photos.json?v=2', { cache: 'no-cache' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();

      state.allPhotos = data.photos || [];

      if (data.hero && data.hero.src) {
        el.heroImg.src = data.hero.src;
        el.heroImg.style.objectPosition = `${data.hero.fx ?? 46}% ${data.hero.fy ?? 42}%`;
      }

      el.heroStats.textContent = `${formatNumber(state.allPhotos.length)} recuerdos`;

      applyFiltersAndRender();
      setupObserver();
      handleInitialHash();
    } catch (err) {
      el.heroStats.textContent = 'No se pudo cargar el álbum';
      el.activeSummary.textContent = '';
      el.emptyState.hidden = false;
      el.emptyStateText.textContent = 'Ocurrió un problema al cargar las fotografías. Intenta recargar la página.';
      console.error('Error loading photos.json:', err);
    }
  }

  function applyFiltersAndRender() {
    let list = state.allPhotos;
    if (state.onlyFavs) {
      list = list.filter((p) => state.favorites.has(p.id));
    }

    if (state.shuffledOrder) {
      list = list.slice().sort((a, b) => (state.shuffledOrder.get(a.id) ?? 0) - (state.shuffledOrder.get(b.id) ?? 0));
    }

    state.filtered = list;
    state.renderedCount = 0;
    state.gridEl = null;

    if (list.length === 0) {
      el.activeSummary.textContent = 'Sin favoritas';
      el.galleryContainer.innerHTML = '';
      el.emptyState.hidden = false;
      el.emptyStateText.textContent = 'Toca el corazón en cualquier fotografía para guardarla como favorita en este dispositivo.';
      el.loadingMore.hidden = true;
      return;
    }

    el.emptyState.hidden = true;
    const noun = list.length === 1 ? 'recuerdo' : 'recuerdos';
    el.activeSummary.textContent = state.onlyFavs
      ? `${formatNumber(list.length)} ${noun} en favoritas`
      : `${formatNumber(list.length)} ${noun}`;

    el.galleryContainer.innerHTML = '';
    const grid = document.createElement('div');
    grid.className = 'photo-grid' + (state.view === 'masonry' ? ' is-masonry' : '');
    el.galleryContainer.appendChild(grid);
    state.gridEl = grid;

    renderNextBatch();
  }

  function createCard(photo, indexInFiltered) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'photo-card';
    card.dataset.index = String(indexInFiltered);
    card.dataset.id = photo.id;
    card.setAttribute('aria-label', `Ver recuerdo ${photo.id}`);

    const img = document.createElement('img');
    img.src = photo.thumb;
    img.alt = `Tía Betty — Recuerdo ${photo.id}`;
    img.loading = 'lazy';
    img.decoding = 'async';
    img.width = photo.w;
    img.height = photo.h;
    img.style.setProperty('--fx', `${photo.fx}%`);
    img.style.setProperty('--fy', `${photo.fy}%`);
    card.appendChild(img);

    const favBtn = document.createElement('span');
    const isFav = state.favorites.has(photo.id);
    favBtn.className = 'card-fav-btn' + (isFav ? ' is-fav' : '');
    favBtn.setAttribute('role', 'button');
    favBtn.setAttribute('tabindex', '0');
    favBtn.setAttribute('aria-label', isFav ? 'Quitar de favoritas' : 'Marcar como favorita');
    favBtn.innerHTML = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>';

    const toggleCardFav = (e) => {
      e.stopPropagation();
      e.preventDefault();
      toggleFavorite(photo.id);
    };
    favBtn.addEventListener('click', toggleCardFav);
    favBtn.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') toggleCardFav(e);
    });
    card.appendChild(favBtn);

    card.addEventListener('click', () => openLightbox(indexInFiltered));
    return card;
  }

  function renderNextBatch() {
    if (!state.gridEl || state.renderedCount >= state.filtered.length) {
      el.loadingMore.hidden = true;
      return;
    }

    const end = Math.min(state.renderedCount + BATCH_SIZE, state.filtered.length);
    const frag = document.createDocumentFragment();
    for (let i = state.renderedCount; i < end; i++) {
      frag.appendChild(createCard(state.filtered[i], i));
    }

    state.gridEl.appendChild(frag);
    state.renderedCount = end;
    el.loadingMore.hidden = state.renderedCount >= state.filtered.length;
  }

  function setupObserver() {
    if (observer) observer.disconnect();
    observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            renderNextBatch();
          }
        }
      },
      { rootMargin: '600px 0px' }
    );
    observer.observe(el.sentinel);
  }

  function setView(view) {
    if (state.view === view) return;
    state.view = view;
    const isMasonry = view === 'masonry';
    el.viewGrid.classList.toggle('active', !isMasonry);
    el.viewGrid.setAttribute('aria-pressed', String(!isMasonry));
    el.viewMasonry.classList.toggle('active', isMasonry);
    el.viewMasonry.setAttribute('aria-pressed', String(isMasonry));
    if (state.gridEl) {
      state.gridEl.classList.toggle('is-masonry', isMasonry);
    }
  }

  function updateFavBadge() {
    el.favCount.textContent = formatNumber(state.favorites.size);
  }

  function toggleFavorite(id) {
    const nowFav = !state.favorites.has(id);
    if (nowFav) state.favorites.add(id);
    else state.favorites.delete(id);
    saveFavorites();
    updateFavBadge();

    const cardBtn = el.galleryContainer.querySelector(`.photo-card[data-id="${id}"] .card-fav-btn`);
    if (cardBtn) {
      cardBtn.classList.toggle('is-fav', nowFav);
      cardBtn.setAttribute('aria-label', nowFav ? 'Quitar de favoritas' : 'Marcar como favorita');
    }

    if (state.lbOpen && state.filtered[state.lbIndex]?.id === id) {
      el.lbFavBtn.classList.toggle('is-fav', nowFav);
      el.lbFavBtn.setAttribute('aria-pressed', String(nowFav));
    }

    showToast(nowFav ? 'Guardada en favoritas ♡' : 'Quitada de favoritas');

    if (state.onlyFavs && !nowFav && !state.lbOpen) {
      applyFiltersAndRender();
    }
  }

  // ── Lightbox ───────────────────────────────────────────────────────
  function openLightbox(index, autoPlay = false) {
    if (state.filtered.length === 0) return;
    state.lbIndex = ((index % state.filtered.length) + state.filtered.length) % state.filtered.length;
    state.lbOpen = true;
    setZoom(false);
    el.lightbox.hidden = false;
    document.body.style.overflow = 'hidden';
    showLightboxPhoto(state.lbIndex);
    if (autoPlay) startSlideshow();
    else stopSlideshow();
  }

  function closeLightbox() {
    if (!state.lbOpen) return;
    stopSlideshow();
    setZoom(false);
    state.lbOpen = false;
    el.lightbox.hidden = true;
    document.body.style.overflow = '';
    if (location.hash.startsWith('#foto=')) {
      history.replaceState(null, '', location.pathname + location.search);
    }
    if (state.onlyFavs) applyFiltersAndRender();
  }

  function showLightboxPhoto(index) {
    const len = state.filtered.length;
    if (len === 0) return;
    state.lbIndex = ((index % len) + len) % len;
    const p = state.filtered[state.lbIndex];
    setZoom(false);

    el.lbCounter.textContent = `${formatNumber(state.lbIndex + 1)} / ${formatNumber(len)}`;

    const isFav = state.favorites.has(p.id);
    el.lbFavBtn.classList.toggle('is-fav', isFav);
    el.lbFavBtn.setAttribute('aria-pressed', String(isFav));

    el.lbDownloadBtn.href = p.src;
    el.lbDownloadBtn.setAttribute('download', `Tia-Betty-${p.id}.webp`);

    el.lbImgWrap.classList.remove('full-ready');
    el.lbImgFull.classList.remove('loaded');
    el.lbImgThumb.src = p.thumb;
    el.lbImgFull.alt = `Tía Betty — Recuerdo ${p.id}`;

    const fullSrc = p.src;
    const loader = new Image();
    loader.onload = () => {
      if (state.filtered[state.lbIndex]?.id !== p.id) return;
      el.lbImgFull.src = fullSrc;
      requestAnimationFrame(() => {
        el.lbImgFull.classList.add('loaded');
        el.lbImgWrap.classList.add('full-ready');
      });
    };
    loader.src = fullSrc;

    history.replaceState(null, '', `#foto=${p.id}`);

    // Preload neighbors
    const prev = state.filtered[(state.lbIndex - 1 + len) % len];
    const next = state.filtered[(state.lbIndex + 1) % len];
    if (prev) { const im = new Image(); im.src = prev.src; }
    if (next) { const im = new Image(); im.src = next.src; }

    if (state.playing) restartProgressBar();
  }

  function nextPhoto() {
    showLightboxPhoto(state.lbIndex + 1);
  }

  function prevPhoto() {
    showLightboxPhoto(state.lbIndex - 1);
  }

  function setZoom(zoomed) {
    state.zoomed = zoomed;
    el.lightbox.classList.toggle('is-zoomed', zoomed);
  }

  function restartProgressBar() {
    el.lbProgressBar.style.transition = 'none';
    el.lbProgressBar.style.width = '0%';
    void el.lbProgressBar.offsetWidth;
    el.lbProgressBar.style.transition = `width ${SLIDESHOW_MS}ms linear`;
    el.lbProgressBar.style.width = '100%';
  }

  function startSlideshow() {
    state.playing = true;
    el.lightbox.classList.add('is-playing');
    restartProgressBar();
    clearInterval(state.playTimer);
    state.playTimer = setInterval(() => {
      if (!state.lbOpen) return stopSlideshow();
      nextPhoto();
    }, SLIDESHOW_MS);
  }

  function stopSlideshow() {
    state.playing = false;
    el.lightbox.classList.remove('is-playing');
    clearInterval(state.playTimer);
    state.playTimer = null;
    el.lbProgressBar.style.transition = 'none';
    el.lbProgressBar.style.width = '0%';
  }

  function toggleSlideshow() {
    if (state.playing) stopSlideshow();
    else startSlideshow();
  }

  async function shareUrl(url, title) {
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch (e) {
        if (e && e.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      showToast('Enlace copiado para compartir');
    } catch {
      const ta = document.createElement('textarea');
      ta.value = url;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      showToast('Enlace copiado para compartir');
    }
  }

  function handleInitialHash() {
    const match = location.hash.match(/^#foto=(\d+)$/);
    if (!match) return;
    const id = match[1].padStart(4, '0');
    const idx = state.filtered.findIndex((p) => p.id === id);
    if (idx !== -1) {
      openLightbox(idx);
    }
  }

  function bindEvents() {
    // Theme toggle
    el.themeToggle.addEventListener('click', () => {
      const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
      const next = isDark ? 'light' : 'dark';
      if (next === 'dark') document.documentElement.setAttribute('data-theme', 'dark');
      else document.documentElement.removeAttribute('data-theme');
      if (el.themeMeta) el.themeMeta.setAttribute('content', next === 'dark' ? '#141210' : '#FAF7F2');
      try { localStorage.setItem(THEME_KEY, next); } catch {}
    });

    // Hero buttons
    el.btnSlideshow.addEventListener('click', () => {
      if (state.filtered.length === 0) return;
      openLightbox(0, true);
    });

    el.btnRandom.addEventListener('click', () => {
      if (state.filtered.length === 0) return;
      const idx = Math.floor(Math.random() * state.filtered.length);
      openLightbox(idx);
    });

    el.btnShare.addEventListener('click', () => {
      const baseUrl = location.origin + location.pathname;
      shareUrl(baseUrl, 'Álbum en memoria de Tía Betty');
    });

    // Toolbar controls
    el.shuffleBtn.addEventListener('click', () => {
      state.shuffledOrder = new Map(shuffleIds(state.allPhotos).map((id, i) => [id, i]));
      applyFiltersAndRender();
      showToast('Recuerdos mezclados');
    });

    el.viewGrid.addEventListener('click', () => setView('grid'));
    el.viewMasonry.addEventListener('click', () => setView('masonry'));

    el.favFilterBtn.addEventListener('click', () => {
      state.onlyFavs = !state.onlyFavs;
      el.favFilterBtn.classList.toggle('active', state.onlyFavs);
      el.favFilterBtn.setAttribute('aria-pressed', String(state.onlyFavs));
      applyFiltersAndRender();
    });

    el.btnResetFilters.addEventListener('click', () => {
      state.onlyFavs = false;
      el.favFilterBtn.classList.remove('active');
      el.favFilterBtn.setAttribute('aria-pressed', 'false');
      applyFiltersAndRender();
    });

    // Scroll to top button
    window.addEventListener('scroll', () => {
      el.scrollTopBtn.classList.toggle('visible', window.scrollY > 520);
    }, { passive: true });
    el.scrollTopBtn.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));

    // Lightbox controls
    el.lbCloseBtn.addEventListener('click', closeLightbox);
    el.lbPrevBtn.addEventListener('click', (e) => { e.stopPropagation(); prevPhoto(); });
    el.lbNextBtn.addEventListener('click', (e) => { e.stopPropagation(); nextPhoto(); });
    el.lbSlideshowBtn.addEventListener('click', toggleSlideshow);
    el.lbZoomBtn.addEventListener('click', () => setZoom(!state.zoomed));
    el.lbImgWrap.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      setZoom(!state.zoomed);
    });
    el.lbFavBtn.addEventListener('click', () => {
      const p = state.filtered[state.lbIndex];
      if (p) toggleFavorite(p.id);
    });
    el.lbCopyLinkBtn.addEventListener('click', () => {
      const p = state.filtered[state.lbIndex];
      if (!p) return;
      const url = `${location.origin}${location.pathname}#foto=${p.id}`;
      shareUrl(url, `Tía Betty — Recuerdo #${p.id}`);
    });
    el.lbStage.addEventListener('click', (e) => {
      if (e.target === el.lbStage) closeLightbox();
    });

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      if (!state.lbOpen) return;
      if (e.key === 'Escape') closeLightbox();
      else if (e.key === 'ArrowRight') nextPhoto();
      else if (e.key === 'ArrowLeft') prevPhoto();
      else if (e.key === ' ') { e.preventDefault(); toggleSlideshow(); }
      else if (e.key.toLowerCase() === 'f') {
        const p = state.filtered[state.lbIndex];
        if (p) toggleFavorite(p.id);
      }
    });

    window.addEventListener('hashchange', () => {
      const match = location.hash.match(/^#foto=(\d+)$/);
      if (!match) {
        if (state.lbOpen) closeLightbox();
        return;
      }
      const id = match[1].padStart(4, '0');
      if (state.lbOpen && state.filtered[state.lbIndex]?.id === id) return;
      const idx = state.filtered.findIndex((p) => p.id === id);
      if (idx !== -1) openLightbox(idx);
    });

    // Touch swipe gestures (left/right navigate, down close)
    let touchStartX = 0;
    let touchStartY = 0;
    let tracking = false;

    el.lbStage.addEventListener('touchstart', (e) => {
      if (state.zoomed || e.touches.length !== 1) { tracking = false; return; }
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
      tracking = true;
    }, { passive: true });

    el.lbStage.addEventListener('touchend', (e) => {
      if (!tracking || state.zoomed) return;
      tracking = false;
      const t = e.changedTouches[0];
      const dx = t.clientX - touchStartX;
      const dy = t.clientY - touchStartY;
      if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.3) {
        if (dx < 0) nextPhoto();
        else prevPhoto();
      } else if (dy > 90 && Math.abs(dy) > Math.abs(dx) * 1.5) {
        closeLightbox();
      }
    }, { passive: true });
  }

  init();
})();
