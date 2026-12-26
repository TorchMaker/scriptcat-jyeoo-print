// ==UserScript==
// @name         B站广告去除
// @namespace    https://github.com/TorchMaker/scriptcat-jyeoo-print
// @version      1.4.0
// @description  去除B站首页右侧推荐、推广视频、直播卡片、课程推广卡片及播放页广告；隐藏广告时连同外层栅格单元一起收起，不留空白；滚动到底补加载视频并等待卡片渲染完成
// @author       TorchMaker
// @license      MIT
// @homepageURL  https://github.com/TorchMaker/scriptcat-jyeoo-print
// @supportURL   https://github.com/TorchMaker/scriptcat-jyeoo-print/issues
// @updateURL    https://raw.githubusercontent.com/TorchMaker/scriptcat-jyeoo-print/main/bilibili-ad-overlay.js
// @downloadURL  https://raw.githubusercontent.com/TorchMaker/scriptcat-jyeoo-print/main/bilibili-ad-overlay.js
// @match        *://*.bilibili.com/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// ==/UserScript==

/*
 * 仓库：TorchMaker/scriptcat-jyeoo-print
 * 文件：bilibili-ad-overlay.js
 * 许可：MIT（见仓库 LICENSE）
 * 适用：ScriptCat / 篡改猴（Tampermonkey）等油猴脚本管理器
 * 说明：按页面实测结构（搜索页 .video-list.row > .col_3 > .bili-video-card）隐藏广告，
 *       并把广告卡片所在栅格单元/空壳容器一起收起，避免隐藏广告后留下空白。
 * 更新：仓库 main 分支的该文件即最新版本，脚本管理器可通过 @updateURL 自动检查更新。
 */

(function () {
    'use strict';

    // ===== 配置 =====
    const DEFAULT_CONFIG = {
        hideRightSidebar: true,      // 隐藏首页右侧推荐卡片
        hideLiveCard: true,          // 隐藏直播卡片
        hidePromotionCard: true,     // 隐藏带小火箭标识的推广视频
        hideAdLabeledCards: true,    // 隐藏统计区带“广告”标识的视频卡片
        hideCourseCards: true,       // 隐藏课堂/课程推广卡片（底部“课程·共 xx 课时”）
        hidePlayerAds: true,         // 隐藏播放页横幅/浮动/推荐流广告
        enableDebugLog: false,       // 详细日志（默认关闭，避免刷屏）
        extraLoadCount: 10           // 滚动到底部后额外加载的可见视频数，0 表示关闭
    };

    const HIDDEN_CLASS = 'bili-ad-helper-hidden';
    const OVERLAY_CLASS = 'ad-overlay';
    const MARK_ATTR = 'data-bili-ad-helper';
    const STYLE_ID = 'bili-ad-helper-style';
    const DIALOG_ID = 'bili-ad-helper-dialog';
    const MASK_ID = 'bili-ad-helper-mask';

    // 右侧推荐：沿用已验证的选择器
    const SIDEBAR_SELECTOR = '.floor-single-card, .bili-card, .recommend-card, .slide-ad-exp, .video-card-ad-small, .ad-report';
    // 卡片外面的栅格单元（搜索页 .col_3、首页 .bili-grid-item 等）
    // 只隐藏卡片本身会留下一个空单元格，所以隐藏时必须连这一层一起隐藏
    const CARD_CELL_SELECTOR = [
        '.col_1', '.col_2', '.col_3', '.col_4', '.col_5', '.col_6',
        '[class*="col_xs_"]', '[class*="col_sm_"]',
        '[class*="col_md_"]', '[class*="col_lg_"]', '[class*="col_xl_"]',
        '.bili-grid-item'
    ].join(', ');
    // 直播卡片
    const LIVE_SELECTOR = '.bili-live-card, [class*="live-card"], .live-card';
    // 评论区保护：任何清理逻辑都不进入评论区
    const COMMENT_ROOT_SELECTOR = '#comment-area, .comment-list-holder, .reply-list, .comment-container, .comment-list, .bili-comment';
    // 播放页广告（参考 2026 年主流 B 站净化脚本的实测选择器）
    const PLAYER_AD_SELECTOR = [
        'a.ad-report-inner[href*="cm.bilibili.com"]',
        'a.strip-ad[href*="cm.bilibili.com"]',
        'div.ad-report.strip-ad',
        '#slide_ad',
        '.slide-ad-exp',
        'div.ad-report.ad-floor-exp',
        'div.right-bottom-banner',
        '.video-card-ad-small'
    ].join(', ');

    // 推广视频（封面右下角小火箭）判定特征
    const PROMOTION_LINK_PATTERN = /(^https?:)?\/\/cm\.bilibili\.com\//i;
    const ROCKET_ICON_SELECTOR = '.bili-video-card__stats > svg.vui_icon, .bili-video-card__stats > .vui_icon';
    // 搜索页广告卡片：封面遮罩用 --ad 显示“广告”，右上角另有“跳过广告”反馈入口
    const AD_STATS_SELECTOR = '.bili-video-card__stats--ad, .ad-feedback-entry';
    // 课堂/课程推广卡片：底部有课堂图标与“共 xx 课时”，链接跳转课堂页
    const COURSE_TAG_SELECTOR = '.bili-video-card__info--cheese, .bili-video-card__info--cheese_episode_count';
    const COURSE_LINK_PATTERN = /\/cheese\/play\//i;

    // 通用广告识别规则：使用完整类名/ID/属性匹配，不再用 "包含字符串" 的模糊匹配
    const AD_RULES = {
        classNames: [
            'ad', 'advertisement', 'promotion', 'bili-ad', 'ad-item', 'ad-box',
            'ecommerce-card', 'mall-card', 'feed-card-ad', 'ad-feed', 'ad-sponsor',
            'ad-video', 'ad-banner', 'bili-ad-card', 'ad-container', 'ad-wrap',
            'ad-content', 'ad-section', 'ad-module', 'ad-placement', 'ad-slot',
            'ad-unit', 'bili-ad-tag', 'ad-tag', 'sponsor-tag', 'video-card-ad-small',
            'strip-ad', 'ad-report-inner', 'ad-floor-exp', 'right-bottom-banner'
        ],
        ids: ['ad', 'advertisement', 'promotion', 'bili-ad', 'ad-container', 'slide_ad'],
        attributes: [
            { name: 'data-type', value: 'ad' },
            { name: 'data-ad', value: 'true' },
            { name: 'data-role', value: 'ad' },
            { name: 'data-bind', value: 'ad' }
        ],
        linkPatterns: [
            /(^https?:)?\/\/cm\.bilibili\.com\//i,
            /https?:\/\/ad\..+/i,
            /https?:\/\/.*?\.com\/.*?\bad\b.*/i,
            /https?:\/\/.*?\.com\/.*?sponsor.*/i,
            /https?:\/\/.*?\.com\/.*?promo.*/i,
            /https?:\/\/.*?\.com\/.*?marketing.*/i,
            /https?:\/\/.*?\.com\/.*?affiliate.*/i,
            /https?:\/\/.*?\.com\/.*?paid.*/i
        ],
        // 白名单改为“精确标签名 / 精确类名”，修复原先单字母子串把几乎所有 div 都放行的问题
        protectedTags: new Set([
            'video', 'audio', 'img', 'picture', 'iframe', 'button', 'input',
            'textarea', 'select', 'form', 'table', 'tr', 'td', 'th',
            'ul', 'ol', 'li', 'dl', 'dt', 'dd', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
            'p', 'span', 'a', 'header', 'footer', 'nav'
        ]),
        protectedClasses: new Set([
            'bili-player', 'bpx-player', 'bili-comment', 'comment', 'reply',
            'message', 'profile', 'avatar', 'badge'
        ])
    };

    function isGMAPIAvailable() {
        return typeof GM_getValue === 'function' &&
            typeof GM_setValue === 'function' &&
            typeof GM_registerMenuCommand === 'function';
    }

    function getConfig() {
        const config = { ...DEFAULT_CONFIG };
        if (!isGMAPIAvailable()) return config;
        try {
            for (const key of Object.keys(DEFAULT_CONFIG)) {
                const defaultValue = DEFAULT_CONFIG[key];
                const value = GM_getValue(key, defaultValue);
                if (typeof defaultValue === 'boolean') {
                    config[key] = value === true || value === 'true';
                } else if (typeof defaultValue === 'number') {
                    const number = Number(value);
                    config[key] = Number.isFinite(number) ? Math.max(0, Math.min(50, number)) : defaultValue;
                } else {
                    config[key] = value;
                }
            }
        } catch (e) {
            console.error('[B站广告去除] 读取配置失败:', e);
        }
        return config;
    }

    function saveConfig(config) {
        if (!isGMAPIAvailable()) return;
        try {
            for (const key of Object.keys(DEFAULT_CONFIG)) {
                GM_setValue(key, config[key]);
            }
        } catch (e) {
            console.error('[B站广告去除] 保存配置失败:', e);
        }
    }

    // 日志统一入口：默认静默，需要时在菜单里打开
    function log(...args) {
        if (getConfig().enableDebugLog) {
            console.log('[B站广告去除]', ...args);
        }
    }

    // ===== 样式与隐藏标记 =====
    function injectStyle() {
        if (document.getElementById(STYLE_ID)) return;
        const style = document.createElement('style');
        style.id = STYLE_ID;
        style.textContent = `
            .${HIDDEN_CLASS} { display: none !important; }
            .${OVERLAY_CLASS} {
                position: absolute;
                top: 0; left: 0; right: 0; bottom: 0;
                background: rgba(128, 128, 128, 0.7);
                display: flex;
                align-items: center;
                justify-content: center;
                font-size: 24px;
                font-weight: bold;
                color: #fff;
                text-align: center;
                z-index: 9999;
                cursor: not-allowed;
            }
        `;
        (document.head || document.documentElement).appendChild(style);
    }

    function getHideReasons(el) {
        return (el.getAttribute(MARK_ATTR) || '').split('|').filter(Boolean);
    }

    // 同一元素可能被多个功能命中，用 "a|b" 记录来源，避免关闭某个开关时误恢复
    function hideElement(el, reason) {
        if (!el || el.nodeType !== Node.ELEMENT_NODE) return;
        const reasons = getHideReasons(el);
        if (!reasons.includes(reason)) reasons.push(reason);
        el.setAttribute(MARK_ATTR, reasons.join('|'));
        el.classList.add(HIDDEN_CLASS);
    }

    function restoreByReason(reason) {
        document.querySelectorAll(`[${MARK_ATTR}]`).forEach(el => {
            const reasons = getHideReasons(el).filter(r => r !== reason);
            if (reasons.length) {
                el.setAttribute(MARK_ATTR, reasons.join('|'));
            } else {
                el.removeAttribute(MARK_ATTR);
                el.classList.remove(HIDDEN_CLASS);
            }
        });
    }

    function isInsideCommentArea(el) {
        return !!(el && el.closest && el.closest(COMMENT_ROOT_SELECTOR));
    }

    function isInWhitelist(el) {
        if (!el || el.nodeType !== Node.ELEMENT_NODE) return false;
        if (AD_RULES.protectedTags.has(el.tagName.toLowerCase())) return true;
        for (const cls of el.classList) {
            if (AD_RULES.protectedClasses.has(cls)) return true;
        }
        return false;
    }

    // ===== 空白清理 =====
    // 不同页面的卡片外层结构不一致（搜索页 .col_3、播放页 .video-page-card-small 等），
    // 所以除了按选择器隐藏栅格单元，再加一层兜底：容器里已经没有任何可见内容时，连容器一起隐藏。

    // innerText 会跳过 display:none 的子元素，正好用来判断容器是否还“看得见东西”
    function hasVisibleContent(container) {
        if ((container.innerText || '').trim()) return true;
        // 骨架屏/加载中占位不算空白，避免误删正在加载的格子
        if (container.querySelector('[class*="skeleton"], [class*="loading"]')) return true;
        const media = container.querySelectorAll('img, video, canvas, iframe, picture');
        return Array.from(media).some(el => !el.closest(`.${HIDDEN_CLASS}`));
    }

    // 每次清理前先把上一轮的空白容器还回来，重新判断，避免用户关掉开关后容器仍被隐藏
    function resetEmptyHolders() {
        document.querySelectorAll(`[${MARK_ATTR}]`).forEach(el => {
            const reasons = getHideReasons(el);
            if (!reasons.includes('empty')) return;
            const rest = reasons.filter(r => r !== 'empty');
            if (rest.length) {
                el.setAttribute(MARK_ATTR, rest.join('|'));
            } else {
                el.removeAttribute(MARK_ATTR);
                el.classList.remove(HIDDEN_CLASS);
            }
        });
    }

    function collapseEmptyHolders() {
        document.querySelectorAll(`[${MARK_ATTR}]`).forEach(hidden => {
            let holder = hidden.parentElement;
            for (let depth = 0; holder && depth < 2; depth++) {
                if (holder === document.body || holder === document.documentElement) return;
                if (isInsideCommentArea(holder)) return;
                if (hasVisibleContent(holder)) return;
                hideElement(holder, 'empty');
                holder = holder.parentElement;
            }
        });
    }

    // ===== 各功能实现 =====
    function hideRightSidebar() {
        const cards = document.querySelectorAll(SIDEBAR_SELECTOR);
        log('隐藏右侧推荐卡片:', cards.length);
        cards.forEach(card => {
            if (isInsideCommentArea(card)) return;
            hideElement(card, 'sidebar');
        });
    }

    function getLiveCardHideTarget(liveCard) {
        return liveCard.closest('.bili-feed-card') || liveCard;
    }

    function hideLiveCards() {
        const cards = document.querySelectorAll(LIVE_SELECTOR);
        log('隐藏直播卡片:', cards.length);
        cards.forEach(card => {
            if (isInsideCommentArea(card)) return;
            hideElement(getLiveCardHideTarget(card), 'live');
        });
    }

    // 播放页广告：横幅、浮动广告、右下推广、活动横幅
    function hidePlayerAds() {
        const ads = document.querySelectorAll(PLAYER_AD_SELECTOR);
        log('隐藏播放页广告:', ads.length);
        ads.forEach(ad => {
            if (isInsideCommentArea(ad)) return;
            hideElement(ad, 'player');
        });

        // 活动横幅需要双重特征，避免误伤普通布局容器
        document.querySelectorAll('.inside-wrp').forEach(wrp => {
            if (isInsideCommentArea(wrp)) return;
            if (wrp.querySelector('.hinter-msg') && wrp.querySelector('.inside-bg')) {
                hideElement(wrp, 'player');
            }
        });
    }

    // 找到卡片最外层、且不包含其它视频卡片的容器，避免一次隐藏整屏正常内容
    function getCardHideTarget(cardWrap) {
        const candidates = [
            CARD_CELL_SELECTOR,   // 搜索页 .col_3 等栅格单元，最后隐藏这一层才不会留空白
            '.feed-card',
            '.bili-feed-card',
            '.bili-grid-item',
            '.bili-video-card'
        ];
        for (const selector of candidates) {
            const ancestor = cardWrap.closest(selector);
            if (!ancestor || ancestor === cardWrap) continue;
            if (ancestor.querySelectorAll('.bili-video-card__wrap').length <= 1) {
                return ancestor;
            }
        }
        return cardWrap;
    }

    function hasAdStatsText(card) {
        if (card.querySelector(AD_STATS_SELECTOR)) return true;
        const stats = card.querySelectorAll('.bili-video-card__stats--text');
        return Array.from(stats).some(el => /^(广告|推广|赞助|AD)$/i.test((el.textContent || '').trim()));
    }

    // 统计区标有“广告/推广/赞助/AD”的视频卡片
    function hideAdLabeledCards() {
        const cards = document.querySelectorAll('.bili-video-card__wrap');
        let count = 0;
        cards.forEach(card => {
            if (isInsideCommentArea(card)) return;
            if (!isCardRendered(card)) return;
            if (hasAdStatsText(card)) {
                hideElement(getCardHideTarget(card), 'ad-text');
                count++;
            }
        });
        if (count) log('隐藏带广告标识的视频卡片:', count);
    }

    // 课堂/课程推广卡片：底部课堂图标 + “共 xx 课时”，或链接直接跳转课堂页
    function hasCourseTag(card) {
        if (card.querySelector(COURSE_TAG_SELECTOR)) return true;
        return Array.from(card.querySelectorAll('a')).some(link =>
            COURSE_LINK_PATTERN.test(link.getAttribute('href') || '')
        );
    }

    function hideCourseCards() {
        const cards = document.querySelectorAll('.bili-video-card__wrap');
        let count = 0;
        cards.forEach(card => {
            if (isInsideCommentArea(card)) return;
            if (!isCardRendered(card)) return;
            if (hasCourseTag(card)) {
                hideElement(getCardHideTarget(card), 'course');
                count++;
            }
        });
        if (count) log('隐藏课程推广卡片:', count);
    }

    function getPromotionReason(cardWrap) {
        if (cardWrap.querySelector(ROCKET_ICON_SELECTOR)) return 'rocket-icon';
        const links = cardWrap.querySelectorAll('a');
        for (const link of links) {
            if (PROMOTION_LINK_PATTERN.test(link.getAttribute('href') || '')) return 'cm-link';
        }
        if (cardWrap.querySelector('a[data-target-url], [data-target-url]')) return 'data-target-url';
        return null;
    }

    // 封面右下角小火箭 / cm.bilibili.com 中转链接的推广视频
    function hidePromotionCards() {
        const cards = document.querySelectorAll('.bili-video-card__wrap');
        const reasons = new Set();
        cards.forEach(card => {
            if (isInsideCommentArea(card)) return;
            if (!isCardRendered(card)) return;
            const reason = getPromotionReason(card);
            if (reason) {
                hideElement(getCardHideTarget(card), 'promotion');
                reasons.add(reason);
            }
        });
        if (reasons.size) log('隐藏推广视频卡片:', reasons.size, '判定依据:', [...reasons].join(', '));
    }

    // 通用广告识别：兜底给疑似广告的容器加灰色覆盖层
    function hasAdLink(el) {
        const anchors = el.tagName === 'A' ? [el, ...el.querySelectorAll('a')] : [...el.querySelectorAll('a')];
        return anchors.some(anchor =>
            AD_RULES.linkPatterns.some(pattern => pattern.test(anchor.getAttribute('href') || ''))
        );
    }

    function identifyAds() {
        const ads = [];
        document.querySelectorAll('div, section, article').forEach(el => {
            if (isInWhitelist(el)) return;
            if (el.classList.contains(HIDDEN_CLASS)) return;
            if (isInsideCommentArea(el)) return;

            const hasAdClass = AD_RULES.classNames.some(name => el.classList.contains(name));
            const hasAdId = AD_RULES.ids.includes(el.id);
            const hasAdAttr = AD_RULES.attributes.some(rule => el.getAttribute(rule.name) === rule.value);

            // 单一特征不够，必须同时具备广告特征和广告跳转链接，降低误判
            if ((hasAdClass || hasAdId || hasAdAttr) && hasAdLink(el)) {
                ads.push(el);
            }
        });
        return ads;
    }

    function createAdOverlay(adElement) {
        if (adElement.querySelector(`.${OVERLAY_CLASS}`)) return;
        if (getComputedStyle(adElement).position === 'static') {
            adElement.style.position = 'relative';
        }
        const overlay = document.createElement('div');
        overlay.className = OVERLAY_CLASS;
        overlay.textContent = '广告';
        overlay.addEventListener('click', e => {
            e.stopPropagation();
            e.preventDefault();
        });
        adElement.appendChild(overlay);
    }

    function processGenericAds() {
        identifyAds().forEach(createAdOverlay);
    }

    // ===== 统一调度：所有触发源共用一次防抖，避免多套监测互相打架 =====
    let applyTimer = null;
    let applying = false;

    function applyAll(reason) {
        if (applying) return;
        applying = true;
        try {
            log('执行清理，触发源:', reason);
            const config = getConfig();
            resetEmptyHolders();

            if (config.hideRightSidebar) hideRightSidebar();
            else restoreByReason('sidebar');

            if (config.hideLiveCard) hideLiveCards();
            else restoreByReason('live');

            if (config.hidePlayerAds) hidePlayerAds();
            else restoreByReason('player');

            if (config.hideAdLabeledCards) hideAdLabeledCards();
            else restoreByReason('ad-text');

            if (config.hideCourseCards) hideCourseCards();
            else restoreByReason('course');

            if (config.hidePromotionCard) hidePromotionCards();
            else restoreByReason('promotion');

            processGenericAds();

            // 卡片被隐藏后，把因此变空的外层容器一起收掉，避免页面上留下空白
            collapseEmptyHolders();
        } finally {
            applying = false;
        }
    }

    function scheduleApply(reason, delay) {
        if (applying) return;
        clearTimeout(applyTimer);
        applyTimer = setTimeout(() => applyAll(reason), delay == null ? 300 : delay);
    }

    function initObserver() {
        try {
            const observer = new MutationObserver(() => scheduleApply('DOM 变化'));
            observer.observe(document.body, { childList: true, subtree: true });
        } catch (e) {
            console.error('[B站广告去除] 动态监测初始化失败:', e);
        }
    }

    // ===== 补偿加载：广告被隐藏后，滚动到底时多拉一些正常视频补位 =====
    const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
    let compensating = false;

    // 骨架屏：请求已发出但数据未填充，不能当成“已加载的视频”，也不能被广告规则误伤
    function isCardRendered(card) {
        const className = typeof card.className === 'string' ? card.className : '';
        if (/\b(skeleton|placeholder|loading)\b/i.test(className)) return false;

        const image = card.querySelector('img');
        if (!image) return false;
        const realSrc = image.getAttribute('data-src') || image.getAttribute('src') || '';
        if (!realSrc || /^data:/i.test(realSrc)) return false;

        const title = card.querySelector('.bili-video-card__info--title, .bili-video-card__title, h3, a[title]');
        if (title) return (title.textContent || '').trim().length > 0;
        return (card.textContent || '').trim().length > 0;
    }

    function eachInnermostCard(callback) {
        const selector = '.bili-video-card__wrap, .bili-video-card';
        document.querySelectorAll(selector).forEach(card => {
            // .bili-video-card 是 .bili-video-card__wrap 的祖先，只处理最内层，避免重复计数
            if (card.querySelector('.bili-video-card__wrap')) return;
            callback(card);
        });
    }

    function countVisibleCards() {
        let count = 0;
        eachInnermostCard(card => {
            if (!card.closest(`.${HIDDEN_CLASS}`) && isCardRendered(card)) count++;
        });
        return count;
    }

    function countPendingCards() {
        let count = 0;
        eachInnermostCard(card => {
            if (!card.closest(`.${HIDDEN_CLASS}`) && !isCardRendered(card)) count++;
        });
        return count;
    }

    // 等待骨架屏被真实数据替换，避免补加载把灰块误判成新视频
    async function waitForCardsToRender(maxWait) {
        const deadline = Date.now() + maxWait;
        while (Date.now() < deadline) {
            if (countPendingCards() === 0) return true;
            await delay(200);
        }
        return countPendingCards() === 0;
    }

    function scrollToBottom() {
        const doc = document.documentElement;
        const bottom = Math.max(doc.scrollHeight, document.body.scrollHeight, window.innerHeight) - window.innerHeight;
        try {
            window.scrollTo({ top: Math.max(0, bottom), behavior: 'instant' });
        } catch (e) {
            window.scrollTo(0, Math.max(0, bottom));
        }
        window.dispatchEvent(new Event('scroll'));
    }

    async function compensateLoad() {
        const wanted = getConfig().extraLoadCount;
        if (!wanted || compensating) return;
        compensating = true;

        const start = countVisibleCards();
        const target = start + wanted;
        let lastCount = start;
        let stagnant = 0;

        try {
            for (let attempt = 0; attempt < 6; attempt++) {
                scrollToBottom();
                await delay(600);

                // 等骨架屏填充完再计数，否则会提前判定“已经补满 10 个”
                const rendered = await waitForCardsToRender(2500);
                const pending = countPendingCards();
                if (!rendered && pending >= 3) {
                    log('仍有', pending, '个卡片未渲染，暂停本轮补加载等待页面完成');
                    break;
                }

                applyAll('补偿加载');
                await delay(100);

                const current = countVisibleCards();
                log('补偿加载进度:', { attempt: attempt + 1, current, target, pending });

                if (current >= target) break;
                if (current <= lastCount) {
                    stagnant++;
                    // 连续几次没有新内容，说明已到推荐流末尾
                    if (stagnant >= 3) break;
                } else {
                    stagnant = 0;
                    lastCount = current;
                }
            }
            log('补偿加载完成，可见视频:', start, '->', countVisibleCards());
        } catch (e) {
            console.error('[B站广告去除] 补偿加载失败:', e);
        } finally {
            compensating = false;
        }
    }

    function bindScrollEvent() {
        let lastScrollY = window.scrollY;
        let lastRun = 0;
        let timer = null;
        window.addEventListener('scroll', () => {
            const currentY = window.scrollY;
            const now = Date.now();
            clearTimeout(timer);
            timer = setTimeout(() => {
                if (Math.abs(currentY - lastScrollY) < 200) return;
                if (now - lastRun < 1500) return;
                lastScrollY = currentY;
                lastRun = now;
                scheduleApply('滚动加载', 100);

                const doc = document.documentElement;
                const bottom = Math.max(doc.scrollHeight, document.body.scrollHeight);
                if (currentY + window.innerHeight >= bottom - 400) {
                    compensateLoad();
                }
            }, 600);
        }, { passive: true });
    }

    function addPeriodicCheck() {
        setInterval(() => scheduleApply('定期检查', 0), 15000);
    }

    // ===== 配置界面 =====
    const MENU_OPTIONS = [
        { key: 'hideRightSidebar', label: '隐藏右侧推荐（直播、赛事、番剧等）' },
        { key: 'hideLiveCard', label: '隐藏直播卡片' },
        { key: 'hidePromotionCard', label: '隐藏推广视频（封面右下角小火箭）' },
        { key: 'hideAdLabeledCards', label: '隐藏标有“广告/推广/赞助”的视频卡片' },
        { key: 'hideCourseCards', label: '隐藏课堂/课程推广卡片（底部“课程·共 xx 课时”）' },
        { key: 'hidePlayerAds', label: '隐藏播放页横幅、浮动和推荐流广告' },
        { key: 'extraLoadCount', label: '到底后额外加载视频数（0=关闭）', type: 'number', min: 0, max: 50 },
        { key: 'enableDebugLog', label: '输出调试日志（控制台）' }
    ];

    function showConfigDialog() {
        if (document.getElementById(DIALOG_ID)) return;
        const config = getConfig();

        const mask = document.createElement('div');
        mask.id = MASK_ID;
        mask.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:99998;';

        const dialog = document.createElement('div');
        dialog.id = DIALOG_ID;
        dialog.style.cssText = 'position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);background:#fff;padding:20px 24px;border-radius:8px;box-shadow:0 0 20px rgba(0,0,0,.3);z-index:99999;min-width:340px;max-width:90vw;max-height:90vh;overflow:auto;color:#333;font-family:system-ui,sans-serif;';

        const title = document.createElement('h2');
        title.textContent = 'B站广告去除 - 配置';
        title.style.cssText = 'margin:0 0 16px;font-size:18px;';
        dialog.appendChild(title);

        MENU_OPTIONS.forEach(option => {
            const row = document.createElement('label');
            row.style.cssText = 'display:flex;align-items:center;gap:8px;margin:12px 0;font-size:14px;cursor:pointer;';
            const input = document.createElement('input');
            input.id = `cfg-${option.key}`;
            if (option.type === 'number') {
                input.type = 'number';
                input.min = option.min;
                input.max = option.max;
                input.value = config[option.key];
                input.style.cssText = 'width:64px;padding:4px;border:1px solid #ccc;border-radius:4px;';
            } else {
                input.type = 'checkbox';
                input.checked = !!config[option.key];
            }
            const text = document.createElement('span');
            text.textContent = option.label;
            row.appendChild(input);
            row.appendChild(text);
            dialog.appendChild(row);
        });

        const hint = document.createElement('p');
        hint.textContent = '关闭的开关会立即恢复对应内容；无需刷新页面。滚动到底部会自动补加载视频，补满设定数量为止。';
        hint.style.cssText = 'font-size:12px;color:#999;margin:16px 0 0;';
        dialog.appendChild(hint);

        const buttons = document.createElement('div');
        buttons.style.cssText = 'display:flex;justify-content:flex-end;gap:10px;margin-top:18px;';

        const cancel = document.createElement('button');
        cancel.textContent = '取消';
        cancel.style.cssText = 'padding:8px 16px;background:#f0f0f0;color:#333;border:none;border-radius:4px;cursor:pointer;';

        const save = document.createElement('button');
        save.textContent = '保存';
        save.style.cssText = 'padding:8px 16px;background:#00a1d6;color:#fff;border:none;border-radius:4px;cursor:pointer;';

        function closeDialog() {
            dialog.remove();
            mask.remove();
            document.removeEventListener('keydown', onKeyDown);
        }

        function onKeyDown(e) {
            if (e.key === 'Escape') closeDialog();
        }

        cancel.addEventListener('click', closeDialog);
        mask.addEventListener('click', closeDialog);
        document.addEventListener('keydown', onKeyDown);

        save.addEventListener('click', () => {
            const next = { ...config };
            MENU_OPTIONS.forEach(option => {
                const input = document.getElementById(`cfg-${option.key}`);
                next[option.key] = option.type === 'number'
                    ? Math.max(0, Math.min(option.max, Number(input.value) || 0))
                    : input.checked;
            });
            saveConfig(next);
            closeDialog();
            applyAll('配置变更');
        });

        dialog.addEventListener('click', e => e.stopPropagation());
        buttons.appendChild(cancel);
        buttons.appendChild(save);
        dialog.appendChild(buttons);

        document.body.appendChild(mask);
        document.body.appendChild(dialog);
    }

    function createConfigMenu() {
        if (!isGMAPIAvailable()) return;
        try {
            GM_registerMenuCommand('B站广告去除 - 配置', showConfigDialog);
        } catch (e) {
            console.error('[B站广告去除] 注册菜单失败:', e);
        }
    }

    // ===== 启动 =====
    function init() {
        try {
            injectStyle();
            createConfigMenu();
            initObserver();
            bindScrollEvent();
            addPeriodicCheck();
            applyAll('初始化');
            // 首屏内容常延迟渲染，补一次延迟执行
            setTimeout(() => applyAll('延迟补扫'), 3000);
            log('脚本初始化完成');
        } catch (e) {
            console.error('[B站广告去除] 初始化失败:', e);
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        setTimeout(init, 200);
    }
})();
