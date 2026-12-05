import { RARITIES } from '../data/packs.js';
import { TAG_DIMENSIONS, formatFanShareCode } from '../data/fanTagsAndPool.js';
import { createPixelIconDataUrl, renderCardSceneFrame } from './cardArt.js';
import { requestBiliProfileAuth, verifyAndFollowMaowu } from '../game/biliToyBridge.js';

const CREATOR_TABS = [
  { id: 'basic', label: '① 基础档案', dims: ['gender', 'age', 'region'] },
  { id: 'astro', label: '② 星座性格', dims: ['zodiac', 'mbti'] },
  { id: 'hobby', label: '③ 兴趣羁绊', dims: ['hobbies', 'fanBadge'] },
  { id: 'motto', label: '④ 交友宣言', dims: ['motto'] },
];

export function createFanCreatorOverlay({ store, sfx, onToast, onEnterPlanet }) {
  const overlayEl = document.getElementById('creator-overlay');
  const btnBackEl = document.getElementById('btn-creator-back');
  const brandBadgeEl = document.getElementById('reg-brand-badge');
  const heroTitlesEl = document.getElementById('reg-hero-titles');
  const previewWrapEl = document.getElementById('creator-live-preview');
  const authStepsEl = document.getElementById('creator-auth-steps');
  const tabsNavEl = document.getElementById('creator-tabs-nav');
  const tagsFormEl = document.getElementById('creator-tags-form');
  const btnSubmitEl = document.getElementById('btn-creator-submit');

  let activeTabId = 'basic';

  // Silent auto-read when inside Bilibili Toy host
  (async () => {
    if (!store.state.biliAuth.authorized && typeof window !== 'undefined' && window.toy) {
      const prof = await requestBiliProfileAuth();
      if (prof?.isBiliReal) {
        store.setBiliAuth(prof);
        if (overlayEl && !overlayEl.classList.contains('hidden')) {
          renderAll();
        }
      }
    }
  })();

  function renderHeaderMode() {
    const isEditMode = store.hasSubmittedCard();
    btnBackEl?.classList.toggle('hidden', !isEditMode);
    brandBadgeEl?.classList.toggle('hidden', isEditMode);
    heroTitlesEl?.classList.toggle('is-compact-edit', isEditMode);
    const h1 = heroTitlesEl?.querySelector('.reg-main-title');
    const sub = heroTitlesEl?.querySelector('.reg-sub-desc');
    if (h1 && sub) {
      if (isEditMode) {
        h1.textContent = '编辑我的粉丝卡';
        sub.textContent = '调整个人标签或重铸星运，保存后立即同步至百万星海卡池';
      } else {
        h1.textContent = '百万粉之一';
        sub.textContent = '首次打开录入你的专属名片，以后每次打开直达星海抽卡';
      }
    }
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
            <b>${followed ? '已验证关注猫巫' : '验证已关注 @猫巫'}</b>
            <i>${followed ? '百万粉身份已认证' : '关注后解锁入池与互抽'}</i>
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
          : `✨ 已载入档案「${prof.nickname}」（点击卡片头像或改名可自定义）`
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
      onToast?.('🎉 关注验证通过！选好下方标签即可生成卡片开启互抽');
      renderAll();
    });
  }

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
        <canvas class="fc-preview-sky" width="96" height="48"></canvas>
        <div class="fc-preview-inner">
          <div class="fc-prev-left">
            <button type="button" class="fc-avatar-btn" id="btn-fc-avatar" title="点击切换像素头像">
              <img class="fc-avatar-img${auth.avatarUrl ? ' is-photo' : ''}" src="${avSrc}" alt="" />
              ${!auth.isBiliReal ? '<i class="fc-av-badge">换</i>' : ''}
            </button>
            <div class="fc-prev-info">
              <div class="fc-prev-name-row">
                <span class="fc-prev-name">${auth.authorized ? card.nickname : '待读取你的昵称'}</span>
                ${
                  auth.authorized && !auth.isBiliReal
                    ? '<button type="button" class="fc-edit-nick-btn" id="btn-fc-edit-nick">改名</button>'
                    : ''
                }
              </div>
              <div class="fc-prev-synergy">✦ ${evalRes.synergyTitle} · 完整度 ${evalRes.completenessPct}%</div>
              <div class="fc-prev-mini-chips">
                ${card.chipList
                  .slice(0, 5)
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
              🎲 摇星运(${rerolls})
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
        entered = window.prompt('输入你的粉丝卡昵称（上线B站Toy后自动读取真实B站昵称）：', auth.nickname);
      } catch {
        // ignore sandbox
      }
      if (entered && entered.trim()) {
        store.updateCustomNickname(entered.trim());
        renderPreviewCard();
        renderAuthSteps();
      }
    });

    previewWrapEl.querySelector('#btn-fc-reroll')?.addEventListener('click', () => {
      const res = store.rerollDraftDestiny();
      if (!res) return;
      sfx.playOrbBurst(res.rarity === 'UR' || res.rarity === 'SSR' ? res.rarity : 'SR', 2);
      onToast?.(`🎲 星运重铸成功！当前卡片等级：${res.rarity} · ${RARITIES[res.rarity]?.label}`);
      renderPreviewCard();
    });
  }

  function renderTabs() {
    if (!tabsNavEl || !tagsFormEl) return;
    tabsNavEl.innerHTML = CREATOR_TABS.map(
      (t) =>
        `<button type="button" class="reg-tab-btn${t.id === activeTabId ? ' is-active' : ''}" data-tab="${t.id}">${t.label}</button>`
    ).join('');

    tabsNavEl.querySelectorAll('.reg-tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        sfx.playTap();
        activeTabId = btn.dataset.tab || 'basic';
        renderTabs();
      });
    });

    const curTab = CREATOR_TABS.find((t) => t.id === activeTabId) || CREATOR_TABS[0];
    const dt = store.state.draftTags;
    const dims = TAG_DIMENSIONS.filter((d) => curTab.dims.includes(d.key));

    tagsFormEl.innerHTML = dims
      .map((dim) => {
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
      })
      .join('');

    tagsFormEl.querySelectorAll('.fc-tag-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        const dimKey = btn.dataset.dim;
        const val = btn.dataset.val;
        const dimSpec = TAG_DIMENSIONS.find((d) => d.key === dimKey);
        if (!dimSpec) return;
        sfx.playTap();
        store.toggleDraftTag(dimKey, val, dimSpec.multi, dimSpec.maxSelect);
        renderPreviewCard();
        renderTabs();
      });
    });
  }

  function syncBottomCta() {
    if (!btnSubmitEl) return;
    const authOk = store.state.biliAuth.authorized;
    const followOk = store.state.followedMaowu;
    const isEditMode = store.hasSubmittedCard();

    if (!authOk) {
      btnSubmitEl.textContent = '① 点击一键读取头像昵称并继续 ▸';
      btnSubmitEl.classList.add('is-ready');
    } else if (!followOk) {
      btnSubmitEl.textContent = '② 点击验证已关注 @猫巫 并继续 ▸';
      btnSubmitEl.classList.add('is-ready');
    } else if (isEditMode) {
      btnSubmitEl.textContent = '✨ 保存修改 · 返回星海抽卡 ▸';
      btnSubmitEl.classList.add('is-ready');
    } else {
      btnSubmitEl.textContent = '✨ 投入百万星海卡池 · 开启抽卡 ▸';
      btnSubmitEl.classList.add('is-ready');
    }
  }

  function renderAll() {
    renderHeaderMode();
    renderAuthSteps();
    renderPreviewCard();
    renderTabs();
    syncBottomCta();
  }

  btnSubmitEl?.addEventListener('click', async () => {
    if (!store.state.biliAuth.authorized) {
      sfx.playTap();
      const prof = await requestBiliProfileAuth();
      store.setBiliAuth(prof);
      sfx.playChargeStep(3);
      onToast?.(`✨ 已读取档案「${prof.nickname}」！请再点一次验证关注猫巫`);
      renderAll();
      return;
    }
    if (!store.state.followedMaowu) {
      sfx.playTap();
      await verifyAndFollowMaowu();
      store.setFollowedMaowu(true);
      sfx.playOrbBurst('SSR', 2);
      onToast?.('🎉 关注猫巫验证通过！确认标签无误后再点一次即可入池抽卡');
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
        ? `🎉 你的 ${card.rarity} 粉丝卡 #${code} 已入池！以后打开将直接进入星海抽卡`
        : `✨ 已更新你的专属粉丝卡 #${code}`
    );
    overlayEl?.classList.add('hidden');
    onEnterPlanet?.();
  });

  btnBackEl?.addEventListener('click', () => {
    if (!store.hasSubmittedCard()) return;
    sfx.playTap();
    overlayEl?.classList.add('hidden');
    onEnterPlanet?.();
  });

  return {
    open() {
      renderAll();
      overlayEl?.classList.remove('hidden');
    },
    close() {
      overlayEl?.classList.add('hidden');
    },
    isOpen() {
      return Boolean(overlayEl && !overlayEl.classList.contains('hidden'));
    },
  };
}
