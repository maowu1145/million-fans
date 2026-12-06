import { RARITIES, RARITY_ORDER, CATEGORIES } from './data/packs.js';
import { WORLD_STAGES } from './data/worldLevels.js';
import { formatFanShareCode, computeTagResonance } from './data/fanTagsAndPool.js';
import { store } from './game/store.js';
import { encodePortableFanToken } from './game/biliToyBridge.js';
import { sfx } from './audio/sfx.js';
import { BGM_TRACKS } from './audio/bgmTracks.js';
import { LuminousOrbCanvas } from './ui/orbCanvas.js';
import { shareTriviaCard } from './ui/shareCard.js';
import { createFanCreatorOverlay } from './ui/fanCreatorOverlay.js';
import {
  createPixelIconDataUrl,
  createCategoryPixelIconUrl,
  renderCardSceneFrame,
} from './ui/cardArt.js';
import { PIXEL_ICONS } from './ui/pixelIcons.js';
import { PixelWorldRenderer } from './ui/pixelWorld.js';

function pixelHeartSvg(faved) {
  return faved ? PIXEL_ICONS.heartFilled : PIXEL_ICONS.heartOutline;
}

function hydratePixelSlots() {
  document.querySelectorAll('.px-slot[data-px]').forEach((el) => {
    const key = el.dataset.px;
    if (PIXEL_ICONS[key]) {
      el.innerHTML = PIXEL_ICONS[key];
    }
  });
}

const planetSpriteRenderer = new PixelWorldRenderer();
const planetSpriteCache = new Map();
function getMiniPlanetUrl(lv) {
  const safe = Math.max(0, Math.min(11, Math.floor(lv || 0)));
  if (planetSpriteCache.has(safe)) return planetSpriteCache.get(safe);
  planetSpriteRenderer._renderFrame(safe, 0);
  const u = planetSpriteRenderer.off.toDataURL('image/png');
  planetSpriteCache.set(safe, u);
  return u;
}

// ================= STATE =================
let isAnimating = false;
let galleryMode = null; // null | 'reveal' | 'backpack'
let galleryItems = [];
let galleryIndex = 0;
let revealedCount = 1;
let lastRevealAdvanceAt = 0;
let backpackFilter = 'ALL';

let holdFeedTimeout = null;
let holdFeedInterval = null;
let holdingRarity = null;

const galleryOverlayEl = document.getElementById('gallery-overlay');
const galleryTopBarEl = document.getElementById('gallery-top-bar');
const galleryFiltersEl = document.getElementById('gallery-filters');
const galleryActionsEl = document.getElementById('gallery-actions');
const carouselStageEl = document.getElementById('carousel-stage');
const backpackGridWrapEl = document.getElementById('backpack-grid-wrap');
const backpackGridEl = document.getElementById('backpack-grid');
const galleryEmptyEl = document.getElementById('gallery-empty');
const backOrbBtnEl = document.getElementById('btn-back-orb');
const albumBtnEl = document.getElementById('btn-album');
const expCardBarWrapEl = document.getElementById('exp-card-bar-wrap');
const expCardBarEl = document.getElementById('exp-card-bar');
const rankModalEl = document.getElementById('rank-modal');
const achModalEl = document.getElementById('ach-modal');
const cardZoomOverlayEl = document.getElementById('card-zoom-overlay');
const cardZoomSlotEl = document.getElementById('card-zoom-slot');
const worldModalEl = document.getElementById('world-modal');
const resourceModalEl = document.getElementById('resource-modal');
const evoBannerEl = document.getElementById('evo-banner');

const RARITY_CRESTS = {
  N: PIXEL_ICONS.crestN,
  R: PIXEL_ICONS.crestR,
  SR: PIXEL_ICONS.crestSR,
  SSR: PIXEL_ICONS.crestSSR,
  UR: PIXEL_ICONS.crestUR,
};

let displayedWorldLevel = store.getWorldStatus().level;
let creatorOverlayRef = null;

const orbCanvas = new LuminousOrbCanvas(document.getElementById('orb-canvas'), {
  onOutOfCoins: () => {
    sfx.playTap();
    openResourceModal();
  },
  onSwipeWorld: (dir) => {
    if (galleryMode || isAnimating) return;
    const maxLv = store.getWorldStatus().level;
    if (maxLv <= 0) {
      sfx.playTap();
      showEvolutionBanner('喂养下方卡片让猫巫进化后，即可左右滑动切换猫团子与猫娘形态！');
      return;
    }
    displayedWorldLevel = (displayedWorldLevel + dir + (maxLv + 1)) % (maxLv + 1);
    orbCanvas.setWorldLevel(displayedWorldLevel);
    sfx.playTap();
    const st = WORLD_STAGES[displayedWorldLevel];
    showEvolutionBanner(`已切换：Lv.${st.level} · ${st.name}`);
  },
  onTapDraw: () => triggerDrawBatch(1),
  onDoubleTapDraw: () => triggerDrawBatch(1),
  onHoldDrawTick: null,
  onHoldDrawEnd: null,
});

function showEvolutionBanner(text) {
  if (!evoBannerEl) return;
  evoBannerEl.textContent = text;
  evoBannerEl.classList.remove('hidden');
  clearTimeout(showEvolutionBanner._t);
  showEvolutionBanner._t = setTimeout(() => {
    evoBannerEl.classList.add('hidden');
  }, 3200);
}

function pulseMiniExpCard(rarityKey) {
  const el = expCardBarEl?.querySelector(`.exp-pack-card[data-rarity="${rarityKey}"]`);
  if (!el) return;
  el.classList.remove('card-pop');
  void el.offsetWidth;
  el.classList.add('card-pop');
}

async function triggerDrawBatch(count = 1) {
  if (isAnimating || galleryMode) return;
  if (!store.hasSubmittedCard()) {
    sfx.playTap();
    showEvolutionBanner('✨ 请先验证关注猫巫并投递你的专属卡片，即可互抽同好！');
    creatorOverlayRef?.open();
    return;
  }
  if (store.getRemainingDraws() < count) {
    sfx.playTap();
    openResourceModal();
    showEvolutionBanner('✨ 偶遇次数已用完！长按下方卡片喂养猫巫进化（+20次/级）或领成就可继续偶遇');
    return;
  }
  isAnimating = true;

  const res = await store.drawBatchAsync();
  if (!res) {
    isAnimating = false;
    openResourceModal();
    return;
  }
  const { items, highestRarity } = res;

  // Mystery violet burst on spawn so we NEVER spoil SSR/UR before the player guesses!
  orbCanvas.triggerBurst(highestRarity || 'SR', 2);
  sfx.playOrbBurst('SR', 2);

  setTimeout(() => {
    openRevealFlow(items);
    isAnimating = false;
  }, 45);

  updateTopAndBag();
}

async function copyCardCodeToClipboard(card, btnEl) {
  const code = formatFanShareCode(card);
  const copyPayload = card.isMine ? encodePortableFanToken(card) || code : code;
  let ok = false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(copyPayload);
      ok = true;
    }
  } catch {
    // fallback below
  }
  if (!ok) {
    try {
      const ta = document.createElement('textarea');
      ta.value = copyPayload;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    } catch {
      // ignore
    }
  }
  sfx.playChargeStep(3);
  if (btnEl) {
    const orig = btnEl.dataset.origLabel || btnEl.innerHTML;
    btnEl.dataset.origLabel = orig;
    btnEl.classList.add('is-copied');
    btnEl.textContent = '✓ 已复制';
    setTimeout(() => {
      btnEl.classList.remove('is-copied');
      btnEl.innerHTML = orig;
    }, 1500);
  }
  showEvolutionBanner(
    card.isMine
      ? `📋 已复制你的星海通行码（#${code}），发给好友粘贴即可直接召唤你的卡片！`
      : `📋 已复制同好编号 #${code}！`
  );
}

// ================= FAN LUXURY CARD BUILDER =================
function buildArtCard(card, { isNew = false, isMystery = false, missedStamp = false } = {}) {
  const effectiveRarityKey = isMystery ? 'SR' : card.rarity;
  const r = RARITIES[effectiveRarityKey] || RARITIES.R;
  const isFav = !isMystery && Boolean(store.state.collection[card.id]?.favorite);
  const isHighTier = !isMystery && ['SR', 'SSR', 'UR'].includes(card.rarity);
  const isTopTier = !isMystery && (card.rarity === 'SSR' || card.rarity === 'UR');
  const fallbackPixelUrl = createPixelIconDataUrl(card.avatarEmoji || card.icon || '🐱');
  const avatarSrc = card.avatarUrl || fallbackPixelUrl;
  const catPixelUrl = createCategoryPixelIconUrl(card.category || 'cosmos');
  const shareCode = formatFanShareCode(card);

  const resObj =
    store.state.myCard && !card.isMine ? computeTagResonance(store.state.myCard, card) : null;
  const resonanceMatches = card.resonanceMatches || resObj?.matches || [];
  const similarityPct =
    typeof card.similarityPct === 'number'
      ? card.similarityPct
      : typeof resObj?.similarityPct === 'number'
      ? resObj.similarityPct
      : null;

  const sparklesHtml = isHighTier
    ? `
      <span class="card-sparkle" style="top:14%;left:14%;animation-delay:0s">✦</span>
      <span class="card-sparkle" style="top:20%;right:13%;animation-delay:0.8s">✦</span>
      ${isTopTier ? '<span class="card-sparkle" style="bottom:20%;left:16%;animation-delay:1.4s">✧</span>' : ''}
      ${card.rarity === 'UR' ? '<span class="card-sparkle" style="bottom:16%;right:15%;animation-delay:0.4s">✦</span>' : ''}
    `
    : '';

  const ringsHtml = isMystery
    ? '<div class="card-art-ring"></div><div class="card-art-ring-inner"></div>'
    : card.rarity === 'N'
    ? '<div class="card-art-ring"></div>'
    : card.rarity === 'R'
    ? '<div class="card-art-ring"></div><div class="card-art-ring-inner"></div>'
    : '<div class="card-art-ring"></div><div class="card-art-ring-inner"></div><div class="card-art-ring-outer"></div>';

  const chipsHtml = (card.chipList || [])
    .slice(0, 6)
    .map((ch) => `<span class="fan-card-chip">${ch}</span>`)
    .join('');

  const simIcon = similarityPct !== null && similarityPct >= 80 ? '💖' : similarityPct !== null && similarityPct >= 55 ? '⚡' : '🎯';
  const simMatchSuffix =
    resonanceMatches && resonanceMatches.length > 0
      ? ` · ${resonanceMatches.slice(0, 2).join(' · ')}`
      : '';
  const resonanceHtml =
    !card.isMine && similarityPct !== null
      ? `<div class="fan-resonance-pill${similarityPct >= 78 ? ' is-high-sim' : ''}">${simIcon} 相似度 <b>${similarityPct}%</b>${simMatchSuffix}</div>`
      : card.honorSummary
      ? `<div class="fan-resonance-pill is-honor-pill">${card.honorSummary}</div>`
      : card.isMine
      ? `<div class="fan-resonance-pill">🪪 我的专属百万粉档案卡</div>`
      : '';

  const topChipHtml = isMystery
    ? `<span class="rarity-chip is-mystery-chip">
         <span class="rarity-dot" style="background:#8B5CF6;box-shadow:0 0 10px #8B5CF6"></span>
         <span>🔮 ? · 盲猜稀有度</span>
       </span>`
    : `<span class="rarity-chip">
         <span class="rarity-dot" style="background:${r.color};box-shadow:0 0 10px ${r.color}"></span>
         <span>${r.key} · ${r.label}</span>
         ${isNew ? '<span class="new-dot">NEW</span>' : card.isMine ? '<span class="new-dot">ME</span>' : ''}
       </span>`;

  const topActionsHtml = isMystery
    ? `<div class="card-top-actions"><span class="mystery-lock-pill">🔒 猜对可收服</span></div>`
    : `<div class="card-top-actions">
         <button type="button" class="share-icon-btn" aria-label="生成粉丝证海报" title="生成粉丝证海报">
           <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
             <circle cx="12" cy="3.2" r="2"/>
             <circle cx="4" cy="8" r="2"/>
             <circle cx="12" cy="12.8" r="2"/>
             <path d="M5.8 7l4.4-2.8M5.8 9l4.4 2.8"/>
           </svg>
         </button>
         <button type="button" class="fav-icon-btn ${isFav ? 'faved' : ''}" aria-label="收藏同好">
           ${pixelHeartSvg(isFav)}
         </button>
       </div>`;

  const subBadgeText = isMystery
    ? `🪪 TA自称：${card.fanBadge || '百万前见证者'} · ${card.synergyTitle || '猫巫星海旅人'}`
    : `✦ ${card.honorSummary || card.fanBadge || '百万前见证者'} · ${card.synergyTitle || '猫巫星海旅人'}`;

  const wrapper = document.createElement('div');
  wrapper.className = `art-card ${isMystery ? 'rarity-MYSTERY' : `rarity-${card.rarity}`}${missedStamp ? ' is-missed-card' : ''}`;
  wrapper.innerHTML = `
    <div class="art-card-surface">
      <div class="swipe-stamp swipe-stamp-left">擦肩路过 👋</div>
      <div class="swipe-stamp swipe-stamp-right">有缘贴贴 ✨</div>
      ${missedStamp ? '<div class="missed-card-ribbon">💦 鉴定走眼 · 未能收服</div>' : ''}
      <div class="card-foil-pattern"></div>
      <div class="card-inner-frame"></div>
      ${isHighTier ? '<div class="card-foil-beam"></div>' : ''}

      <div class="card-hero-scene">
        <canvas class="card-live-bg" width="96" height="72" data-card-id="${card.id}" data-mystery="${isMystery ? '1' : '0'}"></canvas>
        <div class="card-top">
          ${topChipHtml}
          ${topActionsHtml}
        </div>

        <div class="card-crest-wrap">
          <div class="card-art-glow" style="background:${isMystery ? '#8B5CF6' : r.color}"></div>
          ${ringsHtml}
          ${sparklesHtml}
          <div class="card-medallion">
            <img class="card-pixel-sprite${card.avatarUrl ? ' is-bili-photo' : ''}" src="${avatarSrc}" alt="" />
          </div>
        </div>
        ${resonanceHtml}
      </div>

      <div class="card-content">
        <div class="card-divider"><span></span><i>${isMystery ? '?' : '✦'}</i><span></span></div>
        <h2 class="card-title">${card.nickname || card.title}</h2>
        <div class="fan-card-subbadge">${subBadgeText}</div>
        <div class="fan-card-chips-wrap">${chipsHtml}</div>
        <div class="card-punchline">“${card.mindBlown}”</div>

        <div class="card-origin">
          <span><img class="card-cat-sprite" src="${catPixelUrl}" alt="" />♥ 共鸣 <b class="fan-likes-num">${isMystery ? '??' : card.likes || 1}</b></span>
          <div class="card-origin-right">
            ${
              isMystery
                ? `<span class="mystery-code-mask">#MW?????</span>`
                : `<button type="button" class="card-code-btn" title="点击复制编号或通行码">#${shareCode}<i class="code-copy-tag"> 复制</i></button>
                   <button type="button" class="card-expand-btn" aria-label="完整档案">名片</button>`
            }
          </div>
        </div>
      </div>
    </div>
  `;

  const avatarImgEl = wrapper.querySelector('.card-pixel-sprite');
  if (avatarImgEl && card.avatarUrl) {
    avatarImgEl.addEventListener('error', () => {
      avatarImgEl.classList.remove('is-bili-photo');
      avatarImgEl.src = fallbackPixelUrl;
    });
  }

  const liveBgCanvas = wrapper.querySelector('canvas.card-live-bg');
  const bgCtx = liveBgCanvas?.getContext('2d');
  if (bgCtx) renderCardSceneFrame(bgCtx, isMystery ? { ...card, rarity: 'SR' } : card, 0);

  wrapper.querySelector('.share-icon-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    sfx.playTap();
    shareTriviaCard(card, showEvolutionBanner);
  });

  const favBtn = wrapper.querySelector('.fav-icon-btn');
  favBtn?.addEventListener('pointerdown', (e) => e.stopPropagation());
  favBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    const faved = store.toggleFavorite(card.id);
    sfx.playTap();
    favBtn.classList.toggle('faved', faved);
    favBtn.innerHTML = pixelHeartSvg(faved);
  });

  const codeBtn = wrapper.querySelector('.card-code-btn');
  codeBtn?.addEventListener('pointerdown', (e) => e.stopPropagation());
  codeBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    copyCardCodeToClipboard(card, codeBtn);
  });

  const expandBtn = wrapper.querySelector('.card-expand-btn');
  expandBtn?.addEventListener('pointerdown', (e) => e.stopPropagation());
  expandBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    openTriviaDetail(card);
  });

  let cachedRect = null;
  let tiltRaf = 0;
  let pendingEvt = null;

  wrapper.addEventListener('pointerenter', () => {
    if (!wrapper.parentElement?.classList.contains('active')) return;
    cachedRect = wrapper.getBoundingClientRect();
  });

  wrapper.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const slot = wrapper.parentElement;
    if (!slot?.classList.contains('active') || slot.classList.contains('is-dragging')) return;
    pendingEvt = { cx: e.clientX, cy: e.clientY };
    if (tiltRaf) return;
    tiltRaf = requestAnimationFrame(() => {
      tiltRaf = 0;
      if (!pendingEvt) return;
      const rect = cachedRect || (cachedRect = wrapper.getBoundingClientRect());
      const x = Math.max(0, Math.min(1, (pendingEvt.cx - rect.left) / Math.max(1, rect.width)));
      const y = Math.max(0, Math.min(1, (pendingEvt.cy - rect.top) / Math.max(1, rect.height)));
      const rotY = ((x - 0.5) * 9).toFixed(2);
      const rotX = ((0.5 - y) * 7).toFixed(2);
      wrapper.style.transform = `rotateX(${rotX}deg) rotateY(${rotY}deg)`;
    });
  });

  wrapper.addEventListener('pointerleave', () => {
    cachedRect = null;
    pendingEvt = null;
    if (tiltRaf) {
      cancelAnimationFrame(tiltRaf);
      tiltRaf = 0;
    }
    wrapper.style.transform = 'rotateX(0deg) rotateY(0deg)';
  });

  return wrapper;
}

const TUTORIAL_STEP_KEY = 'million_fans_tutorial_v1';
let tutorialStep = (() => {
  try {
    return localStorage.getItem(TUTORIAL_STEP_KEY) || 'tap_orb_1';
  } catch {
    return 'tap_orb_1';
  }
})();
let pendingStepAfterReveal = null;

function setTutorialStep(step) {
  tutorialStep = step;
  try {
    localStorage.setItem(TUTORIAL_STEP_KEY, step);
  } catch {
    // ignore
  }
}

function isPlanetModeActive() {
  const creatorHidden = document.getElementById('creator-overlay')?.classList.contains('hidden');
  return Boolean(creatorHidden);
}

function showOrbGuide(text) {
  if (!isPlanetModeActive()) return;
  dismissOrbGuide(true);
  const tipEl = document.createElement('div');
  tipEl.id = 'orb-guide-tip';
  tipEl.className = 'orb-guide-tip';
  tipEl.innerHTML = `<span class="feed-guide-dot">✦</span><span>${text}</span>`;
  document.querySelector('.app-shell')?.appendChild(tipEl);
}

function dismissOrbGuide(instant = false) {
  const tipEl = document.getElementById('orb-guide-tip');
  if (!tipEl) return;
  if (instant) {
    tipEl.remove();
    return;
  }
  tipEl.classList.add('is-hiding');
  setTimeout(() => tipEl.remove(), 240);
}

function showSideSwipeGuides() {
  let hintEl = document.getElementById('swipe-guide-hint');
  if (!hintEl) {
    hintEl = document.createElement('div');
    hintEl.id = 'swipe-guide-hint';
    hintEl.className = 'swipe-guide-layer';
    hintEl.innerHTML = `
      <div class="swipe-side-cue swipe-side-left">
        <span class="swipe-cue-chevron">‹</span>
        <span class="swipe-cue-dir">左滑</span>
        <span class="swipe-cue-label">擦肩路过</span>
      </div>
      <div class="swipe-side-cue swipe-side-right">
        <span class="swipe-cue-chevron">›</span>
        <span class="swipe-cue-dir">右滑</span>
        <span class="swipe-cue-label">有缘贴贴</span>
      </div>
    `;
    galleryOverlayEl.appendChild(hintEl);
  }
  hintEl.classList.remove('is-hiding');
}

function dismissSwipeGuide() {
  const hintEl = document.getElementById('swipe-guide-hint');
  if (!hintEl || hintEl.classList.contains('is-hiding')) return;
  hintEl.classList.add('is-hiding');
  setTimeout(() => hintEl.remove(), 260);
}

function showFeedGuide() {
  if (!isPlanetModeActive() || document.getElementById('feed-guide-tip')) return;
  const tipEl = document.createElement('div');
  tipEl.id = 'feed-guide-tip';
  tipEl.className = 'feed-guide-tip';
  tipEl.innerHTML = `
    <span class="feed-guide-dot">✦</span>
    <span>点击下方偶遇积攒的 <b>N / R / SR / SSR / UR</b> 星光卡，点亮百万粉星海</span>
  `;
  tipEl.addEventListener('click', () => {
    dismissFeedGuide();
    setTutorialStep('done');
  });
  document.querySelector('.app-shell')?.appendChild(tipEl);
}

function dismissFeedGuide(instant = false) {
  const tipEl = document.getElementById('feed-guide-tip');
  if (!tipEl) return;
  if (instant) {
    tipEl.remove();
    return;
  }
  tipEl.classList.add('is-hiding');
  setTimeout(() => tipEl.remove(), 260);
}

expCardBarWrapEl?.addEventListener('pointerdown', () => {
  if (tutorialStep === 'feed_card') {
    dismissFeedGuide();
    setTutorialStep('done');
  }
});

const trioDrawStageEl = document.getElementById('trio-draw-stage');
const rarityGuessDockEl = document.getElementById('rarity-guess-dock');
let revealGuessPending = false;
let lastGuessVerdict = null;

function buildTrioCardSlotHtml(card, idx) {
  const r = RARITIES[card.rarity] || RARITIES.R;
  const fallbackPixelUrl = createPixelIconDataUrl(card.avatarEmoji || card.icon || '🐱');
  const avSrc = card.avatarUrl || fallbackPixelUrl;
  const simPct = typeof card.similarityPct === 'number' ? card.similarityPct : 60;
  const roman = ['I', 'II', 'III'][idx] || 'I';
  const emblemUrl = createPixelIconDataUrl('🐱');
  const topChips = (card.chipList || []).slice(0, 2).join(' · ');

  return `
    <div class="trio-card-slot pre-deal" data-idx="${idx}">
      <div class="trio-flip-inner">
        <!-- FACE-DOWN MYSTERY TAROT BACK -->
        <button type="button" class="trio-face trio-face-back" data-pick-idx="${idx}" aria-label="选择第 ${idx + 1} 张盲盒卡">
          <div class="trio-back-frame">
            <span class="trio-back-num">NO.${roman}</span>
            <div class="trio-back-crest">
              <img src="${emblemUrl}" alt="" />
            </div>
            <span class="trio-back-title">星海盲盒</span>
            <span class="trio-back-cta">点击选这张 ▸</span>
          </div>
        </button>

        <!-- REVEALED FELLOW FAN FRONT -->
        <div class="trio-face trio-face-front rarity-${card.rarity}" style="--tr-col:${r.color}">
          <div class="trio-role-tag hidden"></div>
          <div class="trio-front-top">
            <span class="trio-tier-pill" style="background:${r.color}">${r.key}</span>
            <span class="trio-tier-name" style="color:${r.color}">${r.label}</span>
          </div>
          <div class="trio-av-box" style="border-color:${r.color}">
            <img class="trio-av-img${card.avatarUrl ? ' is-photo' : ''}" src="${avSrc}" data-fallback="${fallbackPixelUrl}" alt="" />
          </div>
          <div class="trio-nick">${card.nickname || card.title}</div>
          <div class="trio-sim-pill">🎯 相似度 <b>${simPct}%</b></div>
          <div class="trio-mini-tags">${topChips || card.region || '星海同好'}</div>
          <div class="trio-honor-line">${card.honorSummary || card.fanBadge || '猫巫同好'}</div>
        </div>
      </div>
    </div>
  `;
}

function exitRevealToMaowu(likeTargetCard = null, gainedRarity = null) {
  dismissSwipeGuide();
  if (likeTargetCard?.id) {
    store.likeFanCard(likeTargetCard.id);
    sfx.playChargeStep(4);
    showEvolutionBanner(`💖 有缘贴贴！已为「${likeTargetCard.nickname || '同好'}」点亮 +1 星海共鸣`);
  } else {
    sfx.playTap();
  }
  trioDrawStageEl?.classList.add('hidden');
  rarityGuessDockEl?.classList.add('hidden');
  revealGuessPending = false;
  galleryOverlayEl.classList.add('hidden');
  galleryMode = null;
  orbCanvas.setWorldLevel(store.getWorldStatus().level);
  orbCanvas.setOrbVisible(true);
  renderExpCardBar();
  if (gainedRarity) pulseMiniExpCard(gainedRarity);
  updateTopAndBag();
}

function renderTrioPrePickDock() {
  if (!rarityGuessDockEl) return;
  const streak = store.state.judgeStreak || 0;
  const best = store.state.bestJudgeStreak || 0;
  rarityGuessDockEl.innerHTML = `
    <div class="rg-head-row">
      <span class="rg-prompt">🃏 三选一翻牌：选中<b>全场最高等级</b>（含并列）才能收服！</span>
      <span class="rg-streak-pill">🔥 连中 ${streak}${best > 0 ? ` · 最高 ${best}` : ''}</span>
    </div>
    <div class="rg-clue-box" style="text-align:center">✨ 请从上方 3 张盲盒卡中钦点 1 张，3 张将同时翻开揭晓等级！</div>
  `;
  rarityGuessDockEl.classList.remove('hidden');
}

function handleTrioPick(pickedIdx) {
  if (!revealGuessPending) return;
  revealGuessPending = false;

  const verdict = store.pickTrioCard(pickedIdx);
  if (!verdict) return;
  lastGuessVerdict = verdict;

  const slotEls = Array.from(trioDrawStageEl.querySelectorAll('.trio-card-slot'));
  const pickedSlotEl = slotEls[pickedIdx];

  // 1. Flip player's chosen card IMMEDIATELY!
  sfx.playCardDeal(0);
  if (pickedSlotEl) {
    pickedSlotEl.classList.add('is-picked', 'is-flipped');
  }

  // 2. Flip the other 2 unchosen cards right after (170ms) for dramatic comparison!
  setTimeout(() => {
    sfx.playCardDeal(1);
    slotEls.forEach((el, idx) => {
      const c = verdict.trio[idx];
      const rank = Math.max(0, RARITY_ORDER.indexOf(c.rarity));
      const isMax = rank === verdict.maxRank;
      el.classList.add('is-flipped');
      if (idx !== pickedIdx) el.classList.add('is-unpicked');
      if (isMax) el.classList.add('is-max-tier');
      if (idx === pickedIdx) {
        el.classList.add(verdict.won ? 'is-picked-win' : 'is-picked-lose');
      }

      const roleTag = el.querySelector('.trio-role-tag');
      if (roleTag) {
        if (idx === pickedIdx && verdict.won) {
          roleTag.textContent = '👑 选中最高·已收服';
          roleTag.className = 'trio-role-tag is-win-tag';
        } else if (idx === pickedIdx && !verdict.won) {
          roleTag.textContent = '★ 你的选择';
          roleTag.className = 'trio-role-tag is-pick-tag';
        } else if (isMax) {
          roleTag.textContent = '👑 本轮最高阶';
          roleTag.className = 'trio-role-tag is-max-tag';
        }
      }

      // Allow tapping any revealed card to inspect full luxury card zoom!
      el.addEventListener('click', () => {
        openAlbumCardZoom(c);
      });
    });

    const pickedR = RARITIES[verdict.pickedCard.rarity] || RARITIES.R;
    const maxR = RARITIES[verdict.maxRarity] || RARITIES.SR;

    if (verdict.won) {
      sfx.playOrbBurst(verdict.pickedCard.rarity, 3);
      orbCanvas.triggerBurst(verdict.pickedCard.rarity, 3);

      const bonusParts = [];
      if (verdict.expCardsGranted > 1) bonusParts.push(`魔力卡 ×${verdict.expCardsGranted}`);
      if (verdict.streakBonusDraws > 0) bonusParts.push(`🎁 ${verdict.streak}连中奖 +${verdict.streakBonusDraws}次`);
      const bonusTxt = bonusParts.length > 0 ? `（${bonusParts.join(' · ')}）` : '';

      rarityGuessDockEl.innerHTML = `
        <div class="rg-verdict-box is-win">
          <div class="rg-verdict-title">🎉 手气绝佳！抽中本轮最高阶【${pickedR.key} · ${pickedR.label}】${bonusTxt}</div>
          <div class="rg-verdict-sub">已将「${verdict.pickedCard.nickname}」收入名册 · 点上方卡片可看大图 · 🔥 ${verdict.streak} 连中</div>
          <div class="rg-action-row">
            <button type="button" class="rg-act-btn is-like" id="btn-rg-like-next">💖 贴贴TA并收下</button>
            <button type="button" class="rg-act-btn is-next" id="btn-rg-just-next">收入名册 · 再抽 ▸</button>
          </div>
        </div>
      `;
      rarityGuessDockEl.querySelector('#btn-rg-like-next')?.addEventListener('click', () => {
        exitRevealToMaowu(verdict.pickedCard, verdict.pickedCard.rarity);
      });
      rarityGuessDockEl.querySelector('#btn-rg-just-next')?.addEventListener('click', () => {
        exitRevealToMaowu(null, verdict.pickedCard.rarity);
      });

      if (tutorialStep === 'tap_orb_1' || tutorialStep === 'swipe_1') {
        setTutorialStep('feed_card');
      }
    } else {
      sfx.playTap();
      const breakTxt = verdict.prevStreak >= 2 ? `（${verdict.prevStreak} 连中中断）` : '';
      rarityGuessDockEl.innerHTML = `
        <div class="rg-verdict-box is-miss">
          <div class="rg-verdict-title">💦 惜败！你选了 ${pickedR.key}，旁边藏着 <b style="color:${maxR.color}">${maxR.key} · ${maxR.label}</b> ${breakTxt}</div>
          <div class="rg-verdict-sub">须选中本轮最高等级（含并列第一）才能收服卡片 · 点上方卡片可看详情</div>
          <div class="rg-action-row">
            <button type="button" class="rg-act-btn is-miss-next" id="btn-rg-miss-next">😣 差一点点 · 再点猫巫抽一轮 ▸</button>
          </div>
        </div>
      `;
      rarityGuessDockEl.querySelector('#btn-rg-miss-next')?.addEventListener('click', () => {
        exitRevealToMaowu(null, null);
      });
    }
    updateTopAndBag();
  }, 170);
}

// ================= 3-CARD PICK-ONE REVEAL FLOW =================
function openRevealFlow(items) {
  galleryMode = 'reveal';
  galleryItems = items;
  revealedCount = items.length;
  galleryIndex = 0;
  lastRevealAdvanceAt = performance.now();
  revealGuessPending = true;
  lastGuessVerdict = null;

  stopHoldFeed();
  dismissSwipeGuide();
  galleryOverlayEl.classList.remove('album-mode');
  galleryTopBarEl.classList.add('hidden');
  backpackGridWrapEl.classList.add('hidden');
  galleryEmptyEl.classList.add('hidden');
  galleryActionsEl.classList.add('hidden');
  backOrbBtnEl.classList.add('hidden');
  carouselStageEl.classList.add('hidden');
  carouselStageEl.innerHTML = '';

  const trioCards = items.map((it) => it.card);
  if (trioDrawStageEl) {
    trioDrawStageEl.innerHTML = `<div class="trio-grid">${trioCards
      .map((c, idx) => buildTrioCardSlotHtml(c, idx))
      .join('')}</div>`;
    trioDrawStageEl.classList.remove('hidden');

    trioDrawStageEl.querySelectorAll('.trio-av-img').forEach((img) => {
      img.addEventListener('error', () => {
        img.classList.remove('is-photo');
        if (img.dataset.fallback) img.src = img.dataset.fallback;
      });
    });

    trioDrawStageEl.querySelectorAll('.trio-card-slot').forEach((slotEl, i) => {
      setTimeout(() => {
        slotEl.classList.remove('pre-deal');
        sfx.playCardDeal(i);
      }, i * 70);
    });

    trioDrawStageEl.querySelectorAll('.trio-face-back').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const idx = Number(btn.dataset.pickIdx || 0);
        handleTrioPick(idx);
      });
    });
  }

  galleryOverlayEl.classList.remove('hidden');
  renderTrioPrePickDock();
  dismissOrbGuide();
}

function advanceRevealOrCollect() {
  if (galleryMode !== 'reveal' || isAnimating) return;
  const now = performance.now();
  if (now - lastRevealAdvanceAt < 120) return;
  lastRevealAdvanceAt = now;
  closeGalleryWithAnimation();
}

function getCircularDelta(idx, center, total) {
  let d = idx - center;
  if (total > 2) {
    if (d > total / 2) d -= total;
    if (d < -total / 2) d += total;
  }
  return d;
}

function getFilteredBackpackItems() {
  const list = Object.entries(store.state.collection)
    .map(([id, info]) => ({ card: store.getCard(id), info }))
    .filter((x) => x.card);

  if (store.state.myCard && !store.state.collection[store.state.myCard.id]) {
    list.unshift({
      card: store.getCard(store.state.myCard.id) || store.state.myCard,
      info: { count: 1, firstObtainedAt: Date.now() + 1000, favorite: true },
    });
  }

  return list
    .filter(({ card, info }) => {
      if (backpackFilter === 'FAV') return info.favorite;
      if (backpackFilter !== 'ALL') return card.rarity === backpackFilter;
      return true;
    })
    .sort((a, b) => {
      if (a.card.isMine !== b.card.isMine) return a.card.isMine ? -1 : 1;
      const rDiff = RARITY_ORDER.indexOf(b.card.rarity) - RARITY_ORDER.indexOf(a.card.rarity);
      return rDiff !== 0 ? rDiff : b.info.firstObtainedAt - a.info.firstObtainedAt;
    })
    .map(({ card, info }) => ({ card, info, isNew: false }));
}

function openBackpackGallery() {
  if (isAnimating) return;
  sfx.playTap();
  stopHoldFeed();
  revealGuessPending = false;
  trioDrawStageEl?.classList.add('hidden');
  rarityGuessDockEl?.classList.add('hidden');
  expCardBarWrapEl.classList.add('hidden');
  orbCanvas.setOrbVisible(false);

  galleryMode = 'backpack';
  galleryItems = getFilteredBackpackItems();
  galleryIndex = 0;

  galleryOverlayEl.classList.add('album-mode');
  galleryTopBarEl.classList.remove('hidden');
  galleryActionsEl.classList.remove('hidden');
  backOrbBtnEl.classList.remove('hidden');
  galleryOverlayEl.classList.remove('hidden');

  renderBackpackView();
}

function renderBackpackView() {
  if (galleryItems.length === 0) {
    carouselStageEl.classList.add('hidden');
    backpackGridWrapEl.classList.add('hidden');
    galleryEmptyEl.classList.remove('hidden');
    return;
  }
  galleryEmptyEl.classList.add('hidden');
  carouselStageEl.classList.remove('hidden');
  backpackGridWrapEl.classList.remove('hidden');

  renderBackpack3DCarousel();
  renderAlbumActiveCardDetail();
}

function renderAlbumActiveCardDetail() {
  const activeItem = galleryItems[galleryIndex];
  if (!activeItem?.card) {
    backpackGridEl.innerHTML = '';
    return;
  }
  const { card } = activeItem;
  const r = RARITIES[card.rarity] || RARITIES.R;
  const avUrl = card.avatarUrl || createPixelIconDataUrl(card.avatarEmoji || '🐱');
  const shareCode = formatFanShareCode(card);

  const albumSim =
    !card.isMine && store.state.myCard ? computeTagResonance(store.state.myCard, card).similarityPct : null;
  backpackGridEl.innerHTML = `
    <div class="album-detail-panel">
      <div class="album-detail-top">
        <div class="album-detail-icon-box" style="border-color:${r.color}">
          <img class="album-detail-sprite" src="${avUrl}" alt="" style="border-radius:8px;${card.avatarUrl ? 'image-rendering:auto' : ''}" />
        </div>
        <div class="album-detail-meta">
          <div class="album-detail-badges">
            <span class="album-detail-rarity" style="color:${r.color};border-color:${r.color}55;background:${r.color}14">${r.key} · ${r.label}</span>
            ${albumSim !== null ? `<span class="album-detail-pill" style="color:#be185d;font-weight:800">🎯 相似度 ${albumSim}%</span>` : ''}
            <span class="album-detail-pill">♥ 共鸣 ${card.likes || 1}</span>
            <button type="button" class="detail-copy-code-btn" id="btn-album-copy-code">#${shareCode} · 复制</button>
          </div>
          <div class="album-detail-index">第 ${galleryIndex + 1} / ${galleryItems.length} 位同好 · ${card.honorSummary || card.fanBadge} · ${card.synergyTitle}</div>
        </div>
      </div>
      <h3 class="album-detail-title">${card.nickname}</h3>
      <div class="album-detail-fact-box">
        <div class="album-detail-label">同好个人标签</div>
        <p class="album-detail-fact">${(card.chipList || []).join(' · ')}</p>
      </div>
      <div class="album-detail-punchline">
        <span class="album-detail-punchline-tag">交友宣言</span>
        <span>${card.mindBlown}</span>
      </div>
    </div>
  `;
  const albumCopyBtn = backpackGridEl.querySelector('#btn-album-copy-code');
  albumCopyBtn?.addEventListener('click', () => copyCardCodeToClipboard(card, albumCopyBtn));
}

function openAlbumCardZoom(card) {
  sfx.playTap();
  cardZoomSlotEl.innerHTML = '';
  cardZoomSlotEl.appendChild(buildArtCard(card, { isNew: false }));
  const myActionsEl = document.getElementById('my-card-zoom-actions');
  myActionsEl?.classList.toggle('hidden', !card?.isMine);
  cardZoomOverlayEl.classList.remove('hidden');
}

function closeAlbumCardZoom() {
  if (cardZoomOverlayEl.classList.contains('hidden')) return;
  sfx.playTap();
  cardZoomOverlayEl.classList.add('hidden');
  document.getElementById('my-card-zoom-actions')?.classList.add('hidden');
  cardZoomSlotEl.innerHTML = '';
}

const triviaDetailModalEl = document.getElementById('trivia-detail-modal');
const triviaDetailBodyEl = document.getElementById('trivia-detail-body');
const btnCloseTriviaDetailEl = document.getElementById('btn-close-trivia-detail');

function openTriviaDetail(card) {
  if (!triviaDetailModalEl || !triviaDetailBodyEl) return;
  const r = RARITIES[card.rarity] || RARITIES.R;
  const avUrl = card.avatarUrl || createPixelIconDataUrl(card.avatarEmoji || '🐱');
  const shareCode = formatFanShareCode(card);

  const detailSim =
    !card.isMine && store.state.myCard ? computeTagResonance(store.state.myCard, card) : null;
  sfx.playTap();
  triviaDetailBodyEl.innerHTML = `
    <div class="trivia-detail-hero">
      <div class="trivia-detail-icon-wrap" style="border-color:${r.color}55;background:${r.color}14">
        <img class="trivia-detail-sprite" src="${avUrl}" alt="" style="border-radius:10px;${card.avatarUrl ? 'image-rendering:auto' : ''}" />
      </div>
      <div class="trivia-detail-badges">
        <span class="trivia-detail-rarity" style="color:${r.color};border-color:${r.color}44;background:${r.color}14">
          ${r.key} · ${r.label}
        </span>
        ${detailSim ? `<span class="trivia-detail-meta-pill" style="background:#fdf2f8;color:#be185d;border-color:#fbcfe8;font-weight:800">🎯 与你相似度 ${detailSim.similarityPct}%</span>` : ''}
        <span class="trivia-detail-meta-pill">${card.fanBadge}</span>
        <span class="trivia-detail-meta-pill">♥ 共鸣 ${card.likes || 1}</span>
        <button type="button" class="detail-copy-code-btn" id="btn-modal-copy-code">#${shareCode} · 复制</button>
      </div>
    </div>
    <h3 class="trivia-detail-title">${card.nickname} · <small style="color:#7c3aed">${card.synergyTitle}</small></h3>
    ${
      card.honorSummary
        ? `<div class="trivia-detail-section" style="margin-bottom:8px">
             <div class="trivia-detail-label">猫巫粉丝羁绊认证</div>
             <p class="trivia-detail-fact" style="color:#be185d;font-weight:800">${card.honorSummary}</p>
           </div>`
        : ''
    }
    <div class="trivia-detail-section">
      <div class="trivia-detail-label">全部属性与兴趣标签</div>
      <p class="trivia-detail-fact">${(card.chipList || []).join('  ·  ')}</p>
    </div>
    <div class="trivia-detail-punchline">
      <span class="trivia-detail-punchline-tag">交友宣言</span>
      <span>${card.mindBlown}</span>
    </div>
  `;
  triviaDetailModalEl.classList.remove('hidden');
  const modalCopyBtn = triviaDetailBodyEl.querySelector('#btn-modal-copy-code');
  modalCopyBtn?.addEventListener('click', () => copyCardCodeToClipboard(card, modalCopyBtn));
}

function closeTriviaDetail() {
  if (!triviaDetailModalEl || triviaDetailModalEl.classList.contains('hidden')) return;
  sfx.playTap();
  triviaDetailModalEl.classList.add('hidden');
}

btnCloseTriviaDetailEl?.addEventListener('click', closeTriviaDetail);
triviaDetailModalEl?.addEventListener('click', (e) => {
  if (e.target === triviaDetailModalEl) closeTriviaDetail();
});

const onboardingModalEl = document.getElementById('onboarding-modal');
function openOnboardingModal() {
  sfx.playTap();
  onboardingModalEl?.classList.remove('hidden');
}
function closeOnboardingModal() {
  sfx.playTap();
  onboardingModalEl?.classList.add('hidden');
}
document.getElementById('btn-close-onboarding')?.addEventListener('click', closeOnboardingModal);
document.getElementById('btn-start-onboarding')?.addEventListener('click', closeOnboardingModal);
onboardingModalEl?.addEventListener('click', (e) => {
  if (e.target === onboardingModalEl) closeOnboardingModal();
});

function buildPlaceholderCard() {
  const wrapper = document.createElement('div');
  wrapper.className = 'art-card placeholder-card';
  wrapper.innerHTML = `
    <div class="art-card-surface placeholder-surface">
      <div class="placeholder-frame">
        <span class="placeholder-crest">${PIXEL_ICONS.crestN}</span>
        <span class="placeholder-label">待偶遇</span>
      </div>
    </div>
  `;
  return wrapper;
}

function renderBackpack3DCarousel() {
  carouselStageEl.innerHTML = '';
  galleryItems.forEach((item, idx) => {
    const slot = document.createElement('div');
    slot.className = 'carousel-slot real-slot';
    slot.dataset.index = String(idx);
    slot.appendChild(buildArtCard(item.card, { isNew: false }));

    slot.addEventListener('click', (e) => {
      e.stopPropagation();
      if (isAnimating) return;
      if (idx === galleryIndex) {
        openAlbumCardZoom(item.card);
        return;
      }
      sfx.playTap();
      galleryIndex = idx;
      updateBackpack3DClasses();
      renderAlbumActiveCardDetail();
    });

    carouselStageEl.appendChild(slot);
  });

  const missingCount = Math.max(0, 5 - galleryItems.length);
  for (let p = 0; p < missingCount; p++) {
    const ph = document.createElement('div');
    ph.className = 'carousel-slot placeholder-slot';
    ph.appendChild(buildPlaceholderCard());
    carouselStageEl.appendChild(ph);
  }
  updateBackpack3DClasses();
}

function updateBackpack3DClasses() {
  const realSlots = Array.from(carouselStageEl.querySelectorAll('.carousel-slot.real-slot'));
  const phSlots = Array.from(carouselStageEl.querySelectorAll('.carousel-slot.placeholder-slot'));
  const total = realSlots.length;
  if (total === 0) return;

  const posClasses = ['active', 'prev-1', 'next-1', 'prev-2', 'next-2', 'prev-3', 'next-3', 'far-prev', 'far-next'];
  const occupied = new Set();

  realSlots.forEach((slot, idx) => {
    slot.classList.remove(...posClasses);
    const d = getCircularDelta(idx, galleryIndex, total);
    let cls = d < 0 ? 'far-prev' : 'far-next';
    if (d === 0) cls = 'active';
    else if (d === -1) cls = 'prev-1';
    else if (d === 1) cls = 'next-1';
    else if (d === -2) cls = 'prev-2';
    else if (d === 2) cls = 'next-2';
    slot.classList.add(cls);
    occupied.add(cls);
  });

  const desiredFlanks = ['prev-1', 'next-1', 'prev-2', 'next-2'].filter((c) => !occupied.has(c));
  phSlots.forEach((slot, i) => {
    slot.classList.remove(...posClasses);
    slot.classList.add(desiredFlanks[i] || 'far-next');
  });
}

function nextCard() {
  if (galleryMode !== 'backpack' || galleryItems.length <= 1) return;
  sfx.playTap();
  galleryIndex = (galleryIndex + 1) % galleryItems.length;
  updateBackpack3DClasses();
  renderAlbumActiveCardDetail();
}

function prevCard() {
  if (galleryMode !== 'backpack' || galleryItems.length <= 1) return;
  sfx.playTap();
  galleryIndex = (galleryIndex - 1 + galleryItems.length) % galleryItems.length;
  updateBackpack3DClasses();
  renderAlbumActiveCardDetail();
}

function closeGalleryWithAnimation() {
  if (!galleryMode || isAnimating || revealGuessPending) return;
  trioDrawStageEl?.classList.add('hidden');
  rarityGuessDockEl?.classList.add('hidden');
  dismissSwipeGuide();
  if (galleryMode === 'reveal' && pendingStepAfterReveal) {
    const nextStep = pendingStepAfterReveal;
    pendingStepAfterReveal = null;
    setTutorialStep(nextStep);
    setTimeout(() => {
      if (nextStep === 'tap_orb_2') showOrbGuide('再轻点一次猫巫，偶遇下一位猫巫同好');
      else if (nextStep === 'feed_card') showFeedGuide();
    }, 440);
  }
  isAnimating = true;

  if (galleryMode !== 'reveal') {
    sfx.playTap();
    galleryOverlayEl.classList.add('hidden');
    galleryOverlayEl.classList.remove('album-mode');
    galleryMode = null;
    isAnimating = false;
    orbCanvas.setOrbVisible(true);
    renderExpCardBar();
    return;
  }

  const slot = carouselStageEl.querySelector('.carousel-slot.active');
  if (slot) {
    slot.style.setProperty('--fly-rot', '-8deg');
    slot.classList.add('flying-to-bag');
    sfx.playCollectSwoosh();
  }

  setTimeout(() => {
    galleryOverlayEl.classList.add('hidden');
    galleryMode = null;
    isAnimating = false;
    orbCanvas.setWorldLevel(store.getWorldStatus().level);
    orbCanvas.setOrbVisible(true);
    renderExpCardBar();
    if (galleryItems[0]?.card?.rarity) {
      pulseMiniExpCard(galleryItems[0].card.rarity);
    }
  }, 310);
}

// ================= WORLD MODAL, POPULARITY LEADERBOARD & ACHIEVEMENTS =================
function renderWorldModal() {
  const status = store.getWorldStatus();
  const listEl = document.getElementById('world-stage-list');
  listEl.innerHTML = '';
  WORLD_STAGES.forEach((st) => {
    const unlocked = status.level >= st.level;
    const isCurrent = status.level === st.level;
    const row = document.createElement('div');
    row.className = `rank-row${isCurrent ? ' is-me' : ''}${unlocked ? '' : ' stage-row-locked'}`;
    const gIdx = st.stageGroup || Math.min(6, Math.floor(st.level / 2) + 1);
    const spriteUrl = `./src/assets/maowu/stage${gIdx}.png?v=4`;
    row.innerHTML = `
      <div class="rank-row-left">
        <div class="rank-medal" style="color:${st.accent}">Lv.${st.level}</div>
        <img src="${spriteUrl}" alt="" style="width:34px;height:34px;object-fit:contain;image-rendering:pixelated;flex-shrink:0" />
        <div>
          <div class="rank-name">${st.name}</div>
          <div class="rank-meta">${st.subtitle}</div>
        </div>
      </div>
      <button type="button" class="stage-preview-btn">预览</button>
    `;
    row.querySelector('button').addEventListener('click', () => {
      sfx.playTap();
      orbCanvas.setWorldLevel(st.level);
      worldModalEl.classList.add('hidden');
      showEvolutionBanner(`🔭 预览形态：Lv.${st.level} · ${st.name}`);
    });
    listEl.appendChild(row);
  });
}

function renderPopularityLeaderboard() {
  const board = store.getPopularityLeaderboard();
  const me = board.find((c) => c.isMine);
  const bannerEl = document.getElementById('rank-my-banner');
  if (bannerEl) {
    if (me) {
      const r = RARITIES[me.rarity] || RARITIES.R;
      bannerEl.innerHTML = `
        <div class="rank-me-left">
          <div class="rank-me-name">
            <span>${me.nickname}</span>
            <span style="font-size:11px;color:${r.color};font-weight:800">${r.key} · #${formatFanShareCode(me)}</span>
          </div>
          <div class="rank-me-sub">${me.fanBadge} · ${me.synergyTitle} · 星海共鸣 ♥ ${me.likes}</div>
        </div>
        <div class="rank-me-pos">#${me.rank}</div>
      `;
    } else {
      bannerEl.innerHTML = `
        <div class="rank-me-left">
          <div class="rank-me-name"><span>你还未投递粉丝卡</span></div>
          <div class="rank-me-sub">返回主页点击「生成我的卡」即可入驻星海榜！</div>
        </div>
        <div class="rank-me-pos">--</div>
      `;
    }
  }

  const listEl = document.getElementById('rank-list');
  if (!listEl) return;
  listEl.innerHTML = '';
  board.slice(0, 30).forEach((card) => {
    const r = RARITIES[card.rarity] || RARITIES.R;
    const avSrc = card.avatarUrl || createPixelIconDataUrl(card.avatarEmoji || '🐱');
    const el = document.createElement('div');
    el.className = `rank-row${card.isMine ? ' is-me' : ''}`;
    el.style.cursor = 'pointer';
    const medalHtml =
      card.rank === 1
        ? PIXEL_ICONS.crown
        : card.rank === 2
        ? PIXEL_ICONS.silver
        : card.rank === 3
        ? PIXEL_ICONS.bronze
        : `#${card.rank}`;

    el.innerHTML = `
      <div class="rank-row-left">
        <div class="rank-medal">${medalHtml}</div>
        <img src="${avSrc}" alt="" style="width:30px;height:30px;border-radius:8px;flex-shrink:0;${card.avatarUrl ? '' : 'image-rendering:pixelated'}" />
        <div style="min-width:0">
          <div class="rank-name">${card.nickname} <span style="font-size:10.5px;color:${r.color}">${r.key}</span></div>
          <div class="rank-meta">${card.region} · ${card.tags?.zodiac || ''} · ${card.synergyTitle}</div>
        </div>
      </div>
      <div class="rank-val" style="color:#db2777">♥ ${card.likes}</div>
    `;
    el.addEventListener('click', () => {
      rankModalEl.classList.add('hidden');
      openAlbumCardZoom(card);
    });
    listEl.appendChild(el);
  });
}

function renderAchievementsModal() {
  const list = store.getAchievementsList();
  const completedCount = list.filter((a) => a.completed).length;
  const claimableList = list.filter((a) => a.claimable);
  const claimableDraws = claimableList.reduce((sum, a) => sum + a.rewardDraws, 0);

  const summaryEl = document.getElementById('ach-summary-bar');
  summaryEl.innerHTML = `
    <div class="ach-sum-left">
      <div class="ach-sum-title">已达成 ${completedCount} / ${list.length} 项星海成就</div>
      <div class="ach-sum-sub">完成成就可领取额外同好偶遇次数</div>
    </div>
    <button type="button" class="ach-claim-all-btn" id="btn-ach-claim-all" ${claimableList.length === 0 ? 'disabled' : ''}>
      ${claimableList.length > 0 ? `一键领 +${claimableDraws} 次` : '暂无可领'}
    </button>
  `;

  summaryEl.querySelector('#btn-ach-claim-all')?.addEventListener('click', () => {
    const res = store.claimAllAchievements();
    if (res.count > 0) {
      sfx.playOrbBurst('SSR', 3);
      showEvolutionBanner(`🏅 已领取 ${res.count} 项成就奖励 +${res.totalDraws} 次偶遇机会！`);
      renderAchievementsModal();
      updateTopAndBag();
    }
  });

  const listEl = document.getElementById('ach-list');
  listEl.innerHTML = '';
  list.forEach((ach) => {
    const row = document.createElement('div');
    row.className = `rank-row ach-row${ach.claimable ? ' is-claimable' : ''}${ach.claimed ? ' is-claimed' : ''}`;
    const btnText = ach.claimed ? '已领取' : ach.claimable ? `领 +${ach.rewardDraws}次` : `+${ach.rewardDraws}次`;
    row.innerHTML = `
      <div class="rank-row-left">
        <div class="rank-medal"><img class="px-list-sprite" src="${createPixelIconDataUrl(ach.icon)}" alt="" /></div>
        <div style="flex:1;min-width:0">
          <div class="rank-name">${ach.title}</div>
          <div class="rank-meta">${ach.desc}</div>
          <div class="ach-prog-wrap">
            <div class="ach-prog-bar"><i style="width:${Math.round(ach.ratio * 100)}%"></i></div>
            <span class="ach-prog-txt">${ach.current}/${ach.target}</span>
          </div>
        </div>
      </div>
      <button type="button" class="social-claim-btn ach-btn${ach.claimed ? ' claimed' : ''}" ${!ach.claimable ? 'disabled' : ''}>
        ${btnText}
      </button>
    `;
    if (ach.claimable) {
      row.querySelector('button').addEventListener('click', () => {
        const ok = store.claimAchievement(ach.id);
        if (ok) {
          sfx.playOrbBurst('SR', 2);
          showEvolutionBanner(`🏅 达成「${ok.title}」· 获赠 +${ok.rewardDraws} 次偶遇！`);
          renderAchievementsModal();
          updateTopAndBag();
        }
      });
    }
    listEl.appendChild(row);
  });
}

function renderResourceModal() {
  const remaining = store.getRemainingDraws();
  const passiveEl = document.getElementById('res-passive-card');
  passiveEl.innerHTML = `
    <div class="follow-maowu-card">
      <div class="follow-maowu-count">当前剩余偶遇 <b>${remaining}</b> 次</div>
      <div class="follow-maowu-title">猫巫星海能量补给站</div>
      <div class="follow-maowu-desc">长按下方收集到的经验卡喂养猫巫进化，<b>猫巫每升 1 级送 +20 次偶遇</b>（还能一步步进化成二次元美少女猫娘！）；也可领取今日补给：</div>
      <button type="button" class="follow-maowu-btn" id="btn-free-refill">✨ 领取星海能量补给（+15 次）</button>
    </div>
  `;
  passiveEl.querySelector('#btn-free-refill')?.addEventListener('click', () => {
    store.addBonusDraws(15);
    sfx.playOrbBurst('SR', 2);
    showEvolutionBanner('✨ 已补充 +15 次同好偶遇机会！');
    resourceModalEl.classList.add('hidden');
    updateTopAndBag();
  });
}

function openResourceModal() {
  renderResourceModal();
  resourceModalEl.classList.remove('hidden');
}

// ================= BOTTOM 5-RARITY EXP CARD BAR =================
function consumeOneExpCard(rarityKey) {
  const res = store.feedExpCards(rarityKey, 1);
  if (!res) {
    stopHoldFeed();
    return false;
  }
  const slotIdx = Math.max(0, RARITY_ORDER.indexOf(rarityKey));
  if (res.leveledUp) {
    displayedWorldLevel = res.newLevel;
    orbCanvas.setWorldLevel(res.newLevel);
    sfx.playOrbBurst(res.newLevel >= 10 ? 'UR' : res.newLevel >= 6 ? 'SSR' : 'SR', 3);
    orbCanvas.triggerBurst(res.newLevel >= 10 ? 'UR' : res.newLevel >= 6 ? 'SSR' : 'SR', 2);
    showEvolutionBanner(`✨ 猫巫进化：Lv.${res.newLevel} · ${res.newStage.name} · 奖励 +${res.levelUpDraws} 次偶遇！`);
  } else {
    sfx.playFeedRarity?.(rarityKey);
  }
  orbCanvas.triggerFeedRarity?.(rarityKey, slotIdx, res.expGained);

  const remaining = store.state.expCards[rarityKey] || 0;
  const activeBtn = expCardBarEl.querySelector(`.exp-pack-card[data-rarity="${rarityKey}"]`);
  if (remaining <= 0) {
    stopHoldFeed();
    renderExpCardBar();
  } else if (activeBtn) {
    const cntEl = activeBtn.querySelector('.exp-pack-count');
    if (cntEl) cntEl.textContent = `×${remaining}`;
  }
  return true;
}

function stopHoldFeed() {
  if (holdFeedTimeout) clearTimeout(holdFeedTimeout);
  if (holdFeedInterval) clearInterval(holdFeedInterval);
  holdFeedTimeout = null;
  holdFeedInterval = null;
  if (holdingRarity) {
    expCardBarEl.querySelectorAll('.exp-pack-card.holding').forEach((b) => b.classList.remove('holding'));
    holdingRarity = null;
    renderExpCardBar();
  }
}

function startHoldFeed(rarityKey, btnEl) {
  stopHoldFeed();
  holdingRarity = rarityKey;
  btnEl.classList.add('holding');
  if (!consumeOneExpCard(rarityKey)) return;
  holdFeedTimeout = setTimeout(() => {
    holdFeedInterval = setInterval(() => {
      if (!holdingRarity) {
        stopHoldFeed();
        return;
      }
      consumeOneExpCard(holdingRarity);
    }, 85);
  }, 260);
}

let lastExpBarSig = '';
function renderExpCardBar() {
  if (galleryMode === 'backpack') {
    expCardBarWrapEl.classList.add('hidden');
    lastExpBarSig = 'hidden';
    return;
  }
  const summary = store.getExpCardsSummary();
  const nextSig = RARITY_ORDER.map((rKey) => `${rKey}:${summary.byRarity[rKey] || 0}`).join('|');
  expCardBarWrapEl.classList.remove('hidden');
  if (nextSig === lastExpBarSig && expCardBarEl.children.length === RARITY_ORDER.length) return;
  lastExpBarSig = nextSig;
  expCardBarEl.innerHTML = '';

  RARITY_ORDER.forEach((rKey) => {
    const cnt = summary.byRarity[rKey] || 0;
    const r = RARITIES[rKey];
    const crest = RARITY_CRESTS[rKey] || '✦';
    const isEmpty = cnt <= 0;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `exp-pack-card rarity-${rKey}${isEmpty ? ' is-empty' : ''}`;
    btn.dataset.rarity = rKey;
    btn.disabled = isEmpty;
    btn.innerHTML = `
      <span class="exp-pack-inner">
        <span class="exp-pack-tier" style="color:${r.color}">${rKey}</span>
        <span class="exp-pack-crest" style="color:${r.color}">${crest}</span>
        <span class="exp-pack-count">${isEmpty ? '0' : `×${cnt}`}</span>
      </span>
    `;
    if (!isEmpty) {
      btn.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        e.preventDefault();
        startHoldFeed(rKey, btn);
      });
      btn.addEventListener('pointerup', (e) => {
        e.stopPropagation();
        stopHoldFeed();
      });
      btn.addEventListener('pointercancel', () => stopHoldFeed());
      btn.addEventListener('pointerleave', () => {
        if (holdingRarity === rKey) stopHoldFeed();
      });
    }
    expCardBarEl.appendChild(btn);
  });
}

function updateTopAndBag() {
  const remaining = store.getRemainingDraws();
  const coinsCountEl = document.getElementById('coins-count');
  if (coinsCountEl) coinsCountEl.textContent = `剩余 ${remaining} 次`;
  document.getElementById('resources-dot')?.classList.toggle('hidden', remaining > 0);

  const achClaimable = store.getClaimableAchievementsCount();
  document.getElementById('ach-dot')?.classList.toggle('hidden', achClaimable <= 0);

  const ws = store.getWorldStatus();
  document.getElementById('ws-lv').textContent = `LV.${ws.level}`;
  document.getElementById('ws-name').textContent = ws.stage.name;
  document.getElementById('ws-bar-fill').style.width = `${Math.round(ws.progress * 100)}%`;

  const mc = store.state.myCard;
  const topMyAvatarEl = document.getElementById('top-my-avatar');
  const topMyLabelEl = document.getElementById('top-my-label');
  if (topMyAvatarEl) {
    topMyAvatarEl.src =
      mc?.avatarUrl ||
      store.state.biliAuth.avatarUrl ||
      createPixelIconDataUrl(mc?.avatarEmoji || store.state.biliAuth.avatarEmoji || '🐱');
    topMyAvatarEl.style.imageRendering = mc?.avatarUrl || store.state.biliAuth.avatarUrl ? 'auto' : 'pixelated';
  }
  if (topMyLabelEl) {
    topMyLabelEl.textContent = mc ? `我的卡 · ${mc.rarity}` : '我的卡';
  }

  if (!holdingRarity) renderExpCardBar();
}

// ================= EVENTS & DIRECT-TO-GACHA LIFECYCLE WIRING =================
function bindEvents() {
  const appShellEl = document.getElementById('app-shell');

  const openRegistrationScreen = () => {
    stopHoldFeed();
    dismissOrbGuide(true);
    dismissFeedGuide(true);
    appShellEl?.classList.add('is-tf');
    orbCanvas.setOrbVisible(false, true);
    creatorOverlayRef?.open();
  };

  const enterPlanetStage = () => {
    appShellEl?.classList.remove('is-home', 'is-tf');
    creatorOverlayRef?.close();
    orbCanvas.setWorldLevel(store.getWorldStatus().level);
    orbCanvas.setLayoutMode?.('planet');
    orbCanvas.setOrbVisible(true);
    updateTopAndBag();
    if (tutorialStep === 'tap_orb_1') {
      showOrbGuide('轻点中间的猫巫，偶遇第一位百万同好！');
    } else if (tutorialStep === 'tap_orb_2') {
      showOrbGuide('再轻点一次猫巫，偶遇下一位猫巫同好');
    } else if (tutorialStep === 'feed_card') {
      showFeedGuide();
    }
  };

  creatorOverlayRef = createFanCreatorOverlay({
    store,
    sfx,
    buildCardEl: buildArtCard,
    onToast: showEvolutionBanner,
    onEnterPlanet: enterPlanetStage,
  });

  // Core Lifecycle Routing:
  // 1st time opening (!hasSubmittedCard) -> Registration Home
  // Repeat visits (hasSubmittedCard)      -> Directly into Planet Gacha!
  if (store.hasSubmittedCard()) {
    enterPlanetStage();
  } else {
    openRegistrationScreen();
  }

  document.getElementById('btn-my-card-top')?.addEventListener('click', () => {
    sfx.playTap();
    if (store.state.myCard) {
      openAlbumCardZoom(store.getCard(store.state.myCard.id) || store.state.myCard);
    } else {
      openRegistrationScreen();
    }
  });

  document.getElementById('btn-zoom-edit-mine')?.addEventListener('click', (e) => {
    e.stopPropagation();
    closeAlbumCardZoom();
    openRegistrationScreen();
  });

  document.getElementById('btn-zoom-share-mine')?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (store.state.myCard) {
      sfx.playTap();
      shareTriviaCard(store.getCard(store.state.myCard.id) || store.state.myCard, showEvolutionBanner);
    }
  });

  document.getElementById('btn-top-rank')?.addEventListener('click', async () => {
    sfx.playTap();
    renderPopularityLeaderboard();
    rankModalEl?.classList.remove('hidden');
    await store.refreshCloudLeaderboard();
    if (!rankModalEl?.classList.contains('hidden')) {
      renderPopularityLeaderboard();
    }
  });
  document.getElementById('btn-close-rank')?.addEventListener('click', () => {
    sfx.playTap();
    rankModalEl?.classList.add('hidden');
  });
  rankModalEl?.addEventListener('click', (e) => {
    if (e.target === rankModalEl) rankModalEl.classList.add('hidden');
  });

  albumBtnEl?.addEventListener('click', () => {
    if (galleryMode) closeGalleryWithAnimation();
    else openBackpackGallery();
  });
  backOrbBtnEl?.addEventListener('click', () => closeGalleryWithAnimation());

  galleryOverlayEl?.addEventListener('click', (e) => {
    if (galleryMode === 'reveal') {
      if (e.target.closest('.art-card') || e.target.closest('button')) return;
      advanceRevealOrCollect();
    } else if (galleryMode === 'backpack' && e.target === galleryOverlayEl) {
      closeGalleryWithAnimation();
    }
  });

  window.addEventListener('pointerup', () => stopHoldFeed());
  window.addEventListener('blur', () => stopHoldFeed());

  document.getElementById('btn-resources')?.addEventListener('click', () => {
    sfx.playTap();
    openResourceModal();
  });
  document.getElementById('btn-close-resource')?.addEventListener('click', () => {
    sfx.playTap();
    resourceModalEl.classList.add('hidden');
  });
  resourceModalEl?.addEventListener('click', (e) => {
    if (e.target === resourceModalEl) resourceModalEl.classList.add('hidden');
  });

  document.getElementById('btn-world-stage')?.addEventListener('click', () => {
    sfx.playTap();
    renderWorldModal();
    worldModalEl.classList.remove('hidden');
  });
  document.getElementById('btn-close-world')?.addEventListener('click', () => {
    sfx.playTap();
    worldModalEl.classList.add('hidden');
    orbCanvas.setWorldLevel(store.getWorldStatus().level);
  });
  worldModalEl?.addEventListener('click', (e) => {
    if (e.target === worldModalEl) {
      worldModalEl.classList.add('hidden');
      orbCanvas.setWorldLevel(store.getWorldStatus().level);
    }
  });

  // Swipe Left ("擦肩路过") / Swipe Right ("有缘贴贴" -> Resonance +1!)
  let swipeStartX = 0;
  let swipeStartY = 0;
  let swipeStartTime = 0;
  let swiping = false;
  let draggedSlot = null;

  carouselStageEl?.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button') || isAnimating || revealGuessPending) return;
    swipeStartX = e.clientX;
    swipeStartY = e.clientY;
    swipeStartTime = performance.now();
    swiping = true;
    draggedSlot = carouselStageEl.querySelector('.carousel-slot.active');
  });

  window.addEventListener('pointermove', (e) => {
    if (!swiping || !draggedSlot || isAnimating) return;
    const dx = e.clientX - swipeStartX;
    const dy = e.clientY - swipeStartY;
    if (Math.hypot(dx, dy) < 6) return;

    draggedSlot.classList.add('is-dragging');
    const offsetX = dx * 0.52;
    const offsetY = dy > 0 ? dy * 0.72 : dy * 0.24;
    const rotZ = Math.max(-15, Math.min(15, dx * 0.06));
    const rotY = Math.max(-16, Math.min(16, dx * 0.08));
    const scale = dy > 0 ? Math.max(0.78, 1 - dy * 0.0012) : 1;
    draggedSlot.style.transform = `translate3d(${offsetX.toFixed(1)}px, ${offsetY.toFixed(1)}px, 0) rotateZ(${rotZ.toFixed(1)}deg) rotateY(${rotY.toFixed(1)}deg) scale(${scale.toFixed(3)})`;

    if (galleryMode === 'reveal') {
      const stampLeft = draggedSlot.querySelector('.swipe-stamp-left');
      const stampRight = draggedSlot.querySelector('.swipe-stamp-right');
      if (stampLeft && stampRight) {
        const isHoriz = Math.abs(dx) > Math.abs(dy) * 0.7;
        stampLeft.style.opacity = isHoriz && dx < -14 ? String(Math.min(1, (-dx - 14) / 56)) : '0';
        stampRight.style.opacity = isHoriz && dx > 14 ? String(Math.min(1, (dx - 14) / 56)) : '0';
      }
    }
  });

  const finishCardSwipe = (e) => {
    if (!swiping) return;
    swiping = false;
    const slot = draggedSlot;
    draggedSlot = null;

    const dx = (e?.clientX ?? swipeStartX) - swipeStartX;
    const dy = (e?.clientY ?? swipeStartY) - swipeStartY;
    const elapsed = Math.max(1, performance.now() - swipeStartTime);
    const vx = dx / elapsed;
    const vy = dy / elapsed;

    const resetStamps = (target) => {
      const sl = target?.querySelector('.swipe-stamp-left');
      const sr = target?.querySelector('.swipe-stamp-right');
      if (sl) sl.style.opacity = '0';
      if (sr) sr.style.opacity = '0';
    };

    if (slot) {
      slot.classList.remove('is-dragging');
      slot.style.transform = '';
    }

    if ((dy > 76 || (dy > 40 && vy > 0.45)) && dy > Math.abs(dx) * 0.9) {
      resetStamps(slot);
      if (galleryMode === 'reveal' || galleryMode === 'backpack') {
        lastRevealAdvanceAt = performance.now();
        closeGalleryWithAnimation();
      }
      return;
    }

    const swipedLeft = (dx < -58 || (dx < -34 && vx < -0.4)) && Math.abs(dx) > Math.abs(dy) * 0.85;
    const swipedRight = (dx > 58 || (dx > 34 && vx > 0.4)) && Math.abs(dx) > Math.abs(dy) * 0.85;

    if (galleryMode === 'reveal' && (swipedLeft || swipedRight)) {
      dismissSwipeGuide();
      if (tutorialStep === 'swipe_1') pendingStepAfterReveal = 'tap_orb_2';
      else if (tutorialStep === 'swipe_2') pendingStepAfterReveal = 'feed_card';

      const activeCard = galleryItems[galleryIndex]?.card;
      const wonCard = !galleryMode || galleryMode !== 'reveal' || lastGuessVerdict?.correct;
      if (swipedLeft) {
        const sl = slot?.querySelector('.swipe-stamp-left');
        if (sl) sl.style.opacity = '1';
        slot?.classList.add('flying-left');
        sfx.playTap();
        showEvolutionBanner(wonCard ? '👋 已收入同好名册，继续挑战下一位！' : '👋 继续找猫巫挑战下一位同好！');
      } else {
        const sr = slot?.querySelector('.swipe-stamp-right');
        if (sr) sr.style.opacity = '1';
        slot?.classList.add('flying-right');
        if (activeCard?.id) store.likeFanCard(activeCard.id);
        sfx.playChargeStep(4);
        showEvolutionBanner(`💖 有缘贴贴！已为「${activeCard?.nickname || '同好'}」点亮 +1 星海共鸣`);
      }

      rarityGuessDockEl?.classList.add('hidden');

      isAnimating = true;
      setTimeout(() => {
        isAnimating = false;
        galleryOverlayEl.classList.add('hidden');
        galleryMode = null;
        orbCanvas.setWorldLevel(store.getWorldStatus().level);
        orbCanvas.setOrbVisible(true);
        renderExpCardBar();
        if (galleryItems[0]?.card?.rarity) pulseMiniExpCard(galleryItems[0].card.rarity);
        if (pendingStepAfterReveal) {
          const nextStep = pendingStepAfterReveal;
          pendingStepAfterReveal = null;
          setTutorialStep(nextStep);
          setTimeout(() => {
            if (nextStep === 'tap_orb_2') showOrbGuide('再轻点一次猫巫，偶遇下一位猫巫同好');
            else if (nextStep === 'feed_card') showFeedGuide();
          }, 300);
        }
      }, 240);
      return;
    }

    resetStamps(slot);
    if (galleryMode === 'backpack' && (swipedLeft || swipedRight)) {
      if (swipedLeft) nextCard();
      else prevCard();
    }
  };

  window.addEventListener('pointerup', finishCardSwipe);
  window.addEventListener('pointercancel', finishCardSwipe);

  galleryFiltersEl?.addEventListener('click', (e) => {
    const btn = e.target.closest('.f-pill[data-filter]');
    if (!btn) return;
    e.stopPropagation();
    sfx.playTap();
    backpackFilter = btn.dataset.filter;
    galleryFiltersEl.querySelectorAll('.f-pill[data-filter]').forEach((p) => p.classList.toggle('active', p === btn));
    galleryItems = getFilteredBackpackItems();
    galleryIndex = 0;
    renderBackpackView();
  });

  cardZoomOverlayEl?.addEventListener('click', (e) => {
    if (e.target === cardZoomOverlayEl) closeAlbumCardZoom();
  });

  document.getElementById('btn-ach')?.addEventListener('click', () => {
    sfx.playTap();
    renderAchievementsModal();
    achModalEl.classList.remove('hidden');
  });
  document.getElementById('btn-close-ach')?.addEventListener('click', () => {
    sfx.playTap();
    achModalEl.classList.add('hidden');
  });
  achModalEl?.addEventListener('click', (e) => {
    if (e.target === achModalEl) achModalEl.classList.add('hidden');
  });

  // Fan Code Lookup Modal
  const lookupModalEl = document.getElementById('code-lookup-modal');
  const lookupInputEl = document.getElementById('lookup-code-input');
  const lookupErrorEl = document.getElementById('lookup-error');
  const btnLookupSubmitEl = document.getElementById('btn-lookup-submit');

  const openCodeLookupModal = (e) => {
    e?.stopPropagation?.();
    sfx.playTap();
    lookupErrorEl?.classList.add('hidden');
    lookupModalEl?.classList.remove('hidden');
    setTimeout(() => lookupInputEl?.focus(), 60);
  };

  const closeCodeLookupModal = () => {
    sfx.playTap();
    lookupModalEl?.classList.add('hidden');
  };

  const submitCodeLookup = async () => {
    const val = lookupInputEl?.value || '';
    if (!val.trim()) {
      lookupErrorEl?.classList.remove('hidden');
      if (lookupErrorEl) lookupErrorEl.textContent = '请先输入粉丝编号（如 MW00001）或粘贴通行码';
      return;
    }
    const found = await store.resolveCardByCode(val);
    if (!found) {
      sfx.playTap();
      lookupErrorEl?.classList.remove('hidden');
      if (lookupErrorEl) lookupErrorEl.textContent = '未找到该编号对应的同好卡，请核对编号';
      return;
    }
    lookupErrorEl?.classList.add('hidden');
    lookupModalEl?.classList.add('hidden');
    sfx.playOrbBurst(found.rarity === 'UR' || found.rarity === 'SSR' ? found.rarity : 'SR', 2);
    openAlbumCardZoom(found);
  };

  document.getElementById('btn-home-lookup')?.addEventListener('click', openCodeLookupModal);
  document.getElementById('btn-top-lookup')?.addEventListener('click', openCodeLookupModal);
  document.getElementById('btn-album-lookup')?.addEventListener('click', openCodeLookupModal);
  document.getElementById('btn-close-lookup')?.addEventListener('click', closeCodeLookupModal);
  lookupModalEl?.addEventListener('click', (e) => {
    if (e.target === lookupModalEl) closeCodeLookupModal();
  });
  btnLookupSubmitEl?.addEventListener('click', submitCodeLookup);
  lookupInputEl?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') submitCodeLookup();
  });
  document.getElementById('btn-lookup-paste')?.addEventListener('click', async () => {
    sfx.playTap();
    try {
      const clip = await navigator.clipboard?.readText?.();
      if (clip && lookupInputEl) {
        lookupInputEl.value = clip.trim();
        lookupErrorEl?.classList.add('hidden');
      }
    } catch {
      lookupInputEl?.focus();
    }
  });
  lookupModalEl?.querySelectorAll('.lookup-sample-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      sfx.playTap();
      if (lookupInputEl) {
        lookupInputEl.value = chip.dataset.sample || 'MW00001';
        lookupErrorEl?.classList.add('hidden');
        submitCodeLookup();
      }
    });
  });

  // Audio unlock & BGM Jukebox
  const unlockAndStartBgm = () => {
    if (sfx.getBgmTrackId() !== 'off') sfx.unlockAudio();
  };
  ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'click', 'keydown'].forEach((evt) => {
    window.addEventListener(evt, unlockAndStartBgm, { capture: true, passive: true });
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) sfx.stopBgm();
    else if (sfx.getBgmTrackId() !== 'off') sfx.startBgm();
  });

  const bgmModalEl = document.getElementById('bgm-modal');
  const bgmTrackListEl = document.getElementById('bgm-track-list');
  const btnBgmLoopModeEl = document.getElementById('btn-bgm-loop-mode');
  const btnModalSfxEl = document.getElementById('btn-modal-sfx-toggle');
  const syncMusicUi = () => {
    const curId = sfx.getBgmTrackId();
    const loopMode = sfx.getBgmLoopMode();
    if (btnModalSfxEl) {
      btnModalSfxEl.textContent = store.state.soundEnabled ? '🔊 点击音效：开启' : '🔇 点击音效：关闭';
    }
    if (btnBgmLoopModeEl) {
      btnBgmLoopModeEl.textContent = loopMode === 'playlist' ? '🔄 五首顺序循环' : '🔂 单曲循环';
    }
    if (!bgmTrackListEl || bgmModalEl?.classList.contains('hidden')) return;
    const rowsHtml = BGM_TRACKS.map((tr, i) => {
      const active = curId === tr.id;
      return `
        <button type="button" class="bgm-track-row${active ? ' is-active' : ''}" data-track-id="${tr.id}">
          <span class="bgm-track-idx">0${i + 1}</span>
          <span class="bgm-track-icon"><img src="${createPixelIconDataUrl(tr.icon)}" alt="" /></span>
          <span class="bgm-track-info">
            <span class="bgm-track-name">${tr.name}</span>
            <span class="bgm-track-tag">${tr.tag}</span>
          </span>
          <span class="bgm-track-status">${active ? '<span class="bgm-eq"><i></i><i></i><i></i></span><span>播放中</span>' : '<span>播放</span>'}</span>
        </button>
      `;
    }).join('');
    const offActive = curId === 'off';
    const offHtml = `
      <button type="button" class="bgm-track-row is-off-row${offActive ? ' is-active' : ''}" data-track-id="off">
        <span class="bgm-track-idx">--</span>
        <span class="bgm-track-icon is-mute-icon">✕</span>
        <span class="bgm-track-info">
          <span class="bgm-track-name">关闭背景音乐</span>
          <span class="bgm-track-tag">静音背景音乐（保留音效）</span>
        </span>
        <span class="bgm-track-status">${offActive ? '已关闭' : '关闭'}</span>
      </button>
    `;
    bgmTrackListEl.innerHTML = rowsHtml + offHtml;
    bgmTrackListEl.querySelectorAll('.bgm-track-row').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tid = btn.dataset.trackId || 'off';
        if (tid !== 'off') sfx.playTap();
        sfx.setBgmTrack(tid);
        syncMusicUi();
      });
    });
  };

  const openBgmSettings = () => {
    sfx.playTap();
    bgmModalEl?.classList.remove('hidden');
    syncMusicUi();
  };

  document.getElementById('btn-reg-music')?.addEventListener('click', openBgmSettings);
  document.getElementById('btn-top-music')?.addEventListener('click', openBgmSettings);
  document.getElementById('btn-close-bgm')?.addEventListener('click', () => {
    sfx.playTap();
    bgmModalEl?.classList.add('hidden');
  });
  bgmModalEl?.addEventListener('click', (e) => {
    if (e.target === bgmModalEl) bgmModalEl.classList.add('hidden');
  });
  btnModalSfxEl?.addEventListener('click', () => {
    const on = store.toggleSound();
    sfx.setEnabled(on);
    if (on) sfx.playTap();
    syncMusicUi();
  });
  btnBgmLoopModeEl?.addEventListener('click', () => {
    sfx.playTap();
    sfx.setBgmLoopMode(sfx.getBgmLoopMode() === 'playlist' ? 'single' : 'playlist');
    syncMusicUi();
  });
  sfx.onBgmChange(() => syncMusicUi());
  syncMusicUi();

  document.getElementById('btn-reg-guide')?.addEventListener('click', openOnboardingModal);
  document.getElementById('btn-top-guide')?.addEventListener('click', openOnboardingModal);
}

function setupToySafeArea() {
  const root = document.documentElement;
  const style = root.style;
  let hasSdkSafeArea = false;

  const syncCanvasInsetsFromCss = () => {
    const cs = getComputedStyle(root);
    const topPx = parseFloat(cs.getPropertyValue('--safe-top')) || 0;
    const botPx = parseFloat(cs.getPropertyValue('--safe-bottom')) || 0;
    orbCanvas.setSafeInsets?.(topPx, botPx);
  };

  const applySafeArea = (containerState) => {
    const safe = containerState?.safeArea;
    if (!safe || typeof safe !== 'object') return;
    let top = Math.max(0, Math.round(Number(safe.top) || 0));
    let bottom = Math.max(0, Math.round(Number(safe.bottom) || 0));
    if (containerState.deviceType === 'desktop' && window.innerWidth > 600) {
      top = 0;
      bottom = 0;
    } else if (containerState.immersive === true) {
      if (top < 88) top = Math.max(92, top + 48);
      bottom = Math.max(24, bottom);
    }
    hasSdkSafeArea = true;
    style.setProperty('--toy-safe-top', `${top}px`);
    style.setProperty('--toy-safe-bottom', `${bottom}px`);
    requestAnimationFrame(syncCanvasInsetsFromCss);
  };

  if (window.toy) {
    try {
      window.toy.onContainerChange?.(applySafeArea);
      Promise.resolve(window.toy.getContainerState?.()).then(applySafeArea).catch(() => {});
      window.toy.onPageClose?.(() => sfx.stopBgm());
    } catch {}
  }

  window.addEventListener('resize', () => {
    if (!hasSdkSafeArea) requestAnimationFrame(syncCanvasInsetsFromCss);
  });
  window.addEventListener('pagehide', () => sfx.stopBgm());
  syncCanvasInsetsFromCss();
}

function boot() {
  setupToySafeArea();
  hydratePixelSlots();
  sfx.setEnabled(store.state.soundEnabled);
  if (sfx.getBgmTrackId() !== 'off') {
    sfx.startBgm();
  }
  orbCanvas.setWorldLevel(store.getWorldStatus().level);
  bindEvents();
  updateTopAndBag();
  store.subscribe(() => updateTopAndBag());

  let cardBgFrame = 0;
  setInterval(() => {
    if (document.hidden) return;
    const wizCanvas = document.getElementById('wiz-reveal-card-slot')?.querySelector('canvas.card-live-bg');
    const zoomCanvas = !cardZoomOverlayEl.classList.contains('hidden')
      ? cardZoomSlotEl.querySelector('canvas.card-live-bg')
      : null;
    const activeSlot = galleryMode ? carouselStageEl.querySelector('.carousel-slot.active') : null;
    if (activeSlot?.classList.contains('is-dragging')) return;
    const activeCanvas = activeSlot ? activeSlot.querySelector('canvas.card-live-bg') : null;
    const target = wizCanvas || zoomCanvas || activeCanvas;
    if (!target) return;
    cardBgFrame += 1;
    const card = store.getCard(target.dataset.cardId) || store.getDraftPreviewCard().card;
    if (!card) return;
    const ctx = target.getContext('2d');
    const isMys = target.dataset.mystery === '1';
    if (ctx) renderCardSceneFrame(ctx, isMys ? { ...card, rarity: 'SR' } : card, cardBgFrame);
  }, 220);
}

boot();
