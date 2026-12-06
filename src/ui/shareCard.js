import { RARITIES } from '../data/packs.js';
import { createPixelIconDataUrl, renderCardSceneFrame } from './cardArt.js';
import { encodeQrMatrix } from './qrEncoder.js';

export const TOY_SHARE_URL =
  typeof location !== 'undefined' && /bilibili\.com\/toy\//i.test(location.href)
    ? location.href.split('?')[0].split('#')[0]
    : 'https://www.bilibili.com';

function loadImage(src) {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

async function drawQrCode(ctx, url, x, y, size) {
  const mat = encodeQrMatrix(url);
  const n = mat.length;
  const quiet = 3;
  const totalMods = n + quiet * 2;

  ctx.save();
  drawRoundedRect(ctx, x, y, size, size, 12);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = '#dbe4f3';
  ctx.lineWidth = 2;
  ctx.stroke();

  const cell = Math.max(2, Math.floor(size / totalMods));
  const used = cell * totalMods;
  const ox = Math.round(x + (size - used) / 2 + quiet * cell);
  const oy = Math.round(y + (size - used) / 2 + quiet * cell);

  ctx.fillStyle = '#18191c';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (mat[r][c]) {
        ctx.fillRect(ox + c * cell, oy + r * cell, cell, cell);
      }
    }
  }
  ctx.restore();
}

function safeCanvasToBlob(canvas) {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), 'image/png');
    } catch {
      resolve(null);
    }
  });
}

function blobToDataUrl(blob) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(blob);
  });
}

function showPosterPreviewModal(dataUrl, downloadFilename, onToast) {
  const shell = document.getElementById('app-shell') || document.body;
  let modal = document.getElementById('poster-preview-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'poster-preview-modal';
    modal.className = 'rank-backdrop poster-preview-backdrop';
    modal.innerHTML = `
      <div class="poster-preview-box">
        <div class="poster-preview-tip">📱 手机端请<b>长按下方图片</b>保存或转发 · 电脑端可点击下载</div>
        <img class="poster-preview-img" id="poster-preview-img" alt="粉丝证海报" />
        <div class="poster-preview-actions">
          <a class="poster-save-btn" id="poster-download-link">💾 下载专属粉丝证</a>
          <button type="button" class="poster-close-btn" id="poster-close-btn">关闭</button>
        </div>
      </div>
    `;
    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.classList.add('hidden');
    });
    modal.querySelector('#poster-close-btn')?.addEventListener('click', () => {
      modal.classList.add('hidden');
    });
    shell.appendChild(modal);
  }
  const imgEl = modal.querySelector('#poster-preview-img');
  const dlLink = modal.querySelector('#poster-download-link');
  if (imgEl) imgEl.src = dataUrl;
  if (dlLink) {
    dlLink.href = dataUrl;
    dlLink.download = downloadFilename;
  }
  modal.classList.remove('hidden');
  onToast?.('📸 专属粉丝卡海报已生成！长按图片即可保存分享');
}

export async function generateFanCardPosterBlob(card, shareUrl = TOY_SHARE_URL) {
  const W = 720;
  const H = 1060;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, '#dce6f7');
  bgGrad.addColorStop(0.5, '#e5e3f4');
  bgGrad.addColorStop(1, '#ede4f1');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  const r = RARITIES[card.rarity] || RARITIES.R;
  const font = `'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif`;

  const cardX = 48;
  const cardY = 42;
  const cardW = W - 96;
  const cardH = 754;

  // Outer Rarity Frame
  ctx.save();
  ctx.shadowColor = 'rgba(24, 25, 28, 0.14)';
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 12;
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 34);
  const borderGrad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + cardH);
  if (card.rarity === 'UR') {
    borderGrad.addColorStop(0, '#38bdf8');
    borderGrad.addColorStop(0.5, '#c084fc');
    borderGrad.addColorStop(1, '#fb7299');
  } else if (card.rarity === 'SSR') {
    borderGrad.addColorStop(0, '#fde047');
    borderGrad.addColorStop(0.5, '#f59e0b');
    borderGrad.addColorStop(1, '#fb7299');
  } else if (card.rarity === 'SR') {
    borderGrad.addColorStop(0, '#a855f7');
    borderGrad.addColorStop(1, '#ec4899');
  } else {
    borderGrad.addColorStop(0, '#38bdf8');
    borderGrad.addColorStop(1, '#00aeec');
  }
  ctx.fillStyle = borderGrad;
  ctx.fill();
  ctx.restore();

  const inX = cardX + 7;
  const inY = cardY + 7;
  const inW = cardW - 14;
  const inH = cardH - 14;
  drawRoundedRect(ctx, inX, inY, inW, inH, 28);
  ctx.fillStyle = '#f6f8fc';
  ctx.fill();

  // Pixel sky banner
  const heroH = 230;
  const skyOff = document.createElement('canvas');
  skyOff.width = 96;
  skyOff.height = 72;
  renderCardSceneFrame(skyOff.getContext('2d'), { id: card.id, category: card.category || 'cosmos', rarity: card.rarity }, 1);

  ctx.save();
  drawRoundedRect(ctx, inX + 10, inY + 10, inW - 20, heroH, 22);
  ctx.clip();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(skyOff, inX + 10, inY + 10, inW - 20, heroH);
  ctx.restore();

  // Top Rarity + Number Badges
  drawRoundedRect(ctx, inX + 26, inY + 24, 168, 42, 21);
  ctx.fillStyle = 'rgba(255,255,255,0.94)';
  ctx.fill();
  ctx.fillStyle = r.color;
  ctx.font = `800 21px ${font}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${r.key} · ${r.label}`, inX + 110, inY + 45);

  drawRoundedRect(ctx, inX + inW - 196, inY + 24, 170, 42, 21);
  ctx.fillStyle = 'rgba(255,255,255,0.94)';
  ctx.fill();
  ctx.fillStyle = '#7c3aed';
  ctx.fillText(card.isMine ? '🪪 专属粉丝证' : '✦ 星海同好卡', inX + inW - 111, inY + 45);

  // Center Avatar Box (supports real Bilibili photo avatar or crisp pixel avatar!)
  const avSize = 124;
  const avX = W / 2 - avSize / 2;
  const avY = inY + 96;
  drawRoundedRect(ctx, avX - 5, avY - 5, avSize + 10, avSize + 10, 30);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = r.color;
  ctx.stroke();

  let avImg = card.avatarUrl ? await loadImage(card.avatarUrl) : null;
  const isPhoto = Boolean(avImg);
  if (!avImg) {
    avImg = await loadImage(createPixelIconDataUrl(card.avatarEmoji || '🐱'));
  }
  if (avImg) {
    ctx.save();
    drawRoundedRect(ctx, avX, avY, avSize, avSize, 25);
    ctx.clip();
    ctx.imageSmoothingEnabled = isPhoto;
    ctx.drawImage(avImg, avX, avY, avSize, avSize);
    ctx.restore();
  }

  // Nickname & Synergy Title
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#18191c';
  ctx.font = `800 34px ${font}`;
  ctx.fillText(card.nickname || '猫巫同好', W / 2, inY + heroH + 20);

  ctx.fillStyle = '#db2777';
  ctx.font = `700 20px ${font}`;
  const honorLine = card.honorSummary
    ? `${card.honorSummary}  ·  ${card.synergyTitle || '猫巫星海旅人'}`
    : `✦ ${card.fanBadge || '百万前见证者'}  ·  ${card.synergyTitle || '猫巫星海旅人'} ✦`;
  ctx.fillText(honorLine, W / 2, inY + heroH + 66);

  // Tag Pills Flow Layout
  const chips = card.chipList || [];
  ctx.font = `700 20px ${font}`;
  let rowX = inX + 34;
  let rowY = inY + heroH + 114;
  const maxRight = inX + inW - 34;

  for (const ch of chips.slice(0, 9)) {
    const w = Math.ceil(ctx.measureText(ch).width) + 30;
    if (rowX + w > maxRight) {
      rowX = inX + 34;
      rowY += 50;
      if (rowY > inY + heroH + 230) break;
    }
    drawRoundedRect(ctx, rowX, rowY, w, 40, 20);
    ctx.fillStyle = '#eef3fb';
    ctx.fill();
    ctx.strokeStyle = '#cbd5e8';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = '#334155';
    ctx.fillText(ch, rowX + 15, rowY + 9);
    rowX += w + 10;
  }

  // Motto Box
  const mottoY = cardY + cardH - 138;
  drawRoundedRect(ctx, inX + 28, mottoY, inW - 56, 62, 16);
  ctx.fillStyle = '#fdf2f8';
  ctx.fill();
  ctx.strokeStyle = '#fbcfe8';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#be185d';
  ctx.font = `700 21px ${font}`;
  const motto = String(card.mindBlown || '百万分之一的相遇，很高兴认识你！');
  ctx.fillText(`“${motto.length > 24 ? motto.slice(0, 23) + '…' : motto}”`, W / 2, mottoY + 31);

  // Card bottom meta
  ctx.font = `700 19px ${font}`;
  ctx.fillStyle = '#64748b';
  ctx.textAlign = 'left';
  ctx.fillText(`猫巫 · 百万粉之一专属档案`, inX + 32, cardY + cardH - 40);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#fb7299';
  ctx.fillText(`♥ 星海共鸣 ${card.likes || 1}`, inX + inW - 32, cardY + cardH - 40);

  // Bottom QR Footer
  const footY = cardY + cardH + 24;
  const footH = 194;
  drawRoundedRect(ctx, cardX, footY, cardW, footH, 26);
  ctx.fillStyle = '#f6f8fc';
  ctx.fill();
  ctx.strokeStyle = '#cfd9ec';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#fb7299';
  ctx.font = `700 23px ${font}`;
  ctx.fillText('扫码加入猫巫星海 · 互抽同好卡片', cardX + 30, footY + 38);

  ctx.fillStyle = '#18191c';
  ctx.font = `800 34px ${font}`;
  ctx.fillText('百万粉之一', cardX + 30, footY + 78);

  ctx.fillStyle = '#64748b';
  ctx.font = `600 19px ${font}`;
  ctx.fillText('B站搜索 @猫巫 即可打开互动小玩具互抽同好卡', cardX + 30, footY + 130);

  const qrSize = 144;
  const qrX = cardX + cardW - qrSize - 26;
  const qrY = footY + Math.floor((footH - qrSize) / 2);
  await drawQrCode(ctx, shareUrl, qrX, qrY, qrSize);

  const blob = await safeCanvasToBlob(canvas);
  if (!blob && card.avatarUrl) {
    return generateFanCardPosterBlob({ ...card, avatarUrl: null }, shareUrl);
  }
  return blob;
}

export async function shareTriviaCard(card, onToast) {
  onToast?.('🎨 正在生成专属粉丝卡海报…');
  const blob = await generateFanCardPosterBlob(card);
  if (!blob) {
    onToast?.('生成海报失败，请重试');
    return;
  }

  const r = RARITIES[card.rarity] || RARITIES.R;
  const safeName = String(card.nickname || '猫巫粉丝卡').replace(/[\\/:*?"<>|]/g, '_');
  const filename = `百万粉之一-${safeName}.png`;
  const file = new File([blob], filename, { type: 'image/png' });
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const isInAppWebView = /BiliApp|BiliHarmony|MicroMessenger|QQ\//i.test(ua);

  if (!isInAppWebView && navigator.share) {
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: '百万粉之一 · 猫巫粉丝卡',
          text: `我是猫巫百万粉之一（${r.key} · ${r.label}），快来星海偶遇同好！`,
        });
        onToast?.('✨ 分享成功！');
        return;
      }
    } catch (err) {
      if (err?.name === 'AbortError') return;
    }
  }

  const dataUrl = await blobToDataUrl(blob);
  if (dataUrl) {
    showPosterPreviewModal(dataUrl, filename, onToast);
  }

  const isTouchMobile = /Mobile|Android|iPhone|iPad|BiliApp|BiliHarmony/i.test(ua);
  if (!isTouchMobile) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
}
