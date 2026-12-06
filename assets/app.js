/* ============================================================
   Hannah's Listening Workshop · app.js
   1) 顶部音频播放器（倍速 / 前后 15 秒 / 循环 / 拖动进度）
   2) 原文分句 + 答案句高亮 + 干扰项按类型分色
   3) 题目判分 + 点击定位原文
   4) B2–C1 词汇（IPA / 发音 / 释义 / 例句定位）
   5) 长难句结构分析
   ============================================================ */
(function () {
  'use strict';

  var UNITS = (window.UNITS || []).slice();
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* ---------- 0. 干扰项类型 ---------- */
  var TYPE = {
    ok:   { label: '正确',     cls: 'is-ok',   c: '#16794f', bg: 'rgba(22,121,79,.22)' },
    trap: { label: '原词陷阱', cls: 'is-trap', c: '#b45309', bg: 'rgba(180,83,9,.20)' },
    part: { label: '部分正确', cls: 'is-part', c: '#1d5fa8', bg: 'rgba(29,95,168,.18)' },
    opp:  { label: '与原文相反', cls: 'is-opp', c: '#a02121', bg: 'rgba(160,33,33,.18)' },
    none: { label: '未提及',   cls: 'is-none', c: '#6b7280', bg: 'rgba(107,114,128,.18)' }
  };

  /* 答案句按题号取色：同一题固定一色，相邻题色相拉开 */
  var ANS_HUE = [45, 145, 205, 270, 20, 330, 175, 240, 355, 100];
  function ansColor(no) {
    var h = ANS_HUE[Math.abs(no) % ANS_HUE.length];
    return {
      c: 'hsl(' + h + ' 58% 40%)',
      bg: 'hsla(' + h + ' 78% 62% / .52)'
    };
  }

  /* ---------- 1. 工具 ---------- */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  /* 等长归一：只做 1:1 字符替换，用于在原文中按索引切片 */
  function loose(s) {
    return String(s)
      .replace(/[\u2018\u2019\u02BC]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/[\u2013\u2014]/g, '-')
      .toLowerCase();
  }
  /* 比对用归一：再压空白 */
  function norm(s) {
    return loose(s).replace(/\s+/g, ' ').trim();
  }
  function fmt(t) {
    if (!isFinite(t) || t < 0) t = 0;
    var m = Math.floor(t / 60), s = Math.floor(t % 60);
    return m + ':' + (s < 10 ? '0' : '') + s;
  }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  /* ---------- 2. 分句 ---------- */
  var ABBR = /(?:\b(?:mr|mrs|ms|dr|prof|st|no|etc|vs|e\.g|i\.e)\.|[^.!?]\b[A-Z]\.)$/i;

  function splitSentences(text) {
    var re = /[.!?][\u201D\u2019"']?\s+(?=[A-Z0-9\u201C\u2018"'(£])/g;
    var raw = [], last = 0, m;
    while ((m = re.exec(text)) !== null) {
      raw.push(text.slice(last, m.index + m[0].trim().length));
      last = m.index + m[0].length;
    }
    raw.push(text.slice(last));

    var out = [];
    for (var i = 0; i < raw.length; i++) {
      var p = raw[i].trim();
      if (!p) continue;
      if (out.length) {
        var prev = out[out.length - 1];
        if (ABBR.test(prev) || /^[a-z]/.test(p)) { out[out.length - 1] = prev + ' ' + p; continue; }
      }
      out.push(p);
    }
    return out;
  }

  /* ---------- 3. 状态 ---------- */
  var state = {
    i: 0,
    tab: 'q',
    picks: {},   // {unitId: {no: 'A'}}
    shown: {},   // {unitId: {no: true}}
    rate: 1,
    loop: false,
    noHl: false,
    focus: null
  };

  var audio = $('#audio');
  var article = $('#article');
  var aScroll = $('#aScroll');
  var tabbody = $('#tabbody');
  var bScroll = $('#bScroll');
  var track = $('#track');
  var SENTS = [];      // [{el, text}]
  var QMAP = {};       // sid -> [qno]

  function cur() { return UNITS[state.i]; }
  function picks() { var id = cur().id; return state.picks[id] || (state.picks[id] = {}); }
  function shown() { var id = cur().id; return state.shown[id] || (state.shown[id] = {}); }
  function qByNo(no) { return cur().questions.filter(function (q) { return q.no === +no; })[0]; }

  /* ---------- 4. 原文渲染 ---------- */
  function renderTranscript() {
    var u = cur();
    var html = '';
    u.blocks.forEach(function (b, bi) {
      html += '<div class="blk">';
      html += '<div class="blk-hd"><span class="blk-tag">' + esc(b.tag) + '</span>'
        + '<span class="blk-head">' + esc(b.head) + '</span>'
        + (b.who ? '<span class="blk-who">' + esc(b.who) + '</span>' : '') + '</div>';
      b.lines.forEach(function (ln, li) {
        var inner = splitSentences(ln.t).map(function (s, si) {
          return '<span class="sent" data-sid="' + bi + '-' + li + '-' + si + '">' + esc(s) + '</span>';
        }).join(' ');
        if (ln.w === 'T') {
          html += '<div class="line" data-w="T"><div class="ltxt">' + inner + '</div></div>';
        } else {
          html += '<div class="line" data-w="' + ln.w + '"><span class="who">' + ln.w
            + '</span><div class="ltxt">' + inner + '</div></div>';
        }
      });
      html += '</div>';
    });
    html += '<div class="a-end">— END OF TRANSCRIPT —</div>';
    article.innerHTML = html;

    SENTS = $$('.sent', article).map(function (el) {
      return { el: el, text: norm(el.textContent) };
    });
    QMAP = {};
  }

  function findSent(phrase) {
    var n = norm(phrase);
    if (!n) return -1;
    var i;
    for (i = 0; i < SENTS.length; i++) { if (SENTS[i].text.indexOf(n) >= 0) return i; }
    var head = n.slice(0, Math.min(56, n.length));
    if (head.length > 14) {
      for (i = 0; i < SENTS.length; i++) { if (SENTS[i].text.indexOf(head) >= 0) return i; }
    }
    var tail = n.slice(-Math.min(40, n.length));
    if (tail.length > 14) {
      for (i = 0; i < SENTS.length; i++) { if (SENTS[i].text.indexOf(tail) >= 0) return i; }
    }
    return -1;
  }

  /* 在 el 内把 phrase 包成 mark（可跨文本节点），返回第一个 mark */
  function wrapIn(el, phrase, cls, lt) {
    var needle = norm(phrase);
    if (!needle || !el) return null;

    var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
    var nodes = [], n;
    while ((n = walker.nextNode())) nodes.push(n);

    var full = '', map = [];
    nodes.forEach(function (nd) {
      map.push({ node: nd, start: full.length });
      full += nd.nodeValue;
    });
    var low = loose(full);
    var idx = low.indexOf(needle);
    if (idx < 0) return null;
    var end = idx + needle.length;

    var segs = [];
    map.forEach(function (m, i) {
      var s0 = m.start;
      var e0 = (i + 1 < map.length) ? map[i + 1].start : full.length;
      if (e0 <= idx || s0 >= end) return;
      segs.push({ node: m.node, a: Math.max(idx, s0) - s0, b: Math.min(end, e0) - s0 });
    });

    var made = [];
    segs.forEach(function (sg) {
      var node = sg.node, a = sg.a, b = sg.b;
      if (!node.nodeValue.length) return;
      if (a > 0) { node = node.splitText(a); b -= a; }
      if (b < node.nodeValue.length) node.splitText(b);
      if (!/\S/.test(node.nodeValue)) return;   // 纯空白不包 mark
      var mk = document.createElement('mark');
      mk.className = cls;
      node.parentNode.insertBefore(mk, node);
      mk.appendChild(node);
      made.push(mk);
    });
    if (lt && made.length) made[made.length - 1].setAttribute('data-lt', lt);
    return made.length ? made[0] : null;
  }

  function unwrap(sel) {
    $$(sel, article).forEach(function (mk) {
      var p = mk.parentNode;
      if (!p) return;
      while (mk.firstChild) p.insertBefore(mk.firstChild, mk);
      p.removeChild(mk);
      p.normalize();
    });
  }

  /* 答案句 + 精确短语 */
  function paint() {
    unwrap('mark.mk');
    $$('.sent', article).forEach(function (el) {
      el.classList.remove('is-ans', 'is-dev', 'on', 'is-loc');
      delete el.dataset.q; delete el.dataset.dt;
      el.style.removeProperty('--dt-c'); el.style.removeProperty('--dt-bg');
      el.style.removeProperty('--ans-c'); el.style.removeProperty('--ans-bg');
    });

    cur().questions.forEach(function (q) {
      var idx = findSent(q.ev);
      if (idx < 0) { console.warn('[答案句未匹配] Q' + q.no); return; }
      var el = SENTS[idx].el;
      var mk = wrapIn(el, q.ev, 'mk') || wrapIn(el.parentNode, q.ev, 'mk');
      var host = mk ? mk.closest('.sent') : el;
      host.classList.add('is-ans');
      host.dataset.q = q.no;
      var ac = ansColor(q.no);
      host.style.setProperty('--ans-c', ac.c);
      host.style.setProperty('--ans-bg', ac.bg);
      q._si = idx;
      var bi = +(host.dataset.sid || '0').split('-')[0];
      q._tag = (cur().blocks[bi] || {}).tag || '';
      QMAP[idx] = QMAP[idx] || [];
      if (QMAP[idx].indexOf(q.no) < 0) QMAP[idx].push(q.no);
    });
  }

  /* 聚焦某题：亮答案句 + 画干扰项证据 */
  function focusQ(no) {
    no = +no;
    state.focus = no;
    var q = qByNo(no);
    if (!q) return;

    $$('.sent', article).forEach(function (el) { el.classList.remove('on'); });
    unwrap('mark.mk.dev');
    $$('.sent.is-dev', article).forEach(function (el) {
      el.classList.remove('is-dev');
      delete el.dataset.dt;
      el.style.removeProperty('--dt-c'); el.style.removeProperty('--dt-bg');
    });

    aScroll.classList.add('is-focus');
    $$('.sent.is-ans', article).forEach(function (el) {
      if (el.dataset.q === String(no)) el.classList.add('on');
    });

    var devHosts = [];
    Object.keys(q.dev || {}).forEach(function (L) {
      var info = q.why[L];
      if (!info || info.t === 'ok') return;
      var idx = findSent(q.dev[L]);
      if (idx < 0) return;
      var el = SENTS[idx].el;
      var mk = wrapIn(el, q.dev[L], 'mk dev d-' + info.t, L) || wrapIn(el.parentNode, q.dev[L], 'mk dev d-' + info.t, L);
      var host = mk ? mk.closest('.sent') : el;
      /* 干扰项与答案句同句时，只在句内着色，不覆盖答案句底色 */
      if (!host.classList.contains('is-ans')) {
        host.classList.add('is-dev', 'on');
        host.dataset.dt = L;
        host.style.setProperty('--dt-c', TYPE[info.t].c);
        host.style.setProperty('--dt-bg', TYPE[info.t].bg);
        devHosts.push(host);
      }
    });
    /* 同一句承载多个干扰项时，去掉句子底色，只保留短语本身的颜色 */
    devHosts.forEach(function (h) {
      var lts = {};
      $$('mark.mk.dev', h).forEach(function (m) { if (m.dataset.lt) lts[m.dataset.lt] = 1; });
      if (Object.keys(lts).length > 1) h.classList.remove('is-dev');
    });

    var target = $('.sent.is-ans[data-q="' + no + '"]', article);
    if (target) {
      scrollToEl(target);
      target.classList.remove('flash');
      void target.offsetWidth;
      target.classList.add('flash');
      setTimeout(function () { target.classList.remove('flash'); }, 1100);
    }
  }

  function clearFocus() {
    state.focus = null;
    aScroll.classList.remove('is-focus');
    $$('.sent', article).forEach(function (el) { el.classList.remove('on'); });
    unwrap('mark.mk.dev');
    $$('.sent.is-dev', article).forEach(function (el) {
      el.classList.remove('is-dev');
      delete el.dataset.dt;
      el.style.removeProperty('--dt-c'); el.style.removeProperty('--dt-bg');
    });
  }

  function scrollToEl(el, box, ratio) {
    box = box || aScroll;
    if (!el || !box) return;
    var rb = box.getBoundingClientRect();
    var re = el.getBoundingClientRect();
    var delta = re.top - rb.top - box.clientHeight * (ratio == null ? 0.3 : ratio);
    box.scrollTo({ top: Math.max(0, box.scrollTop + delta), behavior: 'smooth' });
  }

  function scrollIn(box, el, ratio) {
    scrollToEl(el, box, ratio == null ? 0.06 : ratio);
  }

  /* ---------- 5. 头部 ---------- */
  function renderHead() {
    var u = cur();
    $('#aMeta').innerHTML = (u.meta || []).map(function (t, i) {
      return '<span class="chip' + (i === 0 ? ' chip-dark' : '') + '">' + esc(t) + '</span>';
    }).join('');
    $('#aTitle').textContent = u.sub || u.title;
    $('#aIntro').textContent = u.intro || '';

    var legend = [
      ['答案句', '#ffd666', ''],
      ['原词陷阱', TYPE.trap.c, ''],
      ['部分正确', TYPE.part.c, ''],
      ['与原文相反', TYPE.opp.c, ''],
      ['未提及', TYPE.none.c, '']
    ];
    $('#legend').innerHTML = legend.map(function (x) {
      return '<span class="lg"><i style="background:' + x[1] + '"></i>' + esc(x[0]) + '</span>';
    }).join('');

    $('#audName').textContent = u.title;
    $('#audSub').textContent = u.sub ? '　·　' + u.sub : '';
  }

  /* ---------- 6. 题目 ---------- */
  function renderQ() {
    var u = cur();
    var pk = picks(), sw = shown();

    tabbody.innerHTML = u.questions.map(function (q) {
      var pick = pk[q.no] || null;
      var rev = !!sw[q.no] || !!pick;
      var correct = pick && pick === q.ans;

      var opts = q.opts.map(function (txt, i) {
        var L = 'ABC'[i];
        var cls = 'opt', tag = '';
        if (rev) {
          var t = (q.why[L] || {}).t || 'none';
          cls += ' ' + TYPE[t].cls;
          if (pick === L) cls += ' is-pick';
          tag = '<span class="otag-tx">' + TYPE[t].label + '</span>';
        } else if (pick === L) {
          cls += ' is-pick';
        }
        return '<button class="' + cls + '" type="button" data-act="pick" data-q="' + q.no
          + '" data-l="' + L + '"><b>' + L + '</b><span class="otx">' + esc(txt) + '</span>' + tag + '</button>';
      }).join('');

      var whyRows = rev ? Object.keys(q.why).map(function (L) {
        var info = q.why[L];
        return '<div class="whyrow"><span class="wlt ' + info.t + '">' + L + '</span>'
          + '<span class="wtx' + (info.t === 'ok' ? ' ok' : '') + '">' + esc(info.s) + '</span></div>';
      }).join('') : '';

      var detail = rev
        ? '<div class="drow"><div class="dlabel">答案</div><div class="dtext"><b>' + q.ans
            + '</b> · <span class="quote">' + esc(q.ev) + '</span></div></div>'
          + '<div class="drow"><div class="dlabel">依据</div><div class="dtext">' + esc(q.note) + '</div></div>'
          + '<div class="drow"><div class="dlabel">选项</div><div class="dtext">' + whyRows + '</div></div>'
        : '<div class="drow"><div class="dlabel">提示</div><div class="dtext">先选一个选项；或点「看解析」直接对照原文与干扰项。</div></div>';

      return '<div class="qcard' + (rev ? (correct ? ' is-done' : ' is-wrong') : '') + (rev ? ' revealed' : '')
        + '" data-q="' + q.no + '">'
        + '<div class="qhead" data-act="focus" data-q="' + q.no + '">'
        + '<span class="qno">' + q.no + '</span>'
        + '<span class="qstem">' + esc(q.stem) + '</span>'
        + '<span class="qmarks">' + q.marks + '</span></div>'
        + '<div class="opts">' + opts + '</div>'
        + '<div class="qloc"><span>答案句</span>' + (q._tag ? '<b>' + esc(q._tag) + '</b>' : '')
        + '<button class="jump" type="button" data-act="focus" data-q="' + q.no + '">定位原文</button>'
        + (rev ? '' : '<button class="jump" type="button" data-act="reveal" data-q="' + q.no + '">看解析</button>')
        + '</div>'
        + '<div class="detail">' + detail + '</div>'
        + '</div>';
    }).join('');

    updateScore();
  }

  function updateScore() {
    var u = cur(), pk = picks(), got = 0;
    u.questions.forEach(function (q) { if (pk[q.no] === q.ans) got++; });
    $('#scoreChip').textContent = got + '/' + u.questions.length;
    $('#cQ').textContent = u.questions.length;
    $('#cV').textContent = (u.vocab || []).length;
    $('#cS').textContent = (u.syntax || []).length;
  }

  /* ---------- 7. 词汇 ---------- */
  function markWord(sent, word) {
    var base = String(word).split(' ')[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    var re = new RegExp('\\b(' + base + '(?:s|es|ed|d|ing|ies|ied)?)\\b', 'i');
    var m = re.exec(sent);
    if (!m) return esc(sent);
    return esc(sent.slice(0, m.index)) + '<mark>' + esc(m[1]) + '</mark>' + esc(sent.slice(m.index + m[1].length));
  }

  function renderV() {
    var u = cur();
    var list = u.vocab || [];
    if (!list.length) { tabbody.innerHTML = '<div class="empty">本篇暂无词汇条目。</div>'; return; }

    tabbody.innerHTML = list.map(function (v, i) {
      return '<div class="vitem">'
        + '<div class="lv ' + esc(v.lvl || 'B2') + '">' + esc(v.lvl || 'B2') + '</div>'
        + '<div class="vbody">'
        + '<div class="vhead">'
        + '<button class="vword" type="button" data-act="say" data-say="' + esc(v.w) + '">' + esc(v.w) + '</button>'
        + '<span class="ipa">' + esc(v.ipa || '') + '</span>'
        + '<button class="say" type="button" data-act="say" data-say="' + esc(v.w) + '" aria-label="发音">'
        + '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h3.2L12 19V5L7.2 9H4zm11.3-1.4a1 1 0 0 0 0 1.4 4 4 0 0 1 0 5.6 1 1 0 1 0 1.4 1.4 6 6 0 0 0 0-8.4 1 1 0 0 0-1.4 0z"/></svg>'
        + '</button>'
        + '<span class="vpos">' + esc(v.pos || '') + '</span>'
        + '</div>'
        + '<div class="vcn">' + esc(v.cn || '') + '</div>'
        + '<div class="vdef">' + esc(v.def || '') + '</div>'
        + '<div class="vsent" data-act="vloc" data-q="' + i + '">' + markWord(v.sent || '', v.w) + '</div>'
        + '</div></div>';
    }).join('');
  }

  /* ---------- 8. 长难句 ---------- */
  function renderS() {
    var u = cur();
    var list = u.syntax || [];
    if (!list.length) { tabbody.innerHTML = '<div class="empty">本篇暂无长难句条目。</div>'; return; }

    tabbody.innerHTML = list.map(function (s, i) {
      var tags = (s.tags || []).map(function (t) { return '<span class="sx-tag">' + esc(t) + '</span>'; }).join('');
      var parts = (s.parts || []).map(function (p) {
        return '<li><span class="r">' + esc(p[1]) + '</span><span class="t">' + esc(p[0]) + '</span></li>';
      }).join('');
      return '<div class="sx">'
        + '<div class="sx-tags">' + tags + '</div>'
        + '<div class="sx-top"><div class="sx-en">' + esc(s.en) + '</div>'
        + '<button class="sx-jump" type="button" data-act="sloc" data-q="' + i + '">原文</button></div>'
        + '<ul class="sx-parts">' + parts + '</ul>'
        + (s.main ? '<div class="sx-main"><span>主干</span>' + esc(s.main) + '</div>' : '')
        + (s.cn ? '<div class="sx-cn">' + esc(s.cn) + '</div>' : '')
        + (s.note ? '<div class="sx-note"><span>考点</span>' + esc(s.note) + '</div>' : '')
        + '</div>';
    }).join('');
  }

  /* ---------- 9. 渲染调度 ---------- */
  function renderTab() {
    $$('.tab').forEach(function (b) { b.classList.toggle('is-on', b.dataset.tab === state.tab); });
    if (state.tab === 'q') renderQ();
    else if (state.tab === 'v') renderV();
    else renderS();
    updateScore();
    bScroll.scrollTop = 0;
  }

  function renderAll() {
    renderHead();
    renderTranscript();
    paint();
    clearFocus();
    renderTab();
    aScroll.scrollTop = 0;
  }

  /* ---------- 10. 音频 ---------- */
  var drag = false;

  function setPlaying(on) {
    $('#btnPlay').classList.toggle('is-playing', !!on);
    $('#btnPlay').setAttribute('aria-label', on ? '暂停' : '播放');
  }

  function togglePlay() {
    if (audio.paused) {
      var p = audio.play();
      if (p && p.catch) p.catch(function () { toast('音频加载失败，请检查网络'); });
    } else {
      audio.pause();
      playEnd = 0;
    }
  }

  /* ---------- 10b. 句子级播放 ---------- */
  var playEnd = 0;      // >0 时表示"播到该秒自动停"
  var playRaf = 0;
  var playEl = null;

  function timingOf() {
    return (window.TIMING || {})[cur().id] || null;
  }

  function clearPlaying() {
    $$('.sent.is-playing', article).forEach(function (el) { el.classList.remove('is-playing'); });
    playEl = null;
  }

  function paintPlaying(el) {
    clearPlaying();
    if (el) { el.classList.add('is-playing'); playEl = el; }
  }

  function tickPlay() {
    if (playEnd && audio.currentTime >= playEnd) {
      audio.pause();
      playEnd = 0;
      var keep = playEl;
      setTimeout(function () { if (!playEnd && playEl === keep) clearPlaying(); }, 1100);
    }
    playRaf = audio.paused ? 0 : requestAnimationFrame(tickPlay);
  }

  function playRange(s, e) {
    if (!isFinite(s) || !isFinite(e) || e <= s) return false;
    playEnd = e;
    if (Math.abs(audio.currentTime - s) > 0.03) audio.currentTime = s;
    var p = audio.play();
    if (p && p.catch) p.catch(function () {});
    if (!playRaf) playRaf = requestAnimationFrame(tickPlay);
    return true;
  }

  /* 播放第 idx 句：自动选离当前播放位置最近的那一遍 */
  function playSent(idx, el) {
    var T = timingOf();
    if (!T || !T.sents || !T.sents[idx]) return false;
    var spans = T.sents[idx];
    var best = 0, bd = Infinity;
    spans.forEach(function (sp, k) {
      var inside = audio.currentTime >= sp[0] - 0.25 && audio.currentTime <= sp[1] + 0.25;
      var d = inside ? -1 : Math.abs(audio.currentTime - sp[0]);
      if (d < bd) { bd = d; best = k; }
    });
    var sp = spans[best];
    var ok = playRange(sp[0], sp[1]);
    if (ok) paintPlaying(el || (SENTS[idx] && SENTS[idx].el));
    return ok;
  }

  function seekTo(t) {
    if (!isFinite(audio.duration)) return;
    playEnd = 0;                       // 手动跳转时取消"播到句末"的限制
    audio.currentTime = clamp(t, 0, audio.duration);
    paintProgress();
  }

  function paintProgress() {
    var d = audio.duration;
    var p = (isFinite(d) && d > 0) ? audio.currentTime / d : 0;
    var pct = (p * 100).toFixed(2) + '%';
    $('#trackFill').style.width = pct;
    $('#trackKnob').style.left = pct;
    track.setAttribute('aria-valuenow', Math.round(p * 100));
    $('#tCur').textContent = fmt(audio.currentTime);
  }

  function paintBuffered() {
    var d = audio.duration;
    if (!isFinite(d) || !d || !audio.buffered.length) return;
    var e = audio.buffered.end(audio.buffered.length - 1);
    $('#trackBuf').style.width = Math.min(100, e / d * 100).toFixed(2) + '%';
  }

  function ratioFromEvent(e) {
    var r = track.getBoundingClientRect();
    return clamp((e.clientX - r.left) / Math.max(1, r.width), 0, 1);
  }

  /* ---------- 11. 事件 ---------- */
  $('#partSeg').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-i]');
    if (!b) return;
    var i = +b.dataset.i;
    if (i === state.i) return;
    state.i = i;
    $$('#partSeg button').forEach(function (x) { x.classList.toggle('is-on', +x.dataset.i === i); });
    audio.pause();
    playEnd = 0;
    clearPlaying();
    audio.src = cur().audio;
    audio.load();
    $('#tDur').textContent = '--:--';
    paintProgress();
    renderAll();
  });

  $('#btnPlay').addEventListener('click', togglePlay);
  $('#btnBack').addEventListener('click', function () { seekTo(audio.currentTime - 15); });
  $('#btnFwd').addEventListener('click', function () { seekTo(audio.currentTime + 15); });

  $('#rates').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-rate]');
    if (!b) return;
    state.rate = +b.dataset.rate;
    audio.playbackRate = state.rate;
    $$('#rates button').forEach(function (x) { x.classList.toggle('is-on', +x.dataset.rate === state.rate); });
  });

  $('#btnLoop').addEventListener('click', function () {
    state.loop = !state.loop;
    audio.loop = state.loop;
    this.classList.toggle('is-on', state.loop);
  });

  track.addEventListener('pointerdown', function (e) {
    drag = true;
    track.setPointerCapture && track.setPointerCapture(e.pointerId);
    seekTo(ratioFromEvent(e) * (audio.duration || 0));
  });
  track.addEventListener('pointermove', function (e) {
    if (!drag) return;
    seekTo(ratioFromEvent(e) * (audio.duration || 0));
  });
  window.addEventListener('pointerup', function () { drag = false; });

  track.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowRight') { seekTo(audio.currentTime + 5); e.preventDefault(); }
    if (e.key === 'ArrowLeft') { seekTo(audio.currentTime - 5); e.preventDefault(); }
  });

  audio.addEventListener('loadedmetadata', function () {
    $('#tDur').textContent = fmt(audio.duration);
    paintProgress();
  });
  audio.addEventListener('timeupdate', paintProgress);
  audio.addEventListener('progress', paintBuffered);
  audio.addEventListener('play', function () { setPlaying(true); });
  audio.addEventListener('pause', function () { setPlaying(false); });
  audio.addEventListener('ended', function () { setPlaying(false); });
  audio.addEventListener('error', function () {
    if (audio.src) toast('音频加载失败：' + (audio.error && audio.error.code === 4 ? '文件格式不支持' : '请检查文件路径'));
  });

  $('#btnToggle').addEventListener('click', function () {
    state.noHl = !state.noHl;
    aScroll.classList.toggle('no-hl', state.noHl);
    this.textContent = state.noHl ? '显示高亮' : '隐藏高亮';
    this.classList.toggle('is-off', state.noHl);
  });

  $('#btnReset').addEventListener('click', function () {
    state.picks[cur().id] = {};
    state.shown[cur().id] = {};
    clearFocus();
    renderTab();
    toast('已清空本部分作答');
  });

  $('#tabs').addEventListener('click', function (e) {
    var b = e.target.closest('.tab');
    if (!b) return;
    state.tab = b.dataset.tab;
    if (state.tab !== 'q') clearFocus();
    renderTab();
  });

  /* 原文点击：句子 → 播放该句；若为答案句，同时定位对应题目 */
  article.addEventListener('click', function (e) {
    var s = e.target.closest('.sent');
    if (!s) return;
    var sid = s.dataset.sid;
    var idx = -1;
    for (var i = 0; i < SENTS.length; i++) { if (SENTS[i].el === s) { idx = i; break; } }

    var played = playSent(idx, s);

    var qs = QMAP[idx] || [];
    if (!qs.length) {
      if (!played) {
        $$('.sent.is-loc', article).forEach(function (x) { x.classList.remove('is-loc'); });
        s.classList.add('is-loc');
        setTimeout(function () { s.classList.remove('is-loc'); }, 2200);
      }
      return;
    }
    if (state.tab !== 'q') { state.tab = 'q'; renderTab(); }
    /* 只轻量激活题卡，不展开解析、不滚动，避免打断听读 */
    var card = $('.qcard[data-q="' + qs[0] + '"]');
    if (card) {
      $$('.qcard').forEach(function (c) { c.classList.remove('is-active'); });
      card.classList.add('is-active');
    }
  });

  /* 右栏点击 */
  tabbody.addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]');
    if (!b) return;
    var act = b.dataset.act;

    if (act === 'pick') {
      var no = +b.dataset.q;
      var L = b.dataset.l;
      if (shown()[no]) return;           // 已看解析，锁定
      picks()[no] = L;
      shown()[no] = true;
      renderQ();
      focusQ(no);
      var card = $('.qcard[data-q="' + no + '"]');
      if (card) { $$('.qcard').forEach(function (c) { c.classList.remove('is-active'); }); card.classList.add('is-active'); }
      var q = qByNo(no);
      toast(L === q.ans ? 'Q' + no + ' 正确' : 'Q' + no + ' 错了，看右侧干扰项分析');
      return;
    }

    if (act === 'reveal') {
      var n2 = +b.dataset.q;
      shown()[n2] = true;
      renderQ();
      focusQ(n2);
      var c2 = $('.qcard[data-q="' + n2 + '"]');
      if (c2) { $$('.qcard').forEach(function (c) { c.classList.remove('is-active'); }); c2.classList.add('is-active'); }
      return;
    }

    if (act === 'focus') {
      var n3 = +b.dataset.q;
      var c3 = $('.qcard[data-q="' + n3 + '"]');
      $$('.qcard').forEach(function (c) { c.classList.remove('is-active'); });
      if (c3) c3.classList.add('is-active');
      focusQ(n3);
      var q3 = qByNo(n3);
      if (q3 && q3._si >= 0) playSent(q3._si, SENTS[q3._si] && SENTS[q3._si].el);
      return;
    }

    if (act === 'say') {
      say(b.dataset.say);
      return;
    }

    if (act === 'vloc') {
      var v = (cur().vocab || [])[+b.dataset.q];
      if (!v) return;
      locateText(v.sent, v.w);
      return;
    }

    if (act === 'sloc') {
      var sx = (cur().syntax || [])[+b.dataset.q];
      if (!sx) return;
      locateText(sx.en, '');
      return;
    }
  });

  /* 在原文中临时定位一段文字（词汇例句 / 长难句），并播放该句 */
  function locateText(text, word) {
    $$('.sent.is-loc', article).forEach(function (x) { x.classList.remove('is-loc'); });
    var idx = findSent(text);
    var target = idx >= 0 ? SENTS[idx].el : null;
    if (!target && word) {
      var i2 = findSent(word);
      if (i2 >= 0) { idx = i2; target = SENTS[i2].el; }
    }
    if (!target) { toast('原文中未找到对应句子'); return; }
    target.classList.add('is-loc');
    scrollToEl(target);
    setTimeout(function () { target.classList.remove('is-loc'); }, 2600);
    if (idx >= 0) playSent(idx, target);
  }

  /* ---------- 12. 发音 ---------- */
  var voice = null;
  function pickVoice() {
    if (!window.speechSynthesis) return;
    var vs = window.speechSynthesis.getVoices() || [];
    var gb = vs.filter(function (v) { return /en[-_]GB/i.test(v.lang); });
    var other = vs.filter(function (v) { return /^en/i.test(v.lang); });
    voice = gb[0] || other[0] || null;
  }
  if (window.speechSynthesis) {
    pickVoice();
    window.speechSynthesis.onvoiceschanged = pickVoice;
  }
  function say(text) {
    if (!window.speechSynthesis || !text) { toast('当前浏览器不支持发音'); return; }
    try {
      window.speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(String(text).replace(/\s+/g, ' '));
      u.lang = 'en-GB';
      u.rate = 0.92;
      if (voice) u.voice = voice;
      window.speechSynthesis.speak(u);
    } catch (err) { toast('发音失败'); }
  }

  /* ---------- 13. 提示 ---------- */
  var toastTimer = null;
  function toast(msg) {
    var t = $('#toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('on');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('on'); }, 1900);
  }

  /* ---------- 14. 快捷键 ---------- */
  document.addEventListener('keydown', function (e) {
    var tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'button' || tag === 'a' || e.target.isContentEditable) return;
    if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
    if (e.key === 'Escape') clearFocus();
  });

  /* ---------- 15. 移动端 ---------- */
  var fab = $('#fab');
  function syncFab() {
    var pb = $('.pane-b'), pt = $('.pane-a');
    if (!pb || !pt) return;
    var onQ = pb.getBoundingClientRect().top < window.innerHeight * 0.5;
    fab.textContent = onQ ? '看原文' : '看题目';
    fab.dataset.to = onQ ? 'a' : 'b';
  }
  fab.addEventListener('click', function () {
    var el = $('.pane-b');
    if (fab.dataset.to === 'a') el = $('.pane-a');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setTimeout(syncFab, 420);
  });
  var fabTick = null;
  window.addEventListener('scroll', function () {
    if (fabTick) return;
    fabTick = setTimeout(function () { fabTick = null; syncFab(); }, 160);
  }, { passive: true });

  /* ---------- 16. 启动 ---------- */
  function init() {
    if (!UNITS.length) {
      document.body.innerHTML = '<p style="padding:40px;font-family:sans-serif">数据未加载。</p>';
      return;
    }
    $('#partSeg').innerHTML = UNITS.map(function (u, i) {
      var qs = u.questions.map(function (q) { return q.no; });
      return '<button type="button" data-i="' + i + '" class="' + (i === 0 ? 'is-on' : '') + '">'
        + esc(u.label) + ' <i>Q' + qs[0] + '–' + qs[qs.length - 1] + '</i></button>';
    }).join('');

    $('#rates').innerHTML = [0.75, 1, 1.25].map(function (r) {
      return '<button type="button" data-rate="' + r + '" class="' + (r === 1 ? 'is-on' : '') + '">' + r + '×</button>';
    }).join('');

    var x = $('#xlink');
    if (x) x.href = 'https://cbydh7v78c-prog.github.io/hannahs-reading-workshop-ex34/';

    audio.src = cur().audio;
    audio.playbackRate = state.rate;

    renderAll();
    syncFab();

    /* 自检钩子：控制台可查未匹配的答案句 */
    window.__selfCheck = function () {
      var bad = [];
      cur().questions.forEach(function (q) {
        if (findSent(q.ev) < 0) bad.push('Q' + q.no + ' 答案句');
        Object.keys(q.dev || {}).forEach(function (L) {
          if (findSent(q.dev[L]) < 0) bad.push('Q' + q.no + ' 干扰项' + L);
        });
      });
      (cur().vocab || []).forEach(function (v) {
        if (findSent(v.sent) < 0) bad.push('词汇 ' + v.w);
      });
      (cur().syntax || []).forEach(function (s) {
        if (findSent(s.en) < 0) bad.push('长难句 ' + s.en.slice(0, 30));
      });
      return bad;
    };
  }

  init();
})();
