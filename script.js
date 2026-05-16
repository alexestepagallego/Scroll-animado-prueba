'use strict';

/* ── Config ─────────────────────────────────────────────────────────────── */
const TOTAL_FRAMES = 121;

// Las imágenes están en la misma carpeta que index.html
const frameSrc = (n) => `frame_${String(n).padStart(4, '0')}.webp`;

/* ── DOM ────────────────────────────────────────────────────────────────── */
const canvas         = document.getElementById('canvas');
const ctx            = canvas.getContext('2d', { alpha: false }); // alpha:false = más rápido
const loadingOverlay = document.getElementById('loading-overlay');
const loadingBar     = document.getElementById('loading-bar');
const loadingCount   = document.getElementById('loading-count');
const frameBadge     = document.getElementById('frame-badge');
const scrollHint     = document.getElementById('scroll-hint');

/* ── State ──────────────────────────────────────────────────────────────── */
const images     = new Array(TOTAL_FRAMES); // array pre-dimensionado
let currentIndex = 0;
let pendingIndex = null;   // frame solicitado pero aún no renderizado
let rafPending   = false;  // hay un RAF en vuelo

/* ═══════════════════════════════════════════════════════════════════════
   CANVAS SIZING
   Se aplica el devicePixelRatio para pantallas Retina/HiDPI.
   Los atributos width/height son píxeles físicos; el CSS los escala al
   tamaño visual deseado. Usamos setTransform para que el espacio de
   coordenadas de drawImage siga siendo en píxeles CSS.
════════════════════════════════════════════════════════════════════════ */
function resizeCanvas() {
  const w   = window.innerWidth;
  const h   = window.innerHeight;
  const dpr = window.devicePixelRatio || 1;

  canvas.width        = w * dpr;
  canvas.height       = h * dpr;
  canvas.style.width  = w + 'px';
  canvas.style.height = h + 'px';

  // Resetea la transformación interna y aplica el factor DPR.
  // Esto permite usar coordenadas CSS en drawImage sin pensar en DPR.
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

/* ═══════════════════════════════════════════════════════════════════════
   DRAW
   Dibuja un frame concreto centrado y escalado (object-fit: contain).
════════════════════════════════════════════════════════════════════════ */
function drawFrame(index) {
  const img = images[index];
  if (!img || !img.complete || img.naturalWidth === 0) return;

  const vw = window.innerWidth;
  const vh = window.innerHeight;

  // Escala uniforme para que quepa completo (contain)
  const scale  = Math.min(vw / img.naturalWidth, vh / img.naturalHeight);
  const drawW  = img.naturalWidth  * scale;
  const drawH  = img.naturalHeight * scale;
  const drawX  = (vw - drawW) / 2;
  const drawY  = (vh - drawH) / 2;

  ctx.clearRect(0, 0, vw, vh);
  ctx.drawImage(img, drawX, drawY, drawW, drawH);

  frameBadge.textContent = `${index + 1} / ${TOTAL_FRAMES}`;
}

/* ═══════════════════════════════════════════════════════════════════════
   RAF-THROTTLE
   Evita múltiples drawImage por frame de animación cuando el scroll
   dispara varios eventos onUpdate en un mismo tick de render.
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
   Carga las 121 imágenes en paralelo y las almacena en el array `images`.
   onProgress recibe el porcentaje (0–1) y el número de imágenes cargadas.
   onComplete se invoca cuando todas están listas (o han fallado).
════════════════════════════════════════════════════════════════════════ */
function preloadAll(onProgress, onComplete) {
  let loaded = 0;

  for (let i = 0; i < TOTAL_FRAMES; i++) {
    const img = new Image();

    const settle = () => {
      loaded++;
      onProgress(loaded / TOTAL_FRAMES, loaded);
      if (loaded === TOTAL_FRAMES) onComplete();
    };

    img.onload  = settle;
    img.onerror = settle; // no bloqueamos si un frame falta

    img.src   = frameSrc(i + 1);
    images[i] = img;
  }
}

/* ═══════════════════════════════════════════════════════════════════════
   SCROLLTRIGGER
   - trigger: el div alto que actúa como "timeline"
   - scrub: true  → sincronización 1:1 con la posición de scroll (sin lag)
     Usa scrub: 0.8 si prefieres un efecto de "seguimiento suave".
   - El progreso (0 → 1) se mapea al índice de frame (0 → 120).
════════════════════════════════════════════════════════════════════════ */
function initScrollAnimation() {
  gsap.registerPlugin(ScrollTrigger);

  ScrollTrigger.create({
    trigger : '#scroll-container',
    start   : 'top top',
    end     : 'bottom bottom',
    scrub   : true,
    onUpdate(self) {
      const index = Math.min(
        Math.round(self.progress * (TOTAL_FRAMES - 1)),
        TOTAL_FRAMES - 1
      );

      if (index !== currentIndex) {
        currentIndex = index;
        scheduleDraw(currentIndex);
      }

      if (self.progress > 0.01) {
        scrollHint.classList.add('hidden');
      }
    },
  });
}

/* ═══════════════════════════════════════════════════════════════════════
   INIT
════════════════════════════════════════════════════════════════════════ */
resizeCanvas();

window.addEventListener('resize', () => {
  resizeCanvas();
  drawFrame(currentIndex); // redibuja con el nuevo tamaño
});

preloadAll(
  (pct, loaded) => {
    loadingBar.style.width   = `${Math.round(pct * 100)}%`;
    loadingCount.textContent = `${loaded} / ${TOTAL_FRAMES}`;
  },
  () => {
    drawFrame(0);
    loadingOverlay.classList.add('hidden');

    // Espera a que el overlay termine de desvanecer antes de iniciar
    setTimeout(initScrollAnimation, 400);
  }
);
