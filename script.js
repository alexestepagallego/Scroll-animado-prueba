'use strict';

/* ── Config ──────────────────────────────────────────────────────────────
   SCROLL_PIXELS: píxeles totales de scroll para recorrer los 121 frames.
   Aumenta para ir más despacio, reduce para ir más rápido.
──────────────────────────────────────────────────────────────────────── */
const TOTAL_FRAMES  = 121;
const SCROLL_PIXELS = 4000;
const frameSrc = (n) => `frame_${String(n).padStart(4, '0')}.webp`;

/* ── DOM ─────────────────────────────────────────────────────────────────  */
const canvas         = document.getElementById('canvas');
const ctx            = canvas.getContext('2d', { alpha: false }); // más rápido sin alpha
const canvasFrame    = document.querySelector('.canvas-frame');
const loadingOverlay = document.getElementById('loading-overlay');
const loadingBar     = document.getElementById('loading-bar');
const loadingCount   = document.getElementById('loading-count');
const frameBadge     = document.getElementById('frame-badge');
const scrollHint     = document.getElementById('scroll-hint');

/* ── State ───────────────────────────────────────────────────────────────  */
const images     = new Array(TOTAL_FRAMES);
let currentIndex = 0;
let pendingIndex = null;
let rafPending   = false;
let canvasCSSW   = 0;
let canvasCSSH   = 0;
let imageAspect  = 9 / 16; // se actualiza cuando carga la primera imagen

/* ═══════════════════════════════════════════════════════════════════════
   CANVAS SIZING
   El canvas ocupa el ancho del .canvas-frame (definido por CSS).
   La altura se calcula manteniendo el aspect ratio del vídeo original.
   Se aplica devicePixelRatio para nitidez en pantallas Retina.
════════════════════════════════════════════════════════════════════════ */
function resizeCanvas() {
  canvasCSSW = canvasFrame.offsetWidth;
  canvasCSSH = Math.round(canvasCSSW * imageAspect);

  canvasFrame.style.height = canvasCSSH + 'px';

  const dpr = window.devicePixelRatio || 1;
  canvas.width        = canvasCSSW * dpr;
  canvas.height       = canvasCSSH * dpr;
  canvas.style.width  = canvasCSSW + 'px';
  canvas.style.height = canvasCSSH + 'px';

  // setTransform resetea la matriz y aplica DPR en un solo paso,
  // así drawImage siempre trabaja en coordenadas CSS (no físicas).
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

/* ═══════════════════════════════════════════════════════════════════════
   DRAW
   Rellena el canvas con el frame solicitado, estirado al 100% del canvas
   (el aspect ratio ya está garantizado por resizeCanvas).
════════════════════════════════════════════════════════════════════════ */
function drawFrame(index) {
  const img = images[index];
  if (!img || !img.complete || img.naturalWidth === 0) return;
  ctx.clearRect(0, 0, canvasCSSW, canvasCSSH);
  ctx.drawImage(img, 0, 0, canvasCSSW, canvasCSSH);
  frameBadge.textContent = `${index + 1} / ${TOTAL_FRAMES}`;
}

/* ═══════════════════════════════════════════════════════════════════════
   RAF THROTTLE
   Si ScrollTrigger dispara varios onUpdate en el mismo tick de 16ms,
   solo ejecutamos un drawImage al inicio del siguiente frame de render.
════════════════════════════════════════════════════════════════════════ */
function scheduleDraw(index) {
  pendingIndex = index;
  if (!rafPending) {
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      drawFrame(pendingIndex);
      pendingIndex = null;
    });
  }
}

/* ═══════════════════════════════════════════════════════════════════════
   PRELOAD
   Lanza las 121 peticiones en paralelo (el navegador las gestiona con
   su connection pool). Cada imagen se guarda en `images[i]` en cuanto
   llega, sin bloquear el resto.
════════════════════════════════════════════════════════════════════════ */
function preloadAll(onProgress, onComplete) {
  let loaded = 0;

  for (let i = 0; i < TOTAL_FRAMES; i++) {
    const img = new Image();

    img.onload = () => {
      if (i === 0) {
        // Usamos las dimensiones reales del vídeo para el aspect ratio
        imageAspect = img.naturalHeight / img.naturalWidth;
        resizeCanvas();
        drawFrame(0);
      }
      loaded++;
      onProgress(loaded / TOTAL_FRAMES, loaded);
      if (loaded === TOTAL_FRAMES) onComplete();
    };

    img.onerror = () => {
      // No bloqueamos si falta algún frame
      loaded++;
      onProgress(loaded / TOTAL_FRAMES, loaded);
      if (loaded === TOTAL_FRAMES) onComplete();
    };

    img.src   = frameSrc(i + 1);
    images[i] = img;
  }
}

/* ═══════════════════════════════════════════════════════════════════════
   SCROLL ANIMATION
   Usamos gsap.to() sobre un objeto proxy en lugar de un tween vacío:
   esto nos da interpolación suave del índice de frame.

   pin: '#scene' → GSAP fija el elemento en el viewport mientras dure
   la animación y añade el espacio de scroll automáticamente en
   #anim-wrapper. Es más fiable que position:sticky porque no depende
   de ninguna regla CSS de overflow en los ancestros.
════════════════════════════════════════════════════════════════════════ */
function initScrollAnimation() {
  gsap.registerPlugin(ScrollTrigger);

  const proxy = { frame: 0 };

  gsap.to(proxy, {
    frame   : TOTAL_FRAMES - 1,
    ease    : 'none',
    onUpdate() {
      const index = Math.min(Math.round(proxy.frame), TOTAL_FRAMES - 1);
      if (index !== currentIndex) {
        currentIndex = index;
        scheduleDraw(currentIndex);
      }
      if (proxy.frame > 1.5) {
        scrollHint.classList.add('hidden');
      }
    },
    scrollTrigger: {
      trigger  : '#anim-wrapper',
      start    : 'top top',
      end      : `+=${SCROLL_PIXELS}`,
      scrub    : true,      // sin lag; usa scrub:0.8 para seguimiento suavizado
      pin      : '#scene',  // GSAP gestiona el pinning, no CSS
    },
  });
}

/* ── Init ────────────────────────────────────────────────────────────────  */
window.addEventListener('resize', () => {
  resizeCanvas();
  drawFrame(currentIndex);
  ScrollTrigger.refresh(); // recalcula offsets tras cambio de viewport
});

preloadAll(
  (pct, loaded) => {
    loadingBar.style.width   = `${Math.round(pct * 100)}%`;
    loadingCount.textContent = `${loaded} / ${TOTAL_FRAMES}`;
  },
  () => {
    loadingOverlay.classList.add('hidden');
    // Pequeña espera para que el fade del overlay no interfiera con GSAP
    setTimeout(initScrollAnimation, 450);
  }
);
