/**
 * Digimon-Style Progressive Anthropomorphic Pixel Maowu Renderer (Lv.0 -> Lv.11)
 * Stage 1 (Lv.0-1): Sleeping tuxedo loaf cat (100% faithful to @猫巫's avatar)
 * Stage 2 (Lv.2-3): Wide-awake starry-eyed sitting cat
 * Stage 3 (Lv.4-5): Bipedal standing mascot witch cat with cape & star wand
 * Stage 4 (Lv.6-7): 2.5-head chibi humanoid catgirl apprentice
 * Stage 5 (Lv.8-9): 5-head anime catgirl mage with moon-star staff & floating grimoire
 * Stage 6 (Lv.10-11): Full-proportion Ultimate Anime Catgirl Witch over 6-card magic circle
 */

const STAGE_SPRITE_URLS = [
  './src/assets/maowu/stage1.png?v=4',
  './src/assets/maowu/stage2.png?v=4',
  './src/assets/maowu/stage3.png?v=4',
  './src/assets/maowu/stage4.png?v=4',
  './src/assets/maowu/stage5.png?v=4',
  './src/assets/maowu/stage6.png?v=4',
];

const STAGE_HEIGHT_MULTS = [0.82, 0.92, 1.08, 1.32, 1.46, 1.62];

export class PixelWorldRenderer {
  constructor() {
    this.sprites = STAGE_SPRITE_URLS.map((src) => {
      const img = new Image();
      img.decoding = 'async';
      img.src = src;
      return img;
    });
    this.silCanvas = document.createElement('canvas');
    this.silCtx = this.silCanvas.getContext('2d');
  }

  _drawPixelZ(ctx, x, y, s, color, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    const p = Math.max(2, Math.round(s));
    const pat = [
      [1, 1, 1, 1],
      [0, 0, 1, 0],
      [0, 1, 0, 0],
      [1, 1, 1, 1],
    ];
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        if (pat[r][c]) {
          ctx.fillRect(Math.round(x + (c - 2) * p), Math.round(y + (r - 2) * p), p, p);
        }
      }
    }
    ctx.restore();
  }

  _drawPixelHeart(ctx, x, y, s, color, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    const p = Math.max(2, Math.round(s));
    const pattern = [
      [0, 1, 0, 1, 0],
      [1, 1, 1, 1, 1],
      [1, 1, 1, 1, 1],
      [0, 1, 1, 1, 0],
      [0, 0, 1, 0, 0],
    ];
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        if (pattern[r][c]) {
          ctx.fillRect(Math.round(x + (c - 2) * p), Math.round(y + (r - 2) * p), p, p);
        }
      }
    }
    ctx.restore();
  }

  _drawPixelCrossStar(ctx, x, y, s, color, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    const p = Math.max(2, Math.round(s));
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x - p * 1.5), Math.round(y - p * 0.5), p * 3, p);
    ctx.fillRect(Math.round(x - p * 0.5), Math.round(y - p * 1.5), p, p * 3);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(Math.round(x - p * 0.5), Math.round(y - p * 0.5), p, p);
    ctx.restore();
  }

  _drawGroundMagicCircle(ctx, cx, footY, rx, ry, level, time) {
    ctx.save();
    ctx.translate(cx, footY);

    // Soft ground shadow cushion (always present on Stages 1..5)
    ctx.fillStyle = level >= 4 ? 'rgba(139, 92, 246, 0.14)' : 'rgba(100, 116, 139, 0.13)';
    ctx.beginPath();
    ctx.ellipse(0, 4, rx * 0.72, ry * 0.68, 0, 0, Math.PI * 2);
    ctx.fill();

    // Odd sub-stages & Lv.3+ unlock glowing perspective arcane rings under Maowu's paws/feet!
    if (level >= 3) {
      const colA = level >= 8 ? '#A855F7' : level >= 6 ? '#EC4899' : '#00AEEC';
      const colB = level >= 7 ? '#F59E0B' : '#FB7299';

      ctx.save();
      ctx.scale(1, ry / Math.max(1, rx));
      ctx.rotate(time * 0.55);
      ctx.strokeStyle = `${colA}88`;
      ctx.lineWidth = 2.4;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      if (level >= 5) {
        ctx.rotate(-time * 1.1);
        ctx.strokeStyle = `${colB}77`;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(0, 0, rx * 0.76, 0, Math.PI * 2);
        ctx.stroke();

        // 4 cardinal pixel diamond runes on the magic circle
        for (let i = 0; i < 4; i++) {
          const a = (i * Math.PI) / 2;
          const px = Math.cos(a) * rx;
          const py = Math.sin(a) * rx;
          ctx.fillStyle = i % 2 === 0 ? colB : colA;
          ctx.fillRect(px - 3.5, py - 3.5, 7, 7);
        }
      }
      ctx.restore();
    }

    ctx.restore();
  }

  _drawWhiteSilhouette(ctx, img, x, y, w, h, alpha, tint = '#FFFFFF') {
    if (alpha <= 0.01) return;
    const sw = Math.max(1, Math.round(w));
    const sh = Math.max(1, Math.round(h));
    if (this.silCanvas.width !== sw || this.silCanvas.height !== sh) {
      this.silCanvas.width = sw;
      this.silCanvas.height = sh;
    }
    const sctx = this.silCtx;
    sctx.clearRect(0, 0, sw, sh);
    sctx.imageSmoothingEnabled = false;
    sctx.globalCompositeOperation = 'source-over';
    sctx.drawImage(img, 0, 0, sw, sh);
    sctx.globalCompositeOperation = 'source-in';
    sctx.fillStyle = tint;
    sctx.fillRect(0, 0, sw, sh);

    ctx.save();
    ctx.globalAlpha = Math.min(1, alpha);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.silCanvas, x, y, sw, sh);
    ctx.restore();
  }

  draw(ctx, cx, cy, baseSize, level = 0, time = 0, evoFlash = 0) {
    const clampedLv = Math.max(0, Math.min(11, Math.floor(level)));
    const stageIdx = Math.min(5, Math.floor(clampedLv / 2));
    const isAwakenedSub = clampedLv % 2 === 1;
    const img = this.sprites[stageIdx];

    if (!img || !img.complete || img.naturalWidth === 0) {
      // Tiny fallback loading pulse while sprite decodes on frame 1
      ctx.save();
      ctx.fillStyle = 'rgba(251, 114, 153, 0.25)';
      ctx.beginPath();
      ctx.arc(cx, cy, baseSize * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    // Clamp max height cleanly so tall catgirl sprites never collide with top HUD or bottom card dock
    const viewH = ctx.canvas.clientHeight || window.innerHeight || 720;
    const maxSafeH = Math.max(180, viewH - 255);
    const desiredH = Math.min(maxSafeH, baseSize * STAGE_HEIGHT_MULTS[stageIdx]);
    const aspect = img.naturalWidth / Math.max(1, img.naturalHeight);
    const drawW = Math.round(desiredH * aspect);
    const drawH = Math.round(desiredH);

    // Gentle living pixel breathing & playful sway per stage!
    const breathSpeed = stageIdx === 0 ? 2.1 : 2.8;
    const breathAmt = stageIdx === 0 ? 0.026 : 0.016;
    const breathPhase = Math.sin(time * breathSpeed);
    const scaleX = 1 - breathPhase * breathAmt * 0.7;
    const scaleY = 1 + breathPhase * breathAmt;
    const floatBobY = stageIdx >= 4 ? Math.sin(time * 2.2) * 5 : Math.sin(time * 2.4) * 2.5;
    const gentleTilt = stageIdx >= 2 && stageIdx <= 4 ? Math.sin(time * 1.6) * 0.022 : 0;

    const footY = cy + drawH * 0.45;

    // 1. Back Halo / Radiant Crest for awakened stages (Lv.7..11)
    if (clampedLv >= 7) {
      ctx.save();
      ctx.translate(cx, cy - drawH * 0.06 + floatBobY * 0.5);
      ctx.rotate(time * 0.32);
      const haloR = Math.min(drawW, drawH) * (clampedLv === 11 ? 0.74 : 0.58);
      ctx.strokeStyle = clampedLv === 11 ? 'rgba(251, 114, 153, 0.42)' : 'rgba(168, 85, 247, 0.30)';
      ctx.lineWidth = clampedLv === 11 ? 2.6 : 1.8;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, haloR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // 2. Ground shadow / perspective magic circle across all stages!
    this._drawGroundMagicCircle(
      ctx,
      cx,
      stageIdx === 5 ? footY - drawH * 0.08 : footY,
      Math.max(48, drawW * (stageIdx === 5 ? 0.62 : 0.54)),
      Math.max(15, drawW * (stageIdx === 5 ? 0.21 : 0.17)),
      clampedLv,
      time
    );

    // 3. Draw Crisp Pixel-Art Maowu Sprite (anchored around center-bottom so feet stay grounded while breathing!)
    ctx.save();
    ctx.translate(cx, footY + floatBobY);
    if (gentleTilt) ctx.rotate(gentleTilt);
    ctx.scale(scaleX, scaleY);
    ctx.imageSmoothingEnabled = false;

    const sx = Math.round(-drawW / 2);
    const sy = Math.round(-drawH);
    ctx.drawImage(img, sx, sy, drawW, drawH);

    // Digimon-style luminous white-gold silhouette flash during level-up evolution!
    if (evoFlash > 0.01) {
      this._drawWhiteSilhouette(ctx, img, sx, sy, drawW, drawH, evoFlash, '#FFF7ED');
    }
    ctx.restore();

    // 4. Stage-Specific Living Ambient Details!
    if (stageIdx === 0) {
      // Lv.0-1 Sleeping Loaf Cat: Chunky pixel `z Z z` & dream hearts!
      for (let i = 0; i < 3; i++) {
        const p = (time * 0.55 + i * 0.33) % 1;
        const zx = cx + drawW * 0.36 + p * 22 + Math.sin(p * 6 + i) * 4;
        const zy = cy - drawH * 0.16 - p * 44;
        const za = Math.sin(p * Math.PI) * 0.85;
        if (isAwakenedSub && i === 1) {
          this._drawPixelHeart(ctx, zx, zy, 2.5, '#FB7299', za);
        } else {
          this._drawPixelZ(ctx, zx, zy, i === 2 ? 3.2 : 2.4, '#64748B', za);
        }
      }
    } else if (stageIdx >= 1) {
      // Twinkling companion starlets & hearts scaling with level!
      const sparkleCount = isAwakenedSub ? 5 : 3;
      const orbitRx = drawW * 0.62 + 18;
      const orbitRy = drawH * 0.36;
      for (let i = 0; i < sparkleCount; i++) {
        const ang = time * (0.85 + (i % 2) * 0.25) + (i * Math.PI * 2) / sparkleCount;
        const px = cx + Math.cos(ang) * orbitRx;
        const py = cy - drawH * 0.04 + Math.sin(ang * 1.3) * orbitRy + floatBobY;
        const tw = 0.45 + 0.55 * Math.abs(Math.sin(time * 3.2 + i * 1.7));
        if (isAwakenedSub && i === 0) {
          this._drawPixelHeart(ctx, px, py, 2.2, '#FB7299', tw * 0.9);
        } else {
          const cols = ['#FBBF24', '#FB7299', '#38BDF8', '#C084FC', '#34D399'];
          this._drawPixelCrossStar(ctx, px, py, 2.2, cols[i % cols.length], tw * 0.9);
        }
      }
    }

    // 5. Lv.11 Ultimate Crown Finale: Orbiting Mini Luminous Fan Cards!
    if (clampedLv === 11) {
      const cardColors = ['#FB7299', '#F59E0B', '#A855F7', '#00AEEC'];
      for (let c = 0; c < 4; c++) {
        const a = -time * 0.72 + (c * Math.PI) / 2;
        const ox = cx + Math.cos(a) * (drawW * 0.68 + 24);
        const oy = cy + Math.sin(a) * (drawH * 0.22) + floatBobY;
        ctx.save();
        ctx.translate(ox, oy);
        ctx.rotate(Math.sin(time * 2 + c) * 0.18);
        ctx.fillStyle = '#262B44';
        ctx.fillRect(-7, -10, 14, 20);
        ctx.fillStyle = cardColors[c];
        ctx.fillRect(-5, -8, 10, 16);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(-3, -5, 6, 10);
        ctx.restore();
      }
    }
  }
}
