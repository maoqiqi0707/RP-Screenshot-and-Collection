/**
 * RP 分享图插件
 *
 * 安装位置：SillyTavern/public/scripts/extensions/third-party/rp-share-image/
 * 同目录需要 manifest.json
 *
 * 交互：
 * 1. 消息操作栏出现相机图标，点它进入选段模式
 * 2. 在正文里拖选文字，出现 ✅ / ❌ 确认或取消
 * 3. 确认后进入分享篮，可导出图片、可收藏
 *
 * 版式支持宽版、竖版、自定义宽高；支持一列、两列；详细设置可调行距、字距、字号、字体。
 * 图片是 canvas 重新排版绘制，不是屏幕截图。
 *
 * 【2026-12-01 改版】只改选段这一块，其他功能一字未动：
 * 1. 进选段只拆点相机的那一条消息，不再一次性拆全聊天，解决卡死；
 *    选段中点到别的消息，先拆那一条，再点句子即可选。
 * 2. 拆段前先提取“渲染后能读到的文字”：读 iframe 里渲染好的正文、
 *    剔除 script/style、把 HTML 代码块换成它渲染出的文字，
 *    解决选段满屏代码、收藏存代码的问题。
 * 3. 面板里的「开始选段」不再走 closeModal()（它会无条件取消选段
 *    状态），改为只藏面板；已在选段中不重进，否则预展开最后一条消息。
 * 4. 取字改为只取“看得见”的：藏起来的页签、折叠层、隐藏块里的
 *    内部文字不再混进选段（想选先切到那页 / 先展开）。
 * 5. <details> 折叠栏（思维链“思考了一会”那类）未展开时整块跳过
 *    ——它的藏法不走 display:none，计算样式查不出来，要单独拦。
 * 6. 新增：选段条加「区间」（点两段选中间）和「整楼」（整楼全选/
 *    再点整楼取消）；悬浮球半透明、可拖动并记住位置；手机适配；
 *    截图设置里可开「左上角加卡名」小字，不占正文版面。
 * 7. 卡名改为顶部预留标题带（正文下移，不再贴着第一行）；面板加
 *    「整体缩放」100/75/50/25%，长图调小出图更快、调设置不卡。
 * 8. 整体缩放挪进图片设置的「输出」区（滑块 25–100%），主面板
 *    不再加组；右侧设置列限高可滚；图片设置加「画布跟随图片
 *    尺寸」：按图片原尺寸出图、不放大图片，文字超长时下方补底色。
 * 9. 「画布跟随图片尺寸」改为默认开（老保存值仍可关）。
 * 10. 跟随模式强制 100% 原尺寸出图（整体缩放不再插手），图片
 *     尺寸改取 naturalWidth/naturalHeight。
 * 11. 跟随模式高度改为跟文字走：文字少时画布到文字结束为止、
 *     图片截短不留白；文字多于图片时才向下延长、图下补底色。
 * 12. 按作者定稿撤掉「画布跟随图片尺寸」：画布尺寸回归版式
 *     设置；整体缩放就是图片设置「输出」区的滑块，不再被
 *     强制为 1；默认底色改灰白 #e9e9e9（玩家可自调）。
 * 13. 背景绘制恢复原版：图片默认铺满整个画布（cover）。
 * 14. 按作者要求，图片设置整体改回最初版本：删整体缩放与
 *     输出区，底色默认值、背景公式、图片设置页全部还原；
 *     选段提取、区间/整楼、卡名、悬浮球、手机适配保留。
 * 15. 出图顺序改为按原文顺序：切段时给每段盖序号，选段/载入/
 *     套用收藏后都按楼层+序号排，不再看点击先后。图片设置
 *     加「整体缩放」滑块：拖它横纵一起变，横/纵滑块跟着同步。
 * 16. 修复收藏页签永远打不开：弹窗 HTML 里分享页少了个关尾
 *     </div>，收藏页被套进分享页里、一切过去就被一起隐藏。
 *     （原版即如此，非后续补丁引入）补上关尾，真浏览器实测
 *     收藏卡片可正常显示、分享页不受影响。
 */
(function () {
  'use strict';

  var ROOT_ID = 'rp-share-image-root';
  var MODAL_ID = 'rp-share-image-modal';
  var BAR_ID = 'rp-share-select-bar';
  var KEY_SETTINGS = 'rp_share_image_settings';
  var KEY_PICKED = 'rp_share_image_picked';
  var KEY_FAVS = 'rp_share_image_favorites';
  var KEY_FABPOS = 'rp_share_image_fabpos';

  /* ============================================================ 设置 */

  var FREE_FONTS = [
    { id: 'sys', name: '系统默认', css: '-apple-system,"PingFang SC","Microsoft YaHei",sans-serif' },
    { id: 'song', name: '宋体', css: '"SimSun","Songti SC",serif' },
    { id: 'hei', name: '黑体', css: '"SimHei","Heiti SC",sans-serif' },
    { id: 'kai', name: '楷体', css: '"KaiTi","Kaiti SC",serif' },
    { id: 'fang', name: '仿宋', css: '"FangSong","Fangsong SC",serif' },
    { id: 'yahei', name: '微软雅黑', css: '"Microsoft YaHei","PingFang SC",sans-serif' },
    { id: 'mono', name: '等宽', css: '"Consolas","Courier New",monospace' },
  ];

  var DEFAULTS = {
    layout: 'portrait', // portrait = 默认竖版 | custom = 自定义
    customW: 1000,
    customH: 1400,
    columns: 1, // 1 | 2
    theme: 'day', // day | night | custom
    fontColor: '#2b2620',
    customBgColor: '#2b2f36',
    fontFamily: 'sys',
    nameMode: 'keep', // keep | replace | mosaic
    showCardName: 'no', // yes = 分享图左上角加一行卡名小字
    replaceText: '●●●',
    maskNames: '',
    padding: 28,
    fontSize: 20,
    lineHeight: 1.85,
    letterSpacing: 0,
    paragraphGap: 0.6,
    textWidth: 100,
    outline: false,
    outlineWidth: 0,
    outlineColor: '#000000',
    imageBrightness: 100,
    imageBlur: 0,
    imageX: 0,
    imageY: 0,
    imageScaleX: 100,
    imageScaleY: 100,
    imageBorder: 0,
    imageBorderColor: '#000000',
  };

  var settings = loadSettings();
  var picked = loadPicked();
  var favorites = loadFavorites();

  var customFontCssUrl = null;

  function loadJSON(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (raw) return JSON.parse(raw);
    } catch (e) {
      console.warn('[RP分享图] 读取失败', key, e);
    }
    return fallback;
  }

  function saveJSON(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch (e) {
      console.warn('[RP分享图] 保存失败', key, e);
    }
  }

  function loadSettings() {
    var p = loadJSON(KEY_SETTINGS, {}) || {};
    var out = {};
    for (var k in DEFAULTS) {
      out[k] = p[k] !== undefined ? p[k] : DEFAULTS[k];
    }
    return out;
  }

  function saveSettings() {
    saveJSON(KEY_SETTINGS, settings);
  }

  function loadPicked() {
    var arr = loadJSON(KEY_PICKED, []);
    if (!Array.isArray(arr)) return [];
    arr.sort(function (a, b) {
      return (a.id - b.id) || ((a.seq || 0) - (b.seq || 0));
    });
    return arr;
  }
  function savePicked() {
    saveJSON(KEY_PICKED, picked);
  }

  function loadFavorites() {
    var arr = loadJSON(KEY_FAVS, []);
    if (!Array.isArray(arr)) return [];
    return arr
      .filter(function (f) {
        return f && typeof f === 'object';
      })
      .map(function (f) {
        var items = f.items;
        if (!Array.isArray(items)) {
          items = typeof f.text === 'string' ? [{ id: 0, text: f.text }] : [];
        }
        items = items.map(function (it) {
          if (typeof it === 'string') return { id: 0, text: it };
          if (!it || typeof it !== 'object') return { id: 0, text: '' };
          return it;
        });
        return Object.assign({}, f, { items: items });
      });
  }
  function saveFavorites() {
    saveJSON(KEY_FAVS, favorites);
  }

  /* ============================================================ 数据 */

  function getChat() {
    try {
      return SillyTavern.getContext().chat || [];
    } catch (e) {
      return [];
    }
  }

  /* ============================================================ 样式 */

  function injectStyle() {
    if (document.getElementById(ROOT_ID + '-style')) return;

    var css = [
      // 悬浮球
      '#' + ROOT_ID + '{position:fixed;z-index:2147483000;right:18px;bottom:110px;font-family:inherit;font-size:13px;color:#e4e4e7;user-select:none;touch-action:none}',
      '#' + ROOT_ID + ' .rpsi-fab{position:relative;width:46px;height:46px;border-radius:50%;display:flex;align-items:center;justify-content:center;cursor:pointer;background:rgba(13,12,8,.97);border:1px solid rgba(201,169,97,.35);box-shadow:0 4px 16px rgba(0,0,0,.6);-webkit-tap-highlight-color:transparent;opacity:.5;transition:opacity .25s}',
      '#' + ROOT_ID + ':hover .rpsi-fab,#' + ROOT_ID + ' .rpsi-fab:active{opacity:1}',
      '#' + ROOT_ID + ' .rpsi-fab svg{width:21px;height:21px;color:#c9c9d1}',
      '#' + ROOT_ID + ' .rpsi-badge{position:absolute;top:-4px;right:-4px;min-width:18px;height:18px;line-height:18px;text-align:center;border-radius:9px;background:#c9a961;color:#1a1509;font-size:11px;font-weight:700;padding:0 5px;display:none}',
      '#' + ROOT_ID + ' .rpsi-badge.on{display:block}',

      // 消息操作栏里的相机图标：与那排小图标同尺寸，不被裁切
      '.rpsi-cam{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;min-width:20px;min-height:20px;cursor:pointer;opacity:.55;border-radius:3px;transition:opacity .15s;color:inherit;flex:none;margin:0 2px;padding:0;vertical-align:middle;overflow:visible;line-height:0}',
      '.rpsi-cam:hover{opacity:1}',
      '.rpsi-cam svg{width:16px;height:16px;display:block;stroke:currentColor;fill:none;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round;overflow:visible}',

      // 选段模式：点一下段落即选中，用括号和底色标出来
      'body.rpsi-selecting .mes_text{cursor:pointer;transition:background .2s}',
      '.rpsi-pickable{position:relative;cursor:pointer;border-radius:4px;transition:background .15s,box-shadow .15s}',
      'body.rpsi-selecting .rpsi-pickable:hover{background:rgba(255,255,255,.14)}',
      '.rpsi-pickable.rpsi-on{background:rgba(255,255,255,.28);border-radius:3px;box-shadow:0 0 0 1px rgba(255,255,255,.35)}',
      '.rpsi-pickable.rpsi-on::before{content:"{";position:absolute;left:2px;top:50%;transform:translateY(-50%);font-size:1.9em;line-height:1;color:#c9a961;font-weight:300;pointer-events:none}',
      '.rpsi-pickable.rpsi-on::after{content:"}";position:absolute;right:2px;top:50%;transform:translateY(-50%);font-size:1.9em;line-height:1;color:#c9a961;font-weight:300;pointer-events:none}',

      // 选段模式的浮动确认条
      '#' + BAR_ID + '{position:fixed;z-index:2147483002;display:none;align-items:center;gap:8px;padding:7px 11px;border-radius:22px;background:rgba(13,12,8,.98);border:1px solid rgba(201,169,97,.4);box-shadow:0 6px 22px rgba(0,0,0,.6);color:#e4e4e7;font-size:13px;font-family:inherit}',
      '#' + BAR_ID + '.on{display:flex}',
      '#' + BAR_ID + ' .rpsi-bar-ok,#' + BAR_ID + ' .rpsi-bar-no{width:32px;height:32px;border-radius:50%;border:none;cursor:pointer;font-size:16px;line-height:1;display:flex;align-items:center;justify-content:center}',
      '#' + BAR_ID + ' .rpsi-bar-ok{background:rgba(201,169,97,.25);color:#e0cfa8}',
      '#' + BAR_ID + ' .rpsi-bar-no{background:rgba(194,80,80,.22);color:#e8a0a0}',
      '#' + BAR_ID + ' .rpsi-bar-text{opacity:.75;font-size:12px;max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '#' + BAR_ID + ' .rpsi-bar-btn{height:32px;padding:0 12px;border-radius:16px;border:1px solid rgba(201,169,97,.35);background:rgba(255,255,255,.06);color:#e4e4e7;cursor:pointer;font-size:12px;font-family:inherit}',
      '#' + BAR_ID + ' .rpsi-bar-btn.on{background:rgba(201,169,97,.32);color:#f2e6c4;border-color:rgba(201,169,97,.75)}',
      '.rpsi-pickable.rpsi-anchor{box-shadow:0 0 0 2px #c9a961!important;background:rgba(201,169,97,.3)!important}',
      '.rpsi-pickable{touch-action:manipulation}',
      '#' + BAR_ID + ' button{touch-action:manipulation}',

      // 弹窗
      '#' + MODAL_ID + '{position:fixed;inset:0;z-index:2147483001;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.62)}',
      '#' + MODAL_ID + '[hidden]{display:none}',
      '#' + MODAL_ID + ' .rpsi-box{width:min(820px,92vw);overflow:visible;border-radius:14px;background:#0d0c08;border:1px solid rgba(201,169,97,.32);box-shadow:0 16px 48px rgba(0,0,0,.7),0 0 0 1px rgba(201,169,97,.08);color:#e8e3d8;font-size:13px}',
      '#' + MODAL_ID + ' .rpsi-head{display:flex;align-items:center;justify-content:space-between;padding:12px 16px;border-bottom:1px solid rgba(201,169,97,.22)}',
      '#' + MODAL_ID + ' .rpsi-tabs{display:flex;gap:6px}',
      '#' + MODAL_ID + ' .rpsi-tab{background:none;border:1px solid transparent;color:rgba(220,220,226,.6);font-family:inherit;font-size:13px;padding:4px 14px;border-radius:7px;cursor:pointer}',
      '#' + MODAL_ID + ' .rpsi-tab.on{color:#e0cfa8;background:rgba(201,169,97,.16);border-color:rgba(201,169,97,.4)}',
      '#' + MODAL_ID + ' .rpsi-x{background:none;border:none;color:inherit;font-size:20px;cursor:pointer;opacity:.7;line-height:1}',
      '#' + MODAL_ID + ' .rpsi-body{display:flex;flex-direction:column;gap:16px;padding:16px}',
      '#' + MODAL_ID + ' .rpsi-top{display:flex;gap:16px;align-items:flex-start}.rpsi-left{flex:1;min-width:0;display:flex;flex-direction:column;gap:12px}',
      '#' + MODAL_ID + ' .rpsi-right{width:270px;flex:none;max-height:76vh;overflow-y:auto;padding-right:2px}',
      '#' + MODAL_ID + ' .rpsi-preview-wrap{border-radius:10px;overflow:auto;min-height:420px;max-height:72vh;border:1px solid rgba(255,255,255,.12);background:#111;min-height:140px}',
      '#' + MODAL_ID + ' .rpsi-section-title{font-size:11px;opacity:.45;margin:6px 0 6px;padding-bottom:3px;border-bottom:1px solid rgba(255,255,255,.08)}',
      '#' + MODAL_ID + ' .rpsi-btn-row{display:flex;gap:8px}',
      '#' + MODAL_ID + ' .rpsi-btn-row .rpsi-btn{flex:1}',
      '#rpsi-win-text .rpsi-btn,#rpsi-win-image .rpsi-btn{background:rgba(255,255,255,.1)!important;border-color:rgba(255,255,255,.22)!important;color:#e8e3d8!important;padding:6px 10px;font-size:12px;border-radius:6px;cursor:pointer;font-family:inherit}',
      '#rpsi-win-text .rpsi-btn:hover,#rpsi-win-image .rpsi-btn:hover{background:rgba(201,169,97,.24)!important;border-color:rgba(201,169,97,.5)!important;color:#f0e4c8!important}',
      '#rpsi-win-text .rpsi-btn.primary,#rpsi-win-image .rpsi-btn.primary{background:rgba(201,169,97,.28)!important;border-color:rgba(201,169,97,.55)!important;color:#f2e6c4!important}',
      '#rpsi-win-text .rpsi-file-label,#rpsi-win-image .rpsi-file-label{color:#e8e3d8!important;border-color:rgba(201,169,97,.5)!important}',
      '#' + MODAL_ID + ' .rpsi-border-swatches{display:flex;gap:6px}',
      '#' + MODAL_ID + ' .rpsi-swatch{width:26px;height:26px;border-radius:50%;border:2px solid rgba(255,255,255,.25);cursor:pointer;padding:0}',
      '#' + MODAL_ID + ' .rpsi-swatch.on{border-color:#c9a961;box-shadow:0 0 0 2px rgba(201,169,97,.35)}',      '#' + MODAL_ID + ' .rpsi-thumb-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:7px}',
      '#' + MODAL_ID + ' .rpsi-thumb-cell{position:relative;aspect-ratio:1;border-radius:6px;overflow:hidden;border:2px solid transparent;cursor:pointer;background:#000}',
      '#' + MODAL_ID + ' .rpsi-thumb-cell.cur{border-color:#c9a961}',
      '#' + MODAL_ID + ' .rpsi-thumb-cell img{width:100%;height:100%;object-fit:cover;display:block}',
      '#' + MODAL_ID + ' .rpsi-thumb-del{position:absolute;top:2px;right:2px;width:16px;height:16px;border-radius:50%;border:none;background:rgba(0,0,0,.75);color:#e8a0a0;font-size:12px;line-height:1;cursor:pointer;padding:0;display:flex;align-items:center;justify-content:center}',
      '#' + MODAL_ID + ' .rpsi-thumb-del:hover{background:rgba(194,80,80,.9);color:#fff}',
      '#' + MODAL_ID + ' .rpsi-thumb-pager{display:flex;align-items:center;justify-content:center;gap:8px;margin-top:6px;font-size:11px;opacity:.75}',
      '#' + MODAL_ID + ' .rpsi-thumb-pager button{background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.14);color:inherit;border-radius:4px;cursor:pointer;padding:0 7px;font-size:13px;line-height:1.4}',
      '#' + MODAL_ID + ' .rpsi-thumb-pager button:disabled{opacity:.3;cursor:default}',      '#' + MODAL_ID + ' .rpsi-bg-thumb-wrap{margin-top:7px}',
      '#' + MODAL_ID + ' .rpsi-bg-thumb{position:relative;width:64px;height:64px;border-radius:6px;overflow:hidden;border:1px solid rgba(201,169,97,.4)}',
      '#' + MODAL_ID + ' .rpsi-bg-thumb-img{width:100%;height:100%;object-fit:cover;display:block}',
      '#' + MODAL_ID + ' .rpsi-bg-del{position:absolute;top:2px;right:2px;width:20px;height:20px;border-radius:50%;border:none;background:rgba(0,0,0,.72);color:#e8a0a0;font-size:11px;cursor:pointer;display:flex;align-items:center;justify-content:center;padding:0;line-height:1}',
      '#' + MODAL_ID + ' .rpsi-bg-del:hover{background:rgba(194,80,80,.85);color:#fff}',      '#' + MODAL_ID + ' .rpsi-adv-inline{display:none;padding:12px 14px;border-radius:8px;background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.08);flex:1 1 auto;min-height:280px;overflow-y:auto}',
      '#' + MODAL_ID + ' .rpsi-adv-inline.open{display:block}',
      '#' + MODAL_ID + ' .rpsi-adv-tabs{display:flex;gap:6px;margin-bottom:10px}',
      '#' + MODAL_ID + ' .rpsi-adv-tab{flex:1;background:rgba(0,0,0,.4);border:1px solid rgba(255,255,255,.1);color:rgba(220,220,226,.55);font-family:inherit;font-size:12px;padding:4px 0;border-radius:6px;cursor:pointer}',
      '#' + MODAL_ID + ' .rpsi-adv-tab.on{color:#e0cfa8;background:rgba(201,169,97,.18);border-color:rgba(201,169,97,.45)}',
      '#' + MODAL_ID + ' .rpsi-seg-adv{display:inline-flex;padding:2px;border-radius:7px;background:rgba(0,0,0,.4);border:1px solid rgba(255,255,255,.1)}',
      '#' + MODAL_ID + ' .rpsi-seg-adv button{background:none;border:none;color:rgba(220,220,226,.5);font-family:inherit;font-size:12px;padding:2px 12px;border-radius:5px;cursor:pointer}',
      '#' + MODAL_ID + ' .rpsi-seg-adv button.on{color:#e0cfa8;background:rgba(201,169,97,.18)}',
      '#' + MODAL_ID + ' input[type=range]{width:100%;accent-color:#c9a961}',
      '#' + MODAL_ID + ' .rpsi-adv-disabled{flex:1;display:flex;align-items:center;justify-content:center;text-align:center;opacity:.4;font-size:12px;line-height:1.9;padding:20px}',      '#' + MODAL_ID + ' canvas{display:block;max-width:100%}',
      '#rp-share-image-modal .rpsi-size-label{font-size:11px;opacity:.5;margin-bottom:6px}',
      '#' + MODAL_ID + ' .rpsi-group{margin-bottom:13px}',
      '#' + MODAL_ID + ' .rpsi-label{font-size:12px;opacity:.62;margin-bottom:6px}',
      '#' + MODAL_ID + ' .rpsi-seg{display:inline-flex;padding:2px;border-radius:8px;background:rgba(0,0,0,.4);border:1px solid rgba(255,255,255,.1);flex-wrap:wrap}',
      '#' + MODAL_ID + ' .rpsi-seg button{background:none;border:none;color:rgba(220,220,226,.55);font-family:inherit;font-size:12px;padding:3px 10px;border-radius:6px;cursor:pointer}',
      '#' + MODAL_ID + ' .rpsi-seg button.on{color:#e0cfa8;background:rgba(201,169,97,.18);box-shadow:inset 0 0 0 1px rgba(201,169,97,.45)}',
      '#' + MODAL_ID + ' input[type=text],' + '#' + MODAL_ID + ' select{' +
        'width:100%;background:rgba(0,0,0,.35);border:1px solid rgba(255,255,255,.12);color:inherit;border-radius:6px;padding:5px 8px;font-size:12px;font-family:inherit}',
      // 数字框做成短而居中的样式，不要太长
      '#' + MODAL_ID + ' input[type=number]{width:88px;max-width:100%;background:rgba(0,0,0,.5);border:1px solid rgba(255,255,255,.16);color:inherit;border-radius:16px;padding:4px 10px;font-size:12px;font-family:inherit;text-align:center;appearance:textfield;-moz-appearance:textfield}',
      '#' + MODAL_ID + ' input[type=number]::-webkit-outer-spin-button,' + '#' + MODAL_ID + ' input[type=number]::-webkit-inner-spin-button{-webkit-appearance:none;margin:0}',
      // 详细设置里的数字与标签并排显示
      '#' + MODAL_ID + ' .rpsi-names-list{max-height:120px;overflow-y:auto;padding-right:4px;scrollbar-width:thin}',
      '#' + MODAL_ID + ' .rpsi-name-row{display:flex;gap:5px;margin-bottom:5px;align-items:center}',
      '#' + MODAL_ID + ' .rpsi-name-input{flex:1;min-width:0;background:rgba(0,0,0,.4);border:1px solid rgba(255,255,255,.12);color:inherit;border-radius:5px;padding:3px 7px;font-size:12px;font-family:inherit}',
      '#' + MODAL_ID + ' .rpsi-name-del{flex:none;width:22px;height:22px;border-radius:4px;border:none;background:rgba(255,255,255,.08);color:#e8a0a0;cursor:pointer;font-size:11px;padding:0}',
      '#' + MODAL_ID + ' .rpsi-name-del:hover{background:rgba(194,80,80,.55);color:#fff}',
      '#' + MODAL_ID + ' .rpsi-names-empty{font-size:11px;opacity:.35;padding:3px 0}',      '#' + MODAL_ID + ' .rpsi-adv-full{width:100%}',
      '#' + MODAL_ID + ' .rpsi-adv-full .rpsi-adv-inline{display:block!important;width:100%;max-height:none;overflow:visible}',      '#' + MODAL_ID + ' .rpsi-tools{display:flex;gap:8px;margin-top:14px;padding-top:12px;border-top:1px solid rgba(255,255,255,.08);flex-wrap:wrap}',
      '#' + MODAL_ID + ' .rpsi-tool{width:38px;height:38px;flex:none;display:flex;align-items:center;justify-content:center;border-radius:8px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.05);color:rgba(230,230,235,.85);font-family:inherit;font-size:15px;font-weight:600;cursor:pointer;transition:background .15s,color .15s}',
      '#' + MODAL_ID + ' .rpsi-tool:hover{background:rgba(201,169,97,.18);color:#e0cfa8;border-color:rgba(201,169,97,.45)}',
      '.rpsi-win{position:fixed;z-index:2147483010;width:320px;max-height:76vh;display:flex;flex-direction:column;border-radius:12px;background:#0d0c08;border:1px solid rgba(201,169,97,.4);box-shadow:0 16px 48px rgba(0,0,0,.8);color:#e8e3d8;font-family:inherit;font-size:13px}',
      '.rpsi-win-head{display:flex;align-items:center;justify-content:space-between;padding:9px 14px;border-bottom:1px solid rgba(201,169,97,.22);cursor:move;user-select:none;font-weight:600;font-size:13px;color:#e0cfa8}',
      '.rpsi-win-x{background:none;border:none;color:inherit;font-size:18px;line-height:1;cursor:pointer;opacity:.7}',
      '.rpsi-win-x:hover{opacity:1}',
      '.rpsi-win-body{padding:12px 14px;overflow-y:auto;flex:1;min-height:0}',
      '#' + MODAL_ID + ' .rpsi-adv-title{font-size:12px;opacity:.5;margin-bottom:10px}',
      '#' + MODAL_ID + ' .rpsi-adv-cols{display:grid;grid-template-columns:1fr 1fr;gap:0 16px;height:100%}',
      '#' + MODAL_ID + ' .rpsi-adv-col{min-width:0;display:flex;flex-direction:column}',
      '#' + MODAL_ID + ' .rpsi-adv-col:nth-child(2){border-left:1px solid rgba(255,255,255,.12);padding-left:16px}',
      '#' + MODAL_ID + ' .rpsi-col-head{font-size:12px;color:#e0cfa8;margin-bottom:8px;font-weight:600}',      '#' + MODAL_ID + ' .rpsi-adv-inner .rpsi-adv-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px 12px}',
      '#' + MODAL_ID + ' .rpsi-slider-row{display:flex;align-items:center;gap:6px;margin-bottom:8px}',
      '#' + MODAL_ID + ' .rpsi-slider-label{font-size:12px;opacity:.6;flex:none;min-width:52px}',
      '#' + MODAL_ID + ' .rpsi-slider{flex:1;min-width:0;height:14px;accent-color:#c9a961;cursor:pointer}',
      '#' + MODAL_ID + ' .rpsi-slider-num{width:48px!important;flex:none}',
      '#' + MODAL_ID + ' .rpsi-slider-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px}',
      '#' + MODAL_ID + ' .rpsi-slider-head .rpsi-label{margin-bottom:0}',
      '#' + MODAL_ID + ' .rpsi-slider{width:100%;height:16px;background:transparent;accent-color:#c9a961;cursor:pointer;display:block}',      '#' + MODAL_ID + ' .rpsi-adv-row{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px}',
      '#' + MODAL_ID + ' .rpsi-adv-row .rpsi-label{margin-bottom:0;flex:none}',
      '#' + MODAL_ID + ' input[type=color]{width:100%;height:30px;background:none;border:1px solid rgba(255,255,255,.12);border-radius:6px;cursor:pointer}',
      '#' + MODAL_ID + ' .rpsi-row2{display:flex;gap:8px}',
      '#' + MODAL_ID + ' .rpsi-row2 > *{flex:1}',
      '#' + MODAL_ID + ' .rpsi-file-label{display:block;padding:6px 10px;text-align:center;border-radius:6px;border:1px dashed rgba(255,255,255,.24);background:rgba(255,255,255,.05);font-size:12px;cursor:pointer;margin-top:6px}',
      '#' + MODAL_ID + ' .rpsi-file-label:hover{background:rgba(255,255,255,.1)}',
      '#' + MODAL_ID + ' .rpsi-file-label input{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none}',
      '#' + MODAL_ID + ' .rpsi-hidden{display:none!important}',
      '#' + MODAL_ID + ' .rpsi-hint{font-size:11px;opacity:.45;margin-top:4px;line-height:1.5}',
      '#' + MODAL_ID + ' .rpsi-actions{display:flex;gap:8px;justify-content:flex-end;padding:12px 16px;border-top:1px solid rgba(201,169,97,.22);flex-wrap:wrap}',
      '#' + MODAL_ID + ' .rpsi-btn{padding:6px 16px;border-radius:7px;font-size:13px;font-family:inherit;cursor:pointer;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.07);color:inherit}',
      '#' + MODAL_ID + ' .rpsi-btn:hover{background:rgba(255,255,255,.13)}',
      '#' + MODAL_ID + ' .rpsi-btn.primary{background:rgba(201,169,97,.22);border-color:rgba(201,169,97,.5);color:#e0cfa8}',
      '#' + MODAL_ID + ' .rpsi-btn.primary:hover{background:rgba(201,169,97,.32)}',
      '#' + MODAL_ID + ' .rpsi-empty{padding:44px 16px;text-align:center;opacity:.55;font-size:13px;line-height:1.9}',
      '#' + MODAL_ID + ' .rpsi-fav-list{max-height:60vh;overflow:auto}',
      '#' + MODAL_ID + ' .rpsi-fav-toolbar{display:flex;gap:8px;align-items:center;margin-bottom:12px}',
      '#' + MODAL_ID + ' .rpsi-fav-toolbar select{flex:1;width:auto}',
      '#' + MODAL_ID + ' .rpsi-fav{border:1px solid rgba(255,255,255,.1);border-radius:9px;padding:10px 12px;margin-bottom:9px;background:rgba(255,255,255,.03)}',
      '#' + MODAL_ID + ' .rpsi-fav-top{display:flex;align-items:center;gap:8px;cursor:pointer}',
      '#' + MODAL_ID + ' .rpsi-fav-top input[type=checkbox]{width:14px;height:14px;flex:none;cursor:pointer;accent-color:#c9a961}',
      '#' + MODAL_ID + ' .rpsi-fav-name{font-weight:600;font-size:13px;flex:none;cursor:pointer}',
      '#' + MODAL_ID + ' .rpsi-fav-name::before{content:"▸ ";opacity:.5}',
      '#' + MODAL_ID + ' .rpsi-fav.open .rpsi-fav-name::before{content:"▾ "}',
      '#' + MODAL_ID + ' .rpsi-fav-outline{font-size:11px;opacity:.42;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}',
      '#' + MODAL_ID + ' .rpsi-fav.open .rpsi-fav-outline{display:none}',
      '#' + MODAL_ID + ' .rpsi-fav-tools{display:flex;gap:4px;flex:none}',
      '#' + MODAL_ID + ' .rpsi-fav-icon{background:none;border:none;cursor:pointer;color:inherit;opacity:.5;font-size:13px;padding:2px 4px;line-height:1;border-radius:4px}',
      '#' + MODAL_ID + ' .rpsi-fav-icon:hover{opacity:1;background:rgba(255,255,255,.12)}',
      '#' + MODAL_ID + ' .rpsi-fav-icon.danger:hover{background:rgba(194,80,80,.25)}',
      '#' + MODAL_ID + ' .rpsi-fav.checked{border-color:rgba(201,169,97,.5);background:rgba(201,169,97,.07)}',
      '#' + MODAL_ID + ' .rpsi-fav-body{font-size:13px;opacity:.92;line-height:1.9;white-space:pre-wrap;word-break:break-word;margin:8px 0;padding:10px 12px;border-radius:6px;background:rgba(0,0,0,.32);max-height:440px;overflow:auto}',
      '#' + MODAL_ID + ' .rpsi-fav-body.folded{display:none}',
      '#' + MODAL_ID + ' .rpsi-fav-acts{display:flex;gap:7px;margin-top:2px}',
      '#' + MODAL_ID + ' .rpsi-mini{padding:3px 10px;border-radius:6px;font-size:12px;font-family:inherit;cursor:pointer;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.06);color:inherit}',
      '#' + MODAL_ID + ' .rpsi-mini:hover{background:rgba(255,255,255,.12)}',
      '#' + MODAL_ID + ' .rpsi-mini.danger{border-color:rgba(194,80,80,.4);color:#e8a0a0}',

      // 详细设置浮层
      '#rp-share-adv{position:fixed;z-index:2147483003;right:24px;top:50%;transform:translateY(-50%);width:260px;max-height:80vh;overflow:auto;border-radius:12px;background:#0d0c08;border:1px solid rgba(201,169,97,.35);box-shadow:0 12px 40px rgba(0,0,0,.7);color:#e8e3d8;font-size:13px;font-family:inherit}',
      '#rp-share-adv.rpsi-hidden{display:none}',
      '#rp-share-adv .rpsi-adv-head{display:flex;align-items:center;justify-content:space-between;padding:10px 14px;border-bottom:1px solid rgba(201,169,97,.22);font-weight:600}',
      '#rp-share-adv .rpsi-adv-head .rpsi-x{background:none;border:none;color:inherit;font-size:18px;cursor:pointer;opacity:.7;line-height:1}',
      '#rp-share-adv .rpsi-adv-body{padding:12px 14px}',
      '#rp-share-adv .rpsi-group{margin-bottom:12px}',
      '#rp-share-adv .rpsi-label{font-size:12px;opacity:.62;margin-bottom:5px}',
      '#rp-share-adv input[type=number],#rp-share-adv select{width:100%;background:rgba(0,0,0,.4);border:1px solid rgba(255,255,255,.12);color:inherit;border-radius:6px;padding:4px 8px;font-size:12px;font-family:inherit}',
      '#rp-share-adv .rpsi-file-label{display:block;padding:5px 9px;text-align:center;border-radius:6px;border:1px dashed rgba(201,169,97,.35);background:rgba(201,169,97,.06);font-size:12px;cursor:pointer;margin-top:6px}',
      '#rp-share-adv .rpsi-file-label input{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none}',
      '#rp-share-adv .rpsi-hint{font-size:11px;opacity:.45;margin-top:4px;line-height:1.5}',

      // 内部输入 / 确认弹窗
      '#rp-share-ask{position:fixed;inset:0;z-index:2147483004;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.66)}',
      '#rp-share-ask .rpsi-ask-box{width:min(560px,92vw);border-radius:12px;background:#0d0c08;border:1px solid rgba(201,169,97,.4);box-shadow:0 16px 48px rgba(0,0,0,.75);color:#e8e3d8;font-family:inherit;font-size:13px;padding:16px}',
      '#rp-share-ask .rpsi-ask-title{font-size:14px;font-weight:600;margin-bottom:14px;color:#e0cfa8}',
      '#rp-share-ask .rpsi-ask-field{display:block;margin-bottom:11px}',
      '#rp-share-ask .rpsi-ask-field span{display:block;font-size:12px;opacity:.62;margin-bottom:5px}',
      '#rp-share-ask .rpsi-ask-field input,#rp-share-ask .rpsi-ask-field textarea{width:100%;background:rgba(0,0,0,.45);border:1px solid rgba(255,255,255,.14);color:inherit;border-radius:6px;padding:6px 9px;font-size:13px;font-family:inherit;box-sizing:border-box}',
      '#rp-share-ask .rpsi-ask-field textarea{resize:vertical;line-height:1.7;min-height:140px}',
      '#rp-share-ask .rpsi-ask-field input:focus{outline:none;border-color:rgba(201,169,97,.6)}',
      '#rp-share-ask .rpsi-ask-actions{display:flex;gap:8px;justify-content:flex-end;margin-top:16px}',
      '#rp-share-ask .rpsi-btn{padding:5px 16px;border-radius:7px;font-size:13px;font-family:inherit;cursor:pointer;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.07);color:inherit}',
      '#rp-share-ask .rpsi-btn.primary{background:rgba(201,169,97,.24);border-color:rgba(201,169,97,.55);color:#e0cfa8}',

      // 收藏详情小窗
      '#rp-share-detail{position:fixed;inset:0;z-index:2147483005;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.7)}',
      '#rp-share-detail .rpsi-det-box{width:min(680px,92vw);max-height:86vh;display:flex;flex-direction:column;border-radius:12px;background:#0d0c08;border:1px solid rgba(201,169,97,.35);box-shadow:0 16px 48px rgba(0,0,0,.8);color:#e8e3d8;font-family:inherit;font-size:13px}',
      '#rp-share-detail .rpsi-det-head{display:flex;align-items:center;justify-content:space-between;padding:12px 16px;border-bottom:1px solid rgba(201,169,97,.2)}',
      '#rp-share-detail .rpsi-det-title{font-weight:600;font-size:14px;color:#e0cfa8}',
      '#rp-share-detail .rpsi-det-x{background:none;border:none;color:inherit;font-size:20px;cursor:pointer;opacity:.7;line-height:1}',
      '#rp-share-detail .rpsi-det-body{padding:16px;overflow-y:auto;line-height:1.9;white-space:pre-wrap;word-break:break-word;font-size:13px;flex:1}',
      '#rp-share-detail .rpsi-det-foot{display:flex;align-items:center;justify-content:space-between;padding:10px 16px;border-top:1px solid rgba(201,169,97,.2);font-size:11px;opacity:.7}',
      '#rp-share-detail .rpsi-btn{padding:5px 14px;border-radius:7px;font-size:12px;font-family:inherit;cursor:pointer;border:1px solid rgba(201,169,97,.5);background:rgba(201,169,97,.2);color:#e0cfa8}',      '@media (max-width:760px){#' + MODAL_ID + ' .rpsi-body{flex-direction:column}#' + MODAL_ID + ' .rpsi-right{width:auto}}',
      '@media (max-width:640px){#' + ROOT_ID + '{right:10px;bottom:auto;top:35vh}}',
      // 【改版】手机适配：面板单列、按钮加大、选段条放得下、设置窗不溢出
      '@media (max-width:700px){' +
      '#' + MODAL_ID + ' .rpsi-box{width:97vw;max-height:94vh;overflow-y:auto}' +
      '#' + MODAL_ID + ' .rpsi-top{flex-direction:column}' +
      '#' + MODAL_ID + ' .rpsi-right{width:100%}' +
      '#' + MODAL_ID + ' .rpsi-body{padding:12px;gap:12px}' +
      '#' + MODAL_ID + ' .rpsi-preview-wrap{min-height:180px;max-height:48vh}' +
      '#' + MODAL_ID + ' .rpsi-actions .rpsi-btn{flex:1;padding:10px 4px}' +
      '#' + MODAL_ID + ' .rpsi-adv-cols{grid-template-columns:1fr}' +
      '#' + MODAL_ID + ' .rpsi-adv-col:nth-child(2){border-left:none;padding-left:0}' +
      '.rpsi-win{width:94vw;max-height:84vh}' +
      '#rp-share-adv{width:min(300px,94vw);right:3vw}' +
      '#' + BAR_ID + '{max-width:96vw;flex-wrap:wrap;justify-content:center}' +
      '#' + BAR_ID + ' .rpsi-bar-text{max-width:56vw}' +
      '#' + BAR_ID + ' .rpsi-bar-ok,#' + BAR_ID + ' .rpsi-bar-no{width:38px;height:38px}' +
      'body.rpsi-selecting .rpsi-pickable{padding:3px 1px}' +
      '}',
    ].join('\n');

    var el = document.createElement('style');
    el.id = ROOT_ID + '-style';
    el.textContent = css;
    document.head.appendChild(el);
  }

  /* ============================================================ 字号字体 */

  function currentFontCss() {
    if (settings.fontFamily === 'uploaded' && customFontCssUrl) {
      return '"RpsiCustom",' + FREE_FONTS[0].css;
    }
    for (var i = 0; i < FREE_FONTS.length; i++) {
      if (FREE_FONTS[i].id === settings.fontFamily) return FREE_FONTS[i].css;
    }
    return FREE_FONTS[0].css;
  }

  /* ============================================================ 画图 */

  function canvasSize() {
    // 默认就是竖向，高度随内容增长
    if (settings.layout === 'custom') {
      return {
        w: Math.max(320, Math.min(4000, Math.round(settings.customW) || 1080)),
        h: Math.max(320, Math.min(6000, Math.round(settings.customH) || 1440)),
      };
    }
    return { w: 1080, h: 1440 };
  }

  function getBgGradient(theme, w, h, ctx) {
    if (theme === 'night') {
      var g1 = ctx.createLinearGradient(0, 0, 0, h);
      g1.addColorStop(0, '#1f2328');
      g1.addColorStop(1, '#272b31');
      return g1;
    }
    var g2 = ctx.createLinearGradient(0, 0, 0, h);
    g2.addColorStop(0, '#f3ecd9');
    g2.addColorStop(1, '#efe4cb');
    return g2;
  }

  /**
   * 把分享篮里的段落画到画布上。
   * 支持一列 / 两列；两列时按段落顺序轮流分到左右两侧。
   */
  function renderCanvas(canvas, bgImage, texts) {
    var size = canvasSize();
    canvas.width = size.w;

    var ctx = canvas.getContext('2d');
    var pad = settings.padding;
    var fontSize = settings.fontSize;
    var lineH = Math.round(fontSize * settings.lineHeight);
    var gap = Math.round(lineH * settings.paragraphGap);
    var font = fontSize + 'px ' + currentFontCss();
    var letterSpacing = settings.letterSpacing || 0;

    var colCount = 1; // 只支持一列，两列方案已移除
    var colGap = colCount === 2 ? Math.round(pad * 1.2) : 0;
    var colWidth = Math.floor((size.w - pad * 2 - colGap * (colCount - 1)) / colCount);

    ctx.font = font;

    // 把文本按段落拆开，再分配到各列
    var blocks = [];
    for (var i = 0; i < texts.length; i++) {
      blocks.push({ id: texts[i].id, text: texts[i].text });
    }

    var columns = [];
    for (var c = 0; c < colCount; c++) columns.push([]);

    if (colCount === 1) {
      columns[0] = blocks;
    } else {
      // 两列：按累计字数切分，让左右高度接近，避免一边写满一边空着
      var totalChars = 0;
      blocks.forEach(function (b) {
        totalChars += String(b.text).length;
      });
      var half = totalChars / 2;
      var acc = 0;
      var splitAt = 0;
      for (var bi2 = 0; bi2 < blocks.length; bi2++) {
        acc += String(blocks[bi2].text).length;
        splitAt = bi2 + 1;
        if (acc >= half) break;
      }
      // 至少给第一列留一段，避免空列
      splitAt = Math.max(1, Math.min(splitAt, blocks.length - 1));
      columns[0] = blocks.slice(0, splitAt);
      columns[1] = blocks.slice(splitAt);
    }

    // 逐列排版并量高
    var rendered = [];
    for (var ci = 0; ci < colCount; ci++) {
      var lines = [];
      var colBlocks = columns[ci];
      for (var bi = 0; bi < colBlocks.length; bi++) {
        var paras = String(colBlocks[bi].text).split(/\n+/);
        for (var pi = 0; pi < paras.length; pi++) {
          var wrapped = wrapText(ctx, paras[pi], colWidth, letterSpacing);
          for (var wi = 0; wi < wrapped.length; wi++) {
            lines.push({ text: wrapped[wi], h: lineH });
          }
          if (pi < paras.length - 1) lines.push({ text: '', h: gap });
        }
        if (bi < colBlocks.length - 1) lines.push({ text: '', h: gap });
      }
      rendered.push(lines);
    }

    var maxColH = 0;
    for (var r = 0; r < rendered.length; r++) {
      var hSum = 0;
      for (var l = 0; l < rendered[r].length; l++) hSum += rendered[r][l].h;
      if (hSum > maxColH) maxColH = hSum;
    }

    // 【改版】开卡名时在顶部留一条标题带，正文整体下移，不再贴着第一行
    var titleName = settings.showCardName === 'yes' ? cardNameForImage() : '';
    var titleH = titleName ? Math.round(fontSize * 0.62) + 18 : 0;

    var contentH = maxColH + pad * 2 + titleH;
    var minH = settings.layout === 'custom' ? size.h : 560;
    var h = Math.max(minH, contentH);
    canvas.height = h;

    // 背景
    console.log('[RP分享图] 绘制背景检查 - theme:', settings.theme, '有图:', !!customBgImg);
    if (settings.theme === 'custom' && bgImage) {
      var scale = Math.max(canvas.width / bgImage.width, h / bgImage.height);
      // 玩家自定义的缩放与位移
      var zoomX = (settings.imageScaleX || 100) / 100;
      var zoomY = (settings.imageScaleY || 100) / 100;
      var dw = bgImage.width * scale * zoomX;
      var dh = bgImage.height * scale * zoomY;
      var dx = (canvas.width - dw) / 2 + ((settings.imageX || 0) / 100) * canvas.width * 0.5;
      var dy = (h - dh) / 2 + ((settings.imageY || 0) / 100) * h * 0.5;
      // 明暗度与模糊度只作用于背景图。用 save/restore 包住，
      // 保证滤镜不会残留到后面的文字绘制上。
      var bright = Math.max(30, Math.min(150, settings.imageBrightness || 100)) / 100;
      var blurPx = Math.max(0, Math.min(20, settings.imageBlur || 0));
      ctx.save();
      // 只有确实需要调整时才设滤镜，避免它干扰正常绘制
      if (bright !== 1 || blurPx > 0) {
        try {
          ctx.filter = 'brightness(' + bright + ') blur(' + blurPx + 'px)';
        } catch (e) {
          ctx.filter = 'none';
        }
      }
      try {
        ctx.drawImage(bgImage, dx, dy, dw, dh);
      } catch (e2) {
        console.error('[RP分享图] 背景绘制失败', e2);
      }
      ctx.filter = 'none';
      ctx.restore();

      // 边框：横竖分别控制，都大于 0 就只有外框，各自描各自的方向
      var bH = settings.imageBorderH || 0;
      var bV = settings.imageBorderV || 0;
      if (bH > 0 || bV > 0) {
        ctx.save();
        ctx.fillStyle = settings.imageBorderColor || '#000000';
        if (bV > 0) {
          // 上下两条横边
          ctx.fillRect(0, 0, canvas.width, bV);
          ctx.fillRect(0, h - bV, canvas.width, bV);
        }
        if (bH > 0) {
          // 左右两条竖边
          ctx.fillRect(0, 0, bH, h);
          ctx.fillRect(canvas.width - bH, 0, bH, h);
        }
        ctx.restore();
      }
    } else if (settings.theme === 'custom') {
      ctx.fillStyle = settings.customBgColor || DEFAULTS.customBgColor;
      ctx.fillRect(0, 0, canvas.width, h);
    } else {
      ctx.fillStyle = getBgGradient(settings.theme, canvas.width, h, ctx);
      ctx.fillRect(0, 0, canvas.width, h);
    }

    // 【改版】左上角卡名小字（设置里开）：画在顶部预留的标题带里
    if (titleName) {
      ctx.save();
      var titleSize = Math.max(11, Math.round(fontSize * 0.62));
      ctx.font = titleSize + 'px ' + currentFontCss();
      ctx.fillStyle = settings.fontColor;
      ctx.globalAlpha = 0.72;
      ctx.textBaseline = 'top';
      ctx.fillText(titleName, pad, pad + Math.round((titleH - titleSize) / 2));
      ctx.restore();
    }

    // 文字
    ctx.font = font;
    ctx.fillStyle = settings.fontColor;
    ctx.textBaseline = 'top';

    for (var col = 0; col < rendered.length; col++) {
      var x = pad + col * (colWidth + colGap);
      var y = pad + titleH;
      var linesOfCol = rendered[col];
      for (var k = 0; k < linesOfCol.length; k++) {
        var item = linesOfCol[k];
        if (item.text === '') {
          y += item.h;
          continue;
        }
        drawLine(ctx, item.text, x, y, letterSpacing);
        y += item.h;
      }
    }
  }

  /** 单行绘制，支持字距 */
  function drawLine(ctx, text, x, y, letterSpacing) {
    var ow = settings.outlineWidth || 0;

    function paint(t, px, py) {
      if (ow > 0) {
        // 描边：先画粗的外轮廓，再画填充字
        ctx.save();
        ctx.lineWidth = ow * 2;
        ctx.strokeStyle = settings.outlineColor || '#000000';
        ctx.lineJoin = 'round';
        ctx.miterLimit = 2;
        ctx.strokeText(t, px, py);
        ctx.restore();
      }
      ctx.fillText(t, px, py);
    }

    if (!letterSpacing) {
      paint(text, x, y);
      return;
    }
    var cx = x;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      paint(ch, cx, y);
      cx += ctx.measureText(ch).width + letterSpacing;
    }
  }

  /** 按字符宽度换行，兼容中英文混排 */
  function wrapText(ctx, text, maxWidth, letterSpacing) {
    if (!text) return [''];
    var out = [];
    var line = '';
    var lineWidth = 0;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      var w = ctx.measureText(ch).width + (letterSpacing || 0);
      if (lineWidth + w > maxWidth && line !== '') {
        out.push(line);
        line = ch;
        lineWidth = w;
      } else {
        line += ch;
        lineWidth += w;
      }
    }
    if (line !== '') out.push(line);
    return out;
  }

  /* ============================================================ 名字屏蔽 */

  function parseNames(raw) {
    if (!raw) return [];
    return String(raw)
      .split(/[,，、\n]/)
      .map(function (s) {
        return s.trim();
      })
      .filter(function (s) {
        return s.length > 0;
      });
  }

  /** 渲染屏蔽名字列表：每条一个输入框，右侧垃圾桶 */
  function renderNameList() {
    var box = modalEl && modalEl.querySelector('.rpsi-names-list');
    if (!box) return;

    var names = parseNames(settings.maskNames);
    if (!names.length) {
      box.innerHTML = '<div class="rpsi-names-empty">还没有添加</div>';
      return;
    }

    box.innerHTML = names.map(function (n, i) {
      return (
        '<div class="rpsi-name-row">' +
        '<input type="text" class="rpsi-name-input" data-idx="' + i + '" value="' + String(n).replace(/"/g, '&quot;') + '" />' +
        '<button class="rpsi-name-del" type="button" data-idx="' + i + '" title="删除">🗑</button>' +
        '</div>'
      );
    }).join('');

    // 修改某条
    box.querySelectorAll('.rpsi-name-input').forEach(function (inp) {
      inp.addEventListener('change', function () {
        var arr = parseNames(settings.maskNames);
        arr[Number(inp.getAttribute('data-idx'))] = inp.value.trim();
        settings.maskNames = arr.filter(function (x) { return x; }).join(',');
        saveSettings();
        redraw();
      });
    });

    // 删除某条
    box.querySelectorAll('.rpsi-name-del').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var arr = parseNames(settings.maskNames);
        arr.splice(Number(btn.getAttribute('data-idx')), 1);
        settings.maskNames = arr.join(',');
        saveSettings();
        renderNameList();
        redraw();
      });
    });
  }

  function applyNameMask(text) {
    if (settings.nameMode === 'keep') return text;
    var names = parseNames(settings.maskNames);
    if (!names.length) return text;

    names.sort(function (a, b) {
      return b.length - a.length;
    });

    var out = text;
    for (var i = 0; i < names.length; i++) {
      var esc = names[i].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      var re = new RegExp(esc, 'g');
      if (settings.nameMode === 'replace') {
        out = out.replace(re, settings.replaceText || '●●●');
      } else {
        out = out.replace(re, function (m) {
          return '■'.repeat(m.length);
        });
      }
    }
    return out;
  }

  /* ============================================================ 选段模式 */

  var selectMode = false;
  var pendingSelection = null;
  // 【改版】区间选 / 整楼的状态
  var rangeMode = false;
  var rangeAnchor = null;
  var lastMesNode = null;

  function buildSelectBar() {
    if (document.getElementById(BAR_ID)) return;
    var bar = document.createElement('div');
    bar.id = BAR_ID;
    bar.innerHTML =
      '<span class="rpsi-bar-text">点一下要选的段落</span>' +
      '<button class="rpsi-bar-btn rpsi-bar-range" type="button" title="点两段，把中间一整段选上">区间</button>' +
      '<button class="rpsi-bar-btn rpsi-bar-all" type="button" title="把最近点过的这一楼全选上，再点一次整楼取消">整楼</button>' +
      '<button class="rpsi-bar-ok" type="button" title="完成">✔</button>' +
      '<button class="rpsi-bar-no" type="button" title="退出选段">✕</button>';
    document.body.appendChild(bar);

    bar.querySelector('.rpsi-bar-ok').addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      confirmSelection();
    });
    bar.querySelector('.rpsi-bar-no').addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      cancelSelection();
    });
    bar.querySelector('.rpsi-bar-range').addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      setRangeMode(!rangeMode);
      if (!rangeMode) setBarText('已退出区间模式，共 ' + picked.length + ' 段');
    });
    bar.querySelector('.rpsi-bar-all').addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      toggleWholeMessage();
    });
  }

  /** 进入选段模式时给正文加提示状态 */
  function enterSelectHighlight() {
    document.body.classList.add('rpsi-selecting');
  }

  function exitSelectHighlight() {
    document.body.classList.remove('rpsi-selecting');
    // 还原正文原始 HTML，去掉临时拆出来的 span
    restoreParagraphs();
  }

  function enterSelectMode(startMesNode) {
    // 已有选段时，重新开始会替换掉之前选的，先提醒一句
    if (picked.length > 0) {
      if (typeof toastr !== 'undefined') {
        toastr.info('已清空之前选的 ' + picked.length + ' 段，重新开始选择', '', { timeOut: 2000 });
      }
      picked = [];
      savePicked();
      updateBadge();
      refreshModalIfOpen();
    }

    selectMode = true;
    pendingSelection = null;
    enterSelectHighlight();
    resetRangeUi();
    // 【改版】只拆点相机的这一条，不再一次性拆全聊天（原版会卡死）
    if (startMesNode) markOneMessage(startMesNode);
    var bar = document.getElementById(BAR_ID);
    if (bar) {
      bar.querySelector('.rpsi-bar-text').textContent = startMesNode
        ? '点一下要选的句子'
        : '先点一下要选的那条消息，把它展开';
      bar.classList.add('on');
      bar.style.left = '50%';
      bar.style.transform = 'translateX(-50%)';
      bar.style.bottom = '24px';
      bar.style.top = 'auto';
    }
    var s = window.getSelection();
    if (s) s.removeAllRanges();
    if (typeof toastr !== 'undefined') {
      toastr.info('点一下要分享的段落，再点一次取消', '', { timeOut: 1800 });
    }
  }

  /**
   * 把消息正文拆成可单独点击的小段。
   *
   * 先按块级元素（段落、换行）拆，再对每块按中文句号、问号、感叹号、
   * 分号继续拆句，保证点到的是一句或者一小段，而不是整条消息。
   * 拆之前记下原始 HTML，退出选段时还原，避免破坏正文格式。
   */
  /** 【改版】只拆指定的一条消息：存档原 HTML 后拆成可点小段 */
  function markOneMessage(mesNode) {
    if (!mesNode) return;
    lastMesNode = mesNode;
    var box = mesNode.querySelector('.mes_text');
    if (!box) return;
    if (box.getAttribute('data-rpsi-marked') === '1') return;
    box.setAttribute('data-rpsi-marked', '1');
    box.setAttribute('data-rpsi-origin', box.innerHTML);
    splitIntoSegments(box);
  }

  /** 【改版】选段模式下点到还没拆的消息时，先拆那一条；已拆则返回 false */
  function ensureMarkedFromTarget(target) {
    if (!target || !target.closest) return false;
    var mesNode = target.closest('.mes[mesid]');
    if (!mesNode) return false;
    var box = mesNode.querySelector('.mes_text');
    if (!box) return false;
    if (box.getAttribute('data-rpsi-marked') === '1') return false;
    markOneMessage(mesNode);
    var bar = document.getElementById(BAR_ID);
    if (bar) {
      bar.querySelector('.rpsi-bar-text').textContent = '这条已展开，点一下要选的句子';
    }
    return true;
  }

  /** 退出选段模式：还原所有消息正文的原始 HTML */
  function restoreParagraphs() {
    var texts = document.querySelectorAll('.mes[mesid] .mes_text[data-rpsi-marked="1"]');
    for (var i = 0; i < texts.length; i++) {
      var box = texts[i];
      var origin = box.getAttribute('data-rpsi-origin');
      if (origin !== null) box.innerHTML = origin;
      box.removeAttribute('data-rpsi-marked');
      box.removeAttribute('data-rpsi-origin');
    }
  }

  /**
   * 【改版】提取一条消息里“眼睛能看到的文字”。
   *
   * 第一版改法用 textContent 取字，结果把藏起来的内容也全抓了
   * 出来：模块的其他页签、折叠层、隐藏块里的内部文字（后台日志、
   * 状态数据之类）全混进选段，看着还是像爆代码。
   * 这里改成遍历活 DOM，只收真正显示出来的文字：
   * 1. display:none / visibility:hidden / hidden 的整块跳过；
   * 2. iframe（酒馆把 html 模块渲染成的小页面）进它文档里同样
   *    按可见性取字；
   * 3. script/style 本来就不取；
   * 4. 没渲染的代码块若是 HTML 源码，解析后按内联样式取可见字；
   * 5. 换行和块级元素补换行，保证按行拆的效果和原来一致。
   * 代价：模块里没切到的页签、没展开的折叠层，文字不会被抓到，
   * 想选哪页先切到哪页、想选折叠里的先展开，再进选段。
   */
  function extractReadableText(container) {
    var out = [];
    walkVisible(container, out);
    return out.join('');
  }

  function walkVisible(node, out) {
    var kids = node.childNodes;
    for (var i = 0; i < kids.length; i++) {
      var child = kids[i];
      if (child.nodeType === 3) {
        out.push(child.nodeValue);
        continue;
      }
      if (child.nodeType !== 1) continue;
      var tag = child.tagName.toLowerCase();
      if (tag === 'script' || tag === 'style' || tag === 'noscript' || tag === 'template') continue;
      if (tag === 'br') {
        out.push('\n');
        continue;
      }
      if (tag === 'iframe') {
        try {
          var idoc = child.contentDocument;
          if (idoc && idoc.body) walkVisible(idoc.body, out);
        } catch (e) { /* 跨源读不到就跳过这个框 */ }
        out.push('\n');
        continue;
      }
      // 藏起来的整块跳过：hidden 属性、内联 display:none
      if (child.hidden) continue;
      var styleAttr = child.getAttribute ? child.getAttribute('style') || '' : '';
      if (/display\s*:\s*none/i.test(styleAttr) || /visibility\s*:\s*hidden/i.test(styleAttr)) continue;
      // 活 DOM 再查一遍计算样式（样式表里藏的靠这步拦）
      var doc = child.ownerDocument;
      var win = (doc && doc.defaultView) || window;
      var cs = null;
      try { cs = win.getComputedStyle(child); } catch (e) { cs = null; }
      if (cs && (cs.display === 'none' || cs.visibility === 'hidden' || cs.visibility === 'collapse')) continue;
      // <details> 折叠栏（思维链那种“思考了一会”）没展开时整块跳过：
      // 它的内容在浏览器里是靠折叠机制藏的，计算样式查不出来，必须单独拦
      if (tag === 'details' && !child.open) {
        out.push('\n');
        continue;
      }
      // 没渲染的 HTML 代码块：解析后取它渲染出的可见字
      if ((tag === 'pre' || tag === 'code') && looksLikeHtml(child.textContent || '')) {
        try {
          var parsed = new DOMParser().parseFromString(child.textContent || '', 'text/html');
          if (parsed && parsed.body) walkVisible(parsed.body, out);
        } catch (e) { /* 解析失败就当普通代码块处理 */ }
        out.push('\n');
        continue;
      }
      walkVisible(child, out);
      if (isBlockTag(tag)) out.push('\n');
    }
  }

  function isBlockTag(tag) {
    return /^(p|div|li|tr|h1|h2|h3|h4|h5|h6|section|article|blockquote|pre|table|ul|ol|summary)$/.test(tag);
  }

  function looksLikeHtml(txt) {
    if (!txt) return false;
    var t = txt.replace(/^\s+/, '');
    if (t.charAt(0) !== '<') return false;
    return /<(html|head|body|div|p|span|table|ul|ol|li|section|article|br|img|a|button|input|h[1-6])[\s>\/]/i.test(t) || /^<!DOCTYPE/i.test(t);
  }

  /**
   * 把正文按行拆成可单独点的小块。
   *
   * 只用换行符切，不按标点也不按自然段，
   * 每个小块用行内元素显示，一行放得下两个就会自动并排。
   */
  function splitIntoSegments(container) {
    var raw = extractReadableText(container);
    if (!raw.trim()) return;

    // 只按换行切，保留每一行
    var lines = raw.split(/\r?\n/).filter(function (s) {
      return s.trim().length > 0;
    });
    if (!lines.length) return;

    container.textContent = '';
    lines.forEach(function (line, idx) {
      var span = document.createElement('span');
      span.className = 'rpsi-pickable';
      span.textContent = line;
      container.appendChild(span);
      // 行之间用换行隔开，让每行独立成型
      if (idx < lines.length - 1) {
        container.appendChild(document.createElement('br'));
      }
    });
    // 【改版】给每段盖上它在本楼里的序号，出图按原文顺序排
    container.querySelectorAll('.rpsi-pickable').forEach(function (sp, i) {
      sp.setAttribute('data-rpsi-seq', i);
    });
  }

  /** 【改版】选中一段（已选则不变） */
  /** 【改版】已选段排序：先按楼层，再按段在本楼里的序号（原文顺序） */
  function sortPicked() {
    picked.sort(function (a, b) {
      return (a.id - b.id) || ((a.seq || 0) - (b.seq || 0));
    });
  }

  function pickSegment(el, id) {
    var text = (el.textContent || '').replace(/\r\n/g, '\n').trim();
    if (!text || el.classList.contains('rpsi-on')) return;
    el.classList.add('rpsi-on', 'rpsi-in-basket');
    var dup = picked.some(function (it) {
      return it.id === id && it.text === text;
    });
    if (!dup) {
      var seq = Number(el.getAttribute('data-rpsi-seq'));
      picked.push({ id: id, text: text, seq: isNaN(seq) ? 0 : seq });
      sortPicked();
    }
  }

  /** 【改版】取消一段 */
  function unpickSegment(el, id) {
    var text = (el.textContent || '').replace(/\r\n/g, '\n').trim();
    el.classList.remove('rpsi-on', 'rpsi-in-basket');
    picked = picked.filter(function (it) {
      return !(it.id === id && it.text === text);
    });
  }

  function setBarText(t) {
    var bar = document.getElementById(BAR_ID);
    if (bar) bar.querySelector('.rpsi-bar-text').textContent = t;
  }

  function clearAnchor() {
    if (rangeAnchor && rangeAnchor.el) rangeAnchor.el.classList.remove('rpsi-anchor');
    rangeAnchor = null;
  }

  function setRangeMode(on) {
    rangeMode = on;
    if (!on) clearAnchor();
    var bar = document.getElementById(BAR_ID);
    if (bar) {
      var btn = bar.querySelector('.rpsi-bar-range');
      if (btn) btn.classList.toggle('on', !!on);
    }
    if (on) setBarText('点区间的第一段');
  }

  function resetRangeUi() {
    if (rangeMode) setRangeMode(false);
    clearAnchor();
  }

  /** 【改版】区间选：第一次点定起点，第二次点把中间全选上（限同一楼内） */
  function handleRangeClick(el, mesNode, id) {
    var segs = Array.prototype.slice.call(mesNode.querySelectorAll('.rpsi-pickable'));
    var idx = segs.indexOf(el);
    if (idx < 0) return;
    if (!rangeAnchor || rangeAnchor.mesNode !== mesNode) {
      clearAnchor();
      rangeAnchor = { mesNode: mesNode, idx: idx, el: el };
      el.classList.add('rpsi-anchor');
      setBarText('已定起点，再点区间的最后一段');
      return;
    }
    var a = Math.min(rangeAnchor.idx, idx);
    var b = Math.max(rangeAnchor.idx, idx);
    for (var i = a; i <= b; i++) pickSegment(segs[i], id);
    setRangeMode(false);
    setBarText('区间选好了，共 ' + picked.length + ' 段');
  }

  /** 【改版】整楼：把最近点过的这一楼全选上；已全选则整楼取消 */
  function toggleWholeMessage() {
    if (!lastMesNode || !lastMesNode.isConnected) {
      setBarText('先点一下那一楼的正文');
      return;
    }
    markOneMessage(lastMesNode);
    var id = Number(lastMesNode.getAttribute('mesid'));
    var segs = lastMesNode.querySelectorAll('.rpsi-pickable');
    if (!segs.length) {
      setBarText('这一楼没有能选的文字');
      return;
    }
    var allOn = true;
    segs.forEach(function (el) {
      if (!el.classList.contains('rpsi-on')) allOn = false;
    });
    segs.forEach(function (el) {
      if (allOn) unpickSegment(el, id);
      else pickSegment(el, id);
    });
    savePicked();
    updateBadge();
    refreshModalIfOpen();
    setBarText(allOn ? '这一楼已取消，共 ' + picked.length + ' 段' : '这一楼全选上了，共 ' + picked.length + ' 段');
  }

  /**
   * 点击某一段：切换选中状态。
   * 选中时立即加入分享篮，取消时从分享篮移除。
   */
  function onParagraphClick(ev) {
    if (!selectMode) return;

    // 【改版】点到还没拆的消息：先拆这一条，这次点击不直接选中
    if (ensureMarkedFromTarget(ev.target)) {
      ev.preventDefault();
      ev.stopPropagation();
      return;
    }

    // 点到的可能是文本节点，没有 closest，先归一化到元素
    var hit = ev.target;
    if (hit && hit.nodeType === 3) hit = hit.parentElement;
    if (!hit || !hit.closest) return;

    // 优先取最内层的可点元素，避免外层容器把整条消息选中
    var el = hit.closest('.rpsi-pickable');
    if (!el) return;
    var inner = el.querySelector('.rpsi-pickable');
    if (inner) el = inner;

    // 点的是相机或确认条上的按钮，不处理
    if (ev.target.closest('.rpsi-cam')) return;

    ev.preventDefault();
    ev.stopPropagation();

    // 别让浏览器把这次点击当成开始拖选
    var sel = window.getSelection();
    if (sel) sel.removeAllRanges();

    var mesNode = el.closest('.mes[mesid]');
    if (!mesNode) return;
    var id = Number(mesNode.getAttribute('mesid'));
    if (isNaN(id)) return;

    var text = (el.textContent || '').replace(/\r\n/g, '\n').trim();
    if (!text) return;

    lastMesNode = mesNode;

    // 【改版】区间模式：这次点击交给区间逻辑
    if (rangeMode) {
      handleRangeClick(el, mesNode, id);
      savePicked();
      updateBadge();
      refreshModalIfOpen();
      return;
    }

    var on = el.classList.contains('rpsi-on');
    if (on) unpickSegment(el, id);
    else pickSegment(el, id);

    savePicked();
    updateBadge();
    refreshModalIfOpen();

    setBarText(on ? '已取消，共 ' + picked.length + ' 段' : '已选中，共 ' + picked.length + ' 段');
  }

  /**
   * 点 ✔ 表示选完了：退出选段模式，然后直接走收藏流程（起标题、存文件夹）。
   */
  function confirmSelection() {
    if (!picked.length) {
      if (typeof toastr !== 'undefined') toastr.info('还没有选中任何段落');
      return;
    }

    // 先退出选段模式，清掉绿底大括号
    selectMode = false;
    resetRangeUi();
    exitSelectHighlight();
    var bar = document.getElementById(BAR_ID);
    if (bar) bar.classList.remove('on');
    var s = window.getSelection();
    if (s) s.removeAllRanges();

    // 清掉段落上的选中标记
    document.querySelectorAll('.rpsi-pickable.rpsi-on').forEach(function (el) {
      el.classList.remove('rpsi-on', 'rpsi-in-basket');
    });

    // 选完了，开始起标题存收藏
    addFavorite();
  }

  function cancelSelection() {
    pendingSelection = null;
    selectMode = false;
    resetRangeUi();
    exitSelectHighlight();
    var bar = document.getElementById(BAR_ID);
    if (bar) bar.classList.remove('on');
    var s = window.getSelection();
    if (s) s.removeAllRanges();
  }

  /* ============================================================ 相机图标 */

  function decorateMessages() {
    var mesNodes = document.querySelectorAll('.mes[mesid]');
    // 调试用：确认找到几条消息。定位问题后可删掉这行。
    if (!decorateMessages.logged && mesNodes.length) {
      decorateMessages.logged = true;
      console.log('[RP分享图] 找到消息条数:', mesNodes.length);
    }
    for (var i = 0; i < mesNodes.length; i++) {
      var node = mesNodes[i];
      if (node.querySelector('.rpsi-cam')) continue;

      // 找消息右下角那排图标（... / 放大镜 / 铅笔）所在的容器，
      // 把相机插进去，让它跟那排图标并排，而不是另外挂一个位置
      var iconRow = findIconRow(node);
      if (!iconRow) continue;

      var cam = document.createElement('div');
      cam.className = 'rpsi-cam interactable';
      cam.title = '选这段做分享图';
      cam.innerHTML =
        '<svg viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/>' +
        '<circle cx="12" cy="13" r="4"/>' +
        '</svg>';

      // 插在那排图标的最右边，紧跟铅笔后面
      try {
        iconRow.appendChild(cam);
      } catch (e) {
        node.appendChild(cam);
      }
    }
  }

  /**
   * 定位消息里那排小图标。
   * 酒馆不同版本结构不同，这里按特征逐个尝试，取第一个能装下按钮的容器。
   */
  function findIconRow(node) {
    // 有 mes_buttons 就用它，相机直接并进这一排
    var candidate = node.querySelector('.mes_buttons');
    if (candidate) return candidate;

    // 退一步：找包含"编辑"或"更多"按钮的父容器
    var editBtn = node.querySelector('.mes_edit, [title*="Edit"], [title*="编辑"]');
    if (editBtn && editBtn.parentElement) return editBtn.parentElement;

    // 再退一步：右下角那排图标的通用容器
    var actions = node.querySelector('.mes_actions, .mes-buttons, .mes_buttons_extra');
    if (actions) return actions;

    // 再退回消息块
    var block = node.querySelector('.mes_block');
    if (block) return block;

    // 最后退回整条消息，保证相机一定出现
    return node;
  }

  /**
   * 所有点击统一走 document 上的事件委托，避免逐元素绑定失效。
   * 优先判断相机，其次判断选段模式下的段落点击。
   * 面板和设置浮窗里的点击一律放行，避免选段逻辑把它们吃掉。
   */
  function onDocumentClick(ev) {
    var target = ev.target;

    // 0. 面板 / 设置浮窗 / 选段工具条内部的点击，交给各自按钮处理
    if (target && target.closest) {
      if (target.closest('#' + MODAL_ID) || target.closest('.rpsi-win') || target.closest('#' + BAR_ID)) {
        return;
      }
    }

    // 1. 点相机：进入选段模式
    var cam = target && target.closest ? target.closest('.rpsi-cam') : null;
    if (cam) {
      ev.preventDefault();
      ev.stopPropagation();
      // 【改版】把点相机的这条消息传进去，只拆这一条
      enterSelectMode(cam.closest('.mes[mesid]'));
      return;
    }

    // 2. 选段模式下点段落：选中 / 取消
    if (selectMode) {
      onParagraphClick(ev);
    }
  }

  var observer = null;
  function startObserver() {
    if (observer) return;
    observer = new MutationObserver(function () {
      decorateMessages();
    });
    observer.observe(document.body, { childList: true, subtree: true });

    // 兜底：页面加载完后消息可能已经渲染好了，observer 不会再触发。
    // 定时补一次相机，确保图标一定出现。
    var tries = 0;
    var timer = setInterval(function () {
      decorateMessages();
      tries += 1;
      if (tries > 20) clearInterval(timer);
    }, 1000);
  }
  function stopObserver() {
    if (observer) {
      observer.disconnect();
      observer = null;
    }
  }

  /* ============================================================ 悬浮球 */

  var badgeEl = null;

  function buildFab() {
    var old = document.getElementById(ROOT_ID);
    if (old) old.remove();

    var root = document.createElement('div');
    root.id = ROOT_ID;
    root.innerHTML =
      '<div class="rpsi-fab" title="RP 分享图">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
      '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.6"/><path d="M21 15l-5-5L5 21"/>' +
      '</svg>' +
      '<span class="rpsi-badge">0</span>' +
      '</div>';

    document.body.appendChild(root);
    badgeEl = root.querySelector('.rpsi-badge');
    var fab = root.querySelector('.rpsi-fab');

    // 【改版】恢复上次拖到的位置
    var savedPos = loadJSON(KEY_FABPOS, null);
    if (savedPos && typeof savedPos.x === 'number' && typeof savedPos.y === 'number') {
      root.style.left = savedPos.x + 'px';
      root.style.top = savedPos.y + 'px';
      root.style.right = 'auto';
      root.style.bottom = 'auto';
    }

    fab.addEventListener('click', function () {
      if (fab._rpsiDragged) return; // 刚拖完的那一下不算点击
      openModal('share');
    });

    // 【改版】按住拖动：拖到哪停哪，松手存位置；位移太小仍算点击
    var dragInfo = null;
    fab.addEventListener('pointerdown', function (e) {
      var r = root.getBoundingClientRect();
      dragInfo = { dx: e.clientX - r.left, dy: e.clientY - r.top, sx: e.clientX, sy: e.clientY, moved: false };
      try { fab.setPointerCapture(e.pointerId); } catch (err) {}
    });
    fab.addEventListener('pointermove', function (e) {
      if (!dragInfo) return;
      if (Math.abs(e.clientX - dragInfo.sx) + Math.abs(e.clientY - dragInfo.sy) > 6) dragInfo.moved = true;
      if (!dragInfo.moved) return;
      var x = Math.max(0, Math.min(e.clientX - dragInfo.dx, window.innerWidth - 52));
      var y = Math.max(0, Math.min(e.clientY - dragInfo.dy, window.innerHeight - 52));
      root.style.left = x + 'px';
      root.style.top = y + 'px';
      root.style.right = 'auto';
      root.style.bottom = 'auto';
    });
    function endDrag() {
      if (!dragInfo) return;
      var wasMoved = dragInfo.moved;
      dragInfo = null;
      if (wasMoved) {
        var r = root.getBoundingClientRect();
        saveJSON(KEY_FABPOS, { x: Math.round(r.left), y: Math.round(r.top) });
        fab._rpsiDragged = true;
        setTimeout(function () { fab._rpsiDragged = false; }, 80);
      }
    }
    fab.addEventListener('pointerup', endDrag);
    fab.addEventListener('pointercancel', endDrag);

    updateBadge();
  }

  function updateBadge() {
    if (!badgeEl) return;
    badgeEl.textContent = String(picked.length);
    badgeEl.classList.toggle('on', picked.length > 0);
  }

  /* ============================================================ 弹窗 */

  var modalEl = null;
  var previewCanvas = null;
  var customBgImg = null;
  var currentTab = 'share';

  function buildModal() {
    var old = document.getElementById(MODAL_ID);
    if (old) old.remove();

    var el = document.createElement('div');
    el.id = MODAL_ID;
    el.hidden = true;
    el.innerHTML =
      '<div class="rpsi-box">' +
      '<div class="rpsi-head">' +
      '<div class="rpsi-tabs">' +
      '<button class="rpsi-tab on" type="button" data-tab="share">截图分享</button>' +
      '<button class="rpsi-tab" type="button" data-tab="fav">收藏</button>' +
      '</div>' +
      '<button class="rpsi-x" type="button">×</button>' +
      '</div>' +

      // 分享页
      '<div class="rpsi-pane" data-pane="share">' +
      '<div class="rpsi-body">' +
      '<div class="rpsi-top">' +
      '<div class="rpsi-left"><div class="rpsi-preview-wrap"><canvas></canvas></div></div>' +
      '<div class="rpsi-right">' +

      '<div class="rpsi-group"><div class="rpsi-label">尺寸</div>' +
      '<div class="rpsi-seg" data-key="layout">' +
      '<button type="button" data-val="portrait">默认</button>' +
      '<button type="button" data-val="custom">自定义</button>' +
      '</div>' +
      '<div class="rpsi-custom-size" style="margin-top:7px">' +
      '<div class="rpsi-row2">' +
      '<input type="number" class="rpsi-cw" min="320" max="4000" placeholder="宽" />' +
      '<input type="number" class="rpsi-ch" min="320" max="6000" placeholder="高" />' +
      '</div></div>' +
      '</div>' +



      '<div class="rpsi-group"><div class="rpsi-label">背景</div>' +
      '<div class="rpsi-seg" data-key="theme">' +
      '<button type="button" data-val="day">护眼日间</button>' +
      '<button type="button" data-val="night">护眼夜间</button>' +
      '<button type="button" data-val="custom">自定义</button>' +
      '</div>' +
      '<div class="rpsi-custom-bg" style="margin-top:7px">' +
      '<label class="rpsi-btn" style="display:block;width:100%;text-align:center;cursor:pointer;margin-bottom:6px">上传背景图<input type="file" accept="image/*" class="rpsi-bg-file" style="display:none" /></label>' +
      '<div class="rpsi-bg-drop">把图片拖到这里，或按 Ctrl+V 粘贴</div>' +
      '<div class="rpsi-bg-thumb-wrap"></div>' +
      '<div class="rpsi-label" style="margin-top:8px">或选一个底色</div>' +
      '<input type="color" class="rpsi-bgcolor" />' +
      '</div></div>' +

      '<div class="rpsi-group"><div class="rpsi-label">文字颜色</div>' +
      '<input type="color" class="rpsi-color" /></div>' +

      '<div class="rpsi-group"><div class="rpsi-label">左上角加卡名</div>' +
      '<div class="rpsi-seg" data-key="showCardName">' +
      '<button type="button" data-val="yes">加</button>' +
      '<button type="button" data-val="no">不加</button>' +
      '</div>' +
      '<div class="rpsi-hint">加的话在图左上方单独留一行写卡名，正文往下挪一点</div></div>' +

      '<div class="rpsi-group"><div class="rpsi-label">屏蔽哪些名字</div>' +
      '<div class="rpsi-names-list"></div>' +
      '<button class="rpsi-btn rpsi-names-add" type="button" style="width:100%;margin-top:6px;font-size:12px;padding:3px">＋ 添加名字</button>' +
      '<div class="rpsi-label" style="margin:8px 0 6px">怎么屏蔽</div>' +
      '<div class="rpsi-seg" data-key="nameMode">' +
      '<button type="button" data-val="keep">不屏蔽</button>' +
      '<button type="button" data-val="replace">替换成</button>' +
      '<button type="button" data-val="mosaic">马赛克</button>' +
      '</div>' +
      '<input type="text" class="rpsi-replace" placeholder="替换成什么" style="margin-top:6px" />' +
      '</div>' +

      '<div class="rpsi-tools">' +
      '<button class="rpsi-tool" type="button" data-tool="text" title="文字设置">T</button>' +
      '<button class="rpsi-tool" type="button" data-tool="image" title="图片设置">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" style="width:15px;height:15px">' +
      '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/>' +
      '</svg></button>' +
      '</div>' +

      '</div>' +
      '</div>' +
      '<div class="rpsi-actions">' +
      '<button class="rpsi-btn rpsi-start-select" type="button">开始选段</button>' +
      '<button class="rpsi-btn rpsi-clear" type="button">清空</button>' +
      '<button class="rpsi-btn rpsi-fav-add" type="button">收藏</button>' +
      '<button class="rpsi-btn" type="button" data-act="close">关闭</button>' +
      '<button class="rpsi-btn primary rpsi-save" type="button">保存图片</button>' +
      '</div>' +
      '</div>' +
      '</div>' +

      // 收藏页
      '<div class="rpsi-pane rpsi-hidden" data-pane="fav">' +
      '<div style="padding:16px"><div class="rpsi-fav-list"></div></div>' +
      '<div class="rpsi-actions">' +
      '<button class="rpsi-btn" type="button" data-act="close">关闭</button>' +
      '</div>' +
      '</div>' +

      '</div>';

    document.body.appendChild(el);
    modalEl = el;
    previewCanvas = el.querySelector('canvas');

    // 标签切换
    el.querySelectorAll('.rpsi-tab').forEach(function (tab) {
      tab.addEventListener('click', function () {
        switchTab(tab.getAttribute('data-tab'));
      });
    });

    // 关闭按钮用内联属性绑，最不容易被后面的绑定冲掉
    var xBtn = el.querySelector('.rpsi-x');
    if (xBtn) {
      xBtn.addEventListener('click', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        closeModal();
      });
    }
    // 点弹窗外的黑色遮罩也能关掉
    el.addEventListener('click', function (ev) {
      if (ev.target === el) closeModal();
    });
    // Esc 关闭。只在 buildModal 里挂一次，避免重复
    if (!document._rpsiEscBound) {
      document._rpsiEscBound = true;
      document.addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape' && modalEl && !modalEl.hidden) closeModal();
      }, true);
    }
    el.querySelectorAll('[data-act="close"]').forEach(function (b) {
      b.addEventListener('click', closeModal);
    });

    el.querySelector('.rpsi-clear').addEventListener('click', function () {
      picked = [];
      savePicked();
      updateBadge();
      redraw();
    });

    el.querySelector('.rpsi-save').addEventListener('click', function () {
      saveImage();
    });

    el.querySelector('.rpsi-fav-add').addEventListener('click', addFavorite);

    // 面板里的备用入口：关掉面板直接进入选段模式
    // 【改版】原版走 closeModal()，而它会无条件 cancelSelection()：
    // 选到一半开面板再点这里，已拆开的段落会被还原、选段状态被冲掉。
    // 改成只藏面板不动选段状态；已在选段中就什么都不重进；
    // 否则进选段并预先展开最后一条消息，点了立刻有反应。
    el.querySelector('.rpsi-start-select').addEventListener('click', function () {
      if (modalEl) {
        modalEl.hidden = true;
        modalEl.style.display = 'none';
      }
      closeAllToolWindows();
      setTimeout(function () {
        if (selectMode) return;
        var all = document.querySelectorAll('.mes[mesid]');
        enterSelectMode(all.length ? all[all.length - 1] : null);
      }, 120);
    });

    // 右侧栏的 T / 图片 图标：点开各自的设置浮窗，可同时打开
    el.querySelectorAll('.rpsi-tool').forEach(function (btn) {
      btn.addEventListener('click', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        openToolWindow(btn.getAttribute('data-tool'));
      });
    });
    // 分段按钮
    el.querySelectorAll('.rpsi-seg').forEach(function (seg) {
      var key = seg.getAttribute('data-key');
      seg.addEventListener('click', function (ev) {
        // 用 closest 向上找按钮，兼容点中按钮内部文字的情况
        var btn = ev.target.closest ? ev.target.closest('button') : null;
        if (!btn || !seg.contains(btn)) return;
        var raw = btn.getAttribute('data-val');
        if (raw === null) return;
        settings[key] = key === 'columns' ? Number(raw) : raw;
        saveSettings();
        syncControls();
        redraw();

        // 选到自定义尺寸时，把宽高框露出来并聚焦，给出明确反馈
        if (key === 'layout' && raw === 'custom') {
          var sizeBox = el.querySelector('.rpsi-custom-size');
          if (sizeBox) {
            sizeBox.classList.remove('rpsi-hidden');
            var wInput = sizeBox.querySelector('.rpsi-cw');
            if (wInput) setTimeout(function () { wInput.focus(); }, 30);
          }
        }
      });
    });

    // 颜色
    el.querySelector('.rpsi-color').addEventListener('input', function (ev) {
      settings.fontColor = ev.target.value;
      saveSettings();
      redraw();
    });

    el.querySelector('.rpsi-bgcolor').addEventListener('input', function (ev) {
      settings.customBgColor = ev.target.value;
      settings.theme = 'custom';
      customBgImg = null;
      saveSettings();
      syncControls();
      redraw();
    });

    // 尺寸
    el.querySelector('.rpsi-cw').addEventListener('change', function (ev) {
      settings.customW = clamp(Number(ev.target.value), 320, 4000, 1200);
      ev.target.value = settings.customW;
      settings.layout = 'custom';
      saveSettings();
      syncControls();
      redraw();
    });
    el.querySelector('.rpsi-ch').addEventListener('change', function (ev) {
      settings.customH = clamp(Number(ev.target.value), 320, 6000, 1600);
      ev.target.value = settings.customH;
      settings.layout = 'custom';
      saveSettings();
      syncControls();
      redraw();
    });

    // 屏蔽名字列表：加号新增，每条可删
    var namesAdd = el.querySelector('.rpsi-names-add');
    if (namesAdd) {
      namesAdd.addEventListener('click', function () {
        var arr = parseNames(settings.maskNames);
        arr.push('新名字');
        settings.maskNames = arr.join(',');
        saveSettings();
        renderNameList();
        // 聚焦到最后一条
        var inputs = modalEl.querySelectorAll('.rpsi-name-input');
        if (inputs.length) inputs[inputs.length - 1].focus();
      });
    }
    renderNameList();
    el.querySelector('.rpsi-replace').addEventListener('input', function (ev) {
      settings.replaceText = ev.target.value;
      saveSettings();
      redraw();
    });

    // 详细参数已移到「详细设置」里，这里只在元素存在时才绑定
    bindNumberSafe(el, '.rpsi-fontsize', 'fontSize', 10, 48, 1);
    bindNumberSafe(el, '.rpsi-lineheight', 'lineHeight', 1, 3, 0.05);
    bindNumberSafe(el, '.rpsi-letterspacing', 'letterSpacing', -2, 12, 0.5);
    bindNumberSafe(el, '.rpsi-paragap', 'paragraphGap', 0, 2, 0.1);
    bindNumberSafe(el, '.rpsi-padding', 'padding', 8, 120, 1);

    // 字体下拉
    var sel = el.querySelector('.rpsi-fontfamily');
    FREE_FONTS.forEach(function (f) {
      var opt = document.createElement('option');
      opt.value = f.id;
      opt.textContent = f.name;
      sel.appendChild(opt);
    });
    sel.addEventListener('change', function () {
      settings.fontFamily = sel.value;
      saveSettings();
      redraw();
    });

    // 背景图上传：文件选择、拖拽、粘贴三路都支持
    // 背景图上传：最朴素的监听
    // 背景图上传
    var bgFile = el.querySelector('.rpsi-bg-file');
    console.log('[RP分享图] 找上传框:', !!bgFile);
    if (bgFile) {
      bgFile.addEventListener('change', function (ev) {
        console.log('[RP分享图] change 触发, files:', ev.target.files && ev.target.files.length);
        var file = ev.target.files && ev.target.files[0];
        if (!file) {
          console.warn('[RP分享图] 没拿到文件');
          return;
        }
        loadBgImage(file, null);
      });
    } else {
      console.error('[RP分享图] 上传框不存在');
    }
    // 拖拽：把图片拖到提示区
    var drop = el.querySelector('.rpsi-bg-drop');
    if (drop) {
      ['dragenter', 'dragover'].forEach(function (t) {
        drop.addEventListener(t, function (e2) {
          e2.preventDefault();
          e2.stopPropagation();
          drop.classList.add('over');
        });
      });
      ['dragleave', 'drop'].forEach(function (t) {
        drop.addEventListener(t, function (e2) {
          e2.preventDefault();
          e2.stopPropagation();
          drop.classList.remove('over');
        });
      });
      drop.addEventListener('drop', function (e2) {
        var f = e2.dataTransfer && e2.dataTransfer.files && e2.dataTransfer.files[0];
        if (f && f.type.indexOf('image') === 0) {
          loadBgImage(f, null);
        }
      });
    }

    // 粘贴：面板打开时按 Ctrl+V 直接读剪贴板图片
    if (!el._rpsiPasteBound) {
      el._rpsiPasteBound = true;
      document.addEventListener('paste', function (e2) {
        if (!modalEl || modalEl.hidden) return;
        var items = e2.clipboardData && e2.clipboardData.items;
        if (!items) return;
        for (var i = 0; i < items.length; i++) {
          if (items[i].type.indexOf('image') === 0) {
            var f2 = items[i].getAsFile();
            if (f2) {
              loadBgImage(f2, null);
              e2.preventDefault();
              break;
            }
          }
        }
      });
    }
  }
  function clamp(v, lo, hi, fallback) {
    if (!isFinite(v)) return fallback;
    return Math.max(lo, Math.min(hi, v));
  }

  /** 元素不存在时跳过绑定，避免空引用把初始化流程打断 */
  function bindNumberSafe(root, sel, key, lo, hi, step) {
    var inp = root.querySelector(sel);
    if (!inp) return;
    bindNumber(inp, key, lo, hi, step);
  }

  function bindNumber(input, key, lo, hi, step) {
    input.addEventListener('change', function () {
      var v = Number(input.value);
      settings[key] = clamp(v, lo, hi, DEFAULTS[key]);
      input.value = String(settings[key]);
      saveSettings();
      redraw();
    });
    input.step = String(step);
  }

  function switchTab(name) {
    currentTab = name;
    if (!modalEl) return;
    modalEl.querySelectorAll('.rpsi-tab').forEach(function (t) {
      t.classList.toggle('on', t.getAttribute('data-tab') === name);
    });
    modalEl.querySelectorAll('.rpsi-pane').forEach(function (p) {
      p.classList.toggle('rpsi-hidden', p.getAttribute('data-pane') !== name);
    });
    if (name === 'fav') renderFavorites();
    else {
      syncControls();
      redraw();
    }
  }

  function syncControls() {
    if (!modalEl) return;

    modalEl.querySelectorAll('.rpsi-seg').forEach(function (seg) {
      var key = seg.getAttribute('data-key');
      seg.querySelectorAll('button').forEach(function (b) {
        var val = b.getAttribute('data-val');
        var cur = settings[key];
        b.classList.toggle('on', String(val) === String(cur));
      });
    });

    // 逐个设置控件值。元素在详细设置里被移动过，必须判空，
    // 否则 querySelector 返回 null 会让整个同步流程抛错，连带插件失效。
    function setVal(sel, val) {
      var el = modalEl.querySelector(sel);
      if (el) el.value = val;
    }

    setVal('.rpsi-color', settings.fontColor);
    setVal('.rpsi-bgcolor', settings.customBgColor || DEFAULTS.customBgColor);
    setVal('.rpsi-names', settings.maskNames || '');
    setVal('.rpsi-replace', settings.replaceText);
    setVal('.rpsi-cw', settings.customW);
    setVal('.rpsi-ch', settings.customH);

    function toggleHidden(sel, hidden) {
      var el = modalEl.querySelector(sel);
      if (el) el.classList.toggle('rpsi-hidden', hidden);
    }

    toggleHidden('.rpsi-custom-size', settings.layout !== 'custom');
    toggleHidden('.rpsi-custom-bg', settings.theme !== 'custom');

    renderBgThumb();
  }

  function maskedTexts() {
    return picked.map(function (item) {
      return { id: item.id, text: applyNameMask(item.text) };
    });
  }

  function redraw() {
    if (!modalEl) return;
    var wrap = modalEl.querySelector('.rpsi-preview-wrap');
    if (!wrap) return;

    if (!picked.length) {
      wrap.innerHTML = '<div class="rpsi-empty">还没有内容<br>点消息操作栏的相机图标，再拖选正文</div>';
      return;
    }

    // 每次都重新取页面里真正的 canvas，避免用到已被移除的旧节点
    var cv = wrap.querySelector('canvas');
    if (!cv) {
      wrap.innerHTML = '<canvas></canvas>';
      cv = wrap.querySelector('canvas');
    }
    previewCanvas = cv;

    try {
      renderCanvas(previewCanvas, customBgImg, maskedTexts());
      // 把实际画布尺寸显示出来，切到自定义时能直观看到变化
      updateSizeLabel();
    } catch (e) {
      console.error('[RP分享图] 绘制失败', e);
    }
  }

  /** 在预览上方显示当前画布尺寸 */
  function updateSizeLabel() {
    if (!modalEl || !previewCanvas) return;
    var label = modalEl.querySelector('.rpsi-size-label');
    if (!label) {
      var wrap = modalEl.querySelector('.rpsi-preview-wrap');
      label = document.createElement('div');
      label.className = 'rpsi-size-label';
      wrap.parentElement.insertBefore(label, wrap);
    }
    label.textContent = previewCanvas.width + ' × ' + previewCanvas.height;
  }

  function refreshModalIfOpen() {
    if (modalEl && !modalEl.hidden) {
      if (currentTab === 'share') redraw();
      else renderFavorites();
    }
  }

  function openModal(tab) {
    if (!modalEl) buildModal();
    modalEl.hidden = false;
    modalEl.style.display = 'flex';
    closeAllToolWindows();
    switchTab(tab || 'share');
  }

  /** 关闭所有设置浮窗 */
  function closeAllToolWindows() {
    var wins = document.querySelectorAll('.rpsi-win');
    for (var i = 0; i < wins.length; i++) wins[i].remove();
  }

  function closeModal() {
    // 先无条件把弹窗和所有设置浮窗藏起来，后面的清理出错也不影响关闭
    try {
      if (modalEl) {
        modalEl.hidden = true;
        modalEl.style.display = 'none';
      }
      var m = document.getElementById(MODAL_ID);
      if (m && m !== modalEl) {
        m.hidden = true;
        m.style.display = 'none';
      }
      // 设置浮窗开着的话一起收掉，否则主面板没了它俩还挂在页面上
      var wins = document.querySelectorAll('.rpsi-win');
      for (var i = 0; i < wins.length; i++) wins[i].remove();
      var bar = document.getElementById(BAR_ID);
      if (bar) bar.classList.remove('on');
    } catch (e) {
      console.warn('[RP分享图] 关闭时隐藏失败', e);
    }
    // 清理选段状态，出错也不阻止关闭
    try { cancelSelection(); } catch (e) { console.warn('[RP分享图] 关闭时清理失败', e); }
  }

  /* ============================================================ 内部弹窗 */

  var ASK_ID = 'rp-share-ask';

  /**
   * 插件内的输入 / 确认弹窗，替代原生 prompt 和 confirm。
   *
   * opts: { title, fields:[{key,label,value,placeholder}], confirmText, cancelText }
   * 返回 Promise：确认时 resolve 字段对象，取消时 resolve null。
   */
  function askDialog(opts) {
    return new Promise(function (resolve) {
      var old = document.getElementById(ASK_ID);
      if (old) old.remove();

      var wrap = document.createElement('div');
      wrap.id = ASK_ID;
      wrap.innerHTML =
        '<div class="rpsi-ask-box">' +
        '<div class="rpsi-ask-title"></div>' +
        '<div class="rpsi-ask-fields"></div>' +
        '<div class="rpsi-ask-actions">' +
        '<button class="rpsi-btn rpsi-ask-cancel" type="button">取消</button>' +
        '<button class="rpsi-btn primary rpsi-ask-ok" type="button">确定</button>' +
        '</div>' +
        '</div>';

      wrap.querySelector('.rpsi-ask-title').textContent = opts.title || '';
      wrap.querySelector('.rpsi-ask-ok').textContent = opts.confirmText || '确定';
      wrap.querySelector('.rpsi-ask-cancel').textContent = opts.cancelText || '取消';

      var fieldsBox = wrap.querySelector('.rpsi-ask-fields');
      var inputs = {};

      (opts.fields || []).forEach(function (f) {
        var row = document.createElement('label');
        row.className = 'rpsi-ask-field';
        var lb = document.createElement('span');
        lb.textContent = f.label;
        // 正文这种长文本用多行框，方便编辑
        var inp = document.createElement(f.multiline ? 'textarea' : 'input');
        if (!f.multiline) inp.type = 'text';
        else inp.rows = f.rows || 8;
        inp.value = f.value !== undefined ? f.value : '';
        inp.placeholder = f.placeholder || '';
        row.appendChild(lb);
        row.appendChild(inp);
        fieldsBox.appendChild(row);
        inputs[f.key] = inp;
      });

      document.body.appendChild(wrap);

      var firstInput = fieldsBox.querySelector('input');
      if (firstInput) setTimeout(function () { firstInput.focus(); }, 50);

      function close(result) {
        wrap.remove();
        resolve(result);
      }

      wrap.querySelector('.rpsi-ask-ok').addEventListener('click', function () {
        var out = {};
        for (var k in inputs) {
          if (inputs.hasOwnProperty(k)) out[k] = inputs[k].value;
        }
        close(out);
      });
      wrap.querySelector('.rpsi-ask-cancel').addEventListener('click', function () {
        close(null);
      });

      // 回车确认，Esc 取消
      wrap.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter') {
          ev.preventDefault();
          wrap.querySelector('.rpsi-ask-ok').click();
        } else if (ev.key === 'Escape') {
          ev.preventDefault();
          close(null);
        }
      });
    });
  }

  /** 渲染已上传背景图的缩略图，带删除按钮 */
  /** 已上传的背景图列表，每个元素是 Image 对象 */
  var bgImages = [];
  /** 当前显示的页，每页三张 */
  var bgPage = 0;
  /** 背景图列表在本地存储里的键名 */
  var KEY_BGIMAGES = 'rp_share_bg_images';

  /** 把当前图库的 dataURL 列表存进本地存储 */
  function saveBgImages() {
    try {
      var list = bgImages.map(function (im) { return im.src; });
      // 只保留最近 8 张，避免超出本地存储容量
      if (list.length > 8) list = list.slice(list.length - 8);
      localStorage.setItem(KEY_BGIMAGES, JSON.stringify(list));
    } catch (e) {
      console.warn('[RP分享图] 背景图保存失败，可能超出容量', e);
    }
  }

  /** 从本地存储恢复图库 */
  function restoreBgImages(cb) {
    var list = [];
    try {
      var raw = localStorage.getItem(KEY_BGIMAGES);
      if (raw) list = JSON.parse(raw) || [];
    } catch (e) {
      list = [];
    }
    if (!list.length) {
      if (typeof cb === 'function') cb();
      return;
    }

    var loaded = 0;
    list.forEach(function (src) {
      var im = document.createElement('img');
      im.onload = im.onerror = function () {
        loaded += 1;
        if (im.naturalWidth) bgImages.push(im);
        if (loaded === list.length) {
          if (typeof cb === 'function') cb();
        }
      };
      im.src = src;
    });
  }

  function renderBgThumb() {
    var wrap = document.querySelector('.rpsi-bg-thumb-wrap');
    if (!wrap) return;

    if (!bgImages.length) {
      wrap.innerHTML = '';
      return;
    }

    var perPage = 3;
    var totalPages = Math.ceil(bgImages.length / perPage);
    if (bgPage >= totalPages) bgPage = totalPages - 1;
    if (bgPage < 0) bgPage = 0;

    var startIdx = bgPage * perPage;
    var pageItems = bgImages.slice(startIdx, startIdx + perPage);

    var html = '<div class="rpsi-thumb-grid">';
    pageItems.forEach(function (im, k) {
      var realIdx = startIdx + k;
      var isCur = customBgImg === im;
      html +=
        '<div class="rpsi-thumb-cell' + (isCur ? ' cur' : '') + '" data-idx="' + realIdx + '">' +
        '<img src="' + im.src + '" />' +
        '<button class="rpsi-thumb-del" type="button" data-idx="' + realIdx + '" title="删除">×</button>' +
        '</div>';
    });
    html += '</div>';

    if (totalPages > 1) {
      html +=
        '<div class="rpsi-thumb-pager">' +
        '<button class="rpsi-pg-prev" type="button"' + (bgPage === 0 ? ' disabled' : '') + '>‹</button>' +
        '<span>' + (bgPage + 1) + ' / ' + totalPages + '</span>' +
        '<button class="rpsi-pg-next" type="button"' + (bgPage >= totalPages - 1 ? ' disabled' : '') + '>›</button>' +
        '</div>';
    }

    wrap.innerHTML = html;

    // 点缩略图切换成这张
    wrap.querySelectorAll('.rpsi-thumb-cell').forEach(function (cell) {
      cell.addEventListener('click', function (ev) {
        if (ev.target.closest('.rpsi-thumb-del')) return;
        var idx = Number(cell.getAttribute('data-idx'));
        customBgImg = bgImages[idx];
        settings.theme = 'custom';
        saveSettings();
        renderBgThumb();
        // 删除后也要刷新详细设置，让图片栏及时变回灰态
        try { refreshImageWindow(); } catch (e) {}
        redraw();
      });
    });

    // 删除
    wrap.querySelectorAll('.rpsi-thumb-del').forEach(function (btn) {
      btn.addEventListener('click', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        var idx = Number(btn.getAttribute('data-idx'));
        var removed = bgImages[idx];
        bgImages.splice(idx, 1);
        saveBgImages();
        if (customBgImg === removed) {
          customBgImg = bgImages.length ? bgImages[0] : null;
          if (!customBgImg) settings.theme = 'day';
          saveSettings();
        }
        renderBgThumb();
        // 删除后也要刷新详细设置，让图片栏及时变回灰态
        try { refreshImageWindow(); } catch (e) {}
        redraw();
      });
    });

    var prev = wrap.querySelector('.rpsi-pg-prev');
    var next = wrap.querySelector('.rpsi-pg-next');
    if (prev) prev.addEventListener('click', function () { bgPage -= 1; renderBgThumb(); });
    if (next) next.addEventListener('click', function () { bgPage += 1; renderBgThumb(); });
  }  /** 读取并应用一张背景图 */
  /**
   * 读取并应用一张背景图。
   *
   * 不用 img.onload 单一等待：浏览器的懒加载会把 load 事件延后，
   * 甚至永远不触发。这里改为先赋值、再轮询 complete 状态，双保险。
   */
  function loadBgImage(file, done) {
    console.log('[RP分享图] 开始读取图片', file.name, file.size);

    var reader = new FileReader();

    reader.onerror = function () {
      console.error('[RP分享图] 读取文件失败', reader.error);
      if (typeof toastr !== 'undefined') toastr.error('读取文件失败');
    };

    reader.onload = function () {
      var raw = String(reader.result);
      console.log('[RP分享图] dataURL 长度:', raw.length);

      var img = document.createElement('img');
      img.loading = 'eager';
      img.decoding = 'sync';

      var applied = false;

      function apply() {
        if (applied) return;
        if (!img.complete || !img.naturalWidth) return;
        applied = true;

        console.log('[RP分享图] 图片就绪', img.naturalWidth + 'x' + img.naturalHeight);

        // 加进图库，重复上传同一张不重复加
        var dup = bgImages.some(function (x) { return x.src === img.src; });
        if (!dup) {
          bgImages.push(img);
          bgPage = Math.floor((bgImages.length - 1) / 3);
          saveBgImages();
        }

        customBgImg = img;
        settings.theme = 'custom';
        saveSettings();

        try { renderBgThumb(); } catch (e) { console.error('[RP分享图] 缩略图失败', e); }
        // 上传成功后立刻刷新详细设置里的图片栏，让滑块马上出现
        try { refreshImageWindow(); } catch (e) { console.error('[RP分享图] 刷新浮窗失败', e); }
        try { redraw(); } catch (e) { console.error('[RP分享图] 重绘失败', e); }
        try { syncControls(); } catch (e) { console.error('[RP分享图] syncControls 失败', e); }

        if (typeof done === 'function') done();
      }

      img.onload = apply;
      img.onerror = function () {
        console.error('[RP分享图] 图片解码失败');
        if (typeof toastr !== 'undefined') toastr.error('图片格式不支持或已损坏');
      };

      img.src = raw;

      // 轮询兜底：即使 load 事件没来，只要图已就绪就应用
      var tries = 0;
      var timer = setInterval(function () {
        tries += 1;
        if (applied || tries > 50) {
          clearInterval(timer);
          return;
        }
        if (img.complete && img.naturalWidth > 0) {
          clearInterval(timer);
          apply();
        }
      }, 60);
    };

    reader.readAsDataURL(file);
  }

  /** 在右侧面板内渲染详细设置，不弹窗 */
  /**
   * 打开设置浮窗。type 为 text 或 image，两个可以同时打开。
   */
  function openToolWindow(type) {
    var winId = 'rpsi-win-' + type;
    var exist = document.getElementById(winId);
    if (exist) {
      exist.remove();
      return;
    }

    var isText = type === 'text';

    var win = document.createElement('div');
    win.id = winId;
    win.className = 'rpsi-win';
    win.innerHTML =
      '<div class="rpsi-win-head"><span>' +
      (isText ? '文字设置' : '图片设置') +
      '</span><button class="rpsi-win-x" type="button">×</button></div>' +
      '<div class="rpsi-win-body"></div>';

    win.style.left = isText ? '140px' : '430px';
    win.style.top = '120px';

    document.body.appendChild(win);

    var body = win.querySelector('.rpsi-win-body');
    if (isText) renderTextTab(body);
    else renderImageTab(body, !!customBgImg);

    var head = win.querySelector('.rpsi-win-head');
    var drag = null;
    // 拖拽逻辑作用在标题栏上，而 × 也在标题栏里。
    // 用 pointerCapture 之后，点击的 click 事件会落到标题栏上，
    // × 自己的 click 就被吞掉了——这是它关不掉的原因。
    // 所以 × 一律按 pointerdown 处理，不跟拖拽抢。
    win.querySelector('.rpsi-win-x').addEventListener('pointerdown', function (e) {
      e.preventDefault();
      e.stopPropagation();
      drag = null;
      win.remove();
    });
    head.addEventListener('pointerdown', function (e) {
      // 点在 × 上就交给上面的处理，不要开始拖
      if (e.target && e.target.closest && e.target.closest('.rpsi-win-x')) return;
      drag = { x: e.clientX - win.offsetLeft, y: e.clientY - win.offsetTop };
      try { head.setPointerCapture(e.pointerId); } catch (err) {}
    });
    head.addEventListener('pointermove', function (e) {
      if (!drag) return;
      win.style.left = e.clientX - drag.x + 'px';
      win.style.top = e.clientY - drag.y + 'px';
    });
    head.addEventListener('pointerup', function (e) {
      drag = null;
      try { head.releasePointerCapture(e.pointerId); } catch (err) {}
    });
  }

  /** 图片状态变化后，刷新已打开的图片浮窗 */
  function refreshImageWindow() {
    var w = document.getElementById('rpsi-win-image');
    if (!w) return;
    var b = w.querySelector('.rpsi-win-body');
    if (b) renderImageTab(b, !!customBgImg);
  }

  /**
   * 生成一行「标签 + 滑块 + 数字」控件。
   * 拖动滑块或直接改数字都会同步更新，两个控件始终一致。
   */
  function sliderRow(label, key, min, max, step) {
    var val = settings[key];
    return (
      '<div class="rpsi-slider-row">' +
      '<span class="rpsi-slider-label">' + label + '</span>' +
      '<input type="range" class="rpsi-slider" data-k="' + key + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + val + '" />' +
      '<input type="number" class="rpsi-slider-num" data-k="' + key + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + val + '" />' +
      '</div>'
    );
  }

  /** 文字详细设置页 */
  function renderTextTab(box) {
    box.innerHTML =
      sliderRow('字号', 'fontSize', 10, 48, 1) +
      sliderRow('行距', 'lineHeight', 1, 3, 0.05) +
      sliderRow('字距', 'letterSpacing', -2, 12, 0.5) +
      sliderRow('段间距', 'paragraphGap', 0, 2, 0.1) +
      sliderRow('边距', 'padding', 8, 120, 1) +
      sliderRow('行宽 %', 'textWidth', 30, 100, 5) +
      sliderRow('描边', 'outlineWidth', 0, 12, 0.5) +
      '<input type="color" data-k="outlineColor" value="' + settings.outlineColor + '" style="margin-top:6px" /></div>' +
      '<div class="rpsi-group"><div class="rpsi-label">字体</div>' +
      '<select data-k="fontFamily" class="rpsi-fontsel"></select>' +
      '<label class="rpsi-file-label">上传字体<input type="file" accept=".ttf,.otf,.woff,.woff2" class="rpsi-font-file2" /></label>' +
      '<div class="rpsi-hint">仅支持 .ttf / .otf / .woff / .woff2。中文字体文件较大，加载需要几秒。</div></div>';

    // 字体下拉
    var sel = box.querySelector('.rpsi-fontsel');
    FREE_FONTS.forEach(function (f) {
      var opt = document.createElement('option');
      opt.value = f.id;
      opt.textContent = f.name;
      if (f.id === settings.fontFamily) opt.selected = true;
      sel.appendChild(opt);
    });

    // 滑块与数字双向同步
    box.querySelectorAll('.rpsi-slider-row').forEach(function (row) {
      var range = row.querySelector('.rpsi-slider');
      var num = row.querySelector('.rpsi-slider-num');
      if (!range || !num) return;
      var k = range.getAttribute('data-k');

      range.addEventListener('input', function () {
        num.value = range.value;
        settings[k] = Number(range.value);
        saveSettings();
        redraw();
      });

      num.addEventListener('change', function () {
        var v = Number(num.value);
        if (!isFinite(v)) return;
        // 手动输入超出范围时夹回区间内
        v = Math.max(Number(range.min), Math.min(Number(range.max), v));
        num.value = v;
        range.value = v;
        settings[k] = v;
        saveSettings();
        redraw();
      });
    });

    // 颜色
    box.querySelectorAll('input[type=color][data-k]').forEach(function (inp) {
      inp.addEventListener('input', function () {
        settings[inp.getAttribute('data-k')] = inp.value;
        saveSettings();
        redraw();
      });
    });

    // 字体切换
    sel.addEventListener('change', function () {
      settings.fontFamily = sel.value;
      saveSettings();
      redraw();
    });

    // 上传字体
    box.querySelector('.rpsi-font-file2').addEventListener('change', function (ev) {
      var file = ev.target.files && ev.target.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        try {
          var face = new FontFace('RpsiCustom', reader.result);
          face.load().then(function (loaded) {
            document.fonts.add(loaded);
            customFontCssUrl = 'RpsiCustom';
            settings.fontFamily = 'uploaded';
            saveSettings();
            redraw();
            if (typeof toastr !== 'undefined') toastr.success('字体已加载');
          }).catch(function () {
            if (typeof toastr !== 'undefined') toastr.error('字体无法加载');
          });
        } catch (e) {
          if (typeof toastr !== 'undefined') toastr.error('浏览器不支持自定义字体');
        }
      };
      reader.readAsArrayBuffer(file);
    });
  }

  /** 图片详细设置页。没有上传自定义图时整体置灰不可操作 */
  function renderImageTab(box, hasImage) {
    // 没有上传图片时，图片设置整块置灰，只给一句提示，不显示可调项
    if (!hasImage) {
      box.innerHTML =
        '<div class="rpsi-adv-disabled">' +
        '<div class="rpsi-disabled-text">还没有上传自定义背景图<br>先在「背景」里选自定义并上传一张</div>' +
        '</div>';
      return;
    }

    box.innerHTML =
      '<div class="rpsi-section-title">调整</div>' +
      sliderRow('明暗度', 'imageBrightness', 30, 150, 5) +
      sliderRow('模糊度', 'imageBlur', 0, 20, 0.5) +
      sliderRow('左右位移', 'imageX', -100, 100, 1) +
      sliderRow('上下位移', 'imageY', -100, 100, 1) +
      sliderRow('横向缩放 %', 'imageScaleX', 50, 200, 5) +
      sliderRow('纵向缩放 %', 'imageScaleY', 50, 200, 5) +
      '<div class="rpsi-slider-row">' +
      '<span class="rpsi-slider-label">整体缩放 %</span>' +
      '<input type="range" class="rpsi-slider rpsi-scale-both" data-k="imageScaleX" min="50" max="200" step="5" value="' + (settings.imageScaleX || 100) + '" />' +
      '<input type="number" class="rpsi-slider-num rpsi-scale-both-num" data-k="imageScaleX" min="50" max="200" step="5" value="' + (settings.imageScaleX || 100) + '" />' +
      '</div>' +
      '<div class="rpsi-section-title">边框</div>' +
      sliderRow('横向粗细', 'imageBorderH', 0, 10, 1) +
      sliderRow('纵向粗细', 'imageBorderV', 0, 10, 1) +
      '<div class="rpsi-adv-row"><span class="rpsi-label">边框颜色</span>' +
      '<input type="color" class="rpsi-bordercolor" value="' + (settings.imageBorderColor || '#000000') + '" /></div>' +
      '<div class="rpsi-section-title">操作</div>' +
      '<div class="rpsi-btn-row">' +
      '<button class="rpsi-btn rpsi-img-reset" type="button">重置</button>' +
      '<button class="rpsi-btn primary rpsi-img-save" type="button">保存</button>' +
      '</div>' +
      '<div class="rpsi-group" style="margin-top:12px">' +
      '<button class="rpsi-btn rpsi-bg-change" type="button" style="width:100%">更换背景图</button></div>';

    box.querySelectorAll('.rpsi-slider-row').forEach(function (row) {
      var range = row.querySelector('.rpsi-slider');
      var num = row.querySelector('.rpsi-slider-num');
      if (!range || !num) return;
      var k = range.getAttribute('data-k');
      range.addEventListener('input', function () {
        num.value = range.value;
        settings[k] = Number(range.value);
        saveSettings();
        redraw();
      });
      num.addEventListener('change', function () {
        var v = Number(num.value);
        if (!isFinite(v)) return;
        v = Math.max(Number(range.min), Math.min(Number(range.max), v));
        num.value = v;
        range.value = v;
        settings[k] = v;
        saveSettings();
        redraw();
      });
    });

    var bcol = box.querySelector('.rpsi-bordercolor');
    if (bcol) {
      bcol.addEventListener('input', function () {
        settings.imageBorderColor = bcol.value;
        saveSettings();
        redraw();
      });
    }


    // 【改版】整体缩放：横纵一起调，并同步横/纵两条滑块的位置
    var bothR = box.querySelector('.rpsi-scale-both');
    var bothN = box.querySelector('.rpsi-scale-both-num');
    if (bothR && bothN) {
      var applyBoth = function (v) {
        settings.imageScaleX = v;
        settings.imageScaleY = v;
        saveSettings();
        box.querySelectorAll('.rpsi-slider-row').forEach(function (row) {
          var r = row.querySelector('.rpsi-slider');
          var n = row.querySelector('.rpsi-slider-num');
          if (!r || !n) return;
          var kk = r.getAttribute('data-k');
          if (kk === 'imageScaleX' || kk === 'imageScaleY') {
            r.value = v;
            n.value = v;
          }
        });
        redraw();
      };
      bothR.addEventListener('input', function () {
        bothN.value = bothR.value;
        applyBoth(Number(bothR.value));
      });
      bothN.addEventListener('change', function () {
        var v = Number(bothN.value);
        if (!isFinite(v)) return;
        v = Math.max(50, Math.min(200, v));
        bothN.value = v;
        bothR.value = v;
        applyBoth(v);
      });
    }

    box.querySelector('.rpsi-img-reset').addEventListener('click', function () {
      settings.imageBrightness = 100;
      settings.imageBlur = 0;
      settings.imageX = 0;
      settings.imageY = 0;
      settings.imageScaleX = 100;
      settings.imageScaleY = 100;
      settings.imageBorder = 0;
      settings.imageBorderH = 0;
      settings.imageBorderV = 0;
      settings.imageBorderColor = '#000000';
      saveSettings();
      renderImageTab(box, true);
      redraw();
      if (typeof toastr !== 'undefined') toastr.info('已重置');
    });

    box.querySelector('.rpsi-img-save').addEventListener('click', function () {
      saveSettings();
      redraw();
      if (typeof toastr !== 'undefined') toastr.success('已保存');
    });

    box.querySelector('.rpsi-bg-change').addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      var picker = document.getElementById('rp-share-bg-input');
      if (!picker) {
        picker = document.createElement('input');
        picker.type = 'file';
        picker.accept = 'image/*';
        picker.id = 'rp-share-bg-input';
        picker.style.display = 'none';
        document.body.appendChild(picker);
      }
      picker.onchange = function () {
        var f = picker.files && picker.files[0];
        if (!f) return;
        loadBgImage(f, function () { renderImageTab(box, true); });
        picker.value = '';
      };
      picker.click();
    });
  }

  function showFavDetail(fav, fullText) {
    var DET = 'rp-share-detail';
    var old = document.getElementById(DET);
    if (old) old.remove();

    var wrap = document.createElement('div');
    wrap.id = DET;
    wrap.innerHTML =
      '<div class="rpsi-det-box">' +
      '<div class="rpsi-det-head"><span class="rpsi-det-title"></span>' +
      '<button class="rpsi-det-x" type="button">×</button></div>' +
      '<div class="rpsi-det-body"></div>' +
      '<div class="rpsi-det-foot"><span class="rpsi-det-meta"></span>' +
      '<button class="rpsi-btn primary rpsi-det-copy" type="button">复制全文</button></div>' +
      '</div>';

    wrap.querySelector('.rpsi-det-title').textContent = fav.title;
    wrap.querySelector('.rpsi-det-body').textContent = fullText;
    wrap.querySelector('.rpsi-det-meta').textContent = fav.folder + ' · ' + fav.time + ' · ' + fav.items.length + ' 段';

    document.body.appendChild(wrap);

    function close() { wrap.remove(); }
    wrap.querySelector('.rpsi-det-x').addEventListener('click', close);
    wrap.addEventListener('click', function (ev) { if (ev.target === wrap) close(); });
    wrap.querySelector('.rpsi-det-copy').addEventListener('click', function () {
      navigator.clipboard.writeText(fullText)
        .then(function () { if (typeof toastr !== 'undefined') toastr.success('已复制'); })
        .catch(function () { if (typeof toastr !== 'undefined') toastr.error('复制失败'); });
    });
  }

  /** 简单的内部确认框 */
  function confirmDialog(title) {
    return askDialog({ title: title, fields: [] }).then(function (r) {
      return r !== null;
    });
  }

  /* ============================================================ 收藏 */

  /** 当前正在查看的收藏文件夹 */
  var currentFolder = '';

  /** 收藏多选状态：id -> true */
  var favChecked = {};

  /** 是否处于多选模式。只有开启后才显示勾选框 */
  var multiSelectMode = false;

  /** 更新收藏页的多选工具栏按钮状态 */
  function updateFavToolbar() {
    if (!modalEl) return;
    var count = Object.keys(favChecked).length;
    var btn = modalEl.querySelector('.rpsi-fav-del-selected');
    var all = modalEl.querySelector('.rpsi-fav-check-all');
    if (btn) {
      btn.textContent = count > 0 ? '删除选中（' + count + '）' : '删除选中';
      btn.disabled = count === 0;
      btn.classList.toggle('rpsi-hidden', count === 0);
    }
    if (all) all.checked = false;
  }

  function deleteSelectedFavorites() {
    var ids = Object.keys(favChecked);
    if (!ids.length) return;
    confirmDialog('删除选中的 ' + ids.length + ' 条收藏？').then(function (ok) {
      if (!ok) return;
      favorites = favorites.filter(function (f) {
        return ids.indexOf(f.id) < 0;
      });
      favChecked = {};
      saveFavorites();
      renderFavorites();
    });
  }

  /** 【改版】取当前角色名给分享图用，取不到返回空串（不画） */
  function cardNameForImage() {
    try {
      var ctx = SillyTavern.getContext();
      if (ctx.name2 && String(ctx.name2).trim()) return String(ctx.name2).trim();
      if (ctx.characters && ctx.characters[ctx.characterId]) {
        var nm = ctx.characters[ctx.characterId].name;
        if (nm) return String(nm).trim();
      }
    } catch (e) { /* 取不到就不画 */ }
    return '';
  }

  /** 取当前角色名，用作默认文件夹 */
  function currentCharName() {
    try {
      var ctx = SillyTavern.getContext();
      if (ctx.name2 && String(ctx.name2).trim()) return String(ctx.name2).trim();
      if (ctx.characters && ctx.characters[ctx.characterId]) {
        var nm = ctx.characters[ctx.characterId].name;
        if (nm) return String(nm).trim();
      }
    } catch (e) {
      /* 取不到就用通用名 */
    }
    return '未分类';
  }

  /** 所有收藏文件夹列表 */
  function folderList() {
    var map = {};
    favorites.forEach(function (f) {
      var folder = f.folder || '未分类';
      map[folder] = true;
    });
    return Object.keys(map).sort();
  }

  /** 某文件夹下已用的最大序号，用于自动编号 */
  function nextIndexInFolder(folder) {
    var max = 0;
    favorites.forEach(function (f) {
      if ((f.folder || '未分类') !== folder) return;
      if (f.title && /^\d+$/.test(f.title)) {
        var n = parseInt(f.title, 10);
        if (n > max) max = n;
      }
    });
    return max + 1;
  }

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function addFavorite() {
    if (!picked.length) {
      if (typeof toastr !== 'undefined') toastr.info('先选内容再收藏');
      return;
    }

    var defaultFolder = currentCharName();
    var suggest = pad2(nextIndexInFolder(defaultFolder));

    askDialog({
      title: '存进收藏夹',
      fields: [
        { key: 'folder', label: '文件夹', value: defaultFolder },
        { key: 'title', label: '标题', value: suggest, placeholder: '留空则自动编号' },
      ],
      confirmText: '保存',
    }).then(function (r) {
      if (!r) return;

      var folder = (r.folder || '').trim() || defaultFolder;
      var title = (r.title || '').trim() || pad2(nextIndexInFolder(folder));

      // 收藏只存文字，不存版式
      favorites.unshift({
        id: String(Date.now()),
        folder: folder,
        title: title,
        time: new Date().toLocaleString(),
        items: picked.map(function (it) {
          return { id: it.id, text: it.text, seq: it.seq || 0 };
        }),
      });
      saveFavorites();
      currentFolder = folder;
      if (typeof toastr !== 'undefined') toastr.success('已收藏到「' + folder + '」');
      renderFavorites();
    });
  }

  function renderFavorites() {
    if (!modalEl) return;
    var list = modalEl.querySelector('.rpsi-fav-list');
    var folders = folderList();

    // 顶部：文件夹选择 + 新建文件夹 + 批量操作
    var head =
      '<div class="rpsi-fav-toolbar">' +
      '<select class="rpsi-folder-sel"></select>' +
      '<button class="rpsi-mini rpsi-folder-new" type="button">新建文件夹</button>' +
      '<button class="rpsi-mini rpsi-multi-toggle" type="button">多选</button>' +
      '<button class="rpsi-mini danger rpsi-fav-del-selected rpsi-hidden" type="button">删除选中</button>' +
      '</div>';

    if (!folders.length) {
      list.innerHTML = head + '<div class="rpsi-empty">还没有收藏<br>选好内容后点「收藏」</div>';
      var emptySel = list.querySelector('.rpsi-folder-sel');
      emptySel.innerHTML = '<option>（暂无）</option>';
      emptySel.disabled = true;
      list.querySelector('.rpsi-folder-new').addEventListener('click', newFolder);
      return;
    }

    // 当前文件夹不在列表里就回到第一个
    if (folders.indexOf(currentFolder) < 0) currentFolder = folders[0];

    var items = favorites.filter(function (f) {
      return (f.folder || '未分类') === currentFolder;
    });

    list.innerHTML = head + '<div class="rpsi-fav-items"></div>';
    var sel = list.querySelector('.rpsi-folder-sel');
    folders.forEach(function (fo) {
      var opt = document.createElement('option');
      opt.value = fo;
      var count = favorites.filter(function (f) {
        return (f.folder || '未分类') === fo;
      }).length;
      opt.textContent = fo + '（' + count + '）';
      if (fo === currentFolder) opt.selected = true;
      sel.appendChild(opt);
    });
    sel.addEventListener('change', function () {
      currentFolder = sel.value;
      favChecked = {};
      renderFavorites();
    });
    list.querySelector('.rpsi-folder-new').addEventListener('click', newFolder);

    var delBtn = list.querySelector('.rpsi-fav-del-selected');
    if (delBtn) delBtn.addEventListener('click', deleteSelectedFavorites);

    // 多选开关：进入后才显示每条前面的勾选框
    var multiBtn = list.querySelector('.rpsi-multi-toggle');
    if (multiBtn) {
      multiBtn.textContent = multiSelectMode ? '取消多选' : '多选';
      multiBtn.classList.toggle('on', multiSelectMode);
      multiBtn.addEventListener('click', function () {
        multiSelectMode = !multiSelectMode;
        if (!multiSelectMode) favChecked = {};
        renderFavorites();
      });
    }

    var box = list.querySelector('.rpsi-fav-items');

    if (!items.length) {
      box.innerHTML = '<div class="rpsi-empty">这个文件夹还是空的</div>';
      return;
    }

    items.forEach(function (fav) {
      var card = document.createElement('div');
      card.className = 'rpsi-fav';
      if (favChecked[fav.id]) card.classList.add('checked');

      var fullText = (Array.isArray(fav.items) ? fav.items : [])
        .map(function (it) {
          return (it && it.text) || '';
        })
        .join('\n\n');

      // 折叠时显示的概览：前若干字
      var outline = fullText.replace(/\s+/g, ' ').slice(0, 40);

      card.innerHTML =
        '<div class="rpsi-fav-top">' +
        '<input type="checkbox" class="rpsi-fav-check" />' +
        '<span class="rpsi-fav-name"></span>' +
        '<span class="rpsi-fav-outline"></span>' +
        '<span class="rpsi-fav-tools">' +
        '<button class="rpsi-fav-icon" data-act="edit" title="修改">✎</button>' +
        '<button class="rpsi-fav-icon danger" data-act="del" title="删除">🗑</button>' +
        '</span>' +
        '</div>' +
        '<div class="rpsi-fav-body folded"></div>' +
        '<div class="rpsi-fav-acts">' +
        '<button class="rpsi-mini" data-act="save">去分享</button>' +
        '<button class="rpsi-mini" data-act="copy">复制</button>' +
        '</div>';

      card.querySelector('.rpsi-fav-name').textContent = fav.title;
      card.querySelector('.rpsi-fav-outline').textContent = outline + (fullText.length > 40 ? '…' : '');
      card.querySelector('.rpsi-fav-check').checked = !!favChecked[fav.id];

      var body = card.querySelector('.rpsi-fav-body');
      body.textContent = fullText;

      // 点整行就地展开 / 收起，直接看到详细内容
      card.querySelector('.rpsi-fav-top').addEventListener('click', function (ev) {
        if (ev.target.closest('button') || ev.target.type === 'checkbox') return;
        var folded = body.classList.toggle('folded');
        card.classList.toggle('open', !folded);
      });

      // 多选：只有进入多选模式才显示勾选框
      if (!multiSelectMode) {
        card.querySelector('.rpsi-fav-check').style.display = 'none';
      }
      card.querySelector('.rpsi-fav-check').addEventListener('change', function (ev) {
        ev.stopPropagation();
        if (ev.target.checked) favChecked[fav.id] = true;
        else delete favChecked[fav.id];
        card.classList.toggle('checked', !!favChecked[fav.id]);
        updateFavToolbar();
      });

      // 修改：标题和正文一起改
      card.querySelector('[data-act="edit"]').addEventListener('click', function (ev) {
        ev.stopPropagation();
        askDialog({
          title: '修改收藏',
          fields: [
            { key: 'title', label: '标题', value: fav.title },
            { key: 'text', label: '正文', value: fullText, multiline: true, rows: 10 },
          ],
          confirmText: '保存',
        }).then(function (r) {
          if (!r) return;
          var nt = (r.title || '').trim();
          if (nt) fav.title = nt;
          var ntext = (r.text || '').trim();
          if (ntext) {
            // 正文改完后按空行重新拆成段落
            fav.items = ntext.split(/\n{2,}/).map(function (seg, idx) {
              return { id: fav.items[idx] ? fav.items[idx].id : 0, text: seg.trim() };
            }).filter(function (it) {
              return it.text;
            });
          }
          saveFavorites();
          renderFavorites();
        });
      });

      // 删除这一条
      card.querySelector('[data-act="del"]').addEventListener('click', function (ev) {
        ev.stopPropagation();
        confirmDialog('删除「' + fav.title + '」？').then(function (ok) {
          if (!ok) return;
          favorites = favorites.filter(function (f) {
            return f.id !== fav.id;
          });
          delete favChecked[fav.id];
          saveFavorites();
          renderFavorites();
        });
      });

      // 去分享：截图区有内容时先问要不要替换
      card.querySelector('[data-act="save"]').addEventListener('click', function (ev) {
        ev.stopPropagation();
        gotoShare(fav);
      });

      // 复制
      card.querySelector('[data-act="copy"]').addEventListener('click', function (ev) {
        ev.stopPropagation();
        navigator.clipboard
          .writeText(fullText)
          .then(function () {
            if (typeof toastr !== 'undefined') toastr.success('已复制');
          })
          .catch(function () {
            if (typeof toastr !== 'undefined') toastr.error('复制失败');
          });
      });

      box.appendChild(card);
    });

    updateFavToolbar();
  }

  /** 把收藏内容送进截图区；已有内容时先征询是否替换 */
  function gotoShare(fav) {
    var incoming = fav.items.map(function (it) {
      return { id: it.id, text: it.text, seq: it.seq || 0 };
    });

    function apply() {
      picked = incoming;
      sortPicked();
      savePicked();
      updateBadge();
      switchTab('share');
    }

    if (picked.length > 0) {
      confirmDialog('截图区已有 ' + picked.length + ' 段内容，是否替换为这条收藏？').then(function (ok) {
        if (ok) apply();
      });
      return;
    }

    apply();
  }

  function newFolder() {
    askDialog({
      title: '新建文件夹',
      fields: [{ key: 'name', label: '名称', value: '' }],
      confirmText: '创建',
    }).then(function (r) {
      if (!r) return;
      var name = (r.name || '').trim();
      if (!name) return;
      // 空文件夹无法预存，先切过去，等第一条收藏落进去就出现
      currentFolder = name;
      if (typeof toastr !== 'undefined') toastr.info('已切到「' + name + '」，收藏一条就会出现在这里');
      renderFavorites();
    });
  }

  /* ============================================================ 导出 */

  function downloadCanvas(canvas) {
    canvas.toBlob(function (blob) {
      if (!blob) {
        if (typeof toastr !== 'undefined') toastr.error('导出失败');
        return;
      }
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'RP分享图-' + Date.now() + '.png';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () {
        URL.revokeObjectURL(url);
      }, 4000);
      if (typeof toastr !== 'undefined') toastr.success('已保存');
    }, 'image/png');
  }

  function saveImage() {
    if (!picked.length) {
      if (typeof toastr !== 'undefined') toastr.info('先选内容');
      return;
    }
    try {
      renderCanvas(previewCanvas, customBgImg, maskedTexts());
      downloadCanvas(previewCanvas);
    } catch (e) {
      console.error('[RP分享图] 导出失败', e);
      if (typeof toastr !== 'undefined') toastr.error('导出失败');
    }
  }

  /* ============================================================ 启动 */

  /** 执行一段初始化逻辑，出错只记日志，不打断后面的步骤 */
  function safe(fn) {
    try {
      fn();
    } catch (e) {
      console.error('[RP分享图] 初始化步骤失败:', e);
    }
  }

  /**
   * 背景图上传监听。
   * 不放在 buildModal 里，改用事件委托挂在 document 上，
   * 这样即使弹窗构建中途出错，上传依然可用。
   */
  function bindBgUpload() {
    if (bindBgUpload.bound) return;
    bindBgUpload.bound = true;

    document.addEventListener('change', function (ev) {
      var t = ev.target;
      if (!t || !t.classList || !t.classList.contains('rpsi-bg-file')) return;
      var file = t.files && t.files[0];
      console.log('[RP分享图] change 触发', file && file.name);
      if (!file) return;
      loadBgImage(file, null);
    }, true);

    console.log('[RP分享图] 上传监听已挂载');
  }

  /**
   * Esc 关闭。挂在 window 捕获阶段，即使别处 stopPropagation 也能收到。
   */
  function bindEscClose() {
    if (bindEscClose.bound) return;
    bindEscClose.bound = true;
    window.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Escape' && ev.key !== 'Esc') return;
      var m = document.getElementById(MODAL_ID);
      if (m && !m.hidden) closeModal();
    }, true);
  }

  function init() {
    // 每一步单独兜住错误，避免某一块失败后整串都不执行
    safe(injectStyle);
    safe(buildFab);
    safe(buildModal);
    safe(buildSelectBar);
    safe(bindBgUpload);

    // 恢复上次上传过的背景图，避免每次进来都要重新上传
    safe(function () {
      restoreBgImages(function () {
        if (bgImages.length && !customBgImg) {
          customBgImg = bgImages[0];
          settings.theme = 'custom';
          try { renderBgThumb(); } catch (e) {}
          try { redraw(); } catch (e) {}
        }
      });
    });
    safe(decorateMessages);
    safe(startObserver);

    // 相机兜底：不管前面哪步失败，这里独立再补一次
    safe(function () {
      var tries = 0;
      var t = setInterval(function () {
        safe(decorateMessages);
        tries += 1;
        if (tries > 30) clearInterval(t);
      }, 800);
    });

    // 点击段落即选中 / 取消；相机点击也走这里
    document.addEventListener('click', onDocumentClick, true);
    safe(bindEscClose);

    window.addEventListener('pagehide', destroy, { once: true });
    console.log('[RP分享图] 插件已加载');
  }

  function destroy() {
    stopObserver();
    document.removeEventListener('click', onDocumentClick, true);
    exitSelectHighlight();
    [ROOT_ID, MODAL_ID, BAR_ID].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.remove();
    });
    var s = document.getElementById(ROOT_ID + '-style');
    if (s) s.remove();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
