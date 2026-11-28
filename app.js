/* ============================================================
   게임 점수판 — 스컬킹 · 마이티 · 티츄 · 통합 계산기
   단일 페이지 웹앱 (localStorage 자동 저장)
   ============================================================ */
(function () {
  'use strict';

  /* ------------------------------------------------------------
     기본 도구
  ------------------------------------------------------------ */

  var appEl = document.getElementById('app');
  var tabsEl = document.getElementById('tabs');
  var overlayEl = document.getElementById('overlay');
  var modalTitleEl = document.getElementById('modalTitle');
  var modalBodyEl = document.getElementById('modalBody');
  var modalFootEl = document.getElementById('modalFoot');

  var STORE_KEY = 'boardgame-scoreboard-v1';
  var UNIFIED_MIN_PLAYERS = 2;
  var UNIFIED_MAX_PLAYERS = 20;

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function uid() {
    return 'p' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3);
  }

  function fmt(n) {
    return (n > 0 ? '+' : '') + n;
  }

  function clampInt(value, min, max, fallback) {
    var n = Number(value);
    if (!isFinite(n)) return fallback;
    n = Math.trunc(n);
    if (n < min) return min;
    if (n > max) return max;
    return n;
  }

  function sum(values) {
    return values.reduce(function (a, b) { return a + b; }, 0);
  }

  /* ------------------------------------------------------------
     상태
  ------------------------------------------------------------ */

  function defaultSkull() {
    return {
      players: [1, 2, 3, 4].map(function (i) { return { id: uid(), name: '플레이어 ' + i, since: 1 }; }),
      rounds: Array.from({ length: 10 }, function () { return { bids: {}, tricks: {} }; }),
      round: 1
    };
  }

  function defaultMighty(count) {
    count = count || 5;
    var players = [];
    for (var i = 1; i <= count; i++) players.push({ id: uid(), name: '플레이어 ' + i });
    return {
      count: count,
      players: players,
      rounds: [],
      draft: { declarer: null, friend: null, noFriend: false, bid: 15, points: 0, nogi: false }
    };
  }

  function defaultTichu() {
    return {
      goal: 1000,
      teams: {
        A: { name: 'A팀', p1: '플레이어 1', p2: '플레이어 2' },
        B: { name: 'B팀', p1: '플레이어 3', p2: '플레이어 4' }
      },
      rounds: [],
      draft: {
        oneTwo: 'none',
        cardA: 50,
        cardB: 50,
        tichus: { A1: null, A2: null, B1: null, B2: null }
      },
      winner: null,
      continued: false
    };
  }

  function defaultUnified() {
    var players = [];
    for (var i = 1; i <= 4; i++) players.push({ id: uid(), name: '플레이어 ' + i });
    return { players: players, rounds: [], draft: {}, editing: null };
  }

  function freshState() {
    return {
      view: 'home',
      skull: defaultSkull(),
      mighty: defaultMighty(5),
      tichu: defaultTichu(),
      unified: defaultUnified()
    };
  }

  function normalizePlayer(raw, index) {
    if (!raw || typeof raw !== 'object') return null;
    var id = raw.id ? String(raw.id) : uid();
    var name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 14) : '플레이어 ' + (index + 1);
    return { id: id, name: name };
  }

  function loadState() {
    var fresh = freshState();
    var raw = null;
    try {
      raw = localStorage.getItem(STORE_KEY);
    } catch (e) {
      raw = null;
    }
    if (!raw) return fresh;

    var d;
    try {
      d = JSON.parse(raw);
    } catch (e) {
      return fresh;
    }
    if (!d || typeof d !== 'object') return fresh;

    if (['home', 'skull', 'mighty', 'tichu', 'unified'].indexOf(d.view) >= 0) fresh.view = d.view;

    /* --- 스컬킹 --- */
    if (d.skull && Array.isArray(d.skull.players)) {
      var skullPlayers = d.skull.players.map(normalizePlayer).filter(Boolean).slice(0, 8);
      skullPlayers.forEach(function (p, i) {
        var raw = d.skull.players[i];
        p.since = clampInt(raw && raw.since, 1, 10, 1);
      });
      if (skullPlayers.length >= 2) {
        fresh.skull.players = skullPlayers;
        var ids = skullPlayers.map(function (p) { return p.id; });
        fresh.skull.rounds = Array.from({ length: 10 }, function (_, idx) {
          var src = Array.isArray(d.skull.rounds) ? d.skull.rounds[idx] : null;
          var pick = function (bag) {
            var out = {};
            ids.forEach(function (id) {
              var v = bag && bag[id];
              out[id] = isFinite(Number(v)) ? clampInt(v, 0, 10, 0) : 0;
            });
            return out;
          };
          return {
            bids: pick(src && src.bids),
            tricks: pick(src && src.tricks)
          };
        });
        fresh.skull.round = clampInt(d.skull.round, 1, 10, 1);
      }
    }

    /* --- 마이티 --- */
    if (d.mighty && Array.isArray(d.mighty.players)) {
      var mightyPlayers = d.mighty.players.map(normalizePlayer).filter(Boolean).slice(0, 6);
      if (mightyPlayers.length >= 4) {
        fresh.mighty.players = mightyPlayers;
        fresh.mighty.count = mightyPlayers.length;
        var mIds = mightyPlayers.map(function (p) { return p.id; });
        var rounds = Array.isArray(d.mighty.rounds) ? d.mighty.rounds : [];
        fresh.mighty.rounds = rounds.filter(function (r) {
          return r && mIds.indexOf(String(r.declarer)) >= 0;
        }).map(function (r) {
          var friend = r.friend && mIds.indexOf(String(r.friend)) >= 0 && String(r.friend) !== String(r.declarer) ? String(r.friend) : null;
          return {
            declarer: String(r.declarer),
            friend: friend,
            noFriend: !!r.noFriend || !friend,
            bid: clampInt(r.bid, 11, 20, 15),
            points: clampInt(r.points, 0, 20, 0),
            nogi: !!r.nogi
          };
        });
        var dd = d.mighty.draft || {};
        var draftDeclarer = dd.declarer && mIds.indexOf(String(dd.declarer)) >= 0 ? String(dd.declarer) : null;
        var draftFriend = dd.friend && mIds.indexOf(String(dd.friend)) >= 0 && String(dd.friend) !== draftDeclarer ? String(dd.friend) : null;
        fresh.mighty.draft = {
          declarer: draftDeclarer,
          friend: draftFriend,
          noFriend: !!dd.noFriend || !draftFriend,
          bid: clampInt(dd.bid, 11, 20, 15),
          points: clampInt(dd.points, 0, 20, 0),
          nogi: !!dd.nogi
        };
      }
    }

    /* --- 티츄 --- */
    if (d.tichu && typeof d.tichu === 'object') {
      var t = d.tichu;
      fresh.tichu.goal = [500, 1000, 1500].indexOf(Number(t.goal)) >= 0 ? Number(t.goal) : 1000;
      if (t.teams && t.teams.A && t.teams.B) {
        ['A', 'B'].forEach(function (k) {
          var src = t.teams[k];
          var fallback = k === 'A' ? ['A팀', '플레이어 1', '플레이어 2'] : ['B팀', '플레이어 3', '플레이어 4'];
          fresh.tichu.teams[k] = {
            name: typeof src.name === 'string' && src.name.trim() ? src.name.trim().slice(0, 12) : fallback[0],
            p1: typeof src.p1 === 'string' && src.p1.trim() ? src.p1.trim().slice(0, 12) : fallback[1],
            p2: typeof src.p2 === 'string' && src.p2.trim() ? src.p2.trim().slice(0, 12) : fallback[2]
          };
        });
      }
      var tRounds = Array.isArray(t.rounds) ? t.rounds : [];
      fresh.tichu.rounds = tRounds.filter(function (r) { return r && typeof r === 'object'; }).map(function (r) {
        var tichus = { A1: null, A2: null, B1: null, B2: null };
        ['A1', 'A2', 'B1', 'B2'].forEach(function (k) {
          var v = r.tichus && r.tichus[k];
          if (v && (v.size === 'small' || v.size === 'large') && typeof v.ok === 'boolean') {
            tichus[k] = { size: v.size, ok: v.ok };
          }
        });
        return {
          oneTwo: ['none', 'A', 'B'].indexOf(r.oneTwo) >= 0 ? r.oneTwo : 'none',
          cardA: clampInt(r.cardA, -25, 125, 50),
          cardB: clampInt(r.cardB, -25, 125, 50),
          tichus: tichus
        };
      });
      fresh.tichu.winner = ['A', 'B', 'tie'].indexOf(t.winner) >= 0 ? t.winner : null;
      fresh.tichu.continued = !!t.continued;
    }

    /* --- 통합 --- */
    if (d.unified && Array.isArray(d.unified.players)) {
      var uPlayers = d.unified.players.map(normalizePlayer).filter(Boolean).slice(0, UNIFIED_MAX_PLAYERS);
      if (uPlayers.length >= 2) {
        fresh.unified.players = uPlayers;
        var uIds = uPlayers.map(function (p) { return p.id; });
        var uRounds = Array.isArray(d.unified.rounds) ? d.unified.rounds : [];
        fresh.unified.rounds = uRounds.filter(function (r) { return r && typeof r.scores === 'object'; }).map(function (r) {
          var scores = {};
          uIds.forEach(function (id) {
            var v = r.scores[id];
            scores[id] = isFinite(Number(v)) ? clampInt(v, -9999, 9999, 0) : 0;
          });
          return { scores: scores };
        });
        var uDraft = {};
        uIds.forEach(function (id) {
          var v = d.unified.draft && d.unified.draft[id];
          uDraft[id] = isFinite(Number(v)) ? clampInt(v, -9999, 9999, 0) : 0;
        });
        fresh.unified.draft = uDraft;
        fresh.unified.editing = null;
      }
    }

    return fresh;
  }

  var state = loadState();

  function save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(state));
    } catch (e) {
      /* 저장 공간을 쓸 수 없어도 화면은 계속 동작합니다. */
    }
  }

  /* ------------------------------------------------------------
     공통 UI 조각
  ------------------------------------------------------------ */

  var VIEWS = [
    { id: 'home', label: '홈', emoji: '🏠' },
    { id: 'skull', label: '스컬킹', emoji: '☠️' },
    { id: 'mighty', label: '마이티', emoji: '♠️' },
    { id: 'tichu', label: '티츄', emoji: '🃏' },
    { id: 'unified', label: '통합 계산기', emoji: '📊' }
  ];

  function renderTabs() {
    tabsEl.innerHTML = VIEWS.map(function (v) {
      return '<button type="button" class="tab' + (state.view === v.id ? ' active' : '') +
        '" data-act="tab" data-view="' + v.id + '">' + v.emoji + ' ' + v.label + '</button>';
    }).join('');
    var active = tabsEl.querySelector('.tab.active');
    if (active && typeof active.scrollIntoView === 'function') {
      try {
        active.scrollIntoView({ block: 'nearest', inline: 'center' });
      } catch (e) {
        /* 스크롤을 지원하지 않는 환경은 그냥 넘어갑니다. */
      }
    }
  }

  function rank(items) {
    var sorted = items.slice().sort(function (a, b) { return b.score - a.score; });
    var prev = null;
    var currentRank = 0;
    return sorted.map(function (item, index) {
      if (prev === null || item.score !== prev) {
        currentRank = index + 1;
        prev = item.score;
      }
      return { player: item.player, score: item.score, rank: currentRank };
    });
  }

  function stepper(opts) {
    var value = opts.value;
    var min = opts.min;
    var max = opts.max;
    var act = opts.act;
    var attrs = opts.attrs || '';
    return '<div class="stepper">' +
      '<button type="button" data-act="' + act + '" data-d="-1" ' + attrs +
      (value <= min ? ' disabled' : '') + ' aria-label="' + esc(opts.label) + ' 감소">−</button>' +
      '<span class="val">' + value + '</span>' +
      '<button type="button" data-act="' + act + '" data-d="1" ' + attrs +
      (value >= max ? ' disabled' : '') + ' aria-label="' + esc(opts.label) + ' 증가">+</button>' +
      '</div>';
  }

  function deltaClass(n) {
    return n > 0 ? 'up' : n < 0 ? 'down' : 'zero';
  }

  /* ------------------------------------------------------------
     홈 화면
  ------------------------------------------------------------ */

  function homeView() {
    var skullDone = 0;
    for (var r = 1; r <= 10; r++) if (skullRoundDone(r)) skullDone++;

    var tichuTotals = tichuTotal();

    var cards = [
      {
        id: 'skull',
        cls: 'skull',
        emoji: '☠️',
        title: '스컬킹',
        desc: '베팅과 실제 트릭만 넣으면 라운드별 점수가 자동으로 계산됩니다.',
        status: skullDone + ' / 10 라운드 · ' + state.skull.players.length + '명',
        live: skullDone > 0
      },
      {
        id: 'mighty',
        cls: 'mighty',
        emoji: '♠️',
        title: '마이티',
        desc: '비딩·획득 점수와 노기루다·노프렌드·런·백런 배율까지 한 번에.',
        status: state.mighty.rounds.length + '라운드 · ' + state.mighty.players.length + '인',
        live: state.mighty.rounds.length > 0
      },
      {
        id: 'tichu',
        cls: 'tichu',
        emoji: '🃏',
        title: '티츄',
        desc: '2 대 2 팀전, 원투와 스몰·라지 티츄 선언까지 기록합니다.',
        status: state.tichu.rounds.length + '라운드 · ' + tichuTotals.A + ' : ' + tichuTotals.B,
        live: state.tichu.rounds.length > 0
      },
      {
        id: 'unified',
        cls: 'unified',
        emoji: '📊',
        title: '통합 계산기',
        desc: '어떤 게임이든 라운드별 점수를 그대로 적어 합산합니다.',
        status: state.unified.rounds.length + '라운드 · ' + state.unified.players.length + '명',
        live: state.unified.rounds.length > 0
      }
    ];

    return '<div class="home-lead">' +
      '<h1>오늘은 어떤 게임 하세요?</h1>' +
      '<p>모임에서 바로 쓰는 점수판이에요. 게임을 고르고 이름만 바꿔서 시작하세요.</p>' +
      '</div>' +
      '<div class="home-grid">' +
      cards.map(function (c) {
        return '<button type="button" class="game-card ' + c.cls + '" data-act="tab" data-view="' + c.id + '">' +
          '<span class="emoji">' + c.emoji + '</span>' +
          '<span class="gc-body">' +
          '<span class="gc-title">' + c.title + '</span>' +
          '<span class="gc-desc">' + c.desc + '</span>' +
          '<span class="status-dot' + (c.live ? ' live' : '') + '"><i></i>' + c.status + '</span>' +
          '<span class="go">시작하기 →</span>' +
          '</span>' +
          '</button>';
      }).join('') +
      '</div>' +
      '<div class="card">' +
      '<div class="card-head"><h2>💡 이렇게 쓰세요</h2></div>' +
      '<div class="notice">플레이어 이름은 이름을 눌러 바로 바꿀 수 있어요. 점수는 입력하는 즉시 이 브라우저에 저장되고, 같은 기기에서 다시 열면 그대로 이어집니다.</div>' +
      '<div class="notice" style="margin-top:8px">통합 계산기를 고르면 스컬킹·마이티·티츄에 없는 게임도 라운드별 점수만 적어서 함께 쓸 수 있어요.</div>' +
      '</div>';
  }

  /* ============================================================
     스컬킹
  ============================================================ */

  function skullState() {
    return state.skull;
  }

  function skullPts(bid, trick, roundNo) {
    if (bid === 0) return trick === 0 ? 10 * roundNo : -10 * roundNo;
    return trick === bid ? 20 * bid : -10 * Math.abs(bid - trick);
  }

  function skullRoundSum(roundNo) {
    var rd = skullState().rounds[roundNo - 1];
    return sum(skullState().players.map(function (p) { return rd.tricks[p.id] || 0; }));
  }

  function skullRoundDone(roundNo) {
    return skullRoundSum(roundNo) === roundNo;
  }

  function skullRoundPoints(roundNo, pid) {
    var rd = skullState().rounds[roundNo - 1];
    return skullPts(rd.bids[pid] || 0, rd.tricks[pid] || 0, roundNo);
  }

  function skullTotal() {
    var totals = {};
    skullState().players.forEach(function (p) { totals[p.id] = 0; });
    for (var r = 1; r <= 10; r++) {
      if (!skullRoundDone(r)) continue;
      skullState().players.forEach(function (p) {
        if ((p.since || 1) > r) return;
        totals[p.id] += skullRoundPoints(r, p.id);
      });
    }
    return totals;
  }

  function skullCumulative(player, upto) {
    var total = 0;
    for (var r = 1; r <= upto; r++) {
      if ((player.since || 1) > r) continue;
      if (skullRoundDone(r)) total += skullRoundPoints(r, player.id);
    }
    return total;
  }

  function skullDoneCount() {
    var count = 0;
    for (var r = 1; r <= 10; r++) if (skullRoundDone(r)) count++;
    return count;
  }

  function skullView() {
    var s = skullState();
    var roundNo = s.round;
    var rd = s.rounds[roundNo - 1];
    var totals = skullTotal();
    var ranked = rank(s.players.map(function (p) { return { player: p, score: totals[p.id] }; }));
    var doneCount = skullDoneCount();
    var trickSum = skullRoundSum(roundNo);
    var complete = trickSum === roundNo;

    var playersHtml = ranked.map(function (item) {
      var rankLabel = item.rank === 1 && item.score === 0 ? '–' : item.rank;
      return '<li class="rank-item' + (item.rank === 1 && item.score > 0 ? ' top1' : '') + '">' +
        '<span class="rank-no">' + rankLabel + '</span>' +
        '<span class="rank-name">' + esc(item.player.name) + (item.rank === 1 && item.score > 0 ? ' 🏆' : '') + '</span>' +
        '<span class="rank-score ' + deltaClass(item.score) + '">' + item.score + '<span class="rank-sub">점</span></span>' +
        '</li>';
    }).join('');

    var playerChips = s.players.map(function (p) {
      return '<span class="p-chip">' +
        '<button type="button" class="name" data-act="rename" data-kind="skull" data-pid="' + p.id + '">' + esc(p.name) + '</button>' +
        (s.players.length > 2
          ? '<button type="button" class="x" data-act="skull-remove" data-pid="' + p.id + '" aria-label="' + esc(p.name) + ' 삭제">✕</button>'
          : '') +
        '</span>';
    }).join('');

    var entryRows = s.players.map(function (p) {
      var bid = rd.bids[p.id] || 0;
      var trick = rd.tricks[p.id] || 0;
      var pts = skullPts(bid, trick, roundNo);
      return '<div class="entry-row">' +
        '<div class="who">' + esc(p.name) + '</div>' +
        '<div class="fields">' +
        '<div class="field"><span class="lbl">베팅</span>' +
        stepper({
          value: bid, min: 0, max: roundNo, act: 'skull-bid',
          attrs: 'data-pid="' + p.id + '"', label: esc(p.name) + ' 베팅'
        }) +
        '</div>' +
        '<div class="field"><span class="lbl">트릭</span>' +
        stepper({
          value: trick, min: 0, max: roundNo, act: 'skull-trick',
          attrs: 'data-pid="' + p.id + '"', label: esc(p.name) + ' 트릭'
        }) +
        '</div>' +
        '</div>' +
        '<span class="pts-badge ' + (complete ? deltaClass(pts) : 'pending') + '">' + fmt(pts) + '</span>' +
        '</div>';
    }).join('');

    var roundDots = '';
    for (var r = 1; r <= 10; r++) {
      roundDots += '<button type="button" class="dot' + (skullRoundDone(r) ? ' done' : '') +
        (r === roundNo ? ' active' : '') + '" data-act="skull-goto" data-r="' + r + '">' + r + '</button>';
    }

    var headCells = '';
    for (var h = 1; h <= 10; h++) headCells += '<th>R' + h + '</th>';

    var bodyRows = s.players.map(function (p) {
      var cells = '';
      for (var rr = 1; rr <= 10; rr++) {
        if (!skullRoundDone(rr) || (p.since || 1) > rr) {
          cells += '<td class="cell dim" data-act="skull-goto" data-r="' + rr + '">–</td>';
          continue;
        }
        var pts = skullRoundPoints(rr, p.id);
        var cum = skullCumulative(p, rr);
        cells += '<td class="cell" data-act="skull-goto" data-r="' + rr + '">' +
          '<div class="cell-pair"><span class="top">' + fmt(pts) + '</span>' +
          '<span class="bottom ' + (cum > 0 ? 'pos' : cum < 0 ? 'neg' : '') + '">' + cum + '</span></div></td>';
      }
      return '<tr><th class="name">' + esc(p.name) + '</th>' + cells +
        '<td><strong>' + totals[p.id] + '</strong></td></tr>';
    }).join('');

    return '<section class="hero hero-skull">' +
      '<div class="hero-top">' +
      '<div>' +
      '<div class="eyebrow">Skull King</div>' +
      '<h1><span class="hero-emoji">☠️</span>스컬킹 점수계산기</h1>' +
      '<p class="sub">1~10라운드 · 베팅 · 실제 트릭 자동 정산</p>' +
      '</div>' +
      '<div class="hero-actions">' +
      '<button type="button" class="btn ghost" data-act="skull-rules">점수 규칙</button>' +
      '<button type="button" class="btn gold" data-act="skull-new">새 게임</button>' +
      '</div>' +
      '</div>' +
      '</section>' +

      '<div class="card">' +
      '<div class="card-head"><h2>👥 플레이어 관리</h2>' +
      '<span class="hint">' + s.players.length + '명 (2~8명) · 이름을 눌러 수정</span></div>' +
      '<div class="player-chips">' + playerChips + '</div>' +
      '<div class="row-actions">' +
      '<button type="button" class="btn" data-act="skull-add"' + (s.players.length >= 8 ? ' disabled' : '') + '>+ 플레이어 추가</button>' +
      '</div>' +
      '</div>' +

      '<div class="card">' +
      '<div class="card-head"><h2>🏆 실시간 순위 및 총점</h2>' +
      '<span class="hint">진행 현황: ' + doneCount + ' / 10 라운드 완료</span></div>' +
      '<ol class="rank-list">' + playersHtml + '</ol>' +
      '</div>' +

      '<div class="card">' +
      '<div class="card-head"><h2>🎯 라운드 선택</h2><span class="hint">칸을 눌러 바로 이동</span></div>' +
      '<div class="round-nav">' +
      '<button type="button" class="btn sm" data-act="skull-prev"' + (roundNo <= 1 ? ' disabled' : '') + '>◀ 이전</button>' +
      '<span class="round-title">' + roundNo + ' 라운드</span>' +
      '<button type="button" class="btn sm" data-act="skull-next"' + (roundNo >= 10 ? ' disabled' : '') + '>다음 ▶</button>' +
      '</div>' +
      '<div class="round-dots">' + roundDots + '</div>' +
      '</div>' +

      '<div class="card">' +
      '<div class="card-head"><h2>' + roundNo + ' 라운드 입력</h2>' +
      '<span class="hint">베팅 / 트릭 범위: 0 ~ ' + roundNo + '</span></div>' +
      '<p class="tiny muted" style="margin-bottom:10px">각 플레이어의 베팅 수와 실제 트릭 수를 − / + 버튼으로 입력하세요.</p>' +
      '<div class="entry-list">' + entryRows + '</div>' +
      '<div class="round-foot">' +
      '<span class="tiny ' + (complete ? '' : 'muted') + '">현재 ' + roundNo + '라운드 · 입력된 트릭 합계: ' +
      trickSum + ' / ' + roundNo + (complete ? ' ✓' : '') + '</span>' +
      '<button type="button" class="btn sm" data-act="skull-reset-round">이 라운드 초기화</button>' +
      '</div>' +
      (complete
        ? '<div class="notice ok" style="margin-top:10px">트릭 합계가 라운드 수와 같아 점수가 확정되었습니다.</div>'
        : '<div class="notice" style="margin-top:10px">모든 트릭을 입력해 합계가 라운드 수와 같아지면 이번 라운드 점수가 누적에 반영됩니다. (남은 트릭 ' + (roundNo - trickSum) + '개)</div>') +
      '</div>' +

      '<div class="card">' +
      '<div class="card-head"><h2>📋 전체 누적 점수표</h2><span class="hint">상단 득점 / 하단 누적</span></div>' +
      '<div class="table-wrap"><table class="score-table">' +
      '<thead><tr><th class="name">플레이어</th>' + headCells + '<th>총점</th></tr></thead>' +
      '<tbody>' + bodyRows + '</tbody>' +
      '</table></div>' +
      '<p class="tiny muted" style="margin-top:8px">점수표의 라운드 칸을 누르면 그 라운드로 이동해 바로 고칠 수 있어요.</p>' +
      '<p class="tiny muted scroll-hint">표를 좌우로 넘기면 10라운드까지 볼 수 있어요.</p>' +
      '</div>' +

      '<p class="footer">브라우저(localStorage)에 자동 저장됩니다 · 스컬킹 기본 점수 규칙 적용</p>';
  }

  function skullRulesModal() {
    openModal({
      title: '☠️ 스컬킹 기본 점수 계산 규칙',
      body: '<ul class="rule-list">' +
        '<li><strong>1. 베팅 수가 0인 경우 (0 베팅)</strong>' +
        '<span>• 실제 트릭 = 0 (성공): +10점 × 현재 라운드 수</span>' +
        '<span>• 실제 트릭 &gt; 0 (실패): −10점 × 현재 라운드 수</span></li>' +
        '<li><strong>2. 베팅 수가 1 이상인 경우</strong>' +
        '<span>• 베팅 수 = 실제 트릭 (성공): +20점 × 베팅 수</span>' +
        '<span>• 베팅 수 ≠ 실제 트릭 (실패): −10점 × |베팅 수 − 실제 트릭|</span></li>' +
        '</ul>' +
        '<p class="tiny muted" style="margin-top:10px">한 라운드에서 모든 플레이어의 트릭 합계가 라운드 수와 같아야 점수가 확정됩니다.</p>',
      foot: '<button type="button" class="btn primary" data-act="modal-close">확인</button>'
    });
  }

  function skullNewModal() {
    openModal({
      title: '새 게임',
      body: '<p>현재 플레이어 인원(' + state.skull.players.length + '명)과 이름은 그대로 유지하고, 1~10라운드 점수를 모두 초기화할까요?</p>' +
        '<p class="tiny muted">인원과 이름까지 처음 상태로 되돌릴 수도 있어요.</p>',
      foot: '<button type="button" class="btn" data-act="modal-close">취소</button>' +
        '<button type="button" class="btn" data-act="skull-new-reset">인원·이름도 초기화</button>' +
        '<button type="button" class="btn primary" data-act="skull-new-keep">점수만 초기화</button>'
    });
  }

  /* ============================================================
     마이티
  ============================================================ */

  function mightyCalc(r, players) {
    var n = players.length;
    var hasFriend = !r.noFriend && !!r.friend && r.friend !== r.declarer;
    var bid = r.bid;
    var points = r.points;
    var success = points >= bid;
    var base = success ? (bid - 12) * 2 + (points - bid) : -(bid - points);
    var run = success && points === 20;
    var backrun = !success && points <= 10;

    var mult = 1;
    if (r.nogi) mult *= 2;
    if (run) mult *= 2;
    if (backrun) mult *= 2;
    if (!hasFriend) mult *= 2;

    var unit = base * mult;
    var deltas = {};
    var roles = {};
    players.forEach(function (p) { deltas[p.id] = 0; roles[p.id] = '야당'; });

    var ready = !!r.declarer && (hasFriend || r.noFriend);
    if (!ready) {
      return { ready: false, base: base, mult: mult, unit: unit, deltas: deltas, roles: roles, success: success, run: run, backrun: backrun, hasFriend: hasFriend };
    }

    var opponents = players.filter(function (p) {
      if (p.id === r.declarer) return false;
      if (hasFriend && p.id === r.friend) return false;
      return true;
    });

    if (hasFriend) {
      var teamTotal = unit * opponents.length;
      var declarerShare;
      var friendShare;
      if (opponents.length === 3) {
        declarerShare = unit * 2;
        friendShare = unit;
      } else {
        declarerShare = Math.round(teamTotal / 2);
        friendShare = teamTotal - declarerShare;
      }
      deltas[r.declarer] += declarerShare;
      roles[r.declarer] = '주공';
      deltas[r.friend] += friendShare;
      roles[r.friend] = '프렌드';
      opponents.forEach(function (p) { deltas[p.id] += -unit; });
    } else {
      var perOpp = unit / 2;
      deltas[r.declarer] += perOpp * opponents.length;
      roles[r.declarer] = '주공';
      opponents.forEach(function (p) { deltas[p.id] += -perOpp; });
    }

    return { ready: true, base: base, mult: mult, unit: unit, deltas: deltas, roles: roles, success: success, run: run, backrun: backrun, hasFriend: hasFriend };
  }

  function mightyTotal() {
    var totals = {};
    var players = state.mighty.players;
    players.forEach(function (p) { totals[p.id] = 0; });
    state.mighty.rounds.forEach(function (r) {
      var calc = mightyCalc(r, players);
      players.forEach(function (p) { totals[p.id] += calc.deltas[p.id] || 0; });
    });
    return totals;
  }

  function mightyBadges(r) {
    var hasFriend = !r.noFriend && !!r.friend && r.friend !== r.declarer;
    var success = r.points >= r.bid;
    var out = '';
    if (r.nogi) out += '<span class="badge blue">노기루다 ×2</span>';
    if (!hasFriend) out += '<span class="badge purple">노프렌드 ×2</span>';
    if (success && r.points === 20) out += '<span class="badge gold">런 ×2</span>';
    if (!success && r.points <= 10) out += '<span class="badge red">백런 ×2</span>';
    if (!out) out = '<span class="badge">배율 없음</span>';
    return out;
  }

  function mightyView() {
    var m = state.mighty;
    var players = m.players;
    var d = m.draft;
    var totals = mightyTotal();
    var totalSum = sum(players.map(function (p) { return totals[p.id]; }));
    var zeroOk = totalSum === 0;
    var ranked = rank(players.map(function (p) { return { player: p, score: totals[p.id] }; }));
    var calc = mightyCalc(d, players);

    var playerNames = {};
    players.forEach(function (p) { playerNames[p.id] = p.name; });

    var rankHtml = ranked.map(function (item) {
      var rankLabel = item.rank === 1 && item.score === 0 ? '–' : item.rank;
      return '<li class="rank-item' + (item.rank === 1 && item.score > 0 ? ' top1' : '') + '">' +
        '<span class="rank-no">' + rankLabel + '</span>' +
        '<span class="rank-name">' + esc(item.player.name) + '</span>' +
        '<span class="rank-score ' + deltaClass(item.score) + '">' + item.score + '<span class="rank-sub">점</span></span>' +
        '</li>';
    }).join('');

    var playerChips = players.map(function (p) {
      return '<span class="p-chip">' +
        '<button type="button" class="name" data-act="rename" data-kind="mighty" data-pid="' + p.id + '">' + esc(p.name) + '</button>' +
        '</span>';
    }).join('');

    var declarerChips = players.map(function (p) {
      return '<button type="button" class="chip' + (d.declarer === p.id ? ' active' : '') +
        '" data-act="mighty-declarer" data-pid="' + p.id + '">' + esc(p.name) + '</button>';
    }).join('');

    var friendChips = players.map(function (p) {
      if (p.id === d.declarer) return '';
      return '<button type="button" class="chip' + (d.friend === p.id && !d.noFriend ? ' active' : '') +
        '" data-act="mighty-friend" data-pid="' + p.id + '">' + esc(p.name) + '</button>';
    }).join('') +
      '<button type="button" class="chip' + (d.noFriend ? ' active' : '') + '" data-act="mighty-nofriend">노프렌드</button>';

    var bidChips = '';
    for (var b = 11; b <= 20; b++) {
      bidChips += '<button type="button" class="chip' + (d.bid === b ? ' active' : '') +
        '" data-act="mighty-bid" data-v="' + b + '">' + b + '</button>';
    }

    var pointChips = [0, 10, 13, 15, 20].map(function (v) {
      return '<button type="button" class="chip' + (d.points === v ? ' active' : '') +
        '" data-act="mighty-points" data-v="' + v + '">' + v + '점</button>';
    }).join('');

    var deltaHtml = players.map(function (p) {
      var v = calc.deltas[p.id] || 0;
      return '<div class="delta-row"><span class="nm">' + esc(p.name) + '</span>' +
        '<span class="role">' + (calc.ready ? calc.roles[p.id] : '–') + '</span>' +
        '<span class="dv ' + deltaClass(v) + '">' + fmt(v) + '</span></div>';
    }).join('');

    var canAdd = !!d.declarer && (d.noFriend || !!d.friend);

    var historyHtml = m.rounds.length
      ? '<div class="hist-list">' + m.rounds.map(function (r, i) {
        var c = mightyCalc(r, players);
        var deltas = players.map(function (p) {
          var v = c.deltas[p.id] || 0;
          return '<span class="dw ' + deltaClass(v) + '">' + esc(p.name) + ' ' + fmt(v) + '</span>';
        }).join('');
        return '<div class="hist-item">' +
          '<div class="hist-top"><span class="hist-no">#' + (i + 1) + '</span>' +
          '<span class="badge blue">' + esc(playerNames[r.declarer] || '–') + ' 주공</span>' +
          '<span class="badge">' + (c.hasFriend ? esc(playerNames[r.friend] || '–') + ' 프렌드' : '노프렌드') + '</span>' +
          '<span class="badge">비딩 ' + r.bid + ' / 획득 ' + r.points + '</span>' +
          '<span class="badge">×' + (c.mult || 1) + '</span>' +
          mightyBadges(r) +
          '</div>' +
          '<div class="hist-deltas">' + deltas + '</div>' +
          '</div>';
      }).join('') + '</div>'
      : '<div class="empty">아직 기록된 라운드가 없습니다.<br>위에서 라운드 점수를 입력하고 기록을 추가해 보세요.</div>';

    return '<section class="hero hero-mighty">' +
      '<div class="hero-top">' +
      '<div>' +
      '<div class="eyebrow">Mighty</div>' +
      '<h1><span class="hero-emoji">♠️</span>마이티 점수 계산기</h1>' +
      '<p class="sub">비딩 11~20 · 노기루다·노프렌드·런·백런(×2 누적) · 제로섬 스코어보드</p>' +
      '</div>' +
      '<div class="hero-actions">' +
      '<button type="button" class="btn ghost" data-act="mighty-rules">점수 규칙</button>' +
      '<button type="button" class="btn ghost" data-act="mighty-renew">전체 초기화</button>' +
      '</div>' +
      '</div>' +
      '</section>' +

      '<div class="card">' +
      '<div class="card-head"><h2>👥 인원과 플레이어</h2><span class="hint">이름을 눌러 수정</span></div>' +
      '<div class="seg">' +
      [4, 5, 6].map(function (n) {
        return '<button type="button" class="' + (m.count === n ? 'active' : '') + '" data-act="mighty-count" data-n="' + n + '">' + n + '인</button>';
      }).join('') +
      '</div>' +
      '<div class="player-chips" style="margin-top:10px">' + playerChips + '</div>' +
      '</div>' +

      '<div class="card">' +
      '<div class="card-head"><h2>🏆 현재 순위 및 누적 점수</h2>' +
      '<span class="hint">' + m.rounds.length + '라운드 진행됨</span></div>' +
      '<ol class="rank-list">' + rankHtml + '</ol>' +
      '<div class="notice ' + (zeroOk ? 'ok' : 'bad') + '" style="margin-top:10px">' +
      (zeroOk ? '✅ 누적 합계: 0점 (제로섬 정상)' : '⚠️ 누적 합계: ' + totalSum + '점 (제로섬 불일치 · 입력을 확인해 주세요)') +
      '</div>' +
      '</div>' +

      '<div class="card">' +
      '<div class="card-head"><h2>🃏 라운드 점수 입력</h2>' +
      '<span class="hint">비딩·획득점수·배율 조건을 고르면 바로 계산됩니다</span></div>' +
      '<p class="tiny muted" style="margin-bottom:10px">표준 한국 룰 단순 득차제 기준입니다.</p>' +

      '<div class="step">' +
      '<div class="step-head"><span class="step-no">1</span><span class="step-title">주공 선택</span><span class="step-note">비딩 낙찰자</span></div>' +
      '<div class="chips">' + declarerChips + '</div>' +
      '</div>' +

      '<div class="step">' +
      '<div class="step-head"><span class="step-no">2</span><span class="step-title">프렌드 선택</span><span class="step-note">노프렌드 선택 시 자동 ×2</span></div>' +
      '<div class="chips">' + friendChips + '</div>' +
      (d.declarer ? '' : '<p class="tiny muted" style="margin-top:6px">주공을 먼저 선택해 주세요.</p>') +
      '</div>' +

      '<div class="step">' +
      '<div class="step-head"><span class="step-no">3</span><span class="step-title">비딩 (공약 점수)</span><span class="step-note">11 ~ 20</span></div>' +
      '<div class="field" style="margin-bottom:8px">' +
      stepper({ value: d.bid, min: 11, max: 20, act: 'mighty-bid-step', label: '비딩' }) +
      '</div>' +
      '<div class="chips">' + bidChips + '</div>' +
      '</div>' +

      '<div class="step">' +
      '<div class="step-head"><span class="step-no">4</span><span class="step-title">여당 획득 점수</span><span class="step-note">0 ~ 20점</span></div>' +
      '<div class="field" style="margin-bottom:8px">' +
      stepper({ value: d.points, min: 0, max: 20, act: 'mighty-points-step', label: '획득 점수' }) +
      '</div>' +
      '<div class="chips">' + pointChips + '</div>' +
      '</div>' +

      '<div class="step">' +
      '<div class="step-head"><span class="step-no">5</span><span class="step-title">2배 배율 조건</span><span class="step-note">겹치면 곱으로 누적</span></div>' +
      '<div class="chips">' +
      '<button type="button" class="chip' + (d.nogi ? ' active' : '') + '" data-act="mighty-nogi">노기루다 ×2</button>' +
      '<button type="button" class="chip' + (d.noFriend ? ' active' : '') + '" data-act="mighty-nofriend">노프렌드 ×2</button>' +
      '<span class="chip' + (calc.run ? ' on' : '') + '">런 ×2' + (calc.run ? ' (자동)' : '') + '</span>' +
      '<span class="chip' + (calc.backrun ? ' on' : '') + '">백런 ×2' + (calc.backrun ? ' (자동)' : '') + '</span>' +
      '</div>' +
      '<p class="tiny muted" style="margin-top:6px">런은 여당이 20점을 모두 먹었을 때, 백런은 여당이 10점 이하일 때 자동 적용됩니다.</p>' +
      '</div>' +

      '<div class="preview">' +
      '<div class="preview-grid">' +
      '<div class="metric"><div class="k">기본점</div><div class="v ' + deltaClass(calc.base) + '">' + fmt(calc.base) + '</div></div>' +
      '<div class="metric"><div class="k">총 배율</div><div class="v">' + (calc.ready ? '×' + calc.mult : '–') + '</div></div>' +
      '<div class="metric"><div class="k">최종 기준점</div><div class="v ' + (calc.ready ? deltaClass(calc.unit) : '') + '">' + (calc.ready ? fmt(calc.unit) : '–') + '</div></div>' +
      '</div>' +
      (calc.ready
        ? '<div class="delta-list">' + deltaHtml + '</div>' +
          '<div class="notice" style="margin-top:10px">' +
          (calc.success ? '비딩 성공' : '비딩 실패') +
          (calc.hasFriend ? ' · 여당 합계 ' + fmt(sum(players.map(function (p) { return calc.deltas[p.id] || 0; }))) + '점을 주공과 프렌드가 나눠 갖습니다.' : ' · 노프렌드라 주공이 여당 몫을 혼자 가져갑니다.') +
          '</div>'
        : '<div class="notice warn">주공과 프렌드(또는 노프렌드)를 선택하면 플레이어별 증감이 표시됩니다.</div>') +
      '</div>' +

      '<div class="row-actions">' +
      '<button type="button" class="btn primary wide lg" data-act="mighty-add"' + (canAdd ? '' : ' disabled') + '>라운드 기록 추가</button>' +
      '</div>' +
      '</div>' +

      '<div class="card">' +
      '<div class="card-head"><h2>📜 라운드 기록 히스토리</h2><span class="hint">배율 배지와 플레이어별 증감</span></div>' +
      historyHtml +
      '<div class="row-actions">' +
      '<button type="button" class="btn" data-act="mighty-undo"' + (m.rounds.length ? '' : ' disabled') + '>↩ 마지막 라운드 취소</button>' +
      '</div>' +
      '</div>' +

      '<p class="footer">브라우저(localStorage)에 자동 저장됩니다 · 표준 한국 룰 단순 득차제</p>';
  }

  function mightyRulesModal() {
    openModal({
      title: '♠️ 마이티 점수 계산 규칙',
      body: '<ul class="rule-list">' +
        '<li><strong>기본점</strong><span>성공: (비딩 − 12) × 2 + (획득 − 비딩)</span>' +
        '<span>실패: −(비딩 − 획득)</span></li>' +
        '<li><strong>배율 (곱으로 누적)</strong><span>노기루다 ×2 · 노프렌드 ×2 · 런 ×2 · 백런 ×2</span></li>' +
        '<li><strong>나눠 갖기</strong><span>야당은 각자 최종 기준점만큼 잃습니다. 여당은 야당이 잃은 점수를 나눠 갖고, 5인은 주공 2 : 프렌드 1, 4인·6인은 여당끼리 균등하게 나눕니다.</span></li>' +
        '<li><strong>노프렌드</strong><span>프렌드 몫까지 주공이 가져가므로 주공의 몫이 두 배가 됩니다.</span></li>' +
        '<li><strong>제로섬</strong><span>모든 플레이어의 증감 합계는 항상 0점이 됩니다.</span></li>' +
        '</ul>',
      foot: '<button type="button" class="btn primary" data-act="modal-close">확인</button>'
    });
  }

  /* ============================================================
     티츄
  ============================================================ */

  var TICHU_KEYS = [
    { key: 'A1', team: 'A' },
    { key: 'A2', team: 'A' },
    { key: 'B1', team: 'B' },
    { key: 'B2', team: 'B' }
  ];

  function tichuPlayerName(key) {
    var t = state.tichu.teams;
    return key.charAt(0) === 'A' ? (key === 'A1' ? t.A.p1 : t.A.p2) : (key === 'B1' ? t.B.p1 : t.B.p2);
  }

  function tichuCalc(d) {
    var cardA = Number(d.cardA) || 0;
    var cardB = Number(d.cardB) || 0;
    if (d.oneTwo === 'A') { cardA = 200; cardB = 0; }
    if (d.oneTwo === 'B') { cardB = 200; cardA = 0; }

    var tichuA = 0;
    var tichuB = 0;
    var decls = [];
    TICHU_KEYS.forEach(function (meta) {
      var v = d.tichus ? d.tichus[meta.key] : null;
      if (!v) return;
      var value = v.size === 'large' ? 200 : 100;
      var signed = v.ok ? value : -value;
      if (meta.team === 'A') tichuA += signed;
      else tichuB += signed;
      decls.push({ key: meta.key, team: meta.team, size: v.size, ok: v.ok, signed: signed });
    });

    return {
      cardA: cardA,
      cardB: cardB,
      tichuA: tichuA,
      tichuB: tichuB,
      deltaA: cardA + tichuA,
      deltaB: cardB + tichuB,
      decls: decls
    };
  }

  function tichuTotal() {
    var a = 0;
    var b = 0;
    state.tichu.rounds.forEach(function (r) {
      var c = tichuCalc(r);
      a += c.deltaA;
      b += c.deltaB;
    });
    return { A: a, B: b };
  }

  function tichuDeclMissing() {
    var d = state.tichu.draft;
    var missing = 0;
    TICHU_KEYS.forEach(function (meta) {
      var v = d.tichus[meta.key];
      if (v && typeof v.ok !== 'boolean') missing++;
    });
    return missing;
  }

  function tichuSetCard(team, value) {
    var d = state.tichu.draft;
    var v = clampInt(value, -25, 125, 50);
    if (team === 'A') {
      d.cardA = v;
      d.cardB = 100 - v;
    } else {
      d.cardB = v;
      d.cardA = 100 - v;
    }
  }

  function tichuTichuBadge(v, name) {
    if (!v) return '';
    var label = v.size === 'large' ? '라지 티츄' : '스몰 티츄';
    var value = v.size === 'large' ? 200 : 100;
    return '<span class="badge ' + (v.ok ? 'green' : 'red') + '">' + esc(name) + ' ' + label + ' ' + (v.ok ? '+' : '−') + value + '</span>';
  }

  function tichuView() {
    var t = state.tichu;
    var d = t.draft;
    var totals = tichuTotal();
    var calc = tichuCalc(d);
    var missing = tichuDeclMissing();
    var roundNo = t.rounds.length + 1;
    var percentA = Math.min(100, Math.max(0, Math.round((totals.A / t.goal) * 100)));
    var percentB = Math.min(100, Math.max(0, Math.round((totals.B / t.goal) * 100)));

    var winnerHtml = '';
    if (t.winner && !t.continued) {
      var winName = t.winner === 'tie' ? '동점!' : (t.winner === 'A' ? t.teams.A.name : t.teams.B.name) + ' 승리!';
      winnerHtml = '<div class="winner-banner">' +
        '<div class="cup">🏆</div>' +
        '<h3>' + esc(winName) + '</h3>' +
        '<p>' + (t.winner === 'tie' ? '두 팀 모두 ' + t.goal + '점에 도달했습니다.' : '목표 점수 ' + t.goal + '점에 도달했습니다.') + '</p>' +
        '<div class="row-actions">' +
        '<button type="button" class="btn ghost" data-act="tichu-continue">계속 진행하기</button>' +
        '<button type="button" class="btn gold" data-act="tichu-reset">새 게임 시작</button>' +
        '</div>' +
        '</div>';
    }

    var tichuRows = TICHU_KEYS.map(function (meta) {
      var v = d.tichus[meta.key];
      var team = meta.team;
      var name = tichuPlayerName(meta.key);
      var activeSize = v ? v.size : null;
      var ok = v ? v.ok : null;
      return '<div class="entry-row">' +
        '<div class="who">' + esc(name) + '<small>' + (team === 'A' ? t.teams.A.name : t.teams.B.name) + '</small></div>' +
        '<div class="chips">' +
        '<button type="button" class="chip' + (!activeSize ? ' active' : '') + '" data-act="tichu-decl" data-k="' + meta.key + '" data-size="none">없음</button>' +
        '<button type="button" class="chip' + (activeSize === 'small' ? ' active' : '') + '" data-act="tichu-decl" data-k="' + meta.key + '" data-size="small">스몰 ±100</button>' +
        '<button type="button" class="chip' + (activeSize === 'large' ? ' active' : '') + '" data-act="tichu-decl" data-k="' + meta.key + '" data-size="large">라지 ±200</button>' +
        '</div>' +
        (activeSize
          ? '<div class="chips">' +
            '<button type="button" class="chip' + (ok === true ? ' active' : '') + '" data-act="tichu-decl-result" data-k="' + meta.key + '" data-ok="1">성공</button>' +
            '<button type="button" class="chip' + (ok === false ? ' active' : '') + '" data-act="tichu-decl-result" data-k="' + meta.key + '" data-ok="0">실패</button>' +
            '</div>'
          : '') +
        '</div>';
    }).join('');

    var historyHtml = t.rounds.length
      ? '<div class="hist-list">' + t.rounds.map(function (r, i) {
        var c = tichuCalc(r);
        return '<div class="hist-item">' +
          '<div class="hist-top">' +
          '<span class="hist-no">#' + (i + 1) + '</span>' +
          (r.oneTwo !== 'none' ? '<span class="badge gold">원투 ' + esc(st(r.oneTwo)) + '</span>' : '') +
          '<span class="badge">카드 ' + c.cardA + ' : ' + c.cardB + '</span>' +
          (c.decls.length ? c.decls.map(function (x) { return tichuTichuBadge({ size: x.size, ok: x.ok }, tichuPlayerName(x.key)); }).join('') : '') +
          '</div>' +
          '<div class="hist-deltas">' +
          '<span class="dw ' + deltaClass(c.deltaA) + '">' + esc(t.teams.A.name) + ' ' + fmt(c.deltaA) + '</span>' +
          '<span class="dw ' + deltaClass(c.deltaB) + '">' + esc(t.teams.B.name) + ' ' + fmt(c.deltaB) + '</span>' +
          '</div>' +
          '</div>';
      }).join('') + '</div>'
      : '<div class="empty">아직 기록된 라운드가 없습니다.<br>위에서 점수를 입력하고 라운드 기록 추가를 눌러 주세요.</div>';

    function st(v) {
      return v === 'A' ? state.tichu.teams.A.name : state.tichu.teams.B.name;
    }

    var onetwoActive = d.oneTwo !== 'none';

    function cardRow(teamKey, value) {
      var teamName = teamKey === 'A' ? t.teams.A.name : t.teams.B.name;
      if (onetwoActive) {
        return '<div class="entry-row">' +
          '<div class="who">' + esc(teamName) + '<small>카드 점수</small></div>' +
          '<div class="field"><span class="badge gold">원투 자동 ' + value + '점</span></div>' +
          '</div>';
      }
      return '<div class="entry-row">' +
        '<div class="who">' + esc(teamName) + '<small>카드 점수</small></div>' +
        '<div class="field">' +
        stepper({ value: value, min: -25, max: 125, act: 'tichu-card', attrs: 'data-team="' + teamKey + '"', label: teamName + ' 카드 점수' }) +
        '</div>' +
        '<div class="chips">' +
        [-10, -5, 5, 10, 25].map(function (v) {
          return '<button type="button" class="chip" data-act="tichu-card-quick" data-team="' + teamKey + '" data-v="' + v + '">' + (v > 0 ? '+' : '') + v + (v === 25 ? ' 용' : '') + '</button>';
        }).join('') +
        '</div>' +
        '</div>';
    }

    return '<section class="hero hero-tichu">' +
      '<div class="hero-top">' +
      '<div>' +
      '<div class="eyebrow">Tichu</div>' +
      '<h1><span class="hero-emoji">🃏</span>티츄 점수 계산기</h1>' +
      '<p class="sub">2 대 2 팀전 · 원투 · 스몰/라지 티츄 · 라운드 기록</p>' +
      '</div>' +
      '<div class="hero-actions">' +
      '<button type="button" class="btn ghost" data-act="tichu-rules">점수 규칙</button>' +
      '<button type="button" class="btn ghost" data-act="tichu-settings">⚙️ 팀·목표 설정</button>' +
      '<button type="button" class="btn gold" data-act="tichu-reset">🔄 새 게임</button>' +
      '</div>' +
      '</div>' +
      '</section>' +

      winnerHtml +

      '<div class="card">' +
      '<div class="card-head"><h2>📊 실시간 누적 점수</h2>' +
      '<span class="hint">' + t.rounds.length + '라운드 · 목표 ' + t.goal + '점</span></div>' +
      '<div class="team-grid">' +
      '<div class="team-card a">' +
      '<div class="tname">' + esc(t.teams.A.name) + '</div>' +
      '<div class="members">' + esc(t.teams.A.p1) + ' · ' + esc(t.teams.A.p2) + '</div>' +
      '<div class="score">' + totals.A + '<small>점</small></div>' +
      '<div class="progress"><i style="width:' + percentA + '%"></i></div>' +
      '<div class="goal-note"><span>목표 달성률 ' + percentA + '%</span><span>' + t.goal + '점</span></div>' +
      '</div>' +
      '<div class="team-card b">' +
      '<div class="tname">' + esc(t.teams.B.name) + '</div>' +
      '<div class="members">' + esc(t.teams.B.p1) + ' · ' + esc(t.teams.B.p2) + '</div>' +
      '<div class="score">' + totals.B + '<small>점</small></div>' +
      '<div class="progress"><i style="width:' + percentB + '%"></i></div>' +
      '<div class="goal-note"><span>목표 달성률 ' + percentB + '%</span><span>' + t.goal + '점</span></div>' +
      '</div>' +
      '</div>' +
      '</div>' +

      '<div class="card">' +
      '<div class="card-head"><h2>🃏 라운드 점수 입력</h2>' +
      '<span class="hint">#' + roundNo + ' 라운드</span></div>' +

      '<div class="step">' +
      '<div class="step-head"><span class="step-no">1</span><span class="step-title">원투 (One-Two) 모드</span></div>' +
      '<p class="tiny muted" style="margin-bottom:8px">한 팀이 1등·2등을 모두 차지하면 그 팀이 카드 점수 200점을 가져가고, 상대 팀 카드 점수는 0점이 됩니다. (티츄 점수는 별도 반영)</p>' +
      '<div class="seg">' +
      '<button type="button" class="' + (d.oneTwo === 'none' ? 'active' : '') + '" data-act="tichu-onetwo" data-v="none">원투 없음</button>' +
      '<button type="button" class="' + (d.oneTwo === 'A' ? 'active' : '') + '" data-act="tichu-onetwo" data-v="A">' + esc(t.teams.A.name) + ' 원투 +200</button>' +
      '<button type="button" class="' + (d.oneTwo === 'B' ? 'active' : '') + '" data-act="tichu-onetwo" data-v="B">' + esc(t.teams.B.name) + ' 원투 +200</button>' +
      '</div>' +
      '</div>' +

      '<div class="step">' +
      '<div class="step-head"><span class="step-no">2</span><span class="step-title">일반 카드 점수</span><span class="step-note">기본 합계 100점</span></div>' +
      '<p class="tiny muted" style="margin-bottom:8px">한 팀 점수를 바꾸면 반대 팀이 100 − 입력 점수로 자동 계산됩니다. (직접 수정 가능)</p>' +
      cardRow('A', calc.cardA) +
      '<div style="height:8px"></div>' +
      cardRow('B', calc.cardB) +
      '<div class="round-foot" style="border-top:0;padding-top:8px;margin-top:4px">' +
      '<span class="tiny ' + (calc.cardA + calc.cardB === 100 ? '' : 'muted') + '">' +
      (d.oneTwo === 'none'
        ? '두 팀 카드 점수 합계: ' + (calc.cardA + calc.cardB) + '점 ' + (calc.cardA + calc.cardB === 100 ? '✓ (정식 기준)' : '⚠ (100점 기준과 다름)')
        : '원투 적용 중: 카드 점수 ' + calc.cardA + ' : ' + calc.cardB) +
      '</span>' +
      '<div class="chips">' +
      (onetwoActive ? '' : '<button type="button" class="btn sm" data-act="tichu-card-sync">합계 100점 맞추기</button>') +
      (onetwoActive ? '' : '<button type="button" class="btn sm" data-act="tichu-helper">🧮 특수·점수카드 계산기</button>') +
      '</div>' +
      '</div>' +
      '</div>' +

      '<div class="step">' +
      '<div class="step-head"><span class="step-no">3</span><span class="step-title">티츄 선언 및 결과</span><span class="step-note">스몰 ±100 · 라지 ±200</span></div>' +
      '<div class="entry-list">' + tichuRows + '</div>' +
      (missing > 0
        ? '<div class="notice bad" style="margin-top:8px">티츄를 선언한 플레이어의 성공·실패를 선택해 주세요. (' + missing + '명 남음)</div>'
        : '') +
      '</div>' +

      '<div class="preview">' +
      '<div class="preview-grid">' +
      '<div class="metric"><div class="k">' + esc(t.teams.A.name) + ' 이번 라운드</div><div class="v ' + deltaClass(calc.deltaA) + '">' + fmt(calc.deltaA) + '</div></div>' +
      '<div class="metric"><div class="k">' + esc(t.teams.B.name) + ' 이번 라운드</div><div class="v ' + deltaClass(calc.deltaB) + '">' + fmt(calc.deltaB) + '</div></div>' +
      '<div class="metric"><div class="k">예상 누적</div><div class="v" style="font-size:14px">' + (totals.A + calc.deltaA) + ' : ' + (totals.B + calc.deltaB) + '</div></div>' +
      '</div>' +
      '<div class="delta-list">' +
      '<div class="delta-row"><span class="nm">' + esc(t.teams.A.name) + '</span><span class="role">카드 ' + calc.cardA + ' + 티츄 ' + fmt(calc.tichuA) + '</span><span class="dv ' + deltaClass(calc.deltaA) + '">' + fmt(calc.deltaA) + '</span></div>' +
      '<div class="delta-row"><span class="nm">' + esc(t.teams.B.name) + '</span><span class="role">카드 ' + calc.cardB + ' + 티츄 ' + fmt(calc.tichuB) + '</span><span class="dv ' + deltaClass(calc.deltaB) + '">' + fmt(calc.deltaB) + '</span></div>' +
      '</div>' +
      '</div>' +

      '<div class="row-actions">' +
      '<button type="button" class="btn primary wide lg" data-act="tichu-add"' + (missing > 0 ? ' disabled' : '') + '>✅ 라운드 기록 추가</button>' +
      '</div>' +
      '<div class="row-actions">' +
      '<button type="button" class="btn sm" data-act="tichu-clear">입력 초기화</button>' +
      '</div>' +
      '</div>' +

      '<div class="card">' +
      '<div class="card-head"><h2>📜 라운드 히스토리</h2><span class="hint">배지와 팀별 증감</span></div>' +
      historyHtml +
      '<div class="row-actions">' +
      '<button type="button" class="btn" data-act="tichu-undo"' + (t.rounds.length ? '' : ' disabled') + '>↩️ 마지막 라운드 취소</button>' +
      '</div>' +
      '</div>' +

      '<p class="footer">브라우저(localStorage)에 자동 저장됩니다 · 정식 티츄 규칙 기준</p>';
  }

  function tichuRulesModal() {
    openModal({
      title: '🃏 티츄 점수 규칙',
      body: '<ul class="rule-list">' +
        '<li><strong>카드 점수</strong><span>5 = 5점, 10·K = 10점, 용 = 25점(상대에게 줌), 봉황 = −25점. 두 팀 합계는 100점입니다.</span></li>' +
        '<li><strong>원투</strong><span>한 팀이 1등·2등을 모두 차지하면 200점, 상대 팀 카드 점수는 0점입니다.</span></li>' +
        '<li><strong>티츄</strong><span>스몰 티츄 성공 +100 / 실패 −100, 라지 티츄 성공 +200 / 실패 −200.</span></li>' +
        '<li><strong>목표 점수</strong><span>500 / 1,000 / 1,500점 중에서 정하고, 먼저 도달한 팀이 이깁니다.</span></li>' +
        '</ul>',
      foot: '<button type="button" class="btn primary" data-act="modal-close">확인</button>'
    });
  }

  /* --- 티츄 팀·목표 설정 --- */

  var teamForm = null;

  function tichuSettingsModal() {
    var t = state.tichu;
    teamForm = {
      goal: t.goal,
      A: { name: t.teams.A.name, p1: t.teams.A.p1, p2: t.teams.A.p2 },
      B: { name: t.teams.B.name, p1: t.teams.B.p1, p2: t.teams.B.p2 }
    };
    renderTeamSettings();
  }

  function captureTeamForm() {
    if (!teamForm) return;
    var grab = function (id, fallback) {
      var el = document.getElementById(id);
      var v = el && el.value ? el.value.trim().slice(0, 12) : '';
      return v || fallback;
    };
    teamForm.A = {
      name: grab('teamA-name', teamForm.A.name),
      p1: grab('teamA-p1', teamForm.A.p1),
      p2: grab('teamA-p2', teamForm.A.p2)
    };
    teamForm.B = {
      name: grab('teamB-name', teamForm.B.name),
      p1: grab('teamB-p1', teamForm.B.p1),
      p2: grab('teamB-p2', teamForm.B.p2)
    };
  }

  function renderTeamSettings() {
    var f = teamForm;
    openModal({
      title: '⚙️ 팀 및 목표 점수 설정',
      body:
        '<div class="field-row"><label>목표 점수</label>' +
        '<div class="seg">' +
        [500, 1000, 1500].map(function (g) {
          return '<button type="button" class="' + (f.goal === g ? 'active' : '') + '" data-act="team-goal" data-g="' + g + '">' + g + '점</button>';
        }).join('') +
        '</div></div>' +
        '<div class="field-row"><label>A팀 이름</label><input class="text-input" id="teamA-name" maxlength="12" value="' + esc(f.A.name) + '"></div>' +
        '<div class="field-row"><label>A팀 플레이어 1</label><input class="text-input" id="teamA-p1" maxlength="12" value="' + esc(f.A.p1) + '"></div>' +
        '<div class="field-row"><label>A팀 플레이어 2</label><input class="text-input" id="teamA-p2" maxlength="12" value="' + esc(f.A.p2) + '"></div>' +
        '<div class="field-row"><label>B팀 이름</label><input class="text-input" id="teamB-name" maxlength="12" value="' + esc(f.B.name) + '"></div>' +
        '<div class="field-row"><label>B팀 플레이어 1</label><input class="text-input" id="teamB-p1" maxlength="12" value="' + esc(f.B.p1) + '"></div>' +
        '<div class="field-row" style="margin-bottom:0"><label>B팀 플레이어 2</label><input class="text-input" id="teamB-p2" maxlength="12" value="' + esc(f.B.p2) + '"></div>',
      foot: '<button type="button" class="btn" data-act="modal-close">취소</button>' +
        '<button type="button" class="btn primary" data-act="team-save">저장</button>'
    });
  }

  /* --- 특수·점수카드 계산 도우미 --- */

  var CARD_TYPES = [
    { key: 'five', label: '5', pts: 5, max: 4, note: '5점 × 최대 4장' },
    { key: 'ten', label: '10', pts: 10, max: 4, note: '10점 × 최대 4장' },
    { key: 'king', label: 'K', pts: 10, max: 4, note: '10점 × 최대 4장' },
    { key: 'dragon', label: '용', pts: 25, max: 1, note: '25점 · 상대 팀에 넘김' },
    { key: 'phoenix', label: '봉황', pts: -25, max: 1, note: '−25점' }
  ];

  var helper = { counts: {}, team: 'A' };

  function helperTotal() {
    return CARD_TYPES.reduce(function (acc, c) {
      return acc + (helper.counts[c.key] || 0) * c.pts;
    }, 0);
  }

  function tichuHelperModal() {
    helper = { counts: { five: 0, ten: 0, king: 0, dragon: 0, phoenix: 0 }, team: 'A' };
    renderHelperModal();
  }

  function renderHelperModal() {
    var rows = CARD_TYPES.map(function (c) {
      var count = helper.counts[c.key] || 0;
      return '<div class="card-helper-row">' +
        '<span class="cname">' + c.label + '</span>' +
        '<span class="cpts">' + c.note + '</span>' +
        '<div class="stepper">' +
        '<button type="button" data-act="helper-count" data-k="' + c.key + '" data-d="-1"' + (count <= 0 ? ' disabled' : '') + ' aria-label="' + c.label + ' 줄이기">−</button>' +
        '<span class="val">' + count + '</span>' +
        '<button type="button" data-act="helper-count" data-k="' + c.key + '" data-d="1"' + (count >= c.max ? ' disabled' : '') + ' aria-label="' + c.label + ' 늘리기">+</button>' +
        '</div>' +
        '</div>';
    }).join('');

    openModal({
      title: '🧮 특수·점수카드 계산기',
      body: '<p class="tiny muted" style="margin-bottom:8px">획득한 점수카드의 장수를 맞추면 합계가 계산됩니다.</p>' +
        rows +
        '<div class="card-helper-total"><span>계산된 카드 점수</span><b>' + helperTotal() + '점</b></div>' +
        '<div class="field-row" style="margin-top:12px"><label>적용할 팀</label>' +
        '<div class="seg">' +
        '<button type="button" class="' + (helper.team === 'A' ? 'active' : '') + '" data-act="helper-team" data-t="A">' + esc(state.tichu.teams.A.name) + '</button>' +
        '<button type="button" class="' + (helper.team === 'B' ? 'active' : '') + '" data-act="helper-team" data-t="B">' + esc(state.tichu.teams.B.name) + '</button>' +
        '</div></div>' +
        '<div class="notice">상대 팀은 100 − ' + helperTotal() + ' = ' + (100 - helperTotal()) + '점으로 자동 반영됩니다.</div>',
      foot: '<button type="button" class="btn" data-act="helper-reset">초기화</button>' +
        '<button type="button" class="btn" data-act="modal-close">취소</button>' +
        '<button type="button" class="btn primary" data-act="helper-apply">점수 적용하기</button>'
    });
  }

  /* ============================================================
     통합 계산기
  ============================================================ */

  function unifiedDraft() {
    var u = state.unified;
    u.players.forEach(function (p) {
      if (typeof u.draft[p.id] !== 'number' || !isFinite(u.draft[p.id])) u.draft[p.id] = 0;
    });
    return u.draft;
  }

  function unifiedTotals() {
    var totals = {};
    var u = state.unified;
    u.players.forEach(function (p) { totals[p.id] = 0; });
    u.rounds.forEach(function (r) {
      u.players.forEach(function (p) {
        var v = r.scores[p.id];
        totals[p.id] += isFinite(Number(v)) ? Number(v) : 0;
      });
    });
    return totals;
  }

  function unifiedView() {
    var u = state.unified;
    var draft = unifiedDraft();
    var totals = unifiedTotals();
    var ranked = rank(u.players.map(function (p) { return { player: p, score: totals[p.id] }; }));
    var editing = u.editing;
    var roundNo = editing === null ? u.rounds.length + 1 : editing + 1;

    var playerChips = u.players.map(function (p) {
      return '<span class="p-chip">' +
        '<button type="button" class="name" data-act="rename" data-kind="unified" data-pid="' + p.id + '">' + esc(p.name) + '</button>' +
        (u.players.length > UNIFIED_MIN_PLAYERS
          ? '<button type="button" class="x" data-act="unified-remove" data-pid="' + p.id + '" aria-label="' + esc(p.name) + ' 삭제">✕</button>'
          : '') +
        '</span>';
    }).join('');

    var rankHtml = ranked.map(function (item) {
      var rankLabel = item.rank === 1 && item.score === 0 ? '–' : item.rank;
      return '<li class="rank-item' + (item.rank === 1 && item.score > 0 ? ' top1' : '') + '">' +
        '<span class="rank-no">' + rankLabel + '</span>' +
        '<span class="rank-name">' + esc(item.player.name) + '</span>' +
        '<span class="rank-score ' + deltaClass(item.score) + '">' + item.score + '<span class="rank-sub">점</span></span>' +
        '</li>';
    }).join('');

    var entryRows = u.players.map(function (p) {
      var v = draft[p.id] || 0;
      return '<div class="entry-row">' +
        '<div class="who">' + esc(p.name) + '</div>' +
        '<div class="field">' +
        '<div class="stepper">' +
        '<button type="button" data-act="unified-step" data-pid="' + p.id + '" data-d="-1" aria-label="' + esc(p.name) + ' 점수 감소">−</button>' +
        '<input class="num-input" type="number" inputmode="numeric" step="1" value="' + v + '" data-act="unified-input" data-pid="' + p.id + '" aria-label="' + esc(p.name) + ' 점수">' +
        '<button type="button" data-act="unified-step" data-pid="' + p.id + '" data-d="1" aria-label="' + esc(p.name) + ' 점수 증가">+</button>' +
        '</div>' +
        '</div>' +
        '<div class="chips">' +
        [-10, -5, 5, 10].map(function (d) {
          return '<button type="button" class="chip" data-act="unified-quick" data-pid="' + p.id + '" data-v="' + d + '">' + (d > 0 ? '+' : '') + d + '</button>';
        }).join('') +
        '</div>' +
        '</div>';
    }).join('');

    var tableHead = '<tr><th class="name">라운드</th>' +
      u.players.map(function (p) { return '<th>' + esc(p.name) + '</th>'; }).join('') + '<th>합계</th></tr>';

    var tableBody = u.rounds.map(function (r, i) {
      var rowSum = 0;
      var cells = u.players.map(function (p) {
        var v = Number(r.scores[p.id]) || 0;
        rowSum += v;
        return '<td class="cell" data-act="unified-edit" data-i="' + i + '">' + v + '</td>';
      }).join('');
      return '<tr class="' + (editing === i ? 'active-round' : '') + '">' +
        '<th class="name">#' + (i + 1) + '</th>' + cells + '<td>' + rowSum + '</td></tr>';
    }).join('');

    var totalRow = '<tr class="total-row"><td class="name">누적 총점</td>' +
      u.players.map(function (p) { return '<td>' + totals[p.id] + '</td>'; }).join('') +
      '<td>' + sum(u.players.map(function (p) { return totals[p.id]; })) + '</td></tr>';

    return '<section class="hero hero-unified">' +
      '<div class="hero-top">' +
      '<div>' +
      '<div class="eyebrow">All Games</div>' +
      '<h1><span class="hero-emoji">📊</span>통합 점수 계산기</h1>' +
      '<p class="sub">게임 종류 상관없이 라운드별 점수를 그대로 합산</p>' +
      '</div>' +
      '<div class="hero-actions">' +
      '<button type="button" class="btn ghost" data-act="unified-new">새 게임</button>' +
      '</div>' +
      '</div>' +
      '</section>' +

      '<div class="card">' +
      '<div class="card-head"><h2>👥 플레이어</h2><span class="hint">' + u.players.length + '명 (' + UNIFIED_MIN_PLAYERS + '~' + UNIFIED_MAX_PLAYERS + '명) · 이름을 눌러 수정</span></div>' +
      '<div class="field" style="margin-bottom:10px"><span class="lbl">인원</span>' +
      stepper({ value: u.players.length, min: UNIFIED_MIN_PLAYERS, max: UNIFIED_MAX_PLAYERS, act: 'unified-count', label: '플레이어 인원' }) +
      '</div>' +
      '<div class="player-chips">' + playerChips + '</div>' +
      '<div class="row-actions">' +
      '<button type="button" class="btn" data-act="unified-add"' + (u.players.length >= UNIFIED_MAX_PLAYERS ? ' disabled' : '') + '>+ 플레이어 추가</button>' +
      '</div>' +
      '</div>' +

      '<div class="card">' +
      '<div class="card-head"><h2>🏆 실시간 순위 및 누적 총점</h2><span class="hint">' + u.rounds.length + '라운드 진행</span></div>' +
      '<ol class="rank-list">' + rankHtml + '</ol>' +
      '</div>' +

      '<div class="card" id="unifiedEntry">' +
      '<div class="card-head"><h2>' + (editing === null ? '✏️ ' + roundNo + ' 라운드 점수 입력' : '✏️ ' + roundNo + ' 라운드 수정') + '</h2>' +
      '<span class="hint">− / + 또는 숫자를 직접 입력 (음수 가능)</span></div>' +
      '<div class="entry-list">' + entryRows + '</div>' +
      '<div class="row-actions">' +
      '<button type="button" class="btn primary wide lg" data-act="unified-add-round">' + (editing === null ? '+ 라운드 기록 추가' : '수정 저장') + '</button>' +
      (editing === null ? '' : '<button type="button" class="btn wide" data-act="unified-cancel-edit">수정 취소</button>') +
      '</div>' +
      '</div>' +

      '<div class="card">' +
      '<div class="card-head"><h2>📋 전체 누적 점수표</h2><span class="hint">라운드 칸을 눌러 수정</span></div>' +
      (u.rounds.length
        ? '<div class="table-wrap"><table class="score-table"><thead>' + tableHead + '</thead><tbody>' + tableBody + totalRow + '</tbody></table></div>' +
          '<p class="tiny muted scroll-hint">표를 좌우로 넘기면 모든 플레이어를 볼 수 있어요.</p>'
        : '<div class="empty">아직 기록된 라운드가 없습니다.<br>위에서 점수를 입력하고 라운드 기록 추가를 눌러 주세요.</div>') +
      '<div class="row-actions">' +
      '<button type="button" class="btn" data-act="unified-undo"' + (u.rounds.length ? '' : ' disabled') + '>↩ 마지막 라운드 취소</button>' +
      '</div>' +
      '</div>' +

      '<p class="footer">브라우저(localStorage)에 자동 저장됩니다 · 어떤 게임이든 라운드 점수만 적으면 됩니다</p>';
  }

  /* ============================================================
     모달
  ============================================================ */

  function openModal(opts) {
    modalTitleEl.textContent = opts.title || '';
    modalBodyEl.innerHTML = opts.body || '';
    modalFootEl.innerHTML = opts.foot || '<button type="button" class="btn" data-act="modal-close">닫기</button>';
    overlayEl.classList.add('open');
    var input = modalBodyEl.querySelector('#nameInput');
    if (input) {
      input.focus();
      if (input.select) input.select();
    }
  }

  function closeModal() {
    overlayEl.classList.remove('open');
    modalBodyEl.innerHTML = '';
    modalFootEl.innerHTML = '';
  }

  function confirmModal(opts) {
    openModal({
      title: opts.title,
      body: '<p>' + opts.body + '</p>',
      foot: '<button type="button" class="btn" data-act="modal-close">취소</button>' +
        '<button type="button" class="btn ' + (opts.okClass || 'primary') + '" data-act="confirm-ok">' + (opts.okLabel || '확인') + '</button>'
    });
    confirmCallback = opts.onOk;
  }

  var confirmCallback = null;

  function renameModal(kind, pid) {
    var list = kind === 'skull' ? state.skull.players : kind === 'mighty' ? state.mighty.players : state.unified.players;
    var player = null;
    list.forEach(function (p) { if (p.id === pid) player = p; });
    if (!player) return;
    openModal({
      title: '이름 수정',
      body: '<div class="field-row"><label>플레이어 이름</label>' +
        '<input class="text-input" id="nameInput" maxlength="12" value="' + esc(player.name) + '"></div>',
      foot: '<button type="button" class="btn" data-act="modal-close">취소</button>' +
        '<button type="button" class="btn primary" data-act="name-save" data-kind="' + kind + '" data-pid="' + pid + '">저장</button>'
    });
  }

  function saveName(kind, pid) {
    var input = modalBodyEl.querySelector('#nameInput');
    if (!input) return;
    var name = input.value.trim().slice(0, 12);
    if (!name) name = '플레이어';
    var list = kind === 'skull' ? state.skull.players : kind === 'mighty' ? state.mighty.players : state.unified.players;
    list.forEach(function (p) { if (p.id === pid) p.name = name; });
    closeModal();
    render();
  }

  /* ============================================================
     렌더
  ============================================================ */

  function render() {
    renderTabs();
    var html;
    if (state.view === 'skull') html = skullView();
    else if (state.view === 'mighty') html = mightyView();
    else if (state.view === 'tichu') html = tichuView();
    else if (state.view === 'unified') html = unifiedView();
    else html = homeView();
    appEl.innerHTML = html;
    save();
  }

  function go(view) {
    state.view = view;
    render();
    try {
      if (typeof window.scrollTo === 'function' && window.scrollY > 0) window.scrollTo({ top: 0, behavior: 'auto' });
    } catch (e) {
      /* 스크롤을 지원하지 않는 환경은 그냥 넘어갑니다. */
    }
  }

  /* ============================================================
     이벤트
  ============================================================ */

  function onClick(e) {
    var target = e.target.closest ? e.target.closest('[data-act]') : null;
    if (!target) {
      if (e.target === overlayEl) closeModal();
      return;
    }
    var d = target.dataset;
    var act = d.act;

    switch (act) {
      /* --- 공통 --- */
      case 'home':
        go('home');
        break;
      case 'tab':
        go(d.view);
        break;
      case 'modal-close':
        closeModal();
        confirmCallback = null;
        break;
      case 'confirm-ok': {
        var cb = confirmCallback;
        confirmCallback = null;
        closeModal();
        if (typeof cb === 'function') cb();
        break;
      }
      case 'rename':
        renameModal(d.kind, d.pid);
        break;
      case 'name-save':
        saveName(d.kind, d.pid);
        break;

      /* --- 스컬킹 --- */
      case 'skull-rules':
        skullRulesModal();
        break;
      case 'skull-new':
        skullNewModal();
        break;
      case 'skull-new-keep':
        state.skull.rounds = Array.from({ length: 10 }, function () { return { bids: {}, tricks: {} }; });
        state.skull.round = 1;
        state.skull.players.forEach(function (p) { p.since = 1; });
        closeModal();
        render();
        break;
      case 'skull-new-reset':
        state.skull = defaultSkull();
        closeModal();
        render();
        break;
      case 'skull-add': {
        var s = state.skull;
        if (s.players.length >= 8) break;
        var used = s.players.map(function (p) { return p.name; });
        var idx = 1;
        while (used.indexOf('플레이어 ' + idx) >= 0) idx++;
        s.players.push({ id: uid(), name: '플레이어 ' + idx, since: s.round });
        render();
        break;
      }
      case 'skull-remove': {
        var sk = state.skull;
        if (sk.players.length <= 2) break;
        var victim = sk.players.filter(function (p) { return p.id === d.pid; })[0];
        if (!victim) break;
        confirmModal({
          title: '플레이어 삭제',
          body: '“' + esc(victim.name) + '” 님을 목록에서 지울까요? 이 플레이어의 점수도 함께 사라집니다.',
          okLabel: '삭제',
          okClass: 'danger',
          onOk: function () {
            sk.players = sk.players.filter(function (p) { return p.id !== d.pid; });
            sk.rounds.forEach(function (rd) {
              delete rd.bids[d.pid];
              delete rd.tricks[d.pid];
            });
            render();
          }
        });
        break;
      }
      case 'skull-prev':
        state.skull.round = Math.max(1, state.skull.round - 1);
        render();
        break;
      case 'skull-next':
        state.skull.round = Math.min(10, state.skull.round + 1);
        render();
        break;
      case 'skull-goto':
        state.skull.round = clampInt(d.r, 1, 10, 1);
        render();
        break;
      case 'skull-bid':
      case 'skull-trick': {
        var rNo = state.skull.round;
        var rd = state.skull.rounds[rNo - 1];
        var bag = act === 'skull-bid' ? rd.bids : rd.tricks;
        var current = bag[d.pid] || 0;
        bag[d.pid] = clampInt(current + Number(d.d), 0, rNo, current);
        render();
        break;
      }
      case 'skull-reset-round': {
        var rr = state.skull.round;
        state.skull.rounds[rr - 1] = { bids: {}, tricks: {} };
        render();
        break;
      }

      /* --- 마이티 --- */
      case 'mighty-rules':
        mightyRulesModal();
        break;
      case 'mighty-renew':
        confirmModal({
          title: '전체 초기화',
          body: '플레이어 이름과 모든 라운드 기록을 처음 상태로 되돌릴까요?',
          okLabel: '초기화',
          okClass: 'danger',
          onOk: function () {
            state.mighty = defaultMighty(state.mighty.count);
            render();
          }
        });
        break;
      case 'mighty-count': {
        var n = clampInt(d.n, 4, 6, 5);
        if (n === state.mighty.count) break;
        var applyCount = function () {
          var old = state.mighty;
          var players = [];
          for (var i = 0; i < n; i++) {
            players.push(old.players[i] ? { id: old.players[i].id, name: old.players[i].name } : { id: uid(), name: '플레이어 ' + (i + 1) });
          }
          state.mighty = {
            count: n,
            players: players,
            rounds: [],
            draft: { declarer: null, friend: null, noFriend: false, bid: 15, points: 0, nogi: false }
          };
          render();
        };
        if (state.mighty.rounds.length > 0) {
          confirmModal({
            title: n + '인으로 변경',
            body: '인원을 바꾸면 지금까지 기록한 라운드가 초기화됩니다. 계속할까요?',
            okLabel: '변경',
            onOk: applyCount
          });
        } else {
          applyCount();
        }
        break;
      }
      case 'mighty-declarer':
        state.mighty.draft.declarer = d.pid;
        if (state.mighty.draft.friend === d.pid) state.mighty.draft.friend = null;
        render();
        break;
      case 'mighty-declarer-clear':
        state.mighty.draft.declarer = null;
        render();
        break;
      case 'mighty-friend':
        state.mighty.draft.friend = d.pid;
        state.mighty.draft.noFriend = false;
        render();
        break;
      case 'mighty-nofriend':
        state.mighty.draft.noFriend = !state.mighty.draft.noFriend;
        if (state.mighty.draft.noFriend) state.mighty.draft.friend = null;
        render();
        break;
      case 'mighty-nogi':
        state.mighty.draft.nogi = !state.mighty.draft.nogi;
        render();
        break;
      case 'mighty-bid':
        state.mighty.draft.bid = clampInt(d.v, 11, 20, 15);
        render();
        break;
      case 'mighty-points':
        state.mighty.draft.points = clampInt(d.v, 0, 20, 0);
        render();
        break;
      case 'mighty-bid-step':
        state.mighty.draft.bid = clampInt(state.mighty.draft.bid + Number(d.d), 11, 20, 15);
        render();
        break;
      case 'mighty-points-step':
        state.mighty.draft.points = clampInt(state.mighty.draft.points + Number(d.d), 0, 20, 0);
        render();
        break;
      case 'mighty-add': {
        var md = state.mighty.draft;
        if (!md.declarer) break;
        if (!md.noFriend && !md.friend) break;
        state.mighty.rounds.push({
          declarer: md.declarer,
          friend: md.noFriend ? null : md.friend,
          noFriend: !!md.noFriend,
          bid: md.bid,
          points: md.points,
          nogi: !!md.nogi
        });
        state.mighty.draft = {
          declarer: null,
          friend: null,
          noFriend: false,
          bid: 15,
          points: 0,
          nogi: false
        };
        render();
        break;
      }
      case 'mighty-undo':
        state.mighty.rounds.pop();
        render();
        break;

      /* --- 티츄 --- */
      case 'tichu-rules':
        tichuRulesModal();
        break;
      case 'tichu-settings':
        tichuSettingsModal();
        break;
      case 'team-goal':
        if (teamForm) {
          captureTeamForm();
          teamForm.goal = [500, 1000, 1500].indexOf(Number(d.g)) >= 0 ? Number(d.g) : 1000;
          renderTeamSettings();
        }
        break;
      case 'team-save': {
        if (!teamForm) break;
        captureTeamForm();
        state.tichu.goal = teamForm.goal;
        state.tichu.teams.A = teamForm.A;
        state.tichu.teams.B = teamForm.B;
        teamForm = null;
        closeModal();
        updateTichuWinner();
        render();
        break;
      }
      case 'tichu-onetwo':
        state.tichu.draft.oneTwo = ['none', 'A', 'B'].indexOf(d.v) >= 0 ? d.v : 'none';
        render();
        break;
      case 'tichu-card': {
        var team = d.team === 'B' ? 'B' : 'A';
        var base = team === 'A' ? state.tichu.draft.cardA : state.tichu.draft.cardB;
        tichuSetCard(team, Number(base) + Number(d.d));
        render();
        break;
      }
      case 'tichu-card-quick': {
        var tm = d.team === 'B' ? 'B' : 'A';
        var cur = tm === 'A' ? state.tichu.draft.cardA : state.tichu.draft.cardB;
        tichuSetCard(tm, Number(cur) + Number(d.v));
        render();
        break;
      }
      case 'tichu-card-sync':
        tichuSetCard('A', state.tichu.draft.cardA);
        render();
        break;
      case 'tichu-helper':
        tichuHelperModal();
        break;
      case 'helper-count': {
        var card = null;
        CARD_TYPES.forEach(function (c) { if (c.key === d.k) card = c; });
        if (!card) break;
        helper.counts[d.k] = clampInt((helper.counts[d.k] || 0) + Number(d.d), 0, card.max, 0);
        renderHelperModal();
        break;
      }
      case 'helper-team':
        helper.team = d.t === 'B' ? 'B' : 'A';
        renderHelperModal();
        break;
      case 'helper-reset':
        helper.counts = { five: 0, ten: 0, king: 0, dragon: 0, phoenix: 0 };
        renderHelperModal();
        break;
      case 'helper-apply':
        tichuSetCard(helper.team, helperTotal());
        closeModal();
        render();
        break;
      case 'tichu-decl': {
        var key = d.k;
        if (d.size === 'none') {
          state.tichu.draft.tichus[key] = null;
        } else {
          state.tichu.draft.tichus[key] = {
            size: d.size === 'large' ? 'large' : 'small',
            ok: state.tichu.draft.tichus[key] ? state.tichu.draft.tichus[key].ok : null
          };
        }
        render();
        break;
      }
      case 'tichu-decl-result': {
        var v = state.tichu.draft.tichus[d.k];
        if (!v) break;
        v.ok = d.ok === '1';
        render();
        break;
      }
      case 'tichu-clear':
        state.tichu.draft = {
          oneTwo: 'none',
          cardA: 50,
          cardB: 50,
          tichus: { A1: null, A2: null, B1: null, B2: null }
        };
        render();
        break;
      case 'tichu-add': {
        var td = state.tichu.draft;
        if (tichuDeclMissing() > 0) break;
        var snapshot = {
          oneTwo: td.oneTwo,
          cardA: td.cardA,
          cardB: td.cardB,
          tichus: {
            A1: td.tichus.A1 ? { size: td.tichus.A1.size, ok: td.tichus.A1.ok } : null,
            A2: td.tichus.A2 ? { size: td.tichus.A2.size, ok: td.tichus.A2.ok } : null,
            B1: td.tichus.B1 ? { size: td.tichus.B1.size, ok: td.tichus.B1.ok } : null,
            B2: td.tichus.B2 ? { size: td.tichus.B2.size, ok: td.tichus.B2.ok } : null
          }
        };
        state.tichu.rounds.push(snapshot);
        state.tichu.draft = {
          oneTwo: 'none',
          cardA: 50,
          cardB: 50,
          tichus: { A1: null, A2: null, B1: null, B2: null }
        };
        updateTichuWinner();
        render();
        break;
      }
      case 'tichu-undo':
        state.tichu.rounds.pop();
        updateTichuWinner();
        render();
        break;
      case 'tichu-continue':
        state.tichu.continued = true;
        render();
        break;
      case 'tichu-reset':
        confirmModal({
          title: '새 게임',
          body: '팀 이름과 목표 점수는 그대로 두고, 라운드 기록과 누적 점수를 모두 초기화할까요?',
          okLabel: '새 게임',
          onOk: function () {
            state.tichu.rounds = [];
            state.tichu.winner = null;
            state.tichu.continued = false;
            state.tichu.draft = {
              oneTwo: 'none',
              cardA: 50,
              cardB: 50,
              tichus: { A1: null, A2: null, B1: null, B2: null }
            };
            render();
          }
        });
        break;

      /* --- 통합 --- */
      case 'unified-count': {
        var uu2 = state.unified;
        var target = clampInt(uu2.players.length + Number(d.d), UNIFIED_MIN_PLAYERS, UNIFIED_MAX_PLAYERS, uu2.players.length);
        if (target === uu2.players.length) break;
        if (target > uu2.players.length) {
          var names0 = uu2.players.map(function (p) { return p.name; });
          var k = 1;
          while (names0.indexOf('플레이어 ' + k) >= 0) k++;
          var np0 = { id: uid(), name: '플레이어 ' + k };
          uu2.players.push(np0);
          uu2.draft[np0.id] = 0;
          render();
        } else {
          var dropLast = function () {
            var last = uu2.players.pop();
            if (last) {
              delete uu2.draft[last.id];
              uu2.rounds.forEach(function (r) { delete r.scores[last.id]; });
            }
            if (uu2.editing !== null && uu2.editing >= uu2.rounds.length) uu2.editing = null;
            render();
          };
          if (uu2.rounds.length > 0) {
            confirmModal({
              title: '인원 줄이기',
              body: '마지막 플레이어를 목록에서 지우면 그 플레이어의 점수도 함께 사라집니다. 계속할까요?',
              okLabel: '줄이기',
              okClass: 'danger',
              onOk: dropLast
            });
          } else {
            dropLast();
          }
        }
        break;
      }
      case 'unified-add': {
        var u = state.unified;
        if (u.players.length >= UNIFIED_MAX_PLAYERS) break;
        var names = u.players.map(function (p) { return p.name; });
        var i2 = 1;
        while (names.indexOf('플레이어 ' + i2) >= 0) i2++;
        var np = { id: uid(), name: '플레이어 ' + i2 };
        u.players.push(np);
        u.draft[np.id] = 0;
        render();
        break;
      }
      case 'unified-remove': {
        var u2 = state.unified;
        if (u2.players.length <= UNIFIED_MIN_PLAYERS) break;
        var victim2 = u2.players.filter(function (p) { return p.id === d.pid; })[0];
        if (!victim2) break;
        confirmModal({
          title: '플레이어 삭제',
          body: '“' + esc(victim2.name) + '” 님을 목록에서 지울까요? 기록된 점수도 함께 사라집니다.',
          okLabel: '삭제',
          okClass: 'danger',
          onOk: function () {
            u2.players = u2.players.filter(function (p) { return p.id !== d.pid; });
            delete u2.draft[d.pid];
            u2.rounds.forEach(function (r) { delete r.scores[d.pid]; });
            render();
          }
        });
        break;
      }
      case 'unified-step': {
        var pid = d.pid;
        state.unified.draft[pid] = clampInt((state.unified.draft[pid] || 0) + Number(d.d), -9999, 9999, 0);
        render();
        break;
      }
      case 'unified-quick': {
        var pid2 = d.pid;
        state.unified.draft[pid2] = clampInt((state.unified.draft[pid2] || 0) + Number(d.v), -9999, 9999, 0);
        render();
        break;
      }
      case 'unified-add-round': {
        var uu = state.unified;
        var scores = {};
        uu.players.forEach(function (p) { scores[p.id] = Number(uu.draft[p.id]) || 0; });
        if (uu.editing === null) {
          uu.rounds.push({ scores: scores });
        } else {
          uu.rounds[uu.editing] = { scores: scores };
          uu.editing = null;
        }
        uu.draft = {};
        uu.players.forEach(function (p) { uu.draft[p.id] = 0; });
        render();
        break;
      }
      case 'unified-edit':
        state.unified.editing = clampInt(d.i, 0, state.unified.rounds.length - 1, 0);
        state.unified.draft = {};
        state.unified.players.forEach(function (p) {
          var round = state.unified.rounds[state.unified.editing];
          state.unified.draft[p.id] = Number(round.scores[p.id]) || 0;
        });
        render();
        (function () {
          var el = document.getElementById('unifiedEntry');
          if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        })();
        break;
      case 'unified-cancel-edit':
        state.unified.editing = null;
        state.unified.draft = {};
        state.unified.players.forEach(function (p) { state.unified.draft[p.id] = 0; });
        render();
        break;
      case 'unified-undo':
        state.unified.rounds.pop();
        state.unified.editing = null;
        render();
        break;
      case 'unified-new':
        confirmModal({
          title: '새 게임',
          body: '플레이어 이름은 그대로 두고, 라운드 기록과 점수를 모두 초기화할까요?',
          okLabel: '새 게임',
          onOk: function () {
            state.unified.rounds = [];
            state.unified.editing = null;
            state.unified.draft = {};
            state.unified.players.forEach(function (p) { state.unified.draft[p.id] = 0; });
            render();
          }
        });
        break;

      default:
        break;
    }
  }

  function updateTichuWinner() {
    var t = state.tichu;
    var totals = tichuTotal();
    if (totals.A >= t.goal || totals.B >= t.goal) {
      if (totals.A >= t.goal && totals.B >= t.goal) {
        t.winner = totals.A === totals.B ? 'tie' : totals.A > totals.B ? 'A' : 'B';
      } else {
        t.winner = totals.A >= t.goal ? 'A' : 'B';
      }
    } else {
      if (t.winner) t.continued = false;
      t.winner = null;
    }
  }

  document.addEventListener('click', onClick);

  document.addEventListener('input', function (e) {
    var el = e.target;
    if (!el || !el.dataset) return;
    if (el.dataset.act === 'unified-input') {
      var pid = el.dataset.pid;
      var v = el.value === '' ? 0 : Number(el.value);
      state.unified.draft[pid] = isFinite(v) ? clampInt(v, -9999, 9999, 0) : 0;
      save();
    }
  });

  document.addEventListener('change', function (e) {
    var el = e.target;
    if (!el || !el.dataset) return;
    if (el.dataset.act === 'unified-input') {
      var pid = el.dataset.pid;
      var v = el.value === '' ? 0 : Number(el.value);
      state.unified.draft[pid] = isFinite(v) ? clampInt(v, -9999, 9999, 0) : 0;
      render();
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter') return;
    var el = e.target;
    if (el && el.id === 'nameInput') {
      var saveBtn = modalFootEl.querySelector('[data-act="name-save"]');
      if (saveBtn) {
        e.preventDefault();
        saveName(saveBtn.dataset.kind, saveBtn.dataset.pid);
      }
    }
    if (el && el.dataset && el.dataset.act === 'unified-input') {
      el.blur();
    }
  });

  /* ------------------------------------------------------------
     방문자 통계 — abacus.jasoncameron.dev (가입 없는 무료 카운터)
       · 조회수(views)   : 페이지를 열 때 1회만 1 증가
       · 방문자(visitors): 이 브라우저에서 처음 열었을 때만 1 증가
     현재 숫자 보기(누구나, 인증 불필요):
       https://abacus.jasoncameron.dev/get/jungyusia7-scoreboard/views
       https://abacus.jasoncameron.dev/get/jungyusia7-scoreboard/visitors
  ------------------------------------------------------------ */

  var STATS_BASE = 'https://abacus.jasoncameron.dev';
  var STATS_NS = 'jungyusia7-scoreboard';
  var VISIT_FLAG = 'boardgame-scoreboard-visited';
  var STATS_CACHE = 'boardgame-scoreboard-stats';
  var statsEl = document.getElementById('stats');
  var statsState = { views: null, visitors: null };
  var statsStarted = false;

  function statsNum(value) {
    var n = Number(value);
    if (!isFinite(n)) return String(value);
    try {
      return n.toLocaleString('ko-KR');
    } catch (e) {
      return String(n);
    }
  }

  /* 마지막으로 본 숫자를 브라우저에 남겨 두고, 서버 응답이 없을 때 대신 보여 줍니다.
     방문자 수는 10분 안에 받아 둔 값을 재사용해 요청을 아낍니다(레이트 리밋 30회/10초). */
  var VISITORS_TTL = 10 * 60 * 1000;
  var statsVisitorsAt = 0;

  function readStatsCache() {
    try {
      var raw = localStorage.getItem(STATS_CACHE);
      if (!raw) return;
      var data = JSON.parse(raw);
      if (!data) return;
      if (isFinite(Number(data.views))) statsState.views = Number(data.views);
      if (isFinite(Number(data.visitors))) statsState.visitors = Number(data.visitors);
      if (isFinite(Number(data.visitorsAt))) statsVisitorsAt = Number(data.visitorsAt);
    } catch (e) {
      /* 값이 깨져 있으면 그냥 무시합니다. */
    }
  }

  function writeStatsCache() {
    try {
      localStorage.setItem(STATS_CACHE, JSON.stringify({
        views: statsState.views,
        visitors: statsState.visitors,
        visitorsAt: statsVisitorsAt
      }));
    } catch (e) {}
  }

  function drawStats() {
    if (!statsEl) return;
    var parts = [];
    if (statsState.views != null) parts.push('👀 조회 ' + statsNum(statsState.views));
    if (statsState.visitors != null) parts.push('방문자 ' + statsNum(statsState.visitors));
    if (!parts.length) {
      statsEl.hidden = true;
      statsEl.textContent = '';
      return;
    }
    statsEl.textContent = parts.join(' · ');
    statsEl.hidden = false;
  }

  /* mode: 'hit' = 1 증가 후 값, 'get' = 현재 값만
     요청 제한(30회/10초)에 걸리면 잠깐 쉬었다가 한 번만 다시 시도합니다. */
  function statsRequest(key, mode, tries) {
    tries = tries || 0;
    if (typeof fetch !== 'function' || !window.Promise) return Promise.reject(new Error('unsupported'));
    return fetch(STATS_BASE + '/' + mode + '/' + STATS_NS + '/' + key, {
      method: 'GET',
      mode: 'cors',
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer'
    }).then(function (res) {
      if (res.status === 429 && tries < 2) {
        return new Promise(function (resolve) { setTimeout(resolve, tries === 0 ? 1200 : 2500); }).then(function () {
          return statsRequest(key, mode, tries + 1);
        });
      }
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    }).then(function (data) {
      if (!data || typeof data !== 'object') throw new Error('bad payload');
      var v = Number(data.value);
      if (!isFinite(v) || v < 0) throw new Error('bad payload');
      return v;
    });
  }

  function hasVisitFlag() {
    try {
      return localStorage.getItem(VISIT_FLAG) === '1';
    } catch (e) {
      return false;
    }
  }

  function setVisitFlag() {
    try {
      localStorage.setItem(VISIT_FLAG, '1');
    } catch (e) {
      /* 저장이 막힌 환경에서는 매번 방문자로 집계될 수 있습니다. */
    }
  }

  function countVisit() {
    if (statsStarted) return;
    statsStarted = true;

    readStatsCache();
    drawStats();

    /* 조회수: 이 페이지를 열 때 한 번 (탭 전환·다시 그리기에서는 늘지 않음) */
    statsRequest('views', 'hit').then(function (v) {
      statsState.views = v;
      writeStatsCache();
      drawStats();
    }).catch(function () {
      /* 통계 서버가 막혀 있어도 점수판은 그대로 동작합니다. */
    });

    /* 방문자: 이 브라우저 첫 방문에만 증가. 이미 집계된 브라우저는 10분 안에 받아 둔 값을 그대로 씁니다. */
    var isNew = !hasVisitFlag();
    if (!isNew && statsState.visitors != null && (Date.now() - statsVisitorsAt) < VISITORS_TTL) return;

    statsRequest('visitors', isNew ? 'hit' : 'get').then(function (v) {
      if (isNew) setVisitFlag();
      statsState.visitors = v;
      statsVisitorsAt = Date.now();
      writeStatsCache();
      drawStats();
    }).catch(function () {});
  }

  /* 시작 */
  render();
  countVisit();
})();
