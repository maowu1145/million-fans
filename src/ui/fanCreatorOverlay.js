import { RARITIES } from '../data/packs.js';
import { TAG_DIMENSIONS, formatFanShareCode } from '../data/fanTagsAndPool.js';
import { createPixelIconDataUrl } from './cardArt.js';
import { requestBiliProfileAuth, verifyAndFollowMaowu, openMaowuBiliSpace } from '../game/biliToyBridge.js';

const TAG_STEP_PROMPTS = {
  gender: {
    icon: '🪪',
    title: '你想展示怎样的身份？',
    sub: '轻点一项即可进入下一步',
    gridCols: 2,
  },
  age: {
    icon: '⏳',
    title: '你属于哪个冲浪世代？',
    sub: '看看星海里有多少同龄搭子',
    gridCols: 2,
  },
  region: {
    icon: '📍',
    title: '你在哪片星空下生活？',
    sub: '抽到同城同好会触发「缘分同频」暴击哦',
    gridCols: 3,
  },
  zodiac: {
    icon: '✨',
    title: '你的星座是？',
    sub: '不同星象会为你的卡片染上不同星云底色',
    gridCols: 3,
  },
  mbti: {
    icon: '🦋',
    title: '形容一下你的性格底色',
    sub: '可选择 1 ～ 2 个最贴切的性格标签',
    gridCols: 2,
  },
  hobbies: {
    icon: '🎮',
    title: '平时最喜欢做什么？',
    sub: '可选择 1 ～ 4 项，特定组合会点亮隐藏头衔！',
    gridCols: 2,
  },
  fanBadge: {
    icon: '🐾',
    title: '你与猫巫的故事是？',
    sub: '选择枚印刻在卡片上的专属粉丝印记',
    gridCols: 2,
  },
  motto: {
    icon: '💌',
    title: '留下一句星海问候吧',
    sub: '当有缘人抽到你的卡片时，会看到这句话',
    gridCols: 1,
  },
};

const TAG_ORDER = ['gender', 'age', 'region', 'zodiac', 'mbti', 'hobbies', 'fanBadge', 'motto'];
// Total steps:
// 0: Welcome + Read Bilibili Avatar/Nickname
// 1: Verify Follow @猫巫
// 2..9: One tag category per step (TAG_ORDER[0..7])
// 10: Ceremonial Full-Size Fan Card Birth Reveal + Submit to Pool!
const REVEAL_STEP = 10;

export function createFanCreatorOverlay({ store, sfx, buildCardEl, onToast, onEnterPlanet }) {
  const overlayEl = document.getElementById('creator-overlay');
  const btnPrevEl = document.getElementById('btn-wiz-prev');
  const btnFinishEditEl = document.getElementById('btn-wiz-finish-edit');
  const progressWrapEl = document.getElementById('wiz-progress-wrap');
  const progressFillEl = document.getElementById('wiz-progress-fill');
  const progressTxtEl = document.getElementById('wiz-progress-txt');
  const stageEl = document.getElementById('wiz-stage');

  let curStep = 0;
  let autoTimer = null;

  function goToStep(nextStep) {
    if (autoTimer) {
      clearTimeout(autoTimer);
      autoTimer = null;
    }
    curStep = Math.max(0, Math.min(REVEAL_STEP, nextStep));
    renderCurrentStep();
  }

  function renderTopBar() {
    const isEditMode = store.hasSubmittedCard();
    // Show "← 上一步" on step >= 1, or "← 返回星海" if editing on step 2
    if (btnPrevEl) {
      if (curStep === 0 && !isEditMode) {
        btnPrevEl.classList.add('hidden');
      } else {
        btnPrevEl.classList.remove('hidden');
        btnPrevEl.textContent = isEditMode && curStep <= 2 ? '← 返回星海' : '← 上一步';
      }
    }

    if (btnFinishEditEl) {
      btnFinishEditEl.classList.toggle('hidden', !(isEditMode && curStep < REVEAL_STEP));
    }

    if (progressWrapEl && progressFillEl && progressTxtEl) {
      if (curStep === REVEAL_STEP) {
        progressFillEl.style.width = '100%';
        progressTxtEl.textContent = '已完成 ✦';
      } else {
        const displayNum = curStep + 1;
        progressFillEl.style.width = `${Math.round((displayNum / 10) * 100)}%`;
        progressTxtEl.textContent = `${displayNum} / 10`;
      }
    }
  }

  function renderStep0Welcome() {
    const emblemUrl = createPixelIconDataUrl('🐱');
    stageEl.innerHTML = `
      <div class="wiz-card wiz-welcome-card wiz-anim-in">
        <div class="wiz-emblem-halo">
          <img class="wiz-emblem-img" src="${emblemUrl}" alt="" />
        </div>
        <div class="wiz-kicker">✦ 猫巫 · 百万粉星海企划 ✦</div>
        <h1 class="wiz-hero-title">百万粉之一</h1>
        <p class="wiz-hero-desc">
          每一颗星星都是独一无二的你。<br />
          只需一步步选几个小标签，即可生成你的专属粉丝卡，投入星海与百万同好互相抽卡偶遇！
        </p>
        <div class="wiz-privacy-note">🔒 仅在你自愿参与时读取头像与昵称，绝不私自抓取</div>
        <button type="button" class="wiz-primary-btn" id="btn-wiz-auth">
          读取我的B站头像与昵称 ▸
        </button>
      </div>
    `;

    stageEl.querySelector('#btn-wiz-auth')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = '正在请求B站授权…';
      sfx.playTap();
      const prof = await requestBiliProfileAuth(store.state.biliAuth.nickname);
      if (prof?.denied) {
        btn.disabled = false;
        btn.textContent = '重新授权读取B站头像与昵称 ▸';
        onToast?.('需要授权读取头像与昵称才能生成你的专属粉丝卡哦～');
        return;
      }
      store.setBiliAuth(prof);
      sfx.playChargeStep(3);
      goToStep(1);
    });
  }

  function renderStep1Follow() {
    const auth = store.state.biliAuth;
    const avSrc = auth.avatarUrl || createPixelIconDataUrl(auth.avatarEmoji || '🐱');
    const followed = store.state.followedMaowu;

    stageEl.innerHTML = `
      <div class="wiz-card wiz-welcome-card wiz-anim-in">
        <div class="wiz-profile-box">
          <button type="button" class="wiz-avatar-wrap" id="btn-wiz-cycle-av" title="点击切换像素头像">
            <img class="wiz-avatar-img${auth.avatarUrl ? ' is-photo' : ''}" src="${avSrc}" alt="" />
            ${!auth.isBiliReal ? '<i class="wiz-av-tag">点我换头像</i>' : ''}
          </button>
          <div class="wiz-hello-row">
            <span class="wiz-hello-name">你好呀，${auth.nickname || '星海同好'}</span>
            ${
              !auth.isBiliReal
                ? '<button type="button" class="wiz-inline-edit" id="btn-wiz-edit-nick">修改昵称</button>'
                : ''
            }
          </div>
        </div>

        <h2 class="wiz-step-title">核验粉丝羁绊与卡片定级</h2>
        <p class="wiz-hero-desc">
          系统将综合你的 <b>关注时长 · 近期视频三连投币 · 粉丝牌等级 · 充电状态</b> 评定专属等级（N ～ UR）！<br />
          <span style="font-size:11.5px;color:#db2777;font-weight:700">✦ 零氪三连老粉 / 充电勋章年粉 / 高共鸣人气卡 均可登顶 UR ✦</span>
        </p>

        <button type="button" class="wiz-primary-btn" id="btn-wiz-follow">
          ${followed ? '已核验粉丝羁绊 · 开始挑选标签 ▸' : '核验关注与三连数据 · 下一步 ▸'}
        </button>
        <button type="button" class="wiz-reroll-pill hidden" id="btn-wiz-jump-space" style="margin-top:4px">
          ➕ 还没关注？点击前往 @猫巫 主页关注
        </button>
      </div>
    `;

    stageEl.querySelector('#btn-wiz-cycle-av')?.addEventListener('click', () => {
      if (auth.isBiliReal) return;
      sfx.playTap();
      store.cycleAvatarEmoji();
      renderStep1Follow();
    });

    stageEl.querySelector('#btn-wiz-edit-nick')?.addEventListener('click', () => {
      sfx.playTap();
      let entered = null;
      try {
        entered = window.prompt('输入展示在粉丝卡上的昵称（上线B站Toy后自动读取B站昵称）：', auth.nickname);
      } catch {
        // ignore
      }
      if (entered && entered.trim()) {
        store.updateCustomNickname(entered.trim());
        renderStep1Follow();
      }
    });

    stageEl.querySelector('#btn-wiz-jump-space')?.addEventListener('click', () => {
      sfx.playTap();
      openMaowuBiliSpace();
    });

    stageEl.querySelector('#btn-wiz-follow')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = '正在核验关注与近期三连记录…';
      sfx.playTap();
      const rel = await verifyAndFollowMaowu(store.state.authorRelation);
      if (rel?.needLogin) {
        btn.disabled = false;
        btn.textContent = '请先登录B站后点击重试 ▸';
        onToast?.('🔒 请先在哔哩哔哩登录账号后再核验粉丝关系哦！');
        return;
      }
      if (!rel?.verified && rel?.needFollowJump) {
        btn.disabled = false;
        btn.textContent = '我已关注 · 点击重新验证 ▸';
        stageEl.querySelector('#btn-wiz-jump-space')?.classList.remove('hidden');
        onToast?.('✨ 检测到还未关注 @猫巫，请先点下方按钮去主页关注后再验证哦！');
        return;
      }
      store.setFollowedMaowu(true, rel?.relation || null);
      const { evalRes } = store.getDraftPreviewCard();
      sfx.playOrbBurst(evalRes.rarity === 'UR' || evalRes.rarity === 'SSR' ? evalRes.rarity : 'SR', 2);
      onToast?.(`✦ 羁绊核验通过（${evalRes.honorSummary}）· 初始定级 ${evalRes.rarity}！`);
      goToStep(2);
    });
  }

  function renderTagStep(tagIdx) {
    const dimKey = TAG_ORDER[tagIdx];
    const dimSpec = TAG_DIMENSIONS.find((d) => d.key === dimKey);
    const meta = TAG_STEP_PROMPTS[dimKey];
    if (!dimSpec || !meta) return;

    const selectedVal = store.state.draftTags[dimKey];
    const iconUrl = createPixelIconDataUrl(meta.icon);
    const { evalRes } = store.getDraftPreviewCard();
    const hasSpecialSynergy = dimKey === 'hobbies' && evalRes.synergyTitle !== '猫巫星海旅人';

    const optionsHtml = dimSpec.options
      .map((opt) => {
        const isOn = dimSpec.multi
          ? Array.isArray(selectedVal) && selectedVal.includes(opt)
          : selectedVal === opt;
        return `
          <button type="button" class="wiz-opt-btn${isOn ? ' is-selected' : ''}${
            meta.gridCols === 1 ? ' is-full-row' : ''
          }" data-val="${opt}">
            <span>${opt}</span>
            ${isOn ? '<i class="wiz-check">✓</i>' : ''}
          </button>
        `;
      })
      .join('');

    stageEl.innerHTML = `
      <div class="wiz-card wiz-question-card wiz-anim-in">
        <div class="wiz-q-head">
          <img class="wiz-q-icon" src="${iconUrl}" alt="" />
          <h2 class="wiz-step-title">${meta.title}</h2>
          <p class="wiz-step-sub">${meta.sub}</p>
          ${
            hasSpecialSynergy
              ? `<div class="wiz-synergy-toast">⚡ 已触发隐藏羁绊头衔：「${evalRes.synergyTitle}」</div>`
              : ''
          }
        </div>

        <div class="wiz-options-grid cols-${meta.gridCols}">
          ${optionsHtml}
        </div>

        ${
          dimSpec.multi
            ? `<div class="wiz-step-footer">
                 <button type="button" class="wiz-primary-btn" id="btn-wiz-next">
                   选好啦，下一步 ▸
                 </button>
               </div>`
            : ''
        }
      </div>
    `;

    stageEl.querySelectorAll('.wiz-opt-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = btn.dataset.val;
        sfx.playTap();
        store.toggleDraftTag(dimKey, val, dimSpec.multi, dimSpec.maxSelect);

        if (dimSpec.multi) {
          // Re-render current multi-select step in place without replay entrance bounce
          renderTagStepInPlace(tagIdx);
        } else {
          // Single-select: highlight selection immediately, then glide smoothly to next step!
          stageEl.querySelectorAll('.wiz-opt-btn').forEach((b) => b.classList.toggle('is-selected', b === btn));
          sfx.playChargeStep(2);
          autoTimer = setTimeout(() => {
            goToStep(curStep + 1);
          }, 210);
        }
      });
    });

    stageEl.querySelector('#btn-wiz-next')?.addEventListener('click', () => {
      sfx.playChargeStep(3);
      goToStep(curStep + 1);
    });
  }

  function renderTagStepInPlace(tagIdx) {
    renderTagStep(tagIdx);
    stageEl.querySelector('.wiz-card')?.classList.remove('wiz-anim-in');
  }

  function renderRevealStep() {
    const { card, evalRes } = store.getDraftPreviewCard();
    const r = RARITIES[card.rarity] || RARITIES.R;
    const isEditMode = store.hasSubmittedCard();
    const isLocalDemo = !store.state.biliAuth.isBiliReal && !store.state.authorRelation?.viaSdk;

    stageEl.innerHTML = `
      <div class="wiz-reveal-wrap wiz-anim-in">
        <div class="wiz-reveal-head">
          <span class="wiz-reveal-badge" style="color:${r.color}">✦ 羁绊评定：${r.key} · ${r.label} ✦</span>
          <div class="wiz-bond-summary">${evalRes.honorSummary}</div>
          ${evalRes.nextTierHint ? `<div class="wiz-next-hint">${evalRes.nextTierHint}</div>` : ''}
        </div>

        <div class="wiz-reveal-card-slot" id="wiz-reveal-card-slot"></div>

        <div class="wiz-reveal-actions">
          ${
            isLocalDemo
              ? `<button type="button" class="wiz-reroll-pill" id="btn-wiz-demo-tier">
                   🧪 本地预览测试：切换模拟粉丝资历（当前 ${r.key}）
                 </button>`
              : `<div class="wiz-sync-row">
                   ${
                     card.rarity !== 'UR'
                       ? `<button type="button" class="wiz-reroll-pill is-half" id="btn-wiz-go-triple">
                            🎬 去主页三连冲阶
                          </button>`
                       : ''
                   }
                   <button type="button" class="wiz-reroll-pill${card.rarity !== 'UR' ? ' is-half' : ''}" id="btn-wiz-resync-rel">
                     🔄 刷新三连/勋章等级
                   </button>
                 </div>`
          }
          <button type="button" class="wiz-primary-btn is-glow" id="btn-wiz-submit">
            ${isEditMode ? '✨ 保存卡片修改 · 返回星海抽卡 ▸' : '✨ 投入百万卡池 · 开启抽卡 ▸'}
          </button>
        </div>
      </div>
    `;

    const cardSlot = stageEl.querySelector('#wiz-reveal-card-slot');
    if (cardSlot && buildCardEl) {
      cardSlot.appendChild(buildCardEl(card, { isNew: false }));
    }

    stageEl.querySelector('#btn-wiz-demo-tier')?.addEventListener('click', () => {
      const { presetLabel, evalRes: nextEval } = store.cycleDemoRelationPreset();
      sfx.playOrbBurst(nextEval.rarity === 'UR' || nextEval.rarity === 'SSR' ? nextEval.rarity : 'SR', 2);
      onToast?.(`🧪 已切换预览：${presetLabel}`);
      renderRevealStep();
    });

    stageEl.querySelector('#btn-wiz-go-triple')?.addEventListener('click', () => {
      sfx.playTap();
      openMaowuBiliSpace();
    });

    stageEl.querySelector('#btn-wiz-resync-rel')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = '正在同步…';
      sfx.playTap();
      await store.refreshBiliRelationAsync();
      const { evalRes: nextEval } = store.getDraftPreviewCard();
      sfx.playOrbBurst(nextEval.rarity === 'UR' || nextEval.rarity === 'SSR' ? nextEval.rarity : 'SR', 2);
      onToast?.(`✨ 已同步最新三连与勋章数据：${nextEval.honorSummary} → ${nextEval.rarity}`);
      renderRevealStep();
    });

    stageEl.querySelector('#btn-wiz-submit')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = '正在同步至百万星海卡池…';
      const res = await store.submitMyCardToPoolAsync();
      if (!res) {
        btn.disabled = false;
        btn.textContent = '重试投递卡片 ▸';
        return;
      }
      const { card: saved, isFirstSubmit } = res;
      sfx.playOrbBurst(saved.rarity === 'UR' || saved.rarity === 'SSR' ? saved.rarity : 'SR', 3);
      const code = formatFanShareCode(saved);
      onToast?.(
        isFirstSubmit
          ? `🎉 你的 ${saved.rarity} 粉丝卡 #${code} 已存入云端百万卡池！轻点猫巫即可偶遇同好`
          : `✨ 已同步更新你的云端专属粉丝卡 #${code}`
      );
      overlayEl?.classList.add('hidden');
      onEnterPlanet?.();
    });
  }

  function renderCurrentStep() {
    renderTopBar();
    if (curStep === 0) renderStep0Welcome();
    else if (curStep === 1) renderStep1Follow();
    else if (curStep >= 2 && curStep <= 9) renderTagStep(curStep - 2);
    else renderRevealStep();
  }

  btnPrevEl?.addEventListener('click', () => {
    sfx.playTap();
    const isEditMode = store.hasSubmittedCard();
    if (isEditMode && curStep <= 2) {
      overlayEl?.classList.add('hidden');
      onEnterPlanet?.();
      return;
    }
    goToStep(curStep - 1);
  });

  btnFinishEditEl?.addEventListener('click', () => {
    sfx.playTap();
    goToStep(REVEAL_STEP);
  });

  return {
    open(startAtEdit = false) {
      // First-time user starts gently at Step 0 (or Step 1/2 if already authed);
      // Returning user editing tags starts right at Step 2 (Gender) with a quick "完成预览 ▸" shortcut!
      if (startAtEdit || store.hasSubmittedCard()) {
        curStep = 2;
      } else if (!store.state.biliAuth.authorized) {
        curStep = 0;
      } else if (!store.state.followedMaowu) {
        curStep = 1;
      } else {
        curStep = 2;
      }
      renderCurrentStep();
      overlayEl?.classList.remove('hidden');
    },
    close() {
      if (autoTimer) clearTimeout(autoTimer);
      overlayEl?.classList.add('hidden');
    },
  };
}
