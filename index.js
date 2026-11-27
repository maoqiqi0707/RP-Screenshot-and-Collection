/**
 * RP 分享图插件
 *
 * 安装位置：SillyTavern/public/scripts/extensions/third-party/rp-share-image/
 * 同目录需要 manifest.json
 *
 * 功能：
 * - 在每条消息上加「选这段」，把想分享的段落收进分享篮
 * - 点悬浮球打开面板，预览、调版式、导出成图片
 * - 背景：护眼日间 / 护眼夜间 / 自定义上传
 * - 版式：宽版 / 竖版
 * - 名字屏蔽：原名 / 替换成自定义文字 / 马赛克
 * - 字体颜色可自选
 *
 * 图片是用 canvas 重新排版画出来的，不是屏幕截图。
 */
(function () {
  'use strict';

  var ROOT_ID = 'rp-share-image-root';
  var MODAL_ID = 'rp-share-image-modal';
  var KEY_SETTINGS = 'rp_share_image_settings';
  var KEY_PICKED = 'rp_share_image_picked';

  /* ------------------------------------------------------------ 设置 */

  var DEFAULTS = {
    layout: 'wide', // wide | portrait
    theme: 'day', // day | night | custom
    fontColor: '#3a3630',
    /** 自定义背景的纯色底色 */
    customBgColor: '#2b2f36',
    nameMode: 'keep', // keep | replace | mosaic
    replaceText: '●●●',
    /** 玩家自己填写的待屏蔽名字，用逗号分隔 */
    maskNames: '',
    padding: 28,
    fontSize: 17,
    lineHeight: 1.85,
  };

  var settings = loadSettings();
  var picked = loadPicked();

  function loadSettings() {
    try {
      var raw = localStorage.getItem(KEY_SETTINGS);
      if (raw) {
        var p = JSON.parse(raw);
        var out = {};
        for (var k in DEFAULTS) {
          out[k] = p[k] !== undefined ? p[k] : DEFAULTS[k];
        }
        return out;
      }
    } catch (e) {
      console.warn('[RP分享图] 读取设置失败', e);
    }
    var fb = {};
    for (var k2 in DEFAULTS) fb[k2] = DEFAULTS[k2];
    return fb;
  }

  function saveSettings() {
    try {
      localStorage.setItem(KEY_SETTINGS, JSON.stringify(settings));
    } catch (e) {
      /* 存储不可用不影响主流程 */
    }
  }

  function loadPicked() {
    try {
      var raw = localStorage.getItem(KEY_PICKED);
      if (raw) {
        var arr = JSON.parse(raw);
        if (Array.isArray(arr)) return arr;
      }
    } catch (e) {
      /* 忽略 */
    }
    return [];
  }

  function savePicked() {
    try {
      localStorage.setItem(KEY_PICKED, JSON.stringify(picked));
    } catch (e) {
      /* 忽略 */
    }
  }

  /* ------------------------------------------------------------ 数据 */

  function getChat() {
    try {
      return SillyTavern.getContext().chat || [];
    } catch (e) {
      return [];
    }
  }

  function getUserName() {
    try {
      return SillyTavern.getContext().name1 || 'User';
    } catch (e) {
      return 'User';
    }
  }

  /** 从消息里取出纯文本，去掉 HTML 标签，保留段落换行 */
  function messageToText(mes) {
    if (!mes) return '';
    var tmp = document.createElement('div');
    tmp.innerHTML = String(mes);
    var text = tmp.textContent || tmp.innerText || '';
    return text.replace(/\r\n/g, '\n').trim();
  }

  /* ------------------------------------------------------------ 样式 */

  function injectStyle() {
    if (document.getElementById(ROOT_ID + '-style')) return;
    var css = [
      '#' + ROOT_ID + '{position:fixed;z-index:2147483000;right:18px;bottom:110px;font-family:inherit;font-size:13px;color:#e4e4e7;user-select:none;touch-action:none}',
      '#' + ROOT_ID + ' .rpsi-fab{width:46px;height:46px;border-radius:50%;display:flex;align-items:center;justify-content:center;cursor:grab;background:rgba(28,28,31,.96);border:1px solid rgba(255,255,255,.14);box-shadow:0 4px 16px rgba(0,0,0,.5);-webkit-tap-highlight-color:transparent}',
      '#' + ROOT_ID + ' .rpsi-fab svg{width:21px;height:21px;color:#c9c9d1}',
      '#' + ROOT_ID + ' .rpsi-badge{position:absolute;top:-4px;right:-4px;min-width:18px;height:18px;line-height:18px;text-align:center;border-radius:9px;background:#6fbf8b;color:#10201a;font-size:11px;font-weight:700;padding:0 5px;display:none}',
      '#' + ROOT_ID + ' .rpsi-badge.on{display:block}',

      /* 消息上的选段按钮 */
      '.rpsi-pick-btn{display:inline-flex;align-items:center;gap:4px;margin-left:8px;padding:1px 7px;border-radius:10px;border:1px solid rgba(255,255,255,.18);background:rgba(0,0,0,.35);color:#d8d8de;font-size:11px;cursor:pointer;font-family:inherit;vertical-align:middle}',
      '.rpsi-pick-btn:hover{background:rgba(0,0,0,.5)}',
      '.rpsi-pick-btn.on{background:rgba(111,191,139,.28);border-color:rgba(111,191,139,.7);color:#9fe0b6}',

      /* 弹窗 */
      '#' + MODAL_ID + '{position:fixed;inset:0;z-index:2147483001;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.62)}',
      '#' + MODAL_ID + '[hidden]{display:none}',
      '#' + MODAL_ID + ' .rpsi-box{width:min(880px,94vw);max-height:92vh;overflow:auto;border-radius:14px;background:#1c1c20;border:1px solid rgba(255,255,255,.12);box-shadow:0 16px 48px rgba(0,0,0,.6);color:#e4e4e7;font-size:13px}',
      '#' + MODAL_ID + ' .rpsi-head{display:flex;align-items:center;justify-content:space-between;padding:12px 16px;border-bottom:1px solid rgba(255,255,255,.1)}',
      '#' + MODAL_ID + ' .rpsi-title{font-weight:600}',
      '#' + MODAL_ID + ' .rpsi-x{background:none;border:none;color:inherit;font-size:18px;cursor:pointer;opacity:.7;line-height:1}',
      '#' + MODAL_ID + ' .rpsi-body{display:flex;gap:16px;padding:16px}',
      '#' + MODAL_ID + ' .rpsi-left{flex:1;min-width:0}',
      '#' + MODAL_ID + ' .rpsi-right{width:250px;flex:none}',

      '#' + MODAL_ID + ' .rpsi-preview-wrap{border-radius:10px;overflow:auto;max-height:52vh;border:1px solid rgba(255,255,255,.12);background:#111}',
      '#' + MODAL_ID + ' canvas{display:block;max-width:100%}',

      '#' + MODAL_ID + ' .rpsi-group{margin-bottom:14px}',
      '#' + MODAL_ID + ' .rpsi-label{font-size:12px;opacity:.65;margin-bottom:6px}',
      '#' + MODAL_ID + ' .rpsi-seg{display:inline-flex;padding:2px;border-radius:8px;background:rgba(0,0,0,.4);border:1px solid rgba(255,255,255,.1)}',
      '#' + MODAL_ID + ' .rpsi-seg button{background:none;border:none;color:rgba(220,220,226,.55);font-family:inherit;font-size:12px;padding:3px 11px;border-radius:6px;cursor:pointer}',
      '#' + MODAL_ID + ' .rpsi-seg button.on{color:#9fe0b6;background:rgba(111,191,139,.18);box-shadow:inset 0 0 0 1px rgba(111,191,139,.45)}',
      '#' + MODAL_ID + ' input[type=text],#' + MODAL_ID + ' input[type=number]{width:100%;background:rgba(0,0,0,.35);border:1px solid rgba(255,255,255,.12);color:inherit;border-radius:6px;padding:5px 8px;font-size:12px;font-family:inherit}',
      '#' + MODAL_ID + ' .rpsi-file-label{display:block;padding:6px 10px;text-align:center;border-radius:6px;border:1px dashed rgba(255,255,255,.24);background:rgba(255,255,255,.05);font-size:12px;cursor:pointer}',
      '#' + MODAL_ID + ' .rpsi-file-label:hover{background:rgba(255,255,255,.1)}',
      '#' + MODAL_ID + ' .rpsi-file-label input{display:none}',
      '#' + MODAL_ID + ' .rpsi-custom-bg{display:none}',
      '#' + MODAL_ID + ' .rpsi-custom-bg.on{display:block}',
      '#' + MODAL_ID + ' input[type=color]{width:100%;height:30px;background:none;border:1px solid rgba(255,255,255,.12);border-radius:6px;cursor:pointer}',
      '#' + MODAL_ID + ' .rpsi-actions{display:flex;gap:8px;justify-content:flex-end;padding:12px 16px;border-top:1px solid rgba(255,255,255,.1)}',
      '#' + MODAL_ID + ' .rpsi-btn{padding:6px 16px;border-radius:7px;font-size:13px;font-family:inherit;cursor:pointer;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.07);color:inherit}',
      '#' + MODAL_ID + ' .rpsi-btn:hover{background:rgba(255,255,255,.13)}',
      '#' + MODAL_ID + ' .rpsi-btn.primary{background:rgba(111,191,139,.22);border-color:rgba(111,191,139,.5);color:#a8e7c0}',
      '#' + MODAL_ID + ' .rpsi-btn.primary:hover{background:rgba(111,191,139,.32)}',
      '#' + MODAL_ID + ' .rpsi-empty{padding:40px 0;text-align:center;opacity:.5;font-size:13px}',
      '#' + MODAL_ID + ' .rpsi-list{font-size:12px;opacity:.7;margin-top:8px;line-height:1.7}',

      '@media (max-width:720px){#' + MODAL_ID + ' .rpsi-body{flex-direction:column}#' + MODAL_ID + ' .rpsi-right{width:auto}}',
      '@media (max-width:640px){#' + ROOT_ID + '{right:10px;bottom:auto;top:35vh}}',
    ].join('\n');

    var el = document.createElement('style');
    el.id = ROOT_ID + '-style';
    el.textContent = css;
    document.head.appendChild(el);
  }

  /* ------------------------------------------------------------ 版式与配色 */

  function getBg(theme, w, h, ctx) {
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

  function canvasSize(layout) {
    if (layout === 'portrait') return { w: 1080, h: 1440 };
    return { w: 1600, h: 900 };
  }

  /* ------------------------------------------------------------ 画图 */

  /**
   * 把选中的段落画成图片。
   * 文字按画布宽度自动换行，高度随内容增长后再裁剪/扩展。
   */
  function drawImage(canvas, customBgImg) {
    var size = canvasSize(settings.layout);
    canvas.width = size.w;

    var ctx = canvas.getContext('2d');
    var padding = settings.padding;
    var fontSize = settings.fontSize;
    var lineH = Math.round(fontSize * settings.lineHeight);
    var maxWidth = size.w - padding * 2;

    var font = fontSize + 'px -apple-system,"PingFang SC","Microsoft YaHei",sans-serif';

    // 第一遍：量出总高度
    ctx.font = font;
    var lines = [];
    for (var i = 0; i < picked.length; i++) {
      var block = picked[i].text || '';
      var paras = block.split(/\n+/);
      for (var p = 0; p < paras.length; p++) {
        var wrapped = wrapText(ctx, paras[p], maxWidth);
        for (var w = 0; w < wrapped.length; w++) lines.push({ text: wrapped[w], gap: 0 });
        if (p < paras.length - 1) lines.push({ text: '', gap: lineH * 0.4 });
      }
      // 段落之间留空
      if (i < picked.length - 1) lines.push({ text: '', gap: lineH * 0.8 });
    }

    var contentH = padding * 2;
    for (var l = 0; l < lines.length; l++) {
      contentH += lines[l].text === '' ? lines[l].gap : lineH;
    }

    var h = Math.max(settings.layout === 'portrait' ? size.h : 600, contentH);
    canvas.height = h;

    // 背景
    if (settings.theme === 'custom' && customBgImg) {
      // 按 cover 方式铺满
      var scale = Math.max(canvas.width / customBgImg.width, h / customBgImg.height);
      var dw = customBgImg.width * scale;
      var dh = customBgImg.height * scale;
      ctx.drawImage(customBgImg, (canvas.width - dw) / 2, (h - dh) / 2, dw, dh);
      // 压一层半透明，保证文字可读
      ctx.fillStyle = settings.fontColor === '#3a3630' ? 'rgba(255,255,255,0.55)' : 'rgba(0,0,0,0.45)';
      ctx.fillRect(0, 0, canvas.width, h);
    } else if (settings.theme === 'custom') {
      // 自定义但没有上传图片时，用玩家选的色盘作为纯色底
      ctx.fillStyle = settings.customBgColor || DEFAULTS.customBgColor;
      ctx.fillRect(0, 0, canvas.width, h);
    } else {
      ctx.fillStyle = getBg(settings.theme, canvas.width, h, ctx);
      ctx.fillRect(0, 0, canvas.width, h);
    }

    // 文字
    ctx.font = font;
    ctx.fillStyle = settings.fontColor;
    ctx.textBaseline = 'top';

    var y = padding;
    for (var k = 0; k < lines.length; k++) {
      var item = lines[k];
      if (item.text === '') {
        y += item.gap;
        continue;
      }
      ctx.fillText(item.text, padding, y);
      y += lineH;
    }
  }

  /** 简单的按字符宽度换行，兼容中英文混排 */
  function wrapText(ctx, text, maxWidth) {
    if (!text) return [''];
    var out = [];
    var line = '';
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      var test = line + ch;
      if (ctx.measureText(test).width > maxWidth && line !== '') {
        out.push(line);
        line = ch;
      } else {
        line = test;
      }
    }
    if (line !== '') out.push(line);
    return out;
  }

  /* ------------------------------------------------------------ 名字处理 */

  /**
   * 把要屏蔽的名字整理成数组。
   * 玩家在输入框里用逗号、顿号或换行分隔，可以填任意多个名字。
   */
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

  /**
   * 按设置屏蔽名字。
   * 屏蔽名单由玩家自己填，不依赖酒馆里的用户名，谁都能填、填几个都行。
   */
  function applyNameMask(text) {
    if (settings.nameMode === 'keep') return text;

    var names = parseNames(settings.maskNames);
    if (!names.length) return text;

    // 长的名字先替换，避免短名字把长名字拆坏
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

  /* ------------------------------------------------------------ 拖选正文 */

  /**
   * 玩家在正文里用鼠标或手指拖选一段文字后，
   * 会自动把这段加入分享篮，同时弹一个提示，避免误以为没选上。
   */
  function handleTextSelection() {
    var sel = window.getSelection();
    if (!sel || sel.isCollapsed) return;

    var text = String(sel).replace(/\r\n/g, '\n').trim();
    if (!text) return;

    // 只处理酒馆消息正文里的选区，别的地方选字不归本插件管
    var anchor = sel.anchorNode;
    var mesNode = anchor && anchor.parentElement ? anchor.parentElement.closest('.mes[mesid]') : null;
    if (!mesNode) return;

    var id = Number(mesNode.getAttribute('mesid'));
    if (isNaN(id)) return;

    // 已经选过完全一样的片段就不重复添加
    for (var i = 0; i < picked.length; i++) {
      if (picked[i].id === id && picked[i].text === text) return;
    }

    picked.push({ id: id, text: text });
    picked.sort(function (a, b) {
      if (a.id !== b.id) return a.id - b.id;
      return 0;
    });

    savePicked();
    updateBadge();
    refreshModalIfOpen();

    if (typeof toastr !== 'undefined') {
      toastr.info('已加入分享篮，共 ' + picked.length + ' 段', '', { timeOut: 1500 });
    }
  }

  function onSelectionMouseUp(ev) {
    // 稍微延迟，等浏览器把选区最终确定下来
    setTimeout(function () {
      if (modalEl && !modalEl.hidden) return; // 面板开着时不算
      handleTextSelection();
    }, 10);
  }

  /* ------------------------------------------------------------ 悬浮球 */

  var fabEl = null;
  var badgeEl = null;

  function buildFab() {
    var old = document.getElementById(ROOT_ID);
    if (old) old.remove();

    var root = document.createElement('div');
    root.id = ROOT_ID;
    root.innerHTML =
      '<div class="rpsi-fab" title="RP 分享图">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
      '<rect x="3" y="3" width="18" height="18" rx="3"/>' +
      '<circle cx="8.5" cy="8.5" r="1.6"/>' +
      '<path d="M21 15l-5-5L5 21"/>' +
      '</svg>' +
      '<span class="rpsi-badge">0</span>' +
      '</div>';

    document.body.appendChild(root);
    fabEl = root.querySelector('.rpsi-fab');
    badgeEl = root.querySelector('.rpsi-badge');

    fabEl.addEventListener('click', function () {
      openModal();
    });

    updateBadge();
  }

  function updateBadge() {
    if (!badgeEl) return;
    badgeEl.textContent = String(picked.length);
    badgeEl.classList.toggle('on', picked.length > 0);
  }

  /* ------------------------------------------------------------ 弹窗 */

  var modalEl = null;
  var previewCanvas = null;
  var customBgImg = null;

  function buildModal() {
    var old = document.getElementById(MODAL_ID);
    if (old) old.remove();

    var el = document.createElement('div');
    el.id = MODAL_ID;
    el.hidden = true;
    el.innerHTML =
      '<div class="rpsi-box">' +
      '<div class="rpsi-head"><span class="rpsi-title">RP 分享图</span>' +
      '<button class="rpsi-x" type="button">×</button></div>' +
      '<div class="rpsi-body">' +
      '<div class="rpsi-left"><div class="rpsi-preview-wrap"><canvas></canvas></div>' +
      '<div class="rpsi-list"></div></div>' +
      '<div class="rpsi-right">' +
      // 版式
      '<div class="rpsi-group"><div class="rpsi-label">版式</div>' +
      '<div class="rpsi-seg" data-key="layout">' +
      '<button type="button" data-val="wide">宽版</button>' +
      '<button type="button" data-val="portrait">竖版</button>' +
      '</div></div>' +
      // 背景
      '<div class="rpsi-group"><div class="rpsi-label">背景</div>' +
      '<div class="rpsi-seg" data-key="theme">' +
      '<button type="button" data-val="day">护眼日间</button>' +
      '<button type="button" data-val="night">护眼夜间</button>' +
      '<button type="button" data-val="custom">自定义</button>' +
      '</div>' +
      '<div class="rpsi-custom-bg" style="margin-top:7px">' +
      '<label class="rpsi-file-label">上传背景图<input type="file" accept="image/*" class="rpsi-bg-file" /></label>' +
      '<div class="rpsi-label" style="margin-top:8px">或选一个底色</div>' +
      '<input type="color" class="rpsi-bgcolor" />' +
      '</div>' +
      '</div>' +
      // 文字颜色
      '<div class="rpsi-group"><div class="rpsi-label">文字颜色</div>' +
      '<input type="color" class="rpsi-color" />' +
      '</div>' +
      // 名字
      '<div class="rpsi-group"><div class="rpsi-label">屏蔽哪些名字</div>' +
      '<input type="text" class="rpsi-names" placeholder="填名字，多个用逗号分隔" />' +
      '<div class="rpsi-label" style="margin:8px 0 6px">怎么屏蔽</div>' +
      '<div class="rpsi-seg" data-key="nameMode">' +
      '<button type="button" data-val="keep">不屏蔽</button>' +
      '<button type="button" data-val="replace">替换成</button>' +
      '<button type="button" data-val="mosaic">马赛克</button>' +
      '</div>' +
      '<input type="text" class="rpsi-replace" placeholder="替换成什么" style="margin-top:6px" />' +
      '</div>' +
      // 字号
      '<div class="rpsi-group"><div class="rpsi-label">字号</div>' +
      '<input type="number" class="rpsi-fontsize" min="12" max="40" />' +
      '</div>' +
      '</div>' +
      '</div>' +
      '<div class="rpsi-actions">' +
      '<button class="rpsi-btn rpsi-clear" type="button">清空选择</button>' +
      '<button class="rpsi-btn" type="button" data-act="close">关闭</button>' +
      '<button class="rpsi-btn primary rpsi-save" type="button">保存图片</button>' +
      '</div>' +
      '</div>';

    document.body.appendChild(el);
    modalEl = el;
    previewCanvas = el.querySelector('canvas');

    el.querySelector('.rpsi-x').addEventListener('click', closeModal);
    el.querySelector('[data-act="close"]').addEventListener('click', closeModal);
    el.querySelector('.rpsi-clear').addEventListener('click', function () {
      picked = [];
      savePicked();
      updateBadge();
      refreshModalIfOpen();
    });
    el.querySelector('.rpsi-save').addEventListener('click', saveImage);

    // 分段按钮
    var segs = el.querySelectorAll('.rpsi-seg');
    Array.prototype.forEach.call(segs, function (seg) {
      var key = seg.getAttribute('data-key');
      seg.addEventListener('click', function (ev) {
        var btn = ev.target.closest('button');
        if (!btn) return;
        settings[key] = btn.getAttribute('data-val');
        saveSettings();
        syncControls();
        redraw();
      });
    });

    el.querySelector('.rpsi-color').addEventListener('input', function (ev) {
      settings.fontColor = ev.target.value;
      saveSettings();
      redraw();
    });

    el.querySelector('.rpsi-names').addEventListener('input', function (ev) {
      settings.maskNames = ev.target.value;
      saveSettings();
      redraw();
    });

    el.querySelector('.rpsi-replace').addEventListener('input', function (ev) {
      settings.replaceText = ev.target.value;
      saveSettings();
      redraw();
    });

    el.querySelector('.rpsi-bgcolor').addEventListener('input', function (ev) {
      settings.customBgColor = ev.target.value;
      settings.theme = 'custom';
      // 选色盘时清掉已上传的图片，以纯色为准
      customBgImg = null;
      saveSettings();
      syncControls();
      redraw();
    });

    el.querySelector('.rpsi-fontsize').addEventListener('change', function (ev) {
      var v = Number(ev.target.value);
      settings.fontSize = isFinite(v) && v >= 12 && v <= 40 ? v : DEFAULTS.fontSize;
      ev.target.value = String(settings.fontSize);
      saveSettings();
      redraw();
    });

    el.querySelector('.rpsi-bg-file').addEventListener('change', function (ev) {
      var file = ev.target.files && ev.target.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        var img = new Image();
        img.onload = function () {
          customBgImg = img;
          settings.theme = 'custom';
          saveSettings();
          syncControls();
          redraw();
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function syncControls() {
    if (!modalEl) return;

    var segs = modalEl.querySelectorAll('.rpsi-seg');
    Array.prototype.forEach.call(segs, function (seg) {
      var key = seg.getAttribute('data-key');
      var btns = seg.querySelectorAll('button');
      Array.prototype.forEach.call(btns, function (b) {
        b.classList.toggle('on', b.getAttribute('data-val') === settings[key]);
      });
    });

    modalEl.querySelector('.rpsi-color').value = settings.fontColor;
    modalEl.querySelector('.rpsi-replace').value = settings.replaceText;
    modalEl.querySelector('.rpsi-fontsize').value = String(settings.fontSize);
    modalEl.querySelector('.rpsi-names').value = settings.maskNames || '';
    modalEl.querySelector('.rpsi-bgcolor').value = settings.customBgColor || DEFAULTS.customBgColor;

    // 只有选中"自定义"背景时才显示上传与色盘
    var customBox = modalEl.querySelector('.rpsi-custom-bg');
    if (customBox) customBox.classList.toggle('on', settings.theme === 'custom');
  }

  function redraw() {
    if (!previewCanvas) return;

    if (!picked.length) {
      var wrap = modalEl.querySelector('.rpsi-preview-wrap');
      wrap.innerHTML =
        '<div class="rpsi-empty">在正文里拖选想分享的文字，会自动加到这里<br><span style="opacity:.7;font-size:12px">右下角圆形按钮上的数字就是已选段数</span></div>';
      modalEl.querySelector('.rpsi-list').textContent = '';
      return;
    }

    var wrap2 = modalEl.querySelector('.rpsi-preview-wrap');
    if (!wrap2.querySelector('canvas')) {
      wrap2.innerHTML = '<canvas></canvas>';
      previewCanvas = wrap2.querySelector('canvas');
    }

    // 应用名字屏蔽
    var masked = picked.map(function (item) {
      return { id: item.id, text: applyNameMask(item.text) };
    });

    var saved = picked;
    picked = masked;
    try {
      drawImage(previewCanvas, customBgImg);
    } finally {
      picked = saved;
    }

    var list = picked
      .map(function (it, i) {
        return i + 1 + '. 第 ' + (it.id + 1) + ' 楼';
      })
      .join('　');
    modalEl.querySelector('.rpsi-list').textContent = list;
  }

  function refreshModalIfOpen() {
    if (modalEl && !modalEl.hidden) {
      syncControls();
      redraw();
    }
  }

  function openModal() {
    if (!modalEl) buildModal();
    modalEl.hidden = false;
    syncControls();
    redraw();
  }

  function closeModal() {
    if (modalEl) modalEl.hidden = true;
  }

  function saveImage() {
    if (!picked.length) {
      toastr.info('还没有选段落');
      return;
    }
    try {
      previewCanvas.toBlob(function (blob) {
        if (!blob) {
          toastr.error('导出失败');
          return;
        }
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        var stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
        a.href = url;
        a.download = 'RP分享图-' + stamp + '.png';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () {
          URL.revokeObjectURL(url);
        }, 3000);
        toastr.success('已保存到下载文件夹');
      }, 'image/png');
    } catch (e) {
      console.error('[RP分享图] 导出失败', e);
      toastr.error('导出失败，可能是背景图跨域');
    }
  }

  /* ------------------------------------------------------------ 启动 */

  function init() {
    injectStyle();
    buildFab();
    buildModal();

    // 拖选正文即加入分享篮
    document.addEventListener('mouseup', onSelectionMouseUp);
    document.addEventListener('touchend', onSelectionMouseUp);

    window.addEventListener('pagehide', destroy, { once: true });
    console.log('[RP分享图] 插件已加载');
  }

  function destroy() {
    document.removeEventListener('mouseup', onSelectionMouseUp);
    document.removeEventListener('touchend', onSelectionMouseUp);
    var r = document.getElementById(ROOT_ID);
    if (r) r.remove();
    var m = document.getElementById(MODAL_ID);
    if (m) m.remove();
    var s = document.getElementById(ROOT_ID + '-style');
    if (s) s.remove();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
