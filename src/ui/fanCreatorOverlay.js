import { RARITIES } from '../data/packs.js';
import { TAG_DIMENSIONS, formatFanShareCode } from '../data/fanTagsAndPool.js';
import { createPixelIconDataUrl, renderCardSceneFrame } from './cardArt.js';
import { requestBiliProfileAuth, verifyAndFollowMaowu, encodePortableFanToken } from '../game/biliToyBridge.js';
import { shareTriviaCard } from './shareCard.js';

export function createFanCreatorOverlay({ store, sfx, onToast, onBackHome, onEnterPlanet, onPreviewCard }) {
  const overlayEl = document.getElementById('creator-overlay');
  const btnBackEl = document.getElementById('btn-creator-back');
  const previewWrapEl = document.getElementById('creator-live-preview');
  const authStepsEl = document.getElementById('creator-auth-steps');
  const tagsFormEl = document.getElementById('creator-tags-form');
  const btnSubmitEl = document.getElementById('btn-creator-submit');
  const btnShareMineEl = document.getElementById('btn-creator-share-mine');

  // Auto-attempt silent Bilibili Toy profile read if already inside Toy host
  (async () => {
    if (!store.state.biliAuth.authorized && typeof window !== 'undefined' && window.toy) {
      const prof = await requestBiliProfileAuth();
      if (prof?.isBiliReal) {
        store.setBiliAuth(prof);
        renderAll();
      }
    }
  })();

  function renderPreviewCard() {
    if (!previewWrapEl) return;
    const { card, evalRes } = store.getDraftPreviewCard();
    const auth = store.state.biliAuth;
    const r = RARITIES[card.rarity] || RARITIES.R;
    const avSrc = auth.avatarUrl || createPixelIconDataUrl(auth.avatarEmoji || '🐱');
    const code = formatFanShareCode(card);
    const rerolls = store.state.rerollsLeft ?? 0;

    previewWrapEl.innerHTML = `
      <div class="fc-preview-card rarity-${card.rarity}">
        <canvas class="fc-preview-sky" width="96" height="44"></canvas>
        <div class="fc-preview-inner">
          <div class="fc-prev-left">
            <button type="button" class="fc-avatar-btn" id="btn-fc-avatar" title="点击切换像素头像">
              <img class="fc-avatar-img${auth.avatarUrl ? ' is-photo' : ''}" src="${avSrc}" alt="" />
              ${!auth.isBiliReal ? '<i class="fc-av-badge">换</i>' : ''}
            </button>
            <div class="fc-prev-info">
              <div class="fc-prev-name-row">
                <span class="fc-prev-name">${auth.authorized ? card.nickname : '待读取B站昵称'}</span>
                ${
                  auth.authorized && !auth.isBiliReal
                    ? '<button type="button" class="fc-edit-nick-btn" id="btn-fc-edit-nick">改名</button>'
                    : ''
                }
              </div>
              <div class="fc-prev-synergy">✦ ${evalRes.synergyTitle} · 完整度 ${evalRes.completenessPct}%</div>
              <div class="fc-prev-mini-chips">
                ${card.chipList
                  .slice(0, 4)
                  .map((c) => `<span>${c}</span>`)
                  .join('')}
              </div>
            </div>
          </div>
          <div class="fc-prev-right">
            <span class="fc-rarity-pill" style="color:${r.color};border-color:${r.color}55;background:#ffffff">
              ${r.key} · ${r.label}
            </span>
            <span class="fc-code-txt">#${code}</span>
            <button type="button" class="fc-reroll-btn" id="btn-fc-reroll" ${rerolls <= 0 ? 'disabled' : ''}>
              🎲 重铸星运(${rerolls})
            </button>
          </div>
        </div>
      </div>
    `;

    const skyCvs = previewWrapEl.querySelector('canvas.fc-preview-sky');
    const skyCtx = skyCvs?.getContext('2d');
    if (skyCtx) {
      renderCardSceneFrame(skyCtx, { id: card.id, category: card.category, rarity: card.rarity }, 1);
    }

    previewWrapEl.querySelector('#btn-fc-avatar')?.addEventListener('click', () => {
      if (auth.isBiliReal) return;
      sfx.playTap();
      store.cycleAvatarEmoji();
      renderPreviewCard();
    });

    previewWrapEl.querySelector('#btn-fc-edit-nick')?.addEventListener('click', () => {
      sfx.playTap();
      let entered = null;
      try {
        entered = window.prompt('输入你的粉丝卡昵称（上线B站Toy后将自动读取B站昵称）：', auth.nickname);
      } catch {
        // ignore sandbox
      }
      if (entered && entered.trim()) {
        store.updateCustomNickname(entered.trim());
        renderPreviewCard();
      }
    });

    previewWrapEl.querySelector('#btn-fc-reroll')?.addEventListener('click', () => {
      const res = store.rerollDraftDestiny();
      if (!res) return;
      sfx.playOrbBurst(res.rarity === 'UR' || res.rarity === 'SSR' ? res.rarity : 'SR', 2);
      onToast?.(`🎲 星命重铸完成！当前评定为 ${res.rarity} · ${RARITIES[res.rarity]?.label}`);
      renderPreviewCard();
    });
  }

  function renderAuthSteps() {
    if (!authStepsEl) return;
    const auth = store.state.biliAuth;
    const followed = store.state.followedMaowu;

    authStepsEl.innerHTML = `
      <div class="fc-step-bar">
        <button type="button" class="fc-step-btn${auth.authorized ? ' is-done' : ' is-active'}" id="btn-step-auth">
          <span class="fc-step-num">${auth.authorized ? '✓' : '1'}</span>
          <span class="fc-step-txt">
            <b>${auth.authorized ? '已读取头像昵称' : '读取B站头像昵称'}</b>
            <i>${auth.authorized ? auth.nickname : '点击授权读取你的档案'}</i>
          </span>
        </button>
        <button type="button" class="fc-step-btn${followed ? ' is-done' : auth.authorized ? ' is-active' : ''}" id="btn-step-follow">
          <span class="fc-step-num">${followed ? '✓' : '2'}</span>
          <span class="fc-step-txt">
            <b>${followed ? '已验证关注猫巫' : '验证关注 @猫巫'}</b>
            <i>${followed ? '百万粉身份已认证' : '关注后解锁制卡与互抽'}</i>
          </span>
        </button>
      </div>
    `;

    authStepsEl.querySelector('#btn-step-auth')?.addEventListener('click', async () => {
      sfx.playTap();
      const prof = await requestBiliProfileAuth(auth.nickname);
      store.setBiliAuth(prof);
      sfx.playChargeStep(3);
      onToast?.(
        prof.isBiliReal
          ? `✨ 已读取B站档案：${prof.nickname}`
          : `✨ 已载入演示档案「${prof.nickname}」（可点击卡片头像/改名自定义）`
      );
      renderAll();
    });

    authStepsEl.querySelector('#btn-step-follow')?.addEventListener('click', async () => {
      if (!store.state.biliAuth.authorized) {
        const prof = await requestBiliProfileAuth(auth.nickname);
        store.setBiliAuth(prof);
      }
      sfx.playTap();
      await verifyAndFollowMaowu();
      store.setFollowedMaowu(true);
      sfx.playOrbBurst('SSR', 2);
      onToast?.('🎉 百万粉身份验证通过！选好下方标签即可投递入池');
      renderAll();
    });
  }

  function renderTagsForm() {
    if (!tagsFormEl) return;
    const dt = store.state.draftTags;

    tagsFormEl.innerHTML = TAG_DIMENSIONS.map((dim) => {
      const selectedVal = dt[dim.key];
      const optionsHtml = dim.options
        .map((opt) => {
          const isOn = dim.multi
            ? Array.isArray(selectedVal) && selectedVal.includes(opt)
            : selectedVal === opt;
          return `<button type="button" class="fc-tag-chip${isOn ? ' is-on' : ''}${
            dim.key === 'motto' ? ' is-motto' : ''
          }" data-dim="${dim.key}" data-val="${opt}">${opt}</button>`;
        })
        .join('');

      return `
        <div class="fc-dim-block">
          <div class="fc-dim-title">${dim.label}</div>
          <div class="fc-dim-chips${dim.key === 'motto' ? ' is-motto-list' : ''}">${optionsHtml}</div>
        </div>
      `;
    }).join('');

    tagsFormEl.querySelectorAll('.fc-tag-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        const dimKey = btn.dataset.dim;
        const val = btn.dataset.val;
        const dimSpec = TAG_DIMENSIONS.find((d) => d.key === dimKey);
        if (!dimSpec) return;
        sfx.playTap();
        store.toggleDraftTag(dimKey, val, dimSpec.multi, dimSpec.maxSelect);
        renderPreviewCard();
        renderTagsForm();
      });
    });
  }

  function syncBottomButtons() {
    const ready = store.state.biliAuth.authorized && store.state.followedMaowu;
    const hasCard = Boolean(store.state.myCard);
    if (btnSubmitEl) {
      if (!store.state.biliAuth.authorized) {
        btnSubmitEl.textContent = '请先完成上方 ① 读取B站头像昵称';
      } else if (!store.state.followedMaowu) {
        btnSubmitEl.textContent = '请先完成上方 ② 验证关注 @猫巫';
      } else if (hasCard) {
        btnSubmitEl.textContent = '✨ 更新我的卡片 · 前往星球抽同好 ▸';
      } else {
        btnSubmitEl.textContent = '✨ 投递进百万卡池 · 开启互抽 ▸';
      }
      btnSubmitEl.classList.toggle('is-ready', ready);
    }
    if (btnShareMineEl) {
      btnShareMineEl.classList.toggle('hidden', !hasCard);
    }
  }

  function renderAll() {
    renderPreviewCard();
    renderAuthSteps();
    renderTagsForm();
    syncBottomButtons();
  }

  btnSubmitEl?.addEventListener('click', async () => {
    if (!store.state.biliAuth.authorized) {
      sfx.playTap();
      const prof = await requestBiliProfileAuth();
      store.setBiliAuth(prof);
      onToast?.(`✨ 已读取档案：${prof.nickname}，请继续点击 ② 验证关注猫巫`);
      renderAll();
      return;
    }
    if (!store.state.followedMaowu) {
      sfx.playTap();
      await verifyAndFollowMaowu();
      store.setFollowedMaowu(true);
      onToast?.('🎉 已验证关注猫巫！再次点击即可投递卡片入池');
      renderAll();
      return;
    }

    const res = store.submitMyCardToPool();
    if (!res) return;
    const { card, isFirstSubmit } = res;
    sfx.playOrbBurst(card.rarity === 'UR' || card.rarity === 'SSR' ? card.rarity : 'SR', 3);
    const code = formatFanShareCode(card);
    onToast?.(
      isFirstSubmit
        ? `🎉 你的 ${card.rarity} 粉丝卡 #${code} 已入驻百万卡池！现在点击星球即可抽其他同好！`
        : `✨ 已更新你的专属粉丝卡 #${code}！`
    );
    overlayEl?.classList.add('hidden');
    onEnterPlanet?.();
  });

  btnShareMineEl?.addEventListener('click', () => {
    if (!store.state.myCard) return;
    sfx.playTap();
    onPreviewCard?.(store.state.myCard);
  });

  btnBackEl?.addEventListener('click', () => {
    sfx.playTap();
    overlayEl?.classList.add('hidden');
    onBackHome?.();
  });

  return {
    open() {
      renderAll();
      overlayEl?.classList.remove('hidden');
    },
    close() {
      overlayEl?.classList.add('hidden');
    },
    getShareTokenForCard(card) {
      return encodePortableFanToken(card);
    },
  };
}
