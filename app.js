/* ============================================================
   회사 업무관리 — Work Manager · app.js
   주요 일정 · 할 일 · 이슈 · 주기별 반복업무 · 마감일 · 진행상황
   PC/폰 공용 정적 웹앱 (GitHub Pages) + Firebase 실시간 동기화
   ============================================================ */
(function () {
  'use strict';

  /* ---------------- 상수 ---------------- */
  var APP_ID = 'work-manager';
  var DATA_VERSION = 1;

  /* 무료 Spark 요금제 프로젝트(kids-planner-sync)의 웹 앱 설정값.
     웹 앱 설정값은 비밀이 아니고(브라우저에 그대로 보이는 값),
     실제 보호는 추측할 수 없는 '보드 코드(wrk_...)'로 합니다. */
  var FIREBASE_CONFIG = {
    apiKey: 'AIzaSyA6jLGJrJiT9tkLctadLUheq78a4djqx04',
    authDomain: 'kids-planner-sync.firebaseapp.com',
    databaseURL: 'https://kids-planner-sync-default-rtdb.asia-southeast1.firebasedatabase.app',
    projectId: 'kids-planner-sync',
    storageBucket: 'kids-planner-sync.firebasestorage.app',
    messagingSenderId: '371031327836',
    appId: '1:371031327836:web:a640c6d0c32c1bb1f01299'
  };

  /* 전용 기본 보드 코드 (wrk_ + 난수 24자 = 28자).
     아이 학습 플래너(kpl_...), 만다라트(mdl_...)와 절대 겹치지 않아요. */
  var DEFAULT_BOARD = 'wrk_ynpo84uqkw0k093az54eboyl';
  var BOARD_KEY = 'workmanager.board.v1';
  var STATE_PREFIX = 'workmanager.v1:';
  var LOCAL_ONLY_KEY = 'workmanager.localonly.v1';
  var VIEW_KEY = 'workmanager.view.v1';
  var PAGE_FALLBACK = 'https://nkpine1115-del.github.io/work-manager/';
  var MAX_LOGS = 500;

  var VIEWS = ['dashboard', 'schedules', 'tasks', 'issues', 'recurring', 'progress'];
  var VIEW_META = {
    dashboard: { title: '대시보드', sub: '오늘의 업무 현황을 한눈에' },
    schedules: { title: '주요 일정', sub: '캘린더와 날짜별 일정 목록' },
    tasks:     { title: '할 일 · 마감일', sub: '업무 등록 · 진행률 · D-day 관리' },
    issues:    { title: '이슈 관리', sub: '문제 발견부터 해결까지 기록' },
    recurring: { title: '주기별 반복업무', sub: '완료 체크하면 다음 예정일이 자동 갱신' },
    progress:  { title: '진행상황', sub: '업무 · 이슈 · 일정의 모든 진행 업데이트' }
  };

  var TASK_STATUS = {
    todo:  { label: '할 일',  cls: 'b-todo',  dot: '#8A97AB' },
    doing: { label: '진행 중', cls: 'b-doing', dot: '#2563EB' },
    wait:  { label: '대기',   cls: 'b-wait',  dot: '#C2851A' },
    done:  { label: '완료',   cls: 'b-done',  dot: '#0E7D56' }
  };
  var TASK_STATUS_ORDER = ['todo', 'doing', 'wait', 'done'];
  var PRIORITY = {
    urgent: { label: '긴급', cls: 'b-urgent', rank: 0 },
    high:   { label: '높음', cls: 'b-high',   rank: 1 },
    normal: { label: '보통', cls: 'b-normal', rank: 2 },
    low:    { label: '낮음', cls: 'b-low',    rank: 3 }
  };
  var PRIORITY_ORDER = ['urgent', 'high', 'normal', 'low'];
  var ISSUE_STATUS = {
    open:     { label: '오픈',   cls: 'b-open' },
    acting:   { label: '조치중', cls: 'b-doing' },
    hold:     { label: '보류',   cls: 'b-wait' },
    resolved: { label: '해결',   cls: 'b-done' }
  };
  var ISSUE_STATUS_ORDER = ['open', 'acting', 'hold', 'resolved'];
  var SCHED_TYPES = {
    meeting:   { label: '회의',     cls: 't-meeting',   icon: '👥' },
    report:    { label: '보고',     cls: 't-report',    icon: '📊' },
    field:     { label: '외근',     cls: 't-field',     icon: '🚗' },
    milestone: { label: '마일스톤', cls: 't-milestone', icon: '🚩' },
    training:  { label: '교육',     cls: 't-training',  icon: '🎓' },
    etc:       { label: '기타',     cls: 't-etc',       icon: '📎' },
    /* 할 일의 마감일(D-day)에서 파생되는 가상 일정 유형 — schedules에는 저장하지 않아요 */
    due:       { label: '할 일 마감', cls: 't-taskdue', icon: '⏰' }
  };
  var SCHED_TYPE_ORDER = ['meeting', 'report', 'field', 'milestone', 'training', 'etc'];
  /* 일정 유형 필터·캘린더 범례에는 파생 유형 'due'(할 일 마감)까지 함께 보여 줘요 */
  var SCHED_FILTER_TYPE_ORDER = SCHED_TYPE_ORDER.concat(['due']);
  var CYCLES = { daily: '매일', weekly: '매주', biweekly: '격주', monthly: '매월', quarterly: '분기', yearly: '매년' };
  var CYCLE_ORDER = ['daily', 'weekly', 'biweekly', 'monthly', 'quarterly', 'yearly'];
  var LOG_KINDS = {
    task:     { label: '업무', cls: 'k-task' },
    issue:    { label: '이슈', cls: 'k-issue' },
    schedule: { label: '일정', cls: 'k-schedule' },
    memo:     { label: '메모', cls: 'k-memo' }
  };
  var LOG_FILTERS = ['all', 'task', 'issue', 'schedule', 'memo'];
  var WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

  var STATUS_UI = {
    connecting: { dot: '🔄', text: '연결 중', cls: 'is-saving' },
    saving:     { dot: '🔄', text: '동기화 중', cls: 'is-saving' },
    online:     { dot: '🟢', text: '연결됨', cls: 'is-on' },
    local:      { dot: '🔒', text: '로컬 모드', cls: 'is-local' },
    offline:    { dot: '⚪', text: '오프라인', cls: 'is-off' },
    error:      { dot: '🔴', text: '연결 오류', cls: 'is-off' }
  };

  /* ---------------- 아이콘 (인라인 SVG) ---------------- */
  var IC = {
    check: '<polyline points="20 6 9 17 4 12"/>',
    plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
    edit: '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>',
    clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
    trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
    x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
    printer: '<polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
    search: '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
    note: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',
    left: '<polyline points="15 18 9 12 15 6"/>',
    right: '<polyline points="9 18 15 12 9 6"/>',
    alert: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
    cal: '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
    repeat: '<polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>',
    activity: '<polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>',
    tasks: '<polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/>',
    undo: '<polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/>',
    folder: '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>'
  };
  function icon(name, size) {
    var s = size || 16;
    return '<svg viewBox="0 0 24 24" width="' + s + '" height="' + s + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (IC[name] || '') + '</svg>';
  }

  /* ---------------- 유틸 ---------------- */
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function str(v) { return v == null ? '' : String(v); }
  function clampInt(n, lo, hi) {
    n = Math.round(Number(n));
    if (!isFinite(n)) n = lo;
    return Math.max(lo, Math.min(hi, n));
  }
  function uid(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }
  function ymd(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function isYmd(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')); }
  function parseYmd(s) {
    if (!isYmd(s)) return null;
    var p = String(s).split('-');
    var d = new Date(+p[0], +p[1] - 1, +p[2]);
    if (isNaN(d.getTime())) return null;
    if (d.getMonth() !== +p[1] - 1 || d.getDate() !== +p[2]) return null;
    return d;
  }
  function todayStr() { return ymd(new Date()); }
  function addDaysStr(s, n) {
    var d = parseYmd(s) || new Date();
    d.setDate(d.getDate() + n);
    return ymd(d);
  }
  function diffDays(fromStr, toStr) {
    var a = parseYmd(fromStr), b = parseYmd(toStr);
    if (!a || !b) return null;
    return Math.round((b - a) / 86400000);
  }
  function startOfWeekStr(s) {
    var d = parseYmd(s) || new Date();
    var wd = d.getDay();
    d.setDate(d.getDate() - (wd === 0 ? 6 : wd - 1));
    return ymd(d);
  }
  function endOfWeekStr(s) { return addDaysStr(startOfWeekStr(s), 6); }
  function fmtShort(dateStr) {
    var d = parseYmd(dateStr);
    return d ? pad2(d.getMonth() + 1) + '.' + pad2(d.getDate()) : '';
  }
  function fmtKoDate(dateStr) {
    var d = parseYmd(dateStr);
    if (!d) return dateStr || '';
    return d.getFullYear() + '년 ' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + WEEKDAYS[d.getDay()] + ')';
  }
  function fmtHm(ms) {
    var d = new Date(ms);
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function fmtLogTime(ms) {
    var d = new Date(Number(ms) || 0);
    var ds = ymd(d);
    var today = todayStr();
    if (ds === today) return '오늘 ' + fmtHm(ms);
    if (ds === addDaysStr(today, -1)) return '어제 ' + fmtHm(ms);
    if (d.getFullYear() === new Date().getFullYear()) return pad2(d.getMonth() + 1) + '.' + pad2(d.getDate()) + ' ' + fmtHm(ms);
    return d.getFullYear() + '.' + pad2(d.getMonth() + 1) + '.' + pad2(d.getDate());
  }
  function truncate(s, n) {
    s = str(s);
    return s.length > n ? s.slice(0, n) + '…' : s;
  }
  function ddayOf(dateStr) {
    if (!isYmd(dateStr)) return null;
    var diff = diffDays(todayStr(), dateStr);
    if (diff === 0) return { text: 'D-Day', cls: 'd-today', diff: 0 };
    if (diff > 0) return { text: 'D-' + diff, cls: diff <= 3 ? 'd-soon' : 'd-far', diff: diff };
    return { text: '지연 +' + (-diff) + '일', cls: 'd-over', diff: diff };
  }
  function ddayHtml(dateStr) {
    var d = ddayOf(dateStr);
    if (!d) return '<span class="dday d-none">미정</span>';
    return '<span class="dday ' + d.cls + '">' + d.text + '</span>';
  }

  /* ---------------- 반복업무 날짜 계산 ---------------- */
  function addMonthsClamped(dateStr, months, day) {
    var d = parseYmd(dateStr);
    if (!d) return dateStr;
    var target = new Date(d.getFullYear(), d.getMonth() + months, 1);
    var last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
    var dd = Math.min(Math.max(1, Number(day) || d.getDate()), last);
    return ymd(new Date(target.getFullYear(), target.getMonth(), dd));
  }
  function advanceRecurringDate(dateStr, cycle, detail) {
    detail = detail || {};
    if (cycle === 'daily') return addDaysStr(dateStr, 1);
    if (cycle === 'weekly') return addDaysStr(dateStr, 7);
    if (cycle === 'biweekly') return addDaysStr(dateStr, 14);
    if (cycle === 'monthly') return addMonthsClamped(dateStr, 1, detail.day);
    if (cycle === 'quarterly') return addMonthsClamped(dateStr, 3, detail.day);
    if (cycle === 'yearly') return addMonthsClamped(dateStr, 12, detail.day);
    return addDaysStr(dateStr, 7);
  }
  function cycleLabel(r) {
    var d = r.detail || {};
    var date = parseYmd(r.nextDate) || new Date();
    var wd = (typeof d.weekday === 'number' && d.weekday >= 0 && d.weekday <= 6) ? d.weekday : date.getDay();
    var day = d.day || date.getDate();
    if (r.cycle === 'daily') return '매일';
    if (r.cycle === 'weekly') return '매주 ' + WEEKDAYS[wd] + '요일';
    if (r.cycle === 'biweekly') return '격주 ' + WEEKDAYS[wd] + '요일';
    if (r.cycle === 'monthly') return '매월 ' + day + '일';
    if (r.cycle === 'quarterly') return '3개월마다 ' + day + '일';
    if (r.cycle === 'yearly') return '매년 ' + ((d.month || (date.getMonth() + 1))) + '월 ' + day + '일';
    return '';
  }

  /* ---------------- 데이터 모델 · 정규화 ---------------- */
  function emptyState() {
    return { v: DATA_VERSION, updatedAt: 0, schedules: [], tasks: [], issues: [], recurring: [], logs: [] };
  }
  function normalizeSchedule(x) {
    x = x || {};
    var t = str(x.type);
    return {
      id: str(x.id) || uid('sch'),
      title: str(x.title).slice(0, 200),
      date: isYmd(x.date) ? x.date : todayStr(),
      allDay: !!x.allDay,
      start: /^\d{2}:\d{2}$/.test(str(x.start)) ? str(x.start) : '',
      end: /^\d{2}:\d{2}$/.test(str(x.end)) ? str(x.end) : '',
      type: (SCHED_TYPES[t] && t !== 'due') ? t : 'etc',
      location: str(x.location).slice(0, 300),
      attendees: str(x.attendees).slice(0, 300),
      memo: str(x.memo).slice(0, 2000),
      done: !!x.done,
      createdAt: Number(x.createdAt) || 0,
      updatedAt: Number(x.updatedAt) || 0
    };
  }
  function normalizeTask(x) {
    x = x || {};
    var p = str(x.priority), s = str(x.status);
    var prog = clampInt(x.progress, 0, 100);
    if (s === 'done') prog = 100;
    return {
      id: str(x.id) || uid('tsk'),
      title: str(x.title).slice(0, 200),
      category: str(x.category).slice(0, 60),
      owner: str(x.owner).slice(0, 60),
      priority: PRIORITY[p] ? p : 'normal',
      status: TASK_STATUS[s] ? s : 'todo',
      startDate: isYmd(x.startDate) ? x.startDate : '',
      dueDate: isYmd(x.dueDate) ? x.dueDate : '',
      progress: prog,
      memo: str(x.memo).slice(0, 4000),
      completedAt: isYmd(x.completedAt) ? x.completedAt : '',
      prevProgress: (typeof x.prevProgress === 'number' && x.prevProgress < 100) ? x.prevProgress : null,
      createdAt: Number(x.createdAt) || 0,
      updatedAt: Number(x.updatedAt) || 0
    };
  }
  function normalizeIssue(x) {
    x = x || {};
    var sev = str(x.severity), st = str(x.status);
    if (!ISSUE_STATUS[st]) st = 'open';
    return {
      id: str(x.id) || uid('iss'),
      title: str(x.title).slice(0, 200),
      severity: PRIORITY[sev] ? sev : 'normal',
      status: st,
      foundDate: isYmd(x.foundDate) ? x.foundDate : todayStr(),
      targetDate: isYmd(x.targetDate) ? x.targetDate : '',
      owner: str(x.owner).slice(0, 120),
      cause: str(x.cause).slice(0, 2000),
      impact: str(x.impact).slice(0, 2000),
      plan: str(x.plan).slice(0, 2000),
      resolvedAt: (st === 'resolved') ? (isYmd(x.resolvedAt) ? x.resolvedAt : todayStr()) : '',
      createdAt: Number(x.createdAt) || 0,
      updatedAt: Number(x.updatedAt) || 0
    };
  }
  function normalizeRecurring(x) {
    x = x || {};
    var c = str(x.cycle);
    if (!CYCLES[c]) c = 'weekly';
    var detail = (x.detail && typeof x.detail === 'object') ? x.detail : {};
    var d = {};
    if (typeof detail.weekday === 'number' && detail.weekday >= 0 && detail.weekday <= 6) d.weekday = Math.round(detail.weekday);
    if (typeof detail.day === 'number' && detail.day >= 1 && detail.day <= 31) d.day = Math.round(detail.day);
    if (typeof detail.month === 'number' && detail.month >= 1 && detail.month <= 12) d.month = Math.round(detail.month);
    var hist = Array.isArray(x.history) ? x.history.filter(function (h) { return h && typeof h === 'object'; }).map(function (h) {
      return {
        id: str(h.id) || uid('h'),
        at: Number(h.at) || 0,
        date: isYmd(h.date) ? h.date : '',
        from: isYmd(h.from) ? h.from : ''
      };
    }) : [];
    return {
      id: str(x.id) || uid('rec'),
      title: str(x.title).slice(0, 200),
      cycle: c,
      detail: d,
      owner: str(x.owner).slice(0, 60),
      category: str(x.category).slice(0, 60),
      nextDate: isYmd(x.nextDate) ? x.nextDate : todayStr(),
      memo: str(x.memo).slice(0, 2000),
      history: hist,
      createdAt: Number(x.createdAt) || 0,
      updatedAt: Number(x.updatedAt) || 0
    };
  }
  function normalizeLog(x) {
    x = x || {};
    var k = str(x.kind);
    if (!LOG_KINDS[k]) k = 'memo';
    return {
      id: str(x.id) || uid('log'),
      at: Number(x.at) || Date.now(),
      kind: k,
      refId: str(x.refId),
      refTitle: str(x.refTitle).slice(0, 200),
      text: str(x.text).slice(0, 4000),
      progress: (typeof x.progress === 'number' && isFinite(x.progress)) ? clampInt(x.progress, 0, 100) : null,
      statusLabel: str(x.statusLabel).slice(0, 40)
    };
  }
  function normalize(raw) {
    var s = emptyState();
    if (!raw || typeof raw !== 'object') return s;
    s.updatedAt = Number(raw.updatedAt) || 0;
    s.schedules = (Array.isArray(raw.schedules) ? raw.schedules : []).filter(function (x) { return x && typeof x === 'object'; }).map(normalizeSchedule);
    s.tasks = (Array.isArray(raw.tasks) ? raw.tasks : []).filter(function (x) { return x && typeof x === 'object'; }).map(normalizeTask);
    s.issues = (Array.isArray(raw.issues) ? raw.issues : []).filter(function (x) { return x && typeof x === 'object'; }).map(normalizeIssue);
    s.recurring = (Array.isArray(raw.recurring) ? raw.recurring : []).filter(function (x) { return x && typeof x === 'object'; }).map(normalizeRecurring);
    s.logs = (Array.isArray(raw.logs) ? raw.logs : []).filter(function (x) { return x && typeof x === 'object'; }).map(normalizeLog);
    s.logs.sort(function (a, b) { return b.at - a.at; });
    if (s.logs.length > MAX_LOGS) s.logs.length = MAX_LOGS;
    return s;
  }

  function findById(list, id) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function isTaskOpen(t) { return t.status !== 'done'; }
  function isIssueOpen(i) { return i.status !== 'resolved'; }

  /* ---------------- 일정 + 할 일 마감(D-day) 파생 일정 ----------------
     마감일이 있는 할 일은 별도 복사본을 만들지 않고, 조회·렌더링 시점에
     '할 일 마감(due)' 가상 일정으로 합쳐 보여 줘요.
     → 할 일의 마감일 변경·완료·삭제가 일정표에 즉시 반영되고 데이터 중복이 없어요. */
  function taskDueEntry(t) {
    return {
      kind: 'taskdue', id: t.id, date: t.dueDate, allDay: true, start: '',
      type: 'due', done: t.status === 'done', task: t
    };
  }
  function schedEntries() {
    var out = [];
    state.tasks.forEach(function (t) {
      if (isYmd(t.dueDate)) out.push(taskDueEntry(t));
    });
    state.schedules.forEach(function (s) {
      out.push({
        kind: 'schedule', id: s.id, date: s.date, allDay: !!s.allDay,
        start: s.allDay ? '' : (s.start || ''), type: s.type, done: !!s.done, sched: s
      });
    });
    return out;
  }

  /* ---------------- 예시 데이터 (중립적인 샘플) ---------------- */
  function buildExampleData() {
    var today = todayStr();
    var now = Date.now();
    var yest = addDaysStr(today, -1);
    var hour = 3600000;
    function d(n) { return addDaysStr(today, n); }
    var tw = parseYmd(today).getDay();
    var fri = d((5 - tw + 7) % 7);
    var monthlyDate = d(5);
    var quarterlyDate = d(9);
    var overdueDate = d(-1);
    var yearlyDate = d(12);
    var yestNoon = now - 1000 * 60 * 60 * 20;

    var data = {
      v: DATA_VERSION,
      updatedAt: 0,
      tasks: [
        { id: 'tsk_ex01', title: '4분기 실적 보고서 초안 작성', category: '보고', owner: '김민수', priority: 'high', status: 'doing', startDate: d(-3), dueDate: d(1), progress: 60, memo: '요약 1장 + 상세 5장 구성. 경영진 요약본은 별도로 뽑기.', createdAt: now - hour * 72, updatedAt: now - hour },
        { id: 'tsk_ex02', title: '거래처 계약 갱신 서류 발송', category: '영업', owner: '이하은', priority: 'urgent', status: 'doing', startDate: d(-1), dueDate: today, progress: 80, memo: '대표이사 서명 날인 후 등기·이메일 발송.', createdAt: now - hour * 24, updatedAt: now - hour * 2 },
        { id: 'tsk_ex03', title: '신규 시스템 도입 견적 비교표 정리', category: '관리', owner: '박지훈', priority: 'high', status: 'doing', startDate: d(-5), dueDate: d(-2), progress: 40, memo: 'A사·B사·C사 3개사 견적. 유지보수 비용 항목도 비교.', createdAt: now - hour * 120, updatedAt: now - hour * 5 },
        { id: 'tsk_ex04', title: '사내 안전교육 일정 안내 메일', category: '일반', owner: '김민수', priority: 'normal', status: 'todo', startDate: today, dueDate: d(3), progress: 0, memo: '교육 일정표와 신청 링크를 전 직원에게 공지.', createdAt: now - hour * 10, updatedAt: now - hour * 10 },
        { id: 'tsk_ex05', title: '비품 구매 요청 정리', category: '일반', owner: '이하은', priority: 'low', status: 'wait', startDate: d(-2), dueDate: d(6), progress: 20, memo: '예산 승인 대기 중. 승인되면 바로 발주.', createdAt: now - hour * 48, updatedAt: now - hour * 20 },
        { id: 'tsk_ex06', title: '월간 매출 정산 대조', category: '관리', owner: '박지훈', priority: 'normal', status: 'done', startDate: d(-8), dueDate: d(-5), progress: 100, completedAt: d(-4), memo: '전표 대사 완료, 차이 없음.', createdAt: now - hour * 190, updatedAt: now - hour * 96 }
      ],
      schedules: [
        { id: 'sch_ex01', title: '주간 팀 회의', date: today, allDay: false, start: '10:00', end: '11:00', type: 'meeting', location: '3층 회의실 A', attendees: '영업팀 · 관리팀', memo: '주간 일정 공유 및 안건 3건 논의', done: false, createdAt: now - hour * 50 },
        { id: 'sch_ex02', title: '4분기 실적 보고', date: d(2), allDay: false, start: '14:00', end: '15:00', type: 'report', location: '본부 회의실', attendees: '경영진 · 팀장', memo: '4분기 실적 보고서 요약본으로 발표', done: false, createdAt: now - hour * 50 },
        { id: 'sch_ex03', title: '거래처 미팅', date: d(4), allDay: false, start: '15:00', end: '16:30', type: 'field', location: '고객사 판교 사무실', attendees: '영업팀 · 이하은', memo: '계약 갱신 조건 협의', done: false, createdAt: now - hour * 50 },
        { id: 'sch_ex04', title: '연말 정산 마감', date: d(7), allDay: true, start: '', end: '', type: 'milestone', location: '', attendees: '관리팀', memo: '오후 6시 전까지 전표 마감', done: false, createdAt: now - hour * 50 },
        { id: 'sch_ex05', title: '신입사원 OT', date: d(-3), allDay: false, start: '09:30', end: '12:00', type: 'training', location: '대강당', attendees: '신입사원 4명', memo: '회사 소개 및 복리후생 안내', done: true, createdAt: now - hour * 100 },
        { id: 'sch_ex06', title: '월초 정기 점검 (화상)', date: d(1), allDay: false, start: '09:00', end: '09:30', type: 'meeting', location: '화상회의 링크', attendees: '전 팀', memo: 'https://meet.example.com/monthly-check', done: false, createdAt: now - hour * 40 }
      ],
      issues: [
        { id: 'iss_ex01', title: '거래처 정산 금액 불일치', severity: 'urgent', status: 'acting', foundDate: d(-2), targetDate: today, owner: '이하은', cause: '세금계산서 발행 단가 오기입', impact: '정산 지연 가능성, 약 120만원 차이', plan: '원본 계약서 대조 후 수정 세금계산서 재발행', resolvedAt: '', createdAt: now - hour * 48 },
        { id: 'iss_ex02', title: '사내 파일 서버 접속 간헐적 지연', severity: 'high', status: 'open', foundDate: d(-1), targetDate: d(3), owner: '박지훈', cause: '네트워크 구간 확인 필요', impact: '오전 업무 시간대 파일 업로드 지연', plan: 'IT팀과 점검 시간 협의 후 서버 재시작', resolvedAt: '', createdAt: now - hour * 26 },
        { id: 'iss_ex03', title: '보고서 양식 버전 혼선', severity: 'normal', status: 'hold', foundDate: d(-5), targetDate: d(5), owner: '김민수', cause: '부서별로 다른 버전의 양식을 사용', impact: '취합 시 서식 재작업 발생', plan: '표준 양식 확정 후 전사 공지', resolvedAt: '', createdAt: now - hour * 120 },
        { id: 'iss_ex04', title: '11월 전표 증빙 누락', severity: 'high', status: 'resolved', foundDate: d(-7), targetDate: d(-1), owner: '박지훈', cause: '카드 영수증 첨부 누락 2건', impact: '월 마감 대조에 차이 발생', plan: '거래처에서 재증빙 접수 완료, 전표 수정 반영', resolvedAt: d(-2), createdAt: now - hour * 170 }
      ],
      recurring: [
        { id: 'rec_ex01', title: '일일 업무 일지 작성', cycle: 'daily', detail: {}, owner: '전체', category: '일반', nextDate: today, memo: '퇴근 전 10분, 진행 중 업무 위주로 기록', history: [{ id: 'h_ex01', at: yestNoon, date: yest, from: addDaysStr(yest, -1) }], createdAt: now - hour * 200 },
        { id: 'rec_ex02', title: '주간 업무 보고 제출', cycle: 'weekly', detail: { weekday: 5 }, owner: '팀 전원', category: '보고', nextDate: fri, memo: '금요일 오전까지 팀장에게 제출', history: [], createdAt: now - hour * 200 },
        { id: 'rec_ex03', title: '월별 매출 마감 정산', cycle: 'monthly', detail: { day: parseYmd(monthlyDate).getDate() }, owner: '이하은', category: '관리', nextDate: monthlyDate, memo: '전표 마감 후 매출 집계표 작성', history: [], createdAt: now - hour * 200 },
        { id: 'rec_ex04', title: '분기별 안전점검 체크리스트', cycle: 'quarterly', detail: { day: parseYmd(quarterlyDate).getDate() }, owner: '김민수', category: '일반', nextDate: quarterlyDate, memo: '사무실 소화기·비상구 점검', history: [], createdAt: now - hour * 200 },
        { id: 'rec_ex05', title: '계약 갱신 현황 점검', cycle: 'monthly', detail: { day: parseYmd(overdueDate).getDate() }, owner: '박지훈', category: '영업', nextDate: overdueDate, memo: '만료 30일 전 계약부터 갱신 진행', history: [], createdAt: now - hour * 200 },
        { id: 'rec_ex06', title: '연말 정산 자료 정리', cycle: 'yearly', detail: { month: parseYmd(yearlyDate).getMonth() + 1, day: parseYmd(yearlyDate).getDate() }, owner: '관리팀', category: '관리', nextDate: yearlyDate, memo: '증빙 자료 취합 및 제출 목록 정리', history: [], createdAt: now - hour * 200 }
      ],
      logs: [
        { id: 'log_ex01', at: now - 1000 * 60 * 45, kind: 'task', refId: 'tsk_ex01', refTitle: '4분기 실적 보고서 초안 작성', text: '개요·배경 작성 완료. 실적 표 채우는 중이에요.', progress: 60, statusLabel: '' },
        { id: 'log_ex02', at: now - hour * 2, kind: 'issue', refId: 'iss_ex01', refTitle: '거래처 정산 금액 불일치', text: '계약서 원본 확인 완료. 수정 세금계산서 발행 예정.', progress: null, statusLabel: '조치중' },
        { id: 'log_ex03', at: now - hour * 20, kind: 'task', refId: 'tsk_ex02', refTitle: '거래처 계약 갱신 서류 발송', text: '서류 검토 완료, 대표이사 서명 대기 중.', progress: 80, statusLabel: '' },
        { id: 'log_ex04', at: now - hour * 26, kind: 'schedule', refId: 'sch_ex01', refTitle: '주간 팀 회의', text: '회의 자료 공유 완료. 안건 3건 준비.', progress: null, statusLabel: '' },
        { id: 'log_ex05', at: now - hour * 30, kind: 'memo', refId: '', refTitle: '', text: '내일 오전 IT팀과 파일 서버 점검 시간 협의 예정', progress: null, statusLabel: '' }
      ]
    };
    return normalize(data);
  }

  /* ---------------- 런타임 상태 ---------------- */
  var state = null;
  var sync = { boardId: '', clientId: '', ref: null, connRef: null, ready: false, status: 'off', timer: null, seenTs: 0, localOnly: false, connected: false };
  var hadLocalState = false;
  var pendingConfirm = null;
  var toastTimer = null;
  var modalState = { type: null };

  var ui = {
    view: 'dashboard',
    focusId: null,
    /* 할 일 */
    taskView: 'list', taskSearch: '', taskStatus: 'all', taskPrio: 'all', taskOverdue: false,
    /* 일정 */
    calYear: new Date().getFullYear(), calMonth: new Date().getMonth(),
    schedFilter: 'all', schedType: 'all', schedDate: '',
    /* 이슈 */
    issueMode: 'open', issueSev: 'all', issueStatus: 'all',
    /* 반복업무 */
    openHist: {},
    /* 진행상황 */
    logFilter: 'all',
    comp: { kind: 'task', refId: '', text: '', progress: null }
  };

  /* ---------------- 로컬 저장 · 보드 코드 ---------------- */
  function writeLocal() {
    try { localStorage.setItem(STATE_PREFIX + sync.boardId, JSON.stringify(state)); } catch (e) { /* 저장소가 막혀도 계속 */ }
  }
  function loadLocal() {
    try {
      var raw = localStorage.getItem(STATE_PREFIX + sync.boardId);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }
  function cleanBoardId(id) {
    return String(id || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 64);
  }
  function makeBoardId() {
    var chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    var buf = new Uint8Array(24);
    if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(buf);
    else for (var i = 0; i < buf.length; i++) buf[i] = Math.floor(Math.random() * 256);
    var out = 'wrk_';
    for (var j = 0; j < buf.length; j++) out += chars.charAt(buf[j] % chars.length);
    return out;
  }
  /* 보드 코드 정하기: ① 주소의 ?b= ② 이 기기에 저장해 둔 보드 ③ 기본 보드 */
  function resolveBoardId() {
    var fromUrl = '';
    try { fromUrl = cleanBoardId(new URLSearchParams(location.search).get('b')); } catch (e) { fromUrl = ''; }
    if (fromUrl) {
      // 검증용 테스트 보드는 기본 보드로 저장하지 않아요.
      if (fromUrl.indexOf('wrk_test_') !== 0) {
        try { localStorage.setItem(BOARD_KEY, fromUrl); } catch (e) { /* 무시 */ }
      }
      return fromUrl;
    }
    var saved = '';
    try { saved = cleanBoardId(localStorage.getItem(BOARD_KEY)); } catch (e) { saved = ''; }
    return saved || DEFAULT_BOARD;
  }
  function pageBase() {
    if (/^https?:/.test(location.protocol)) return location.origin + location.pathname;
    return PAGE_FALLBACK;
  }
  function boardLink() {
    return pageBase() + '?b=' + encodeURIComponent(sync.boardId);
  }

  /* ---------------- 동기화 상태 표시 ---------------- */
  function setSyncStatus(kind) {
    if (!STATUS_UI[kind]) kind = 'offline';
    sync.status = kind;
    var u = STATUS_UI[kind];
    var el = $('syncBadge');
    if (el) {
      el.classList.remove('is-on', 'is-saving', 'is-off', 'is-local');
      el.classList.add(u.cls);
      var d = el.querySelector('.sync-dot'), t = el.querySelector('.sync-text');
      if (d) d.textContent = u.dot;
      if (t) t.textContent = u.text;
    }
    updateSyncPanelState();
  }
  function updateSyncPanelState() {
    var box = $('syncCardState');
    if (!box) return;
    var u = STATUS_UI[sync.status] || STATUS_UI.offline;
    var sub = '이 기기 저장소에만 저장하고 있어요';
    if (sync.status === 'online') sub = 'PC와 폰이 같은 보드(' + sync.boardId + ')를 실시간으로 함께 봐요';
    else if (sync.status === 'saving') sub = '변경 내용을 보드에 저장하고 있어요';
    else if (sync.status === 'connecting') sub = '보드에 연결하고 있어요';
    else if (sync.status === 'error') sub = '연결에 문제가 있어요 — 잠시 후 다시 시도하거나 로컬 모드로 써 주세요';
    else if (sync.status === 'local') sub = 'Firebase에 올리지 않고 이 기기에만 저장해요';
    else if (sync.status === 'offline') sub = '인터넷 연결을 확인해 주세요 — 이 기기에는 저장되고 있어요';
    box.innerHTML = '<span class="sync-dot" aria-hidden="true">' + u.dot + '</span> <b>' + u.text + '</b> <span class="sync-sub">' + esc(sub) + '</span>';
  }

  /* ---------------- 실시간 동기화 (Firebase RTDB) ---------------- */
  function schedulePush() {
    if (sync.localOnly || !sync.ref) return;
    clearTimeout(sync.timer);
    setSyncStatus('saving');
    sync.timer = setTimeout(pushNow, 250);
  }
  // 이 기기의 보드를 통째로 올려요. (마지막에 쓴 기기가 이김)
  function pushNow() {
    if (sync.localOnly || !sync.ref) return;
    clearTimeout(sync.timer);
    var ts = Date.now();
    sync.seenTs = ts;
    setSyncStatus('saving');
    try {
      sync.ref.set({ v: 1, ts: ts, src: sync.clientId, at: new Date(ts).toISOString(), data: state })
        .then(function () { if (sync.status === 'saving') setSyncStatus('online'); })
        .catch(function () { setSyncStatus('error'); });
    } catch (e) { setSyncStatus('error'); }
  }
  function applyCloud(data, ts, first) {
    sync.seenTs = ts;
    state = normalize(data);
    writeLocal();
    render();
    setSyncStatus('online');
    if (!first) {
      toast('🔄 다른 기기와 맞췄어요');
    }
  }
  function onCloudValue(snap) {
    var val = snap.val();
    var first = !sync.ready;
    sync.ready = true;

    // 보드가 비어 있어요 → 이 기기의 내용(없으면 예시 데이터)을 먼저 올려요.
    if (!val || !val.data) {
      writeLocal();
      pushNow();
      return;
    }
    var ts = Number(val.ts) || 0;

    // 내가 보낸 내용이 되돌아온 것
    if (val.src === sync.clientId) {
      if (ts > sync.seenTs) sync.seenTs = ts;
      if (sync.status === 'saving') setSyncStatus('online');
      return;
    }
    if (!first && ts <= sync.seenTs) return;

    // 처음 열었을 때, 이 기기에 저장된 내용이 클라우드보다 더 최근이면 그 내용을 올려요.
    if (first && hadLocalState && (Number(state.updatedAt) || 0) > ts) {
      pushNow();
      return;
    }
    applyCloud(val.data, ts, first);
  }
  function detachSync() {
    clearTimeout(sync.timer);
    if (sync.ref) { try { sync.ref.off(); } catch (e) { /* 무시 */ } sync.ref = null; }
    if (sync.connRef) { try { sync.connRef.off(); } catch (e) { /* 무시 */ } sync.connRef = null; }
    sync.ready = false;
  }
  function startSync() {
    if (sync.localOnly) { setSyncStatus('local'); return; }
    if (!sync.clientId) sync.clientId = 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    setSyncStatus('connecting');

    if (!(window.firebase && typeof window.firebase.database === 'function')) {
      setSyncStatus('offline');
      return;
    }
    try {
      if (!window.firebase.apps.length) window.firebase.initializeApp(FIREBASE_CONFIG);
      var db = window.firebase.database();
      sync.ref = db.ref('planners/' + sync.boardId);
      sync.connRef = db.ref('.info/connected');

      sync.connRef.on('value', function (s) {
        sync.connected = !!s.val();
        if (!sync.connected) { if (!sync.localOnly) setSyncStatus('offline'); }
        else if (sync.status === 'offline' || sync.status === 'connecting') setSyncStatus(sync.ready ? 'online' : 'connecting');
      });

      sync.ref.on('value', function (snap) {
        try { onCloudValue(snap); } catch (e) { /* 동기화 오류는 앱을 멈추지 않아요 */ }
      }, function (err) {
        setSyncStatus('error');
        if (window.console) console.warn('[sync]', err && err.code);
      });
    } catch (e) {
      setSyncStatus('offline');
    }
  }
  function setLocalOnly(on) {
    sync.localOnly = !!on;
    try { localStorage.setItem(LOCAL_ONLY_KEY, on ? '1' : '0'); } catch (e) { /* 무시 */ }
    if (on) {
      detachSync();
      setSyncStatus('local');
      toast('🔒 로컬 전용 모드 — 이 기기에만 저장해요');
    } else {
      toast('🟢 실시간 동기화를 다시 켰어요');
      startSync();
    }
    updateSyncPanelState();
  }

  /* ---------------- 변경 후 공통 처리 ---------------- */
  function afterEdit() {
    state.updatedAt = Date.now();
    writeLocal();
    render();
    schedulePush();
  }
  function addLog(kind, refId, refTitle, text, progress, statusLabel) {
    var entry = {
      id: uid('log'),
      at: Date.now(),
      kind: kind,
      refId: refId || '',
      refTitle: refTitle || '',
      text: str(text),
      progress: (typeof progress === 'number' && isFinite(progress)) ? clampInt(progress, 0, 100) : null,
      statusLabel: statusLabel || ''
    };
    state.logs.unshift(entry);
    if (state.logs.length > MAX_LOGS) state.logs.length = MAX_LOGS;
    return entry;
  }

  /* ---------------- 토스트 · 클립보드 ---------------- */
  function toast(msg) {
    var el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2400);
  }
  function copyAny(text, okMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast(okMsg); })
        .catch(function () { copyFallback(text, okMsg); });
    } else copyFallback(text, okMsg);
  }
  function copyFallback(text, okMsg) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    ta.setAttribute('readonly', '');
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    toast(ok ? okMsg : '복사가 막혀 있어요. 코드를 직접 선택해 복사해 주세요.');
  }
  /* ============================================================
     렌더링 — 내비게이션 · 대시보드 · 일정 · 할 일 · 이슈 · 반복 · 진행상황
     ============================================================ */
  function avgProgress() {
    var list = state.tasks.filter(isTaskOpen);
    if (!list.length) return null;
    var sum = 0;
    for (var i = 0; i < list.length; i++) sum += (Number(list[i].progress) || 0);
    return Math.round(sum / list.length);
  }
  function recurringStats() {
    var today = todayStr();
    var ws = startOfWeekStr(today), we = endOfWeekStr(today);
    var dueToday = 0, doneToday = 0, dueWeek = 0, doneWeek = 0;
    state.recurring.forEach(function (r) {
      var hist = r.history || [];
      var completedToday = false, completedWeek = false;
      for (var i = 0; i < hist.length; i++) {
        var hd = hist[i].date;
        if (hd === today) completedToday = true;
        if (hd >= ws && hd <= we) completedWeek = true;
      }
      if (completedToday) doneToday++;
      else if (r.nextDate <= today) dueToday++;
      if (completedWeek) doneWeek++;
      else if (r.nextDate <= we) dueWeek++;
    });
    var totalToday = doneToday + dueToday;
    var totalWeek = doneWeek + dueWeek;
    return {
      dueToday: dueToday, doneToday: doneToday, totalToday: totalToday,
      todayPct: totalToday ? Math.round(doneToday * 100 / totalToday) : 0,
      dueWeek: dueWeek, doneWeek: doneWeek, totalWeek: totalWeek,
      weekPct: totalWeek ? Math.round(doneWeek * 100 / totalWeek) : 0
    };
  }
  function emptyBox(title, sub, btnHtml) {
    return '<div class="empty-box"><b>' + esc(title) + '</b>' + (sub ? esc(sub) : '') + (btnHtml || '') + '</div>';
  }
  function logItemHtml(l) {
    var k = LOG_KINDS[l.kind] || LOG_KINDS.memo;
    return '<div class="log-item">' +
      '<div class="log-time">' + esc(fmtLogTime(l.at)) + '</div>' +
      '<div class="log-body">' +
        '<div class="log-top">' +
          '<span class="badge ' + k.cls + '">' + k.label + '</span>' +
          (l.refTitle ? '<span class="log-ref">' + esc(l.refTitle) + '</span>' : '') +
          (l.progress != null ? '<span class="prog-chip">진행률 ' + l.progress + '%</span>' : '') +
          (l.statusLabel ? '<span class="prog-chip">' + esc(l.statusLabel) + '</span>' : '') +
        '</div>' +
        (l.text ? '<p class="log-text">' + esc(l.text) + '</p>' : '') +
      '</div>' +
    '</div>';
  }

  function renderNav() {
    var items = document.querySelectorAll('.side-item, .tab-item');
    for (var i = 0; i < items.length; i++) {
      var on = items[i].getAttribute('data-view') === ui.view;
      items[i].classList.toggle('on', on);
      if (on) items[i].setAttribute('aria-current', 'page'); else items[i].removeAttribute('aria-current');
    }
    var ct = $('sideCountTasks'), ci = $('sideCountIssues'), cr = $('sideCountRecurring'), sb = $('sideBoard');
    if (ct) ct.textContent = state.tasks.filter(isTaskOpen).length;
    if (ci) ci.textContent = state.issues.filter(isIssueOpen).length;
    if (cr) cr.textContent = state.recurring.length;
    if (sb) sb.textContent = sync.boardId;
  }
  function renderTopTitle() {
    var meta = VIEW_META[ui.view] || VIEW_META.dashboard;
    var t = $('topTitle'), s = $('topSub');
    if (t) t.textContent = meta.title;
    if (s) s.textContent = meta.sub;
    document.title = meta.title + ' · 회사 업무관리';
  }
  function renderFoot() {
    var el = $('foot');
    if (!el) return;
    el.innerHTML = '<span>보드 <code>' + esc(sync.boardId) + '</code></span>' +
      '<span>기록은 이 브라우저와 내 보드(Firebase)에 저장돼요</span>' +
      '<span>회사 업무관리 · Work Manager</span>';
  }
  function render() {
    if (!state) return;
    renderNav();
    renderTopTitle();
    for (var i = 0; i < VIEWS.length; i++) {
      var el = $('view-' + VIEWS[i]);
      if (el) el.hidden = (VIEWS[i] !== ui.view);
    }
    renderView();
    renderFoot();
    updateSyncPanelState();
  }
  function restoreFocus() {
    if (!ui.focusId) return;
    var fid = ui.focusId;
    ui.focusId = null;
    var fe = $(fid);
    if (fe && typeof fe.focus === 'function') {
      try { fe.focus({ preventScroll: true }); } catch (e) { try { fe.focus(); } catch (e2) { /* 무시 */ } }
      try {
        if (fe.type !== 'range' && typeof fe.setSelectionRange === 'function') fe.setSelectionRange(fe.value.length, fe.value.length);
      } catch (e3) { /* 무시 */ }
    }
  }
  function renderView() {
    if (ui.view === 'dashboard') renderDashboard();
    else if (ui.view === 'schedules') renderSchedules();
    else if (ui.view === 'tasks') renderTasks();
    else if (ui.view === 'issues') renderIssues();
    else if (ui.view === 'recurring') renderRecurring();
    else if (ui.view === 'progress') renderProgress();
    restoreFocus();
  }

  /* ---------------- 대시보드 ---------------- */
  function renderDashboard() {
    var el = $('view-dashboard');
    var today = todayStr();
    var openTasks = state.tasks.filter(isTaskOpen);
    var overdue = openTasks.filter(function (t) { return isYmd(t.dueDate) && t.dueDate < today; });
    var dueTodayTasks = openTasks.filter(function (t) { return t.dueDate === today; });
    var doing = state.tasks.filter(function (t) { return t.status === 'doing'; });
    var doneCount = state.tasks.length - openTasks.length;
    var openIssues = state.issues.filter(isIssueOpen);
    var urgentIssues = openIssues.filter(function (i) { return i.severity === 'urgent'; });
    var avg = avgProgress();
    var rs = recurringStats();

    var html = '<div class="vhead"><div><h2>' + esc(fmtKoDate(today)) + ' 업무 현황</h2><p>오늘 마감·지연 업무, 다가오는 일정, 미해결 이슈, 반복업무를 한눈에 확인하세요.</p></div>' +
      '<div class="vhead-act"><button type="button" class="btn btn-soft" data-act="open-quick-add">' + icon('plus', 15) + ' 빠른 등록</button></div></div>';

    html += '<div class="kpis">' +
      '<button type="button" class="kpi ' + (overdue.length ? 'is-red' : 'is-blue') + '" data-act="go-view" data-view="tasks">' +
        '<div class="kpi-top"><span class="kpi-ic">' + icon('clock') + '</span><span>오늘 마감 · 지연 업무</span></div>' +
        '<div class="kpi-val">' + (overdue.length + dueTodayTasks.length) + '<small>건</small></div>' +
        '<div class="kpi-sub">지연 ' + overdue.length + ' · 오늘 ' + dueTodayTasks.length + '</div></button>' +
      '<button type="button" class="kpi is-indigo" data-act="go-view" data-view="tasks">' +
        '<div class="kpi-top"><span class="kpi-ic">' + icon('activity') + '</span><span>진행 중 업무</span></div>' +
        '<div class="kpi-val">' + doing.length + '<small>건</small></div>' +
        '<div class="kpi-sub">전체 ' + state.tasks.length + ' · 완료 ' + doneCount + '</div></button>' +
      '<button type="button" class="kpi ' + (urgentIssues.length ? 'is-red' : 'is-amber') + '" data-act="go-view" data-view="issues">' +
        '<div class="kpi-top"><span class="kpi-ic">' + icon('alert') + '</span><span>미해결 이슈</span></div>' +
        '<div class="kpi-val">' + openIssues.length + '<small>건</small></div>' +
        '<div class="kpi-sub">긴급 ' + urgentIssues.length + ' · 전체 ' + state.issues.length + '</div></button>' +
      '<button type="button" class="kpi is-green" data-act="go-view" data-view="recurring">' +
        '<div class="kpi-top"><span class="kpi-ic">' + icon('repeat') + '</span><span>반복업무 완료율</span></div>' +
        '<div class="kpi-val">' + rs.weekPct + '<small>%</small></div>' +
        '<div class="kpi-sub">오늘 ' + rs.doneToday + '/' + rs.totalToday + ' · 이번 주 ' + rs.doneWeek + '/' + rs.totalWeek + '</div>' +
        '<div class="kpi-bar"><div class="pbar"><i class="' + (rs.weekPct >= 100 ? 'full' : '') + '" style="width:' + rs.weekPct + '%"></i></div></div></button>' +
      '<button type="button" class="kpi is-indigo" data-act="go-view" data-view="tasks">' +
        '<div class="kpi-top"><span class="kpi-ic">' + icon('tasks') + '</span><span>평균 진행률</span></div>' +
        '<div class="kpi-val">' + (avg == null ? 0 : avg) + '<small>%</small></div>' +
        '<div class="kpi-sub">' + (openTasks.length ? '미완료 업무 ' + openTasks.length + '건 기준' : '미완료 업무 없음') + '</div>' +
        '<div class="kpi-bar"><div class="pbar"><i class="' + ((avg || 0) >= 100 ? 'full' : '') + '" style="width:' + (avg || 0) + '%"></i></div></div></button>' +
    '</div>';

    /* 마감 임박 / 지연 */
    var soonTasks = openTasks.filter(function (t) { return isYmd(t.dueDate) && t.dueDate <= addDaysStr(today, 3); })
      .sort(function (a, b) {
        if (a.dueDate !== b.dueDate) return a.dueDate < b.dueDate ? -1 : 1;
        return (PRIORITY[a.priority] || PRIORITY.normal).rank - (PRIORITY[b.priority] || PRIORITY.normal).rank;
      });
    var dueHtml;
    if (soonTasks.length) {
      dueHtml = soonTasks.slice(0, 6).map(function (t) {
        return '<button type="button" class="ditem" data-act="edit-task" data-id="' + esc(t.id) + '">' +
          '<span class="ditem-main"><span class="ditem-title">' + esc(t.title) + '</span>' +
          '<span class="ditem-sub">' + esc(t.category || '일반') + ' · ' + esc(t.owner || '미지정') + ' · 진행률 ' + t.progress + '%</span></span>' +
          ddayHtml(t.dueDate) + '</button>';
      }).join('');
    } else if (!state.tasks.length) {
      dueHtml = emptyBox('등록된 업무가 없어요', '첫 업무를 등록해 보세요.', '<button type="button" class="btn btn-primary btn-sm" data-act="new-task">' + icon('plus') + ' 업무 추가</button>');
    } else {
      dueHtml = emptyBox('마감이 임박한 업무가 없어요', '3일 안에 마감인 업무가 없어요.');
    }

    /* 다가오는 주요 일정 */
    var upcoming = state.schedules.filter(function (s) { return s.date >= today && !s.done; })
      .sort(function (a, b) {
        if (a.date !== b.date) return a.date < b.date ? -1 : 1;
        if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
        var at = a.start || '', bt = b.start || '';
        return at < bt ? -1 : at > bt ? 1 : 0;
      });
    var schedHtml;
    if (upcoming.length) {
      schedHtml = upcoming.slice(0, 5).map(function (s) {
        var tp = SCHED_TYPES[s.type] || SCHED_TYPES.etc;
        var timeText = s.allDay ? '종일' : ((s.start || '시간 미정') + (s.end ? '–' + s.end : ''));
        var sd = parseYmd(s.date);
        return '<button type="button" class="ditem" data-act="edit-schedule" data-id="' + esc(s.id) + '">' +
          '<span class="ditem-main"><span class="ditem-title">' + esc(s.title) + '</span>' +
          '<span class="ditem-sub">' + fmtShort(s.date) + ' (' + WEEKDAYS[sd.getDay()] + ') ' + esc(timeText) + ' · ' + tp.label + (s.location ? ' · ' + esc(s.location) : '') + '</span></span>' +
          ddayHtml(s.date) + '</button>';
      }).join('');
    } else {
      schedHtml = emptyBox('다가오는 일정이 없어요', '새 일정을 등록해 보세요.', '<button type="button" class="btn btn-primary btn-sm" data-act="new-schedule">' + icon('plus') + ' 일정 추가</button>');
    }
    /* 할 일 마감(D-day)은 위 '마감 임박 / 지연'과 겹치지 않게 이 패널에 중복 나열하지 않고,
       일정표에 함께 표시된다는 안내만 붙여요 */
    var dueLinkedN = openTasks.filter(function (t) { return isYmd(t.dueDate) && t.dueDate >= today; }).length;
    if (dueLinkedN) {
      schedHtml += '<button type="button" class="dash-due-note" data-act="go-view" data-view="schedules">' +
        '<span>' + SCHED_TYPES.due.icon + ' 할 일 마감(D-day) <b>' + dueLinkedN + '건</b>도 일정표에 함께 표시돼요</span>' +
        '<b>일정표에서 보기 →</b></button>';
    }

    /* 미해결 이슈 */
    var issueList = openIssues.slice().sort(function (a, b) {
      var r = (PRIORITY[a.severity] || PRIORITY.normal).rank - (PRIORITY[b.severity] || PRIORITY.normal).rank;
      if (r) return r;
      var ad = a.targetDate || '9999-12-31', bd = b.targetDate || '9999-12-31';
      return ad < bd ? -1 : ad > bd ? 1 : 0;
    });
    var issueHtml;
    if (issueList.length) {
      issueHtml = issueList.slice(0, 5).map(function (it) {
        var sv = PRIORITY[it.severity] || PRIORITY.normal;
        return '<button type="button" class="ditem" data-act="edit-issue" data-id="' + esc(it.id) + '">' +
          '<span class="badge ' + sv.cls + '">' + sv.label + '</span>' +
          '<span class="ditem-main"><span class="ditem-title">' + esc(it.title) + '</span>' +
          '<span class="ditem-sub">' + (ISSUE_STATUS[it.status] || ISSUE_STATUS.open).label + (it.owner ? ' · ' + esc(it.owner) : '') + (it.targetDate ? ' · 목표 ' + fmtShort(it.targetDate) : '') + '</span></span>' +
          (it.targetDate ? ddayHtml(it.targetDate) : '') + '</button>';
      }).join('');
    } else {
      issueHtml = emptyBox('미해결 이슈가 없어요', '모든 이슈가 해결됐어요.');
    }

    /* 주기별 반복업무 빠른 체크 */
    var recList = state.recurring.slice().sort(function (a, b) { return a.nextDate < b.nextDate ? -1 : a.nextDate > b.nextDate ? 1 : 0; });
    var recShow = recList.filter(function (r) { return r.nextDate <= addDaysStr(today, 7); });
    var recHtml;
    if (recShow.length) {
      recHtml = recShow.slice(0, 7).map(function (r) {
        return '<div class="recur-row">' +
          '<button type="button" class="rcheck" data-act="complete-recurring" data-id="' + esc(r.id) + '" aria-label="' + esc(r.title) + ' 완료 체크" title="완료 체크">' + icon('check', 16) + '</button>' +
          '<button type="button" class="ditem-main as-btn" data-act="edit-recurring" data-id="' + esc(r.id) + '">' +
            '<span class="ditem-title">' + esc(r.title) + '</span>' +
            '<span class="ditem-sub">' + esc(cycleLabel(r)) + ' · 다음 예정 ' + fmtShort(r.nextDate) + '</span></button>' +
          ddayHtml(r.nextDate) + '</div>';
      }).join('');
    } else {
      recHtml = emptyBox(state.recurring.length ? '이번 주 예정된 반복업무가 없어요' : '등록된 반복업무가 없어요', state.recurring.length ? '' : '매일·매주·매월 반복업무를 등록해 보세요.');
    }

    /* 최근 진행상황 로그 */
    var logsHtml = state.logs.length ? state.logs.slice(0, 8).map(logItemHtml).join('')
      : emptyBox('아직 기록된 진행상황이 없어요', '진행상황 탭에서 첫 기록을 남겨 보세요.');

    html += '<div class="dash-grid">' +
      '<section class="panel area-due" aria-label="마감 임박 및 지연 업무"><div class="panel-head"><h3>' + icon('clock') + ' 마감 임박 / 지연</h3><span class="panel-count">' + soonTasks.length + '</span><button type="button" class="more" data-act="go-view" data-view="tasks">전체 보기 →</button></div><div class="panel-body">' + dueHtml + '</div></section>' +
      '<section class="panel area-sched" aria-label="다가오는 주요 일정"><div class="panel-head"><h3>' + icon('cal') + ' 다가오는 주요 일정</h3><span class="panel-count">' + upcoming.length + '</span><button type="button" class="more" data-act="go-view" data-view="schedules">캘린더 →</button></div><div class="panel-body">' + schedHtml + '</div></section>' +
      '<section class="panel area-issue" aria-label="미해결 이슈"><div class="panel-head"><h3>' + icon('alert') + ' 미해결 이슈</h3><span class="panel-count">' + issueList.length + '</span><button type="button" class="more" data-act="go-view" data-view="issues">전체 보기 →</button></div><div class="panel-body">' + issueHtml + '</div></section>' +
      '<section class="panel area-recur" aria-label="주기별 반복업무"><div class="panel-head"><h3>' + icon('repeat') + ' 주기별 반복업무</h3><span class="panel-count">' + recShow.length + '</span><button type="button" class="more" data-act="go-view" data-view="recurring">관리 →</button></div><div class="panel-body">' + recHtml + '</div></section>' +
      '<section class="panel area-logs" aria-label="최근 진행상황 로그"><div class="panel-head"><h3>' + icon('activity') + ' 최근 진행상황 로그</h3><span class="panel-count">' + state.logs.length + '</span><button type="button" class="more" data-act="go-view" data-view="progress">전체 로그 →</button></div><div class="panel-body">' + logsHtml + '</div></section>' +
    '</div>';

    el.innerHTML = html;
  }

  /* ---------------- 주요 일정 ---------------- */
  function calendarHtml() {
    var y = ui.calYear, m = ui.calMonth;
    var first = new Date(y, m, 1);
    var startDow = first.getDay();
    var daysIn = new Date(y, m + 1, 0).getDate();
    var rows = Math.ceil((startDow + daysIn) / 7);
    var byDate = {};
    var dueByDate = {};
    /* 할 일 마감(D-day) 점을 먼저 넣어 점이 최대 4개로 잘려도 마감일이 우선 보이게 해요 */
    state.tasks.forEach(function (t) {
      if (!isYmd(t.dueDate)) return;
      if (!byDate[t.dueDate]) byDate[t.dueDate] = [];
      byDate[t.dueDate].push('due');
      dueByDate[t.dueDate] = (dueByDate[t.dueDate] || 0) + 1;
    });
    state.schedules.forEach(function (s) {
      if (!byDate[s.date]) byDate[s.date] = [];
      byDate[s.date].push(s.type);
    });
    var today = todayStr();
    var html = '<div class="cal-head">' +
      '<button type="button" class="cal-nav" data-act="cal-prev" aria-label="이전 달">' + icon('left') + '</button>' +
      '<div class="cal-title" id="calTitle">' + y + '년 ' + (m + 1) + '월</div>' +
      '<button type="button" class="cal-today-btn" data-act="cal-today">오늘</button>' +
      '<button type="button" class="cal-nav" data-act="cal-next" aria-label="다음 달">' + icon('right') + '</button>' +
    '</div>';
    html += '<div class="cal-grid">';
    for (var w = 0; w < 7; w++) html += '<div class="cal-dow' + (w === 0 ? ' sun' : w === 6 ? ' sat' : '') + '">' + WEEKDAYS[w] + '</div>';
    for (var i = 0; i < rows * 7; i++) {
      var d = new Date(y, m, 1 - startDow + i);
      var ds = ymd(d);
      var other = d.getMonth() !== m;
      var types = byDate[ds] || [];
      var dueN = dueByDate[ds] || 0;
      var schedN = types.length - dueN;
      var dots = '';
      for (var k = 0; k < Math.min(types.length, 4); k++) dots += '<i class="dot-' + esc(types[k]) + '"></i>';
      var lbl = fmtShort(ds);
      if (!types.length) lbl += ' 일정 없음';
      else {
        if (schedN) lbl += ' 일정 ' + schedN + '건';
        if (dueN) lbl += (schedN ? ' ·' : '') + ' 할 일 마감 ' + dueN + '건';
      }
      html += '<button type="button" class="cal-day' + (other ? ' other' : '') + (ds === today ? ' today' : '') + (ds === ui.schedDate ? ' sel' : '') + '" data-act="sched-pick" data-date="' + ds + '" aria-label="' + lbl + '">' +
        '<span>' + d.getDate() + '</span><span class="cal-dots">' + dots + '</span></button>';
    }
    html += '</div>';
    html += '<div class="cal-legend">' + SCHED_FILTER_TYPE_ORDER.map(function (t) {
      return '<span' + (t === 'due' ? ' title="할 일에 등록한 마감일(D-day)이 이 날짜에 표시돼요"' : '') + '><i class="dot-' + t + '"></i>' + SCHED_TYPES[t].label + '</span>';
    }).join('') + '</div>';
    return html;
  }
  function taskDueCardHtml(t) {
    var done = t.status === 'done';
    var prio = PRIORITY[t.priority] || PRIORITY.normal;
    var st = TASK_STATUS[t.status] || TASK_STATUS.todo;
    var prog = clampInt(t.progress, 0, 100);
    var date = t.dueDate;
    var sd = parseYmd(date) || new Date();
    return '<article class="scard scard-due' + (done ? ' is-done' : '') + '" data-act="edit-task" data-id="' + esc(t.id) + '" data-kind="taskdue">' +
      '<div class="stime"><b>마감</b><span>' + fmtShort(date) + ' (' + WEEKDAYS[sd.getDay()] + ')</span></div>' +
      '<div class="sbody">' +
        '<div class="scard-top"><span class="badge ' + SCHED_TYPES.due.cls + '">' + SCHED_TYPES.due.icon + ' ' + SCHED_TYPES.due.label + '</span>' +
          '<span class="badge ' + prio.cls + '">' + prio.label + '</span>' +
          '<span class="badge ' + st.cls + '">' + st.label + '</span>' +
          (done ? '<span class="dday d-done">완료</span>' : ddayHtml(date)) + '</div>' +
        '<h4 class="scard-title">' + esc(t.title) + '</h4>' +
        '<p class="scard-memo">' + esc(t.category || '일반') + (t.owner ? ' · ' + esc(t.owner) : '') + ' · 진행률 ' + prog + '%</p>' +
        (t.memo ? '<p class="scard-memo">' + esc(truncate(t.memo, 140)) + '</p>' : '') +
      '</div>' +
      '<div class="sact">' +
        '<button type="button" class="btn btn-sm" data-act="task-log" data-id="' + esc(t.id) + '">' + icon('note', 13) + ' 로그</button>' +
        '<button type="button" class="btn btn-sm" data-act="edit-task" data-id="' + esc(t.id) + '">' + icon('edit', 13) + ' 할 일 수정</button>' +
        '<button type="button" class="btn btn-sm' + (done ? '' : ' btn-soft') + '" data-act="toggle-task" data-id="' + esc(t.id) + '">' + (done ? '완료 취소' : '완료') + '</button>' +
      '</div>' +
    '</article>';
  }
  function schedCardHtml(s) {
    var tp = SCHED_TYPES[s.type] || SCHED_TYPES.etc;
    var sd = parseYmd(s.date) || new Date();
    var timeText = s.allDay ? '종일' : ((s.start || '') + (s.end ? ' – ' + s.end : ''));
    return '<article class="scard' + (s.done ? ' is-done' : '') + '" data-act="edit-schedule" data-id="' + esc(s.id) + '">' +
      '<div class="stime"><b>' + esc(timeText || '시간 미정') + '</b><span>' + fmtShort(s.date) + ' (' + WEEKDAYS[sd.getDay()] + ')</span></div>' +
      '<div class="sbody">' +
        '<div class="scard-top"><span class="badge ' + tp.cls + '">' + tp.icon + ' ' + tp.label + '</span>' +
          (s.done ? '<span class="badge b-done">완료</span>' : ddayHtml(s.date)) + '</div>' +
        '<h4 class="scard-title">' + esc(s.title) + '</h4>' +
        (s.location ? '<p class="scard-memo">📍 ' + esc(s.location) + '</p>' : '') +
        (s.attendees ? '<p class="scard-memo">👤 ' + esc(s.attendees) + '</p>' : '') +
        (s.memo ? '<p class="scard-memo">' + esc(s.memo) + '</p>' : '') +
      '</div>' +
      '<div class="sact">' +
        '<button type="button" class="btn btn-sm" data-act="sched-log" data-id="' + esc(s.id) + '">' + icon('note', 13) + ' 로그</button>' +
        '<button type="button" class="btn btn-sm' + (s.done ? '' : ' btn-soft') + '" data-act="toggle-schedule" data-id="' + esc(s.id) + '">' + (s.done ? '완료 취소' : '완료') + '</button>' +
      '</div>' +
    '</article>';
  }
  function renderSchedules() {
    var el = $('view-schedules');
    var today = todayStr();
    var ws = startOfWeekStr(today), we = endOfWeekStr(today);
    var entries = schedEntries();
    var dueCount = entries.filter(function (e) { return e.kind === 'taskdue'; }).length;
    var counts = { all: entries.length, upcoming: 0, week: 0, past: 0 };
    entries.forEach(function (e) {
      if (e.date >= today && !e.done) counts.upcoming++;
      if (e.date >= ws && e.date <= we) counts.week++;
      if (e.date < today) counts.past++;
    });
    var list = entries.filter(function (e) {
      if (ui.schedDate) return e.date === ui.schedDate;
      if (ui.schedFilter === 'upcoming') return e.date >= today && !e.done;
      if (ui.schedFilter === 'week') return e.date >= ws && e.date <= we;
      if (ui.schedFilter === 'past') return e.date < today;
      return true;
    });
    if (ui.schedType !== 'all') list = list.filter(function (e) { return e.type === ui.schedType; });
    var past = (ui.schedFilter === 'past') && !ui.schedDate;
    list = list.slice().sort(function (a, b) {
      if (a.date !== b.date) return past ? (a.date < b.date ? 1 : -1) : (a.date < b.date ? -1 : 1);
      var at = a.allDay ? '' : (a.start || '99:99');
      var bt = b.allDay ? '' : (b.start || '99:99');
      return at < bt ? -1 : at > bt ? 1 : 0;
    });

    var fchips = [['all', '전체'], ['upcoming', '다가오는'], ['week', '이번 주'], ['past', '지난 일정']].map(function (f) {
      return '<button type="button" class="fchip' + (ui.schedFilter === f[0] && !ui.schedDate ? ' on' : '') + '" data-act="sched-filter" data-mode="' + f[0] + '">' + f[1] + ' <span class="fc-n">' + counts[f[0]] + '</span></button>';
    }).join('');
    var typeSel = '<select class="input input-sm" id="schedTypeSel" aria-label="일정 유형 필터"><option value="all">전체 유형</option>' +
      SCHED_FILTER_TYPE_ORDER.map(function (t) {
        var label = SCHED_TYPES[t].label + (t === 'due' ? ' (' + dueCount + ')' : '');
        return '<option value="' + t + '"' + (ui.schedType === t ? ' selected' : '') + '>' + label + '</option>';
      }).join('') + '</select>';

    var body;
    if (!list.length) {
      body = ui.schedDate
        ? emptyBox(fmtShort(ui.schedDate) + ' 일정이 없어요', '이 날짜에 새 일정을 등록해 보세요.', '<button type="button" class="btn btn-primary btn-sm" data-act="new-schedule" data-date="' + esc(ui.schedDate) + '">' + icon('plus') + ' 이 날짜에 일정 추가</button>')
        : emptyBox(entries.length ? '조건에 맞는 일정이 없어요' : '등록된 일정이 없어요', '새 일정을 등록해 보세요.', '<button type="button" class="btn btn-primary btn-sm" data-act="new-schedule">' + icon('plus') + ' 일정 추가</button>');
    } else {
      var groups = [], lastDate = null, cur = null;
      list.forEach(function (e) {
        if (e.date !== lastDate) { cur = { date: e.date, items: [] }; groups.push(cur); lastDate = e.date; }
        cur.items.push(e);
      });
      body = groups.map(function (g) {
        return '<div class="day-head">' + fmtKoDate(g.date) + (g.date === today ? ' <span class="badge b-doing">오늘</span>' : '') +
          '<span class="day-count">' + g.items.length + '건</span></div>' +
          g.items.map(function (e) { return e.kind === 'taskdue' ? taskDueCardHtml(e.task) : schedCardHtml(e.sched); }).join('');
      }).join('');
    }

    var linkNote = dueCount
      ? '<p class="result-note sched-due-note">' + icon('link', 12) + ' 할 일에 등록한 마감일(D-day)이 <b>' + dueCount + '건</b> 이 일정표에 자동으로 함께 표시돼요. 카드를 누르면 할 일을 바로 수정할 수 있어요.</p>'
      : '';

    el.innerHTML =
      '<div class="vhead"><div><h2>주요 일정</h2><p>캘린더에서 날짜를 누르면 그날의 일정만 모아 볼 수 있어요. 할 일에 마감일(D-day)을 등록하면 일정표에도 함께 표시돼요.</p></div>' +
      '<div class="vhead-act"><button type="button" class="btn btn-primary" data-act="new-schedule">' + icon('plus', 15) + ' 일정 추가</button></div></div>' +
      '<div class="sched-layout">' +
        '<aside class="cal" aria-label="월간 캘린더">' + calendarHtml() + '</aside>' +
        '<div class="sched-main">' +
          '<div class="filters">' + fchips + typeSel +
            (ui.schedDate ? '<button type="button" class="fchip on" data-act="clear-date">' + fmtShort(ui.schedDate) + ' 일정만 ✕</button>' : '') +
          '</div>' +
          linkNote +
          body +
        '</div>' +
      '</div>';
  }

  /* ---------------- 할 일 · 마감일 ---------------- */
  function filteredTasks() {
    var q = str(ui.taskSearch).trim().toLowerCase();
    var today = todayStr();
    return state.tasks.filter(function (t) {
      if (ui.taskStatus !== 'all' && t.status !== ui.taskStatus) return false;
      if (ui.taskPrio !== 'all' && t.priority !== ui.taskPrio) return false;
      if (ui.taskOverdue && !(isTaskOpen(t) && isYmd(t.dueDate) && t.dueDate < today)) return false;
      if (q) {
        var hay = (t.title + ' ' + t.category + ' ' + t.owner + ' ' + t.memo).toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
  }
  function sortTasks(list) {
    return list.slice().sort(function (a, b) {
      if ((a.status === 'done') !== (b.status === 'done')) return a.status === 'done' ? 1 : -1;
      var ad = a.dueDate || '9999-12-31', bd = b.dueDate || '9999-12-31';
      if (ad !== bd) return ad < bd ? -1 : 1;
      return (PRIORITY[a.priority] || PRIORITY.normal).rank - (PRIORITY[b.priority] || PRIORITY.normal).rank;
    });
  }
  function taskRowHtml(t) {
    var done = t.status === 'done';
    var prio = PRIORITY[t.priority] || PRIORITY.normal;
    var st = TASK_STATUS[t.status] || TASK_STATUS.todo;
    var prog = clampInt(t.progress, 0, 100);
    return '<div class="task-row' + (done ? ' is-done' : '') + '" data-id="' + esc(t.id) + '">' +
      '<button type="button" class="tcheck' + (done ? ' on' : '') + '" data-act="toggle-task" data-id="' + esc(t.id) + '" aria-label="' + (done ? '완료 취소' : '완료 처리') + '" aria-pressed="' + (done ? 'true' : 'false') + '">' + icon('check', 14) + '</button>' +
      '<button type="button" class="t-main" data-act="edit-task" data-id="' + esc(t.id) + '">' +
        '<span class="t-title">' + esc(t.title) + '</span>' +
        '<span class="t-sub">' + esc(t.category || '일반') + (t.owner ? ' · ' + esc(t.owner) : '') + (t.memo ? ' · ' + esc(truncate(t.memo, 40)) : '') + '</span>' +
      '</button>' +
      '<div class="t-meta">' +
        '<div class="t-prio"><span class="badge ' + prio.cls + '">' + prio.label + '</span></div>' +
        '<div class="t-status"><span class="badge ' + st.cls + '">' + st.label + '</span></div>' +
        '<div class="t-due">' + (done ? '<span class="dday d-done">완료</span>' : ddayHtml(t.dueDate)) + (isYmd(t.dueDate) ? '<span class="t-due-date">' + fmtShort(t.dueDate) + '</span>' : '') + '</div>' +
      '</div>' +
      '<div class="t-prog"><div class="pbar"><i class="' + (prog >= 100 ? 'full' : '') + '" style="width:' + prog + '%"></i></div><span class="t-pct">' + prog + '%</span></div>' +
      '<div class="t-act">' +
        '<button type="button" class="btn btn-sm" data-act="task-log" data-id="' + esc(t.id) + '">' + icon('note', 13) + ' 로그</button>' +
        '<button type="button" class="btn btn-sm btn-icon" data-act="edit-task" data-id="' + esc(t.id) + '" aria-label="수정">' + icon('edit', 13) + '</button>' +
      '</div>' +
    '</div>';
  }
  function kanbanCardHtml(t) {
    var prio = PRIORITY[t.priority] || PRIORITY.normal;
    var prog = clampInt(t.progress, 0, 100);
    return '<article class="kcard" data-act="edit-task" data-id="' + esc(t.id) + '">' +
      '<div class="kcard-title">' + esc(t.title) + '</div>' +
      '<div class="kcard-meta"><span class="badge ' + prio.cls + '">' + prio.label + '</span>' + (t.status === 'done' ? '<span class="dday d-done">완료</span>' : (isYmd(t.dueDate) ? ddayHtml(t.dueDate) : '')) + '</div>' +
      '<div class="kcard-prog"><div class="pbar"><i class="' + (prog >= 100 ? 'full' : '') + '" style="width:' + prog + '%"></i></div><span>' + prog + '%</span></div>' +
      '<div class="kcard-foot"><span class="kcard-owner">' + esc(t.owner || t.category || '미지정') + '</span>' +
      '<button type="button" class="btn btn-sm" data-act="task-log" data-id="' + esc(t.id) + '">로그</button></div>' +
    '</article>';
  }
  function kanbanHtml(list) {
    var cols = { todo: [], doing: [], wait: [], done: [] };
    list.forEach(function (t) { (cols[t.status] || cols.todo).push(t); });
    return '<div class="kanban">' + TASK_STATUS_ORDER.map(function (k) {
      var meta = TASK_STATUS[k];
      return '<section class="kcol" data-status="' + k + '" aria-label="' + meta.label + '">' +
        '<div class="kcol-head"><span class="dot" style="background:' + meta.dot + '"></span><span>' + meta.label + '</span><span class="kcol-count">' + cols[k].length + '</span>' +
        '<button type="button" class="kadd" data-act="new-task" data-status="' + k + '" aria-label="' + meta.label + '에 업무 추가">' + icon('plus', 14) + '</button></div>' +
        (cols[k].length ? cols[k].map(kanbanCardHtml).join('') : '<p class="kempty">비어 있어요</p>') +
      '</section>';
    }).join('') + '</div>';
  }
  function renderTasks() {
    var el = $('view-tasks');
    var all = state.tasks;
    var list = sortTasks(filteredTasks());
    var counts = { all: all.length };
    TASK_STATUS_ORDER.forEach(function (k) { counts[k] = 0; });
    all.forEach(function (t) { counts[t.status] = (counts[t.status] || 0) + 1; });
    var overdueN = all.filter(function (t) { return isTaskOpen(t) && isYmd(t.dueDate) && t.dueDate < todayStr(); }).length;

    var statusSel = '<select class="input input-sm" id="taskStatusSel" aria-label="상태 필터"><option value="all">전체 상태</option>' +
      TASK_STATUS_ORDER.map(function (k) { return '<option value="' + k + '"' + (ui.taskStatus === k ? ' selected' : '') + '>' + TASK_STATUS[k].label + ' (' + counts[k] + ')</option>'; }).join('') + '</select>';
    var prioSel = '<select class="input input-sm" id="taskPrioSel" aria-label="우선순위 필터"><option value="all">전체 우선순위</option>' +
      PRIORITY_ORDER.map(function (k) { return '<option value="' + k + '"' + (ui.taskPrio === k ? ' selected' : '') + '>' + PRIORITY[k].label + '</option>'; }).join('') + '</select>';

    var body;
    if (!list.length) {
      body = all.length
        ? emptyBox('조건에 맞는 업무가 없어요', '검색어나 필터를 바꿔 보세요.')
        : emptyBox('등록된 업무가 없어요', '첫 업무를 등록해 보세요.', '<button type="button" class="btn btn-primary btn-sm" data-act="new-task">' + icon('plus') + ' 업무 추가</button>');
    } else if (ui.taskView === 'kanban') {
      body = kanbanHtml(list);
    } else {
      body = '<div class="task-list"><div class="task-head"><span></span><span>업무</span><span>우선순위</span><span>상태</span><span>마감일</span><span>진행률</span><span>작업</span></div>' + list.map(taskRowHtml).join('') + '</div>';
    }

    el.innerHTML =
      '<div class="vhead"><div><h2>할 일 · 마감일</h2><p>마감일(D-day)과 진행률을 함께 관리하세요. 제목을 누르면 수정, 왼쪽 동그라미를 누르면 완료 처리돼요.</p></div>' +
      '<div class="vhead-act">' +
        '<div class="seg" role="tablist" aria-label="보기 방식">' +
          '<button type="button" class="' + (ui.taskView === 'list' ? 'on' : '') + '" data-act="task-view" data-mode="list" role="tab" aria-selected="' + (ui.taskView === 'list') + '">리스트</button>' +
          '<button type="button" class="' + (ui.taskView === 'kanban' ? 'on' : '') + '" data-act="task-view" data-mode="kanban" role="tab" aria-selected="' + (ui.taskView === 'kanban') + '">칸반</button>' +
        '</div>' +
        '<button type="button" class="btn btn-primary" data-act="new-task">' + icon('plus', 15) + ' 업무 추가</button>' +
      '</div></div>' +
      '<div class="filters">' +
        '<div class="search-wrap">' + icon('search') + '<input type="search" id="taskSearch" class="input" placeholder="업무 검색 (제목·카테고리·담당·메모)" value="' + esc(ui.taskSearch) + '" autocomplete="off" aria-label="업무 검색"></div>' +
        statusSel + prioSel +
        '<button type="button" class="fchip' + (ui.taskOverdue ? ' on' : '') + '" data-act="toggle-task-overdue">지연만 <span class="fc-n">' + overdueN + '</span></button>' +
      '</div>' +
      '<p class="result-note">전체 ' + all.length + '개 중 ' + list.length + '개 표시</p>' +
      body;
  }

  /* ---------------- 이슈 ---------------- */
  function filteredIssues() {
    return state.issues.filter(function (it) {
      if (ui.issueMode === 'open' && it.status === 'resolved') return false;
      if (ui.issueSev !== 'all' && it.severity !== ui.issueSev) return false;
      if (ui.issueMode === 'all' && ui.issueStatus !== 'all' && it.status !== ui.issueStatus) return false;
      return true;
    }).sort(function (a, b) {
      if ((a.status === 'resolved') !== (b.status === 'resolved')) return a.status === 'resolved' ? 1 : -1;
      var ar = (PRIORITY[a.severity] || PRIORITY.normal).rank, br = (PRIORITY[b.severity] || PRIORITY.normal).rank;
      if (ar !== br) return ar - br;
      var ad = a.targetDate || '9999-12-31', bd = b.targetDate || '9999-12-31';
      return ad < bd ? -1 : ad > bd ? 1 : 0;
    });
  }
  function issueCardHtml(it) {
    var sv = PRIORITY[it.severity] || PRIORITY.normal;
    var st = ISSUE_STATUS[it.status] || ISSUE_STATUS.open;
    var resolved = it.status === 'resolved';
    var fields = '';
    if (it.cause) fields += '<div class="ifield"><b>원인</b><span>' + esc(it.cause) + '</span></div>';
    if (it.impact) fields += '<div class="ifield"><b>영향도</b><span>' + esc(it.impact) + '</span></div>';
    if (it.plan) fields += '<div class="ifield"><b>대응 계획 · 조치</b><span>' + esc(it.plan) + '</span></div>';
    return '<article class="icard' + (resolved ? ' is-resolved' : '') + '" data-id="' + esc(it.id) + '">' +
      '<div class="icard-top">' +
        '<span class="badge ' + sv.cls + '">' + sv.label + '</span>' +
        '<span class="badge ' + st.cls + '">' + st.label + '</span>' +
        '<h4 class="icard-title">' + esc(it.title) + '</h4>' +
        (!resolved && it.targetDate ? ddayHtml(it.targetDate) : '') +
      '</div>' +
      (fields ? '<div class="icard-grid">' + fields + '</div>' : '') +
      '<div class="icard-foot">' +
        '<div class="icard-info">' +
          '<span>발견 <b>' + (it.foundDate ? fmtShort(it.foundDate) : '-') + '</b></span>' +
          '<span>목표 해결 <b>' + (it.targetDate ? fmtShort(it.targetDate) : '미정') + '</b></span>' +
          (it.owner ? '<span>담당 <b>' + esc(it.owner) + '</b></span>' : '') +
          (resolved && it.resolvedAt ? '<span>해결일 <b>' + fmtShort(it.resolvedAt) + '</b></span>' : '') +
        '</div>' +
        '<button type="button" class="btn btn-sm" data-act="issue-log" data-id="' + esc(it.id) + '">' + icon('note', 13) + ' 로그</button>' +
        '<button type="button" class="btn btn-sm btn-icon" data-act="edit-issue" data-id="' + esc(it.id) + '" aria-label="수정">' + icon('edit', 13) + '</button>' +
        (resolved
          ? '<button type="button" class="btn btn-sm" data-act="toggle-issue" data-id="' + esc(it.id) + '">재오픈</button>'
          : '<button type="button" class="btn btn-sm btn-soft" data-act="toggle-issue" data-id="' + esc(it.id) + '">' + icon('check', 13) + ' 해결</button>') +
      '</div>' +
    '</article>';
  }
  function renderIssues() {
    var el = $('view-issues');
    var list = filteredIssues();
    var openN = state.issues.filter(isIssueOpen).length;
    var sevSel = '<select class="input input-sm" id="issueSevSel" aria-label="심각도 필터"><option value="all">전체 심각도</option>' +
      PRIORITY_ORDER.map(function (k) { return '<option value="' + k + '"' + (ui.issueSev === k ? ' selected' : '') + '>' + PRIORITY[k].label + '</option>'; }).join('') + '</select>';
    var stSel = '<select class="input input-sm" id="issueStatusSel" aria-label="상태 필터"' + (ui.issueMode === 'open' ? ' disabled' : '') + '><option value="all">전체 상태</option>' +
      ISSUE_STATUS_ORDER.map(function (k) { return '<option value="' + k + '"' + (ui.issueStatus === k ? ' selected' : '') + '>' + ISSUE_STATUS[k].label + '</option>'; }).join('') + '</select>';

    var body;
    if (list.length) body = '<div class="icards">' + list.map(issueCardHtml).join('') + '</div>';
    else if (state.issues.length) body = emptyBox('조건에 맞는 이슈가 없어요', '필터를 바꿔 보세요.');
    else body = emptyBox('등록된 이슈가 없어요', '문제가 생기면 이슈로 등록해 원인과 대응을 기록하세요.', '<button type="button" class="btn btn-primary btn-sm" data-act="new-issue">' + icon('plus') + ' 이슈 추가</button>');

    el.innerHTML =
      '<div class="vhead"><div><h2>이슈 관리</h2><p>발견일·목표 해결일·원인·대응 계획을 남기고, 해결하면 해결일이 자동으로 기록돼요.</p></div>' +
      '<div class="vhead-act"><button type="button" class="btn btn-primary" data-act="new-issue">' + icon('plus', 15) + ' 이슈 추가</button></div></div>' +
      '<div class="filters">' +
        '<button type="button" class="fchip' + (ui.issueMode === 'open' ? ' on' : '') + '" data-act="issue-mode" data-mode="open">미해결만 <span class="fc-n">' + openN + '</span></button>' +
        '<button type="button" class="fchip' + (ui.issueMode === 'all' ? ' on' : '') + '" data-act="issue-mode" data-mode="all">전체 <span class="fc-n">' + state.issues.length + '</span></button>' +
        sevSel + stSel +
      '</div>' +
      '<p class="result-note">' + list.length + '건 표시</p>' +
      body;
  }

  /* ---------------- 주기별 반복업무 ---------------- */
  function recurringCardHtml(r) {
    var today = todayStr();
    var overdue = r.nextDate < today;
    var hist = (r.history || []).slice().sort(function (a, b) { return (b.at || 0) - (a.at || 0); });
    var last = hist[0];
    var open = !!ui.openHist[r.id];
    var nd = parseYmd(r.nextDate) || new Date();
    var histHtml = '';
    if (open) {
      histHtml = '<div class="rhist"><div class="rhist-title">완료 이력 (' + hist.length + '건 · 최신순)</div>' + (hist.length ? hist.map(function (h, idx) {
        return '<div class="rhist-row">' +
          '<span class="rhist-date">' + esc(h.date) + (h.at ? ' ' + fmtHm(h.at) : '') + '</span>' +
          '<span class="rhist-from">이전 예정일 ' + esc(h.from || '-') + ' → 다음 예정일 ' + esc(h.from ? advanceRecurringDate(h.from, r.cycle, r.detail) : '-') + '</span>' +
          (idx === 0 ? '<button type="button" class="btn btn-sm btn-danger" data-act="undo-recurring" data-id="' + esc(r.id) + '">' + icon('undo', 13) + ' 되돌리기</button>' : '') +
        '</div>';
      }).join('') : '<div class="rhist-empty">아직 완료 이력이 없어요.</div>') + '</div>';
    }
    return '<article class="rcard' + (overdue ? ' is-overdue' : '') + '" data-id="' + esc(r.id) + '">' +
      '<button type="button" class="rcheck" data-act="complete-recurring" data-id="' + esc(r.id) + '" aria-label="' + esc(r.title) + ' 완료 체크" title="완료 체크">' + icon('check', 20) + '</button>' +
      '<div class="rmain">' +
        '<div class="rtop"><h4 class="rtitle">' + esc(r.title) + '</h4>' +
          '<span class="badge b-cycle">' + esc(cycleLabel(r)) + '</span>' +
          ddayHtml(r.nextDate) +
        '</div>' +
        '<div class="rsub">다음 예정일 <b>' + esc(r.nextDate) + ' (' + WEEKDAYS[nd.getDay()] + ')</b>' +
          (r.owner ? ' · 담당 ' + esc(r.owner) : '') + (r.category ? ' · ' + esc(r.category) : '') +
          ' · 누적 완료 ' + hist.length + '회</div>' +
        (r.memo ? '<p class="rmemo">' + esc(r.memo) + '</p>' : '') +
        '<div class="ract">' +
          '<button type="button" class="btn btn-primary btn-sm" data-act="complete-recurring" data-id="' + esc(r.id) + '">' + icon('check', 13) + ' 완료 체크</button>' +
          '<button type="button" class="btn btn-sm" data-act="toggle-history" data-id="' + esc(r.id) + '" aria-expanded="' + (open ? 'true' : 'false') + '">' + icon('clock', 13) + ' 이력 보기 (' + hist.length + ')</button>' +
          '<button type="button" class="btn btn-sm" data-act="edit-recurring" data-id="' + esc(r.id) + '">' + icon('edit', 13) + ' 수정</button>' +
          (last ? '<button type="button" class="btn btn-sm btn-danger" data-act="undo-recurring" data-id="' + esc(r.id) + '">' + icon('undo', 13) + ' 마지막 완료 되돌리기</button>' : '') +
        '</div>' +
        histHtml +
      '</div>' +
    '</article>';
  }
  function renderRecurring() {
    var el = $('view-recurring');
    var list = state.recurring.slice().sort(function (a, b) { return a.nextDate < b.nextDate ? -1 : a.nextDate > b.nextDate ? 1 : 0; });
    var body;
    if (!list.length) {
      body = emptyBox('등록된 반복업무가 없어요', '매일·매주·매월 반복되는 업무를 등록하면 완료 체크만으로 다음 예정일이 자동 갱신돼요.', '<button type="button" class="btn btn-primary btn-sm" data-act="new-recurring">' + icon('plus') + ' 반복업무 추가</button>');
    } else {
      body = '<div class="rcards">' + list.map(recurringCardHtml).join('') + '</div>';
    }
    el.innerHTML =
      '<div class="vhead"><div><h2>주기별 반복업무</h2><p>동그라미(✓) 또는 <b>완료 체크</b> 버튼을 누르면 완료 이력이 기록되고, 주기에 맞춰 다음 예정일이 자동으로 갱신돼요.</p></div>' +
      '<div class="vhead-act"><button type="button" class="btn btn-primary" data-act="new-recurring">' + icon('plus', 15) + ' 반복업무 추가</button></div></div>' +
      body;
  }

  /* ---------------- 진행상황 ---------------- */
  function renderProgress() {
    var el = $('view-progress');
    var kind = ui.comp.kind;
    var tasks = state.tasks.slice().sort(function (a, b) {
      if ((a.status === 'done') !== (b.status === 'done')) return a.status === 'done' ? 1 : -1;
      return (a.dueDate || '9999-12-31') < (b.dueDate || '9999-12-31') ? -1 : 1;
    });
    var issues = state.issues.slice().sort(function (a, b) {
      if ((a.status === 'resolved') !== (b.status === 'resolved')) return a.status === 'resolved' ? 1 : -1;
      return (PRIORITY[a.severity] || PRIORITY.normal).rank - (PRIORITY[b.severity] || PRIORITY.normal).rank;
    });

    var fieldsHtml = '';
    if (kind === 'task') {
      if (!tasks.length) {
        fieldsHtml = '<p class="set-help">등록된 업무가 없어요. 먼저 [할 일]에서 업무를 추가해 주세요.</p>';
      } else {
        if (!ui.comp.refId || !findById(state.tasks, ui.comp.refId)) { ui.comp.refId = tasks[0].id; ui.comp.progress = null; }
        var curT = findById(state.tasks, ui.comp.refId) || tasks[0];
        var pv = (ui.comp.progress == null) ? curT.progress : clampInt(ui.comp.progress, 0, 100);
        fieldsHtml =
          '<div class="field"><label for="compRef">업무 선택</label><select id="compRef" class="input">' +
            tasks.map(function (t) {
              return '<option value="' + esc(t.id) + '"' + (t.id === ui.comp.refId ? ' selected' : '') + '>' + esc(t.title) + ' · ' + (TASK_STATUS[t.status] || TASK_STATUS.todo).label + ' ' + t.progress + '%</option>';
            }).join('') +
          '</select></div>' +
          '<div class="field"><label for="compProg">진행률 <output id="compProgVal" class="prog-out">' + pv + '%</output></label>' +
            '<input type="range" id="compProg" min="0" max="100" step="5" value="' + pv + '">' +
            '<div class="range-ends"><span>0%</span><span>100%</span></div></div>';
      }
    } else if (kind === 'issue') {
      if (!issues.length) {
        fieldsHtml = '<p class="set-help">등록된 이슈가 없어요. 먼저 [이슈]에서 이슈를 추가해 주세요.</p>';
      } else {
        if (!ui.comp.refId || !findById(state.issues, ui.comp.refId)) ui.comp.refId = issues[0].id;
        var curI = findById(state.issues, ui.comp.refId) || issues[0];
        fieldsHtml =
          '<div class="field"><label for="compRef">이슈 선택</label><select id="compRef" class="input">' +
            issues.map(function (it) {
              return '<option value="' + esc(it.id) + '"' + (it.id === ui.comp.refId ? ' selected' : '') + '>' + esc(it.title) + ' · ' + (ISSUE_STATUS[it.status] || ISSUE_STATUS.open).label + '</option>';
            }).join('') +
          '</select></div>' +
          '<div class="field"><label for="compIssueStatus">이슈 상태</label><select id="compIssueStatus" class="input">' +
            ISSUE_STATUS_ORDER.map(function (k) { return '<option value="' + k + '"' + (k === curI.status ? ' selected' : '') + '>' + ISSUE_STATUS[k].label + '</option>'; }).join('') +
          '</select></div>';
      }
    }
    var placeholder = kind === 'memo' ? '업무 진행과 상관없는 자유 메모를 적어 주세요' : (kind === 'issue' ? '조치 내용·다음 계획을 적어 주세요' : '진행한 내용·다음 계획을 적어 주세요');
    var compHtml = '<form id="logComposer" class="composer" autocomplete="off">' +
      '<h3 class="comp-title">' + icon('plus') + ' 진행상황 기록</h3>' +
      '<div class="field"><span class="flabel">대상</span><div class="seg" role="tablist" aria-label="기록 대상">' +
        '<button type="button" class="' + (kind === 'task' ? 'on' : '') + '" data-act="comp-kind" data-kind="task">업무</button>' +
        '<button type="button" class="' + (kind === 'issue' ? 'on' : '') + '" data-act="comp-kind" data-kind="issue">이슈</button>' +
        '<button type="button" class="' + (kind === 'memo' ? 'on' : '') + '" data-act="comp-kind" data-kind="memo">자유 메모</button>' +
      '</div></div>' +
      fieldsHtml +
      '<div class="field"><label for="compText">코멘트</label><textarea id="compText" class="input" rows="3" placeholder="' + esc(placeholder) + '">' + esc(ui.comp.text) + '</textarea></div>' +
      '<button type="submit" class="btn btn-primary btn-block">' + icon('check', 15) + (kind === 'memo' ? ' 메모 등록' : ' 진행상황 등록') + '</button>' +
    '</form>';

    var logs = state.logs.filter(function (l) { return ui.logFilter === 'all' || l.kind === ui.logFilter; });
    var fchips = LOG_FILTERS.map(function (k) {
      var n = k === 'all' ? state.logs.length : state.logs.filter(function (l) { return l.kind === k; }).length;
      return '<button type="button" class="fchip' + (ui.logFilter === k ? ' on' : '') + '" data-act="log-filter" data-kind="' + k + '">' + (k === 'all' ? '전체' : LOG_KINDS[k].label) + ' <span class="fc-n">' + n + '</span></button>';
    }).join('');
    var listHtml = logs.length ? logs.map(logItemHtml).join('')
      : emptyBox('아직 기록이 없어요', '진행상황 기록 칸에서 첫 코멘트를 남겨 보세요.');

    el.innerHTML =
      '<div class="vhead"><div><h2>진행상황</h2><p>업무 진행률을 바꾸면서 코멘트를 남기면 업무 카드의 진행률과 바로 동기화돼요.</p></div></div>' +
      '<div class="prog-layout">' +
        compHtml +
        '<section class="panel timeline" aria-label="활동 타임라인">' +
          '<div class="panel-head"><h3>' + icon('activity') + ' 활동 타임라인</h3><span class="panel-count">' + logs.length + '</span></div>' +
          '<div class="tfilters">' + fchips + '</div>' +
          '<div>' + listHtml + '</div>' +
        '</section>' +
      '</div>';
  }
  /* ============================================================
     모달 · 폼 · 저장 로직
     ============================================================ */
  function openModal(type, html, opts) {
    opts = opts || {};
    modalState.type = type;
    $('modalTitle').textContent = opts.title || '';
    $('modalBody').innerHTML = html;
    $('modal').classList.toggle('modal-wide', !!opts.wide);
    $('modalBackdrop').hidden = false;
    document.body.classList.add('no-scroll');
    try {
      var f = $('modalBody').querySelector('input:not([type=checkbox]):not([type=range]),select,textarea');
      if (f) f.focus({ preventScroll: true });
    } catch (e) { /* 무시 */ }
  }
  function closeModal() {
    $('modalBackdrop').hidden = true;
    $('modalBody').innerHTML = '';
    modalState.type = null;
    pendingConfirm = null;
    document.body.classList.remove('no-scroll');
  }
  function openConfirm(title, msg, okLabel, danger, onOk) {
    pendingConfirm = onOk;
    openModal('confirm', '<p class="confirm-msg">' + esc(msg) + '</p>' +
      '<div class="modal-foot"><span class="sp"></span>' +
      '<button type="button" class="btn" data-act="close-modal">취소</button>' +
      '<button type="button" class="btn ' + (danger ? 'btn-danger-solid' : 'btn-primary') + '" data-act="confirm-ok">' + esc(okLabel || '확인') + '</button>' +
      '</div>', { title: title });
  }
  function opts(map, order, selected) {
    return order.map(function (k) {
      return '<option value="' + k + '"' + (k === selected ? ' selected' : '') + '>' + map[k].label + '</option>';
    }).join('');
  }
  function modalFoot(editing, entity, id) {
    return '<div class="modal-foot">' +
      (editing ? '<button type="button" class="btn btn-danger" data-act="delete-entity" data-entity="' + entity + '" data-id="' + esc(id) + '">' + icon('trash', 14) + ' 삭제</button>' : '') +
      '<span class="sp"></span>' +
      '<button type="button" class="btn" data-act="close-modal">취소</button>' +
      '<button type="submit" class="btn btn-primary">' + (editing ? '변경 저장' : '등록') + '</button>' +
    '</div>';
  }
  function uniqueVals(arr) {
    var out = [], seen = {};
    arr.forEach(function (v) { v = str(v).trim(); if (v && !seen[v]) { seen[v] = 1; out.push(v); } });
    return out;
  }
  function fdStr(fd, name) { var v = fd.get(name); return v == null ? '' : String(v).trim(); }

  function openQuickAdd() {
    var html = '<div class="qa-grid">' +
      '<button type="button" class="qa-btn" data-act="new-task">' +
        '<span class="qa-ic c-blue">' + icon('tasks', 19) + '</span><span class="qa-tx"><span class="qa-t">할 일 · 마감일</span><span class="qa-d">업무 등록 · 진행률 · D-day</span></span></button>' +
      '<button type="button" class="qa-btn" data-act="new-schedule">' +
        '<span class="qa-ic c-purple">' + icon('cal', 19) + '</span><span class="qa-tx"><span class="qa-t">주요 일정</span><span class="qa-d">회의 · 보고 · 외근 · 마일스톤</span></span></button>' +
      '<button type="button" class="qa-btn" data-act="new-issue">' +
        '<span class="qa-ic c-red">' + icon('alert', 19) + '</span><span class="qa-tx"><span class="qa-t">이슈</span><span class="qa-d">원인 · 영향도 · 대응 계획</span></span></button>' +
      '<button type="button" class="qa-btn" data-act="new-recurring">' +
        '<span class="qa-ic c-green">' + icon('repeat', 19) + '</span><span class="qa-tx"><span class="qa-t">반복업무</span><span class="qa-d">매일 · 매주 · 매월 · 분기 · 매년</span></span></button>' +
    '</div>';
    openModal('quickadd', html, { title: '빠른 등록' });
  }

  /* ---------- 일정 ---------- */
  function toggleScheduleTimeFields() {
    var form = $('modalForm'); if (!form) return;
    var allDay = form.elements.allDay ? form.elements.allDay.checked : false;
    var wraps = form.querySelectorAll('.time-wrap');
    for (var i = 0; i < wraps.length; i++) wraps[i].hidden = allDay;
  }
  function openScheduleModal(id, presetDate) {
    var s = id ? findById(state.schedules, id) : null;
    var editing = !!s;
    if (!s) s = {
      id: '', title: '', date: isYmd(presetDate) ? presetDate : (isYmd(ui.schedDate) ? ui.schedDate : todayStr()),
      allDay: false, start: '09:00', end: '10:00', type: 'meeting', location: '', attendees: '', memo: '', done: false
    };
    var html = '<form id="modalForm" data-form="schedule" data-id="' + esc(s.id) + '" autocomplete="off">' +
      '<div class="form-grid">' +
        '<div class="field span2"><label for="fTitle">제목 <span class="req">*</span></label><input id="fTitle" name="title" class="input" required maxlength="120" value="' + esc(s.title) + '" placeholder="예: 주간 팀 회의"></div>' +
        '<div class="field"><label for="fDate">날짜 <span class="req">*</span></label><input id="fDate" type="date" name="date" class="input" required value="' + esc(s.date) + '"></div>' +
        '<div class="field"><label for="fType">유형</label><select id="fType" name="type" class="input">' + opts(SCHED_TYPES, SCHED_TYPE_ORDER, s.type) + '</select></div>' +
        '<div class="field span2"><label class="check-line"><input type="checkbox" name="allDay" id="fAllDay"' + (s.allDay ? ' checked' : '') + '> 종일 일정</label></div>' +
        '<div class="field time-wrap"><label for="fStart">시작 시간</label><input id="fStart" type="time" name="start" class="input" value="' + esc(s.allDay ? '' : (s.start || '')) + '"></div>' +
        '<div class="field time-wrap"><label for="fEnd">종료 시간</label><input id="fEnd" type="time" name="end" class="input" value="' + esc(s.allDay ? '' : (s.end || '')) + '"></div>' +
        '<div class="field span2"><label for="fLoc">장소 / 화상링크</label><input id="fLoc" name="location" class="input" maxlength="200" value="' + esc(s.location) + '" placeholder="예: 3층 회의실 A 또는 화상회의 링크"></div>' +
        '<div class="field span2"><label for="fAtt">참석자 · 관련 부서</label><input id="fAtt" name="attendees" class="input" maxlength="200" value="' + esc(s.attendees) + '" placeholder="예: 영업팀 · 김민수"></div>' +
        '<div class="field span2"><label for="fMemo">메모</label><textarea id="fMemo" name="memo" class="input" rows="3" maxlength="1000" placeholder="안건 · 준비물 등">' + esc(s.memo) + '</textarea></div>' +
        '<div class="field span2"><label class="check-line"><input type="checkbox" name="done"' + (s.done ? ' checked' : '') + '> 완료 처리</label></div>' +
      '</div>' +
      modalFoot(editing, 'schedule', s.id) +
    '</form>';
    openModal('schedule', html, { title: editing ? '일정 수정' : '일정 추가' });
    toggleScheduleTimeFields();
  }
  function saveSchedule(id, form) {
    var fd = new FormData(form);
    var title = fdStr(fd, 'title');
    if (!title) { toast('일정 제목을 입력해 주세요'); return; }
    var s = id ? findById(state.schedules, id) : null;
    var editing = !!s;
    var now = Date.now();
    if (!s) { s = { id: uid('sch'), createdAt: now }; state.schedules.push(s); }
    s.title = title.slice(0, 120);
    s.date = isYmd(fdStr(fd, 'date')) ? fdStr(fd, 'date') : todayStr();
    s.allDay = form.elements.allDay ? form.elements.allDay.checked : false;
    s.start = s.allDay ? '' : fdStr(fd, 'start').slice(0, 5);
    s.end = s.allDay ? '' : fdStr(fd, 'end').slice(0, 5);
    s.type = SCHED_TYPES[fdStr(fd, 'type')] ? fdStr(fd, 'type') : 'etc';
    s.location = fdStr(fd, 'location').slice(0, 200);
    s.attendees = fdStr(fd, 'attendees').slice(0, 200);
    s.memo = fdStr(fd, 'memo').slice(0, 1000);
    s.done = form.elements.done ? form.elements.done.checked : false;
    s.updatedAt = now;
    closeModal();
    afterEdit();
    toast(editing ? '일정을 수정했어요' : '📅 일정을 등록했어요');
  }
  function toggleScheduleDone(id) {
    var s = findById(state.schedules, id); if (!s) return;
    s.done = !s.done;
    s.updatedAt = Date.now();
    afterEdit();
    toast(s.done ? '✅ 일정을 완료 처리했어요' : '↩ 완료를 취소했어요');
  }

  /* ---------- 할 일 ---------- */
  function openTaskModal(id, preset) {
    var t = id ? findById(state.tasks, id) : null;
    var editing = !!t;
    if (!t) t = {
      id: '', title: '', category: '', owner: '', priority: 'normal', progress: 0, memo: '',
      status: (preset && TASK_STATUS[preset.status]) ? preset.status : 'todo',
      startDate: todayStr(), dueDate: ''
    };
    var cats = uniqueVals(state.tasks.map(function (x) { return x.category; }).concat(['일반', '보고', '영업', '관리']));
    var owners = uniqueVals(state.tasks.map(function (x) { return x.owner; }).concat(['김민수', '이하은', '박지훈']));
    var prog = clampInt(t.progress, 0, 100);
    var html = '<form id="modalForm" data-form="task" data-id="' + esc(t.id) + '" autocomplete="off">' +
      '<div class="form-grid">' +
        '<div class="field span2"><label for="fTitle">업무 제목 <span class="req">*</span></label><input id="fTitle" name="title" class="input" required maxlength="120" value="' + esc(t.title) + '" placeholder="예: 4분기 실적 보고서 초안 작성"></div>' +
        '<div class="field"><label for="fCat">카테고리 / 프로젝트</label><input id="fCat" name="category" class="input" list="dlCats" maxlength="60" value="' + esc(t.category) + '" placeholder="예: 보고 · 영업 · 관리"><datalist id="dlCats">' + cats.map(function (c) { return '<option value="' + esc(c) + '"></option>'; }).join('') + '</datalist></div>' +
        '<div class="field"><label for="fOwner">담당자</label><input id="fOwner" name="owner" class="input" list="dlOwners" maxlength="60" value="' + esc(t.owner) + '" placeholder="담당자 이름"><datalist id="dlOwners">' + owners.map(function (c) { return '<option value="' + esc(c) + '"></option>'; }).join('') + '</datalist></div>' +
        '<div class="field"><label for="fPrio">우선순위</label><select id="fPrio" name="priority" class="input">' + opts(PRIORITY, PRIORITY_ORDER, t.priority) + '</select></div>' +
        '<div class="field"><label for="fTStatus">상태</label><select id="fTStatus" name="status" class="input">' + opts(TASK_STATUS, TASK_STATUS_ORDER, t.status) + '</select></div>' +
        '<div class="field"><label for="fStartD">시작일</label><input id="fStartD" type="date" name="startDate" class="input" value="' + esc(t.startDate) + '"></div>' +
        '<div class="field"><label for="fDueD">마감일 (D-day 자동 계산)</label><input id="fDueD" type="date" name="dueDate" class="input" value="' + esc(t.dueDate) + '"></div>' +
        '<div class="field span2"><label for="fTProg">진행률 <output id="fTProgOut" class="prog-out">' + prog + '%</output></label>' +
          '<input id="fTProg" type="range" name="progress" min="0" max="100" step="5" value="' + prog + '">' +
          '<div class="range-ends"><span>0%</span><span>100%</span></div></div>' +
        '<div class="field span2"><label for="fMemo">설명 / 메모</label><textarea id="fMemo" name="memo" class="input" rows="3" maxlength="2000" placeholder="업무 범위 · 참고사항">' + esc(t.memo) + '</textarea></div>' +
      '</div>' +
      modalFoot(editing, 'task', t.id) +
    '</form>';
    openModal('task', html, { title: editing ? '업무 수정' : '업무 추가' });
  }
  function saveTask(id, form) {
    var fd = new FormData(form);
    var title = fdStr(fd, 'title');
    if (!title) { toast('업무 제목을 입력해 주세요'); return; }
    var t = id ? findById(state.tasks, id) : null;
    var editing = !!t;
    var now = Date.now();
    if (!t) { t = { id: uid('tsk'), createdAt: now, completedAt: '', prevProgress: null, progress: 0 }; state.tasks.push(t); }
    var wasDone = editing ? (t.status === 'done') : false;
    var oldProg = Number(t.progress) || 0;
    var newStatus = TASK_STATUS[fdStr(fd, 'status')] ? fdStr(fd, 'status') : 'todo';
    var prog = clampInt(fdStr(fd, 'progress'), 0, 100);
    t.title = title.slice(0, 120);
    t.category = fdStr(fd, 'category').slice(0, 60);
    t.owner = fdStr(fd, 'owner').slice(0, 60);
    t.priority = PRIORITY[fdStr(fd, 'priority')] ? fdStr(fd, 'priority') : 'normal';
    t.startDate = isYmd(fdStr(fd, 'startDate')) ? fdStr(fd, 'startDate') : '';
    t.dueDate = isYmd(fdStr(fd, 'dueDate')) ? fdStr(fd, 'dueDate') : '';
    t.memo = fdStr(fd, 'memo').slice(0, 2000);
    if (newStatus === 'done') {
      if (!wasDone) t.prevProgress = oldProg < 100 ? oldProg : null;
      t.status = 'done';
      t.progress = 100;
      if (!wasDone || !t.completedAt) t.completedAt = todayStr();
    } else {
      t.status = newStatus;
      t.progress = (prog >= 100) ? 90 : prog;
      t.completedAt = '';
    }
    t.updatedAt = now;
    closeModal();
    afterEdit();
    toast(editing ? '업무를 수정했어요' : '✅ 업무를 등록했어요');
  }
  function setTaskDone(t, done) {
    var now = Date.now();
    if (done) {
      if (t.status !== 'done') t.prevProgress = (t.progress < 100) ? t.progress : null;
      t.status = 'done';
      t.progress = 100;
      if (!t.completedAt) t.completedAt = todayStr();
    } else {
      t.status = 'doing';
      t.progress = (typeof t.prevProgress === 'number' && t.prevProgress >= 0 && t.prevProgress < 100) ? t.prevProgress : 80;
      t.completedAt = '';
    }
    t.updatedAt = now;
  }
  function applyTaskProgress(t, p) {
    p = clampInt(p, 0, 100);
    if (p >= 100) { setTaskDone(t, true); return; }
    if (t.status === 'done') { t.status = 'doing'; t.completedAt = ''; }
    if (p > 0 && t.status === 'todo') t.status = 'doing';
    t.progress = p;
    t.updatedAt = Date.now();
  }
  function toggleTaskDone(id) {
    var t = findById(state.tasks, id); if (!t) return;
    if (t.status === 'done') {
      setTaskDone(t, false);
      toast('↩ 완료를 취소했어요 · ' + t.title);
    } else {
      setTaskDone(t, true);
      addLog('task', t.id, t.title, '업무를 완료 처리했어요', 100);
      toast('✅ 완료: ' + t.title);
    }
    afterEdit();
  }

  /* ---------- 이슈 ---------- */
  function openIssueModal(id) {
    var it = id ? findById(state.issues, id) : null;
    var editing = !!it;
    if (!it) it = { id: '', title: '', severity: 'normal', status: 'open', foundDate: todayStr(), targetDate: '', owner: '', cause: '', impact: '', plan: '', resolvedAt: '' };
    var html = '<form id="modalForm" data-form="issue" data-id="' + esc(it.id) + '" autocomplete="off">' +
      '<div class="form-grid">' +
        '<div class="field span2"><label for="fTitle">이슈 제목 <span class="req">*</span></label><input id="fTitle" name="title" class="input" required maxlength="120" value="' + esc(it.title) + '" placeholder="예: 거래처 정산 금액 불일치"></div>' +
        '<div class="field"><label for="fSev">심각도</label><select id="fSev" name="severity" class="input">' + opts(PRIORITY, PRIORITY_ORDER, it.severity) + '</select></div>' +
        '<div class="field"><label for="fIStatus">상태</label><select id="fIStatus" name="status" class="input">' + opts(ISSUE_STATUS, ISSUE_STATUS_ORDER, it.status) + '</select></div>' +
        '<div class="field"><label for="fFound">발견일</label><input id="fFound" type="date" name="foundDate" class="input" value="' + esc(it.foundDate) + '"></div>' +
        '<div class="field"><label for="fTarget">목표 해결일 (D-day)</label><input id="fTarget" type="date" name="targetDate" class="input" value="' + esc(it.targetDate) + '"></div>' +
        '<div class="field span2"><label for="fOwner">담당 / 관련자</label><input id="fOwner" name="owner" class="input" maxlength="120" value="' + esc(it.owner) + '" placeholder="예: 이하은 · 관리팀"></div>' +
        '<div class="field span2"><label for="fCause">원인</label><textarea id="fCause" name="cause" class="input" rows="2" maxlength="1000" placeholder="왜 생겼나요?">' + esc(it.cause) + '</textarea></div>' +
        '<div class="field span2"><label for="fImpact">영향도</label><textarea id="fImpact" name="impact" class="input" rows="2" maxlength="1000" placeholder="무엇에 얼마나 영향을 주나요?">' + esc(it.impact) + '</textarea></div>' +
        '<div class="field span2"><label for="fPlan">대응 계획 / 조치 내용</label><textarea id="fPlan" name="plan" class="input" rows="3" maxlength="1000" placeholder="어떻게 조치할까요?">' + esc(it.plan) + '</textarea></div>' +
      '</div>' +
      modalFoot(editing, 'issue', it.id) +
    '</form>';
    openModal('issue', html, { title: editing ? '이슈 수정' : '이슈 추가' });
  }
  function applyIssueStatus(it, newStatus) {
    if (!ISSUE_STATUS[newStatus]) return;
    if (newStatus === 'resolved') { if (!it.resolvedAt) it.resolvedAt = todayStr(); }
    else it.resolvedAt = '';
    it.status = newStatus;
    it.updatedAt = Date.now();
  }
  function saveIssue(id, form) {
    var fd = new FormData(form);
    var title = fdStr(fd, 'title');
    if (!title) { toast('이슈 제목을 입력해 주세요'); return; }
    var it = id ? findById(state.issues, id) : null;
    var editing = !!it;
    var now = Date.now();
    if (!it) { it = { id: uid('iss'), createdAt: now, resolvedAt: '' }; state.issues.push(it); }
    var newStatus = ISSUE_STATUS[fdStr(fd, 'status')] ? fdStr(fd, 'status') : 'open';
    it.title = title.slice(0, 120);
    it.severity = PRIORITY[fdStr(fd, 'severity')] ? fdStr(fd, 'severity') : 'normal';
    it.foundDate = isYmd(fdStr(fd, 'foundDate')) ? fdStr(fd, 'foundDate') : todayStr();
    it.targetDate = isYmd(fdStr(fd, 'targetDate')) ? fdStr(fd, 'targetDate') : '';
    it.owner = fdStr(fd, 'owner').slice(0, 120);
    it.cause = fdStr(fd, 'cause').slice(0, 1000);
    it.impact = fdStr(fd, 'impact').slice(0, 1000);
    it.plan = fdStr(fd, 'plan').slice(0, 1000);
    if (newStatus === 'resolved') { if (!it.resolvedAt) it.resolvedAt = todayStr(); }
    else it.resolvedAt = '';
    it.status = newStatus;
    it.updatedAt = now;
    closeModal();
    afterEdit();
    toast(editing ? '이슈를 수정했어요' : '⚠️ 이슈를 등록했어요');
  }
  function toggleIssueResolved(id) {
    var it = findById(state.issues, id); if (!it) return;
    if (it.status === 'resolved') {
      applyIssueStatus(it, 'open');
      addLog('issue', it.id, it.title, '이슈를 다시 오픈했어요', null, '오픈');
      toast('↩ 이슈를 다시 오픈했어요');
    } else {
      applyIssueStatus(it, 'resolved');
      addLog('issue', it.id, it.title, '이슈를 해결 처리했어요 (해결일 ' + it.resolvedAt + ')', null, '해결');
      toast('✅ 이슈 해결: ' + it.title);
    }
    afterEdit();
  }

  /* ---------- 반복업무 ---------- */
  function updateRecurCycleFields(resetFromDate) {
    var form = $('modalForm'); if (!form || form.getAttribute('data-form') !== 'recurring') return;
    var cycle = form.elements.cycle.value;
    var showWd = (cycle === 'weekly' || cycle === 'biweekly');
    var showDay = (cycle === 'monthly' || cycle === 'quarterly');
    var showYear = (cycle === 'yearly');
    var wdWrap = $('rWeekdayWrap'), dayWrap = $('rDayWrap'), yearWrap = $('rYearWrap');
    if (wdWrap) wdWrap.hidden = !showWd;
    if (dayWrap) dayWrap.hidden = !showDay;
    if (yearWrap) yearWrap.hidden = !showYear;
    if (resetFromDate) {
      var nd = parseYmd(form.elements.nextDate.value) || new Date();
      if (showWd && form.elements.weekday) form.elements.weekday.value = String(nd.getDay());
      if (showDay && form.elements.day) form.elements.day.value = String(nd.getDate());
      if (showYear) {
        if (form.elements.yMonth) form.elements.yMonth.value = String(nd.getMonth() + 1);
        if (form.elements.yDay) form.elements.yDay.value = String(nd.getDate());
      }
    }
  }
  function openRecurringModal(id) {
    var r = id ? findById(state.recurring, id) : null;
    var editing = !!r;
    var today = todayStr();
    if (!r) {
      var td = parseYmd(today) || new Date();
      r = { id: '', title: '', cycle: 'weekly', detail: { weekday: td.getDay() }, owner: '', category: '', nextDate: today, memo: '', history: [] };
    }
    var nd = parseYmd(r.nextDate) || new Date();
    var det = r.detail || {};
    var wd = (typeof det.weekday === 'number') ? det.weekday : nd.getDay();
    var day = det.day || nd.getDate();
    var month = det.month || (nd.getMonth() + 1);
    var wdOpts = WEEKDAYS.map(function (w, i) { return '<option value="' + i + '"' + (i === wd ? ' selected' : '') + '>' + w + '요일</option>'; }).join('');
    var dayOpts = '';
    for (var i = 1; i <= 31; i++) dayOpts += '<option value="' + i + '"' + (i === day ? ' selected' : '') + '>' + i + '일</option>';
    var monOpts = '';
    for (var m = 1; m <= 12; m++) monOpts += '<option value="' + m + '"' + (m === month ? ' selected' : '') + '>' + m + '월</option>';
    var cycOpts = CYCLE_ORDER.map(function (c) { return '<option value="' + c + '"' + (c === r.cycle ? ' selected' : '') + '>' + CYCLES[c] + '</option>'; }).join('');
    var html = '<form id="modalForm" data-form="recurring" data-id="' + esc(r.id) + '" autocomplete="off">' +
      '<div class="form-grid">' +
        '<div class="field span2"><label for="fTitle">반복업무 제목 <span class="req">*</span></label><input id="fTitle" name="title" class="input" required maxlength="120" value="' + esc(r.title) + '" placeholder="예: 주간 업무 보고 제출"></div>' +
        '<div class="field"><label for="fRCycle">주기</label><select id="fRCycle" name="cycle" class="input">' + cycOpts + '</select></div>' +
        '<div class="field"><label for="fRNext">다음 예정일 <span class="req">*</span></label><input id="fRNext" type="date" name="nextDate" class="input" required value="' + esc(r.nextDate) + '"></div>' +
        '<div class="field" id="rWeekdayWrap"><label for="fRWeekday">요일 기준</label><select id="fRWeekday" name="weekday" class="input">' + wdOpts + '</select></div>' +
        '<div class="field" id="rDayWrap"><label for="fRDay">일자 기준</label><select id="fRDay" name="day" class="input">' + dayOpts + '</select></div>' +
        '<div class="field" id="rYearWrap"><label for="fRMonth">월 / 일 기준</label><div class="join"><select id="fRMonth" name="yMonth" class="input" aria-label="월">' + monOpts + '</select><select name="yDay" class="input" aria-label="일">' + dayOpts + '</select></div></div>' +
        '<div class="field"><label for="fOwner">담당</label><input id="fOwner" name="owner" class="input" maxlength="60" value="' + esc(r.owner) + '" placeholder="예: 이하은 · 팀 전원"></div>' +
        '<div class="field"><label for="fCat">카테고리</label><input id="fCat" name="category" class="input" maxlength="60" value="' + esc(r.category) + '" placeholder="예: 보고 · 관리"></div>' +
        '<div class="field span2"><label for="fMemo">메모</label><textarea id="fMemo" name="memo" class="input" rows="2" maxlength="1000" placeholder="진행 방법 · 주의사항">' + esc(r.memo) + '</textarea></div>' +
      '</div>' +
      modalFoot(editing, 'recurring', r.id) +
    '</form>';
    openModal('recurring', html, { title: editing ? '반복업무 수정' : '반복업무 추가' });
    updateRecurCycleFields(false);
  }
  function saveRecurring(id, form) {
    var fd = new FormData(form);
    var title = fdStr(fd, 'title');
    if (!title) { toast('반복업무 제목을 입력해 주세요'); return; }
    var r = id ? findById(state.recurring, id) : null;
    var editing = !!r;
    var now = Date.now();
    if (!r) { r = { id: uid('rec'), createdAt: now, history: [] }; state.recurring.push(r); }
    var cycle = CYCLES[fdStr(fd, 'cycle')] ? fdStr(fd, 'cycle') : 'weekly';
    var nextDate = isYmd(fdStr(fd, 'nextDate')) ? fdStr(fd, 'nextDate') : todayStr();
    var detail = {};
    if (cycle === 'weekly' || cycle === 'biweekly') detail.weekday = clampInt(fdStr(fd, 'weekday'), 0, 6);
    else if (cycle === 'monthly' || cycle === 'quarterly') detail.day = clampInt(fdStr(fd, 'day'), 1, 31);
    else if (cycle === 'yearly') { detail.month = clampInt(fdStr(fd, 'yMonth'), 1, 12); detail.day = clampInt(fdStr(fd, 'yDay'), 1, 31); }
    r.title = title.slice(0, 120);
    r.cycle = cycle;
    r.detail = detail;
    r.nextDate = nextDate;
    r.owner = fdStr(fd, 'owner').slice(0, 60);
    r.category = fdStr(fd, 'category').slice(0, 60);
    r.memo = fdStr(fd, 'memo').slice(0, 1000);
    r.updatedAt = now;
    closeModal();
    afterEdit();
    toast(editing ? '반복업무를 수정했어요' : '🔁 반복업무를 등록했어요');
  }
  function completeRecurring(id) {
    var r = findById(state.recurring, id); if (!r) return;
    var prev = r.nextDate;
    var now = Date.now();
    r.nextDate = advanceRecurringDate(prev, r.cycle, r.detail);
    if (!Array.isArray(r.history)) r.history = [];
    r.history.push({ id: uid('h'), at: now, date: todayStr(), from: prev });
    r.updatedAt = now;
    afterEdit();
    toast('✅ 완료! 다음 예정일 ' + r.nextDate + ' (' + cycleLabel(r) + ')');
  }
  function undoRecurring(id) {
    var r = findById(state.recurring, id); if (!r || !r.history || !r.history.length) return;
    var idx = 0;
    for (var i = 1; i < r.history.length; i++) {
      if ((r.history[i].at || 0) > (r.history[idx].at || 0)) idx = i;
    }
    var entry = r.history.splice(idx, 1)[0];
    if (entry && entry.from) r.nextDate = entry.from;
    r.updatedAt = Date.now();
    afterEdit();
    toast('↩ 마지막 완료를 되돌렸어요 · 다음 예정일 ' + r.nextDate);
  }

  /* ---------- 빠른 로그 ---------- */
  function openLogModal(kind, id) {
    var item = null;
    if (kind === 'task') item = findById(state.tasks, id);
    else if (kind === 'issue') item = findById(state.issues, id);
    else if (kind === 'schedule') item = findById(state.schedules, id);
    if (!item) return;
    var html = '<form id="modalForm" data-form="quicklog" data-kind="' + kind + '" data-id="' + esc(id) + '" autocomplete="off">' +
      '<p class="confirm-msg" style="margin-bottom:12px"><b>' + esc(item.title) + '</b></p>' +
      '<div class="form-grid">';
    if (kind === 'task') {
      var pv = clampInt(item.progress, 0, 100);
      html += '<div class="field span2"><label for="qlProg">진행률 <output id="qlProgVal" class="prog-out">' + pv + '%</output></label>' +
        '<input id="qlProg" type="range" name="progress" min="0" max="100" step="5" value="' + pv + '">' +
        '<div class="range-ends"><span>0%</span><span>100%</span></div></div>';
    } else if (kind === 'issue') {
      html += '<div class="field span2"><label for="qlStatus">이슈 상태</label><select id="qlStatus" name="status" class="input">' + opts(ISSUE_STATUS, ISSUE_STATUS_ORDER, item.status) + '</select></div>';
    }
    html += '<div class="field span2"><label for="qlText">진행상황 코멘트</label><textarea id="qlText" name="text" class="input" rows="3" maxlength="1000" placeholder="오늘 진행한 내용 · 다음 계획"></textarea></div>' +
      '</div>' +
      '<div class="modal-foot"><span class="sp"></span>' +
        '<button type="button" class="btn" data-act="close-modal">취소</button>' +
        '<button type="submit" class="btn btn-primary">' + icon('check', 14) + ' 로그 기록</button>' +
      '</div></form>';
    openModal('quicklog', html, { title: (kind === 'task' ? '업무' : kind === 'issue' ? '이슈' : '일정') + ' 진행상황 기록' });
  }
  function saveQuickLog(kind, id, form) {
    var fd = new FormData(form);
    var text = fdStr(fd, 'text');
    if (kind === 'task') {
      var t = findById(state.tasks, id); if (!t) return;
      var p = clampInt(fdStr(fd, 'progress'), 0, 100);
      if (!text && p === t.progress) { toast('코멘트를 입력하거나 진행률을 바꿔 주세요'); return; }
      applyTaskProgress(t, p);
      addLog('task', t.id, t.title, text || ('진행률을 ' + p + '%로 업데이트했어요'), p);
      closeModal(); afterEdit(); toast('📝 진행상황을 기록했어요 · ' + p + '%');
    } else if (kind === 'issue') {
      var it = findById(state.issues, id); if (!it) return;
      var st = ISSUE_STATUS[fdStr(fd, 'status')] ? fdStr(fd, 'status') : it.status;
      if (!text && st === it.status) { toast('코멘트를 입력하거나 상태를 바꿔 주세요'); return; }
      applyIssueStatus(it, st);
      addLog('issue', it.id, it.title, text || ('상태를 ' + ISSUE_STATUS[st].label + '(으)로 변경했어요'), null, ISSUE_STATUS[st].label);
      closeModal(); afterEdit(); toast('📝 진행상황을 기록했어요');
    } else if (kind === 'schedule') {
      var s = findById(state.schedules, id); if (!s) return;
      if (!text) { toast('진행상황 코멘트를 입력해 주세요'); return; }
      addLog('schedule', s.id, s.title, text, null);
      closeModal(); afterEdit(); toast('📝 진행상황을 기록했어요');
    }
  }
  function deleteEntity(entity, id) {
    var listName = entity === 'schedule' ? 'schedules' : entity === 'task' ? 'tasks' : entity === 'issue' ? 'issues' : 'recurring';
    var list = state[listName];
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) { list.splice(i, 1); return true; }
    }
    return false;
  }

  /* ---------- 진행상황 탭의 기록 폼 ---------- */
  function submitComposer() {
    var kind = ui.comp.kind;
    var textEl = $('compText');
    var text = textEl ? textEl.value.trim() : str(ui.comp.text).trim();
    if (kind === 'memo') {
      if (!text) { toast('메모 내용을 입력해 주세요'); return; }
      addLog('memo', '', '', text, null);
      ui.comp.text = '';
      afterEdit();
      toast('📝 메모를 기록했어요');
      return;
    }
    if (kind === 'task') {
      var t = findById(state.tasks, ui.comp.refId);
      if (!t) { toast('업무를 선택해 주세요'); return; }
      var p = (ui.comp.progress == null) ? t.progress : clampInt(ui.comp.progress, 0, 100);
      if (!text && p === t.progress) { toast('코멘트를 입력하거나 진행률을 바꿔 주세요'); return; }
      applyTaskProgress(t, p);
      addLog('task', t.id, t.title, text || ('진행률을 ' + p + '%로 업데이트했어요'), p);
      ui.comp.text = '';
      ui.comp.progress = null;
      afterEdit();
      toast('📝 진행상황을 등록했어요 · 진행률 ' + p + '%');
      return;
    }
    if (kind === 'issue') {
      var it = findById(state.issues, ui.comp.refId);
      if (!it) { toast('이슈를 선택해 주세요'); return; }
      var sel = $('compIssueStatus');
      var st = sel ? sel.value : it.status;
      if (!ISSUE_STATUS[st]) st = it.status;
      if (!text && st === it.status) { toast('코멘트를 입력하거나 상태를 바꿔 주세요'); return; }
      applyIssueStatus(it, st);
      addLog('issue', it.id, it.title, text || ('상태를 ' + ISSUE_STATUS[st].label + '(으)로 변경했어요'), null, ISSUE_STATUS[st].label);
      ui.comp.text = '';
      afterEdit();
      toast('📝 진행상황을 등록했어요 · ' + ISSUE_STATUS[st].label);
    }
  }

  /* ============================================================
     설정 · 백업 · 내보내기 · 인쇄
     ============================================================ */
  function openSettingsModal() {
    var html =
      '<div class="set-sec">' +
        '<h4>실시간 동기화</h4>' +
        '<div class="sync-card" id="syncCardState"></div>' +
        '<div class="board-row"><span class="set-label" style="margin:0">보드 코드</span><code id="setBoardCode">' + esc(sync.boardId) + '</code>' +
          '<button type="button" class="btn btn-sm" data-act="copy-board">복사</button>' +
          '<button type="button" class="btn btn-sm" data-act="copy-link">' + icon('link', 13) + ' 링크 복사</button></div>' +
        '<div class="set-row"><label class="set-label" for="setBoardInput">다른 보드로 이동 (같은 코드를 PC·폰에서 열면 함께 써요)</label>' +
          '<div class="join"><input id="setBoardInput" class="input" placeholder="wrk_..." value="' + esc(sync.boardId) + '" autocomplete="off" spellcheck="false">' +
          '<button type="button" class="btn btn-sm" data-act="apply-board">이동</button></div></div>' +
        '<button type="button" class="btn btn-sm" data-act="new-board">' + icon('plus', 13) + ' 새 보드 만들기</button>' +
        '<label class="switch-row"><input type="checkbox" id="setLocalOnly"' + (sync.localOnly ? ' checked' : '') + '><span>동기화 끄고 <b>로컬 전용 모드</b>로 쓰기</span></label>' +
        '<p class="set-help">로컬 모드에서는 이 브라우저(localStorage)에만 저장돼요. 회사 보안망에서 Firebase가 막히거나 데이터를 외부에 올리고 싶지 않을 때도 그대로 쓸 수 있어요.</p>' +
      '</div>' +
      '<div class="set-sec">' +
        '<h4>백업 · 내보내기</h4>' +
        '<div class="btn-row">' +
          '<button type="button" class="btn btn-sm" data-act="export-json">' + icon('download', 13) + ' JSON 내보내기</button>' +
          '<button type="button" class="btn btn-sm" data-act="import-json">' + icon('upload', 13) + ' JSON 가져오기</button>' +
          '<button type="button" class="btn btn-sm" data-act="export-csv">' + icon('download', 13) + ' 업무 목록 CSV</button>' +
          '<button type="button" class="btn btn-sm" data-act="print-report">' + icon('printer', 13) + ' 인쇄 · PDF 보고서</button>' +
        '</div>' +
      '</div>' +
      '<div class="set-sec">' +
        '<h4>데이터</h4>' +
        '<div class="btn-row">' +
          '<button type="button" class="btn btn-sm" data-act="fill-example">✨ 예시 데이터 다시 채우기</button>' +
          '<button type="button" class="btn btn-sm btn-danger" data-act="start-empty">빈 보드로 시작</button>' +
        '</div>' +
        '<p class="set-help">예시 데이터는 실제 회사 정보가 아닌 중립적인 샘플이에요. 모든 기록은 이 브라우저와 보드(Firebase 경로 planners/' + esc(sync.boardId) + ')에 저장돼요.</p>' +
      '</div>';
    openModal('settings', html, { title: '설정 · 백업 · 동기화', wide: true });
    updateSyncPanelState();
  }
  function switchBoard(rawId, opts) {
    opts = opts || {};
    var id = cleanBoardId(rawId);
    if (!id) { toast('보드 코드를 확인해 주세요 (영문 소문자·숫자·_·-)'); return; }
    detachSync();
    try { localStorage.setItem(BOARD_KEY, id); } catch (e) { /* 무시 */ }
    sync.boardId = id;
    sync.seenTs = 0;
    var local = loadLocal();
    hadLocalState = !!local;
    if (local) state = normalize(local);
    else if (opts.fresh) { state = emptyState(); state.updatedAt = Date.now(); writeLocal(); }
    else { state = buildExampleData(); writeLocal(); }
    try { history.replaceState(null, '', location.pathname + '?b=' + encodeURIComponent(id)); } catch (e) { /* 무시 */ }
    render();
    if (sync.localOnly) setSyncStatus('local'); else startSync();
    if (modalState.type === 'settings') openSettingsModal();
    toast('보드 ' + id + '로 이동했어요');
  }
  function downloadFile(content, name, mime) {
    var blob = new Blob([content], { type: mime });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) { /* 무시 */ } }, 1500);
  }
  function compactStamp() {
    var d = new Date();
    return '' + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate());
  }
  function exportJson() {
    var payload = { app: APP_ID, v: DATA_VERSION, exportedAt: new Date().toISOString(), boardId: sync.boardId, data: state };
    downloadFile(JSON.stringify(payload, null, 2), 'work-manager-backup-' + compactStamp() + '.json', 'application/json');
    toast('💾 JSON 백업 파일을 내려받았어요');
  }
  function csvCell(v) {
    v = String(v == null ? '' : v);
    if (/[",\n\r]/.test(v)) v = '"' + v.replace(/"/g, '""') + '"';
    return v;
  }
  function exportCsv() {
    var headers = ['제목', '카테고리', '담당자', '우선순위', '상태', '시작일', '마감일', 'D-day', '진행률(%)', '설명'];
    var rows = state.tasks.map(function (t) {
      var dd = ddayOf(t.dueDate);
      return [t.title, t.category, t.owner, (PRIORITY[t.priority] || PRIORITY.normal).label, (TASK_STATUS[t.status] || TASK_STATUS.todo).label, t.startDate, t.dueDate, dd ? dd.text : '', t.progress, t.memo];
    });
    var csv = '\uFEFF' + [headers].concat(rows).map(function (r) { return r.map(csvCell).join(','); }).join('\r\n');
    downloadFile(csv, 'work-manager-tasks-' + compactStamp() + '.csv', 'text/csv;charset=utf-8');
    toast('📄 업무 목록 CSV를 내려받았어요');
  }
  function onImportFile(e) {
    var file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var parsed = JSON.parse(String(reader.result));
        var data = (parsed && typeof parsed === 'object' && parsed.data) ? parsed.data : parsed;
        var valid = data && typeof data === 'object' && (Array.isArray(data.tasks) || Array.isArray(data.schedules) || Array.isArray(data.issues) || Array.isArray(data.recurring));
        if (!valid) throw new Error('format');
        openConfirm('JSON 가져오기', '현재 데이터를 "' + file.name + '" 파일의 내용으로 바꿉니다. 계속할까요?', '가져오기', false, function () {
          state = normalize(data);
          state.updatedAt = Date.now();
          afterEdit();
          toast('📥 JSON 백업을 가져왔어요');
        });
      } catch (err) {
        toast('JSON 파일을 읽지 못했어요. 이 앱에서 내보낸 백업 파일인지 확인해 주세요.');
      }
    };
    reader.readAsText(file);
  }

  /* ---------- 인쇄 · PDF 보고서 ---------- */
  function prTable(headers, rows, emptyText) {
    if (!rows.length) return '<p class="pr-empty">' + esc(emptyText || '해당 없음') + '</p>';
    return '<table class="pr-table"><thead><tr>' + headers.map(function (h) { return '<th>' + esc(h) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      rows.map(function (r) {
        return '<tr>' + r.map(function (c) { return '<td>' + esc(c == null ? '' : c) + '</td>'; }).join('') + '</tr>';
      }).join('') +
      '</tbody></table>';
  }
  function buildPrintReport() {
    var el = $('printReport');
    if (!el || !state) return;
    var today = todayStr();
    var now = new Date();
    var openTasks = state.tasks.filter(isTaskOpen);
    var overdue = openTasks.filter(function (t) { return isYmd(t.dueDate) && t.dueDate < today; });
    var dueTodayTasks = openTasks.filter(function (t) { return t.dueDate === today; });
    var avg = avgProgress();
    var rs = recurringStats();
    var openIssues = state.issues.filter(isIssueOpen);

    var dueRows = openTasks.filter(function (t) { return isYmd(t.dueDate); })
      .sort(function (a, b) { return a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : 0; })
      .slice(0, 20).map(function (t) {
        var dd = ddayOf(t.dueDate);
        return [t.title, t.category || '-', t.owner || '-', t.dueDate, dd ? dd.text : '', (TASK_STATUS[t.status] || TASK_STATUS.todo).label, t.progress + '%'];
      });
    var schedRows = state.schedules.filter(function (s) { return s.date >= today && !s.done; })
      .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; })
      .slice(0, 15).map(function (s) {
        return [s.date, s.allDay ? '종일' : ((s.start || '') + (s.end ? '–' + s.end : '')), (SCHED_TYPES[s.type] || SCHED_TYPES.etc).label, s.title, s.location || '-', s.attendees || '-'];
      });
    var issueRows = openIssues.slice()
      .sort(function (a, b) { return (PRIORITY[a.severity] || PRIORITY.normal).rank - (PRIORITY[b.severity] || PRIORITY.normal).rank; })
      .map(function (it) {
        var dd = ddayOf(it.targetDate);
        return [(PRIORITY[it.severity] || PRIORITY.normal).label, it.title, it.owner || '-', it.targetDate || '미정', dd ? dd.text : '-', (ISSUE_STATUS[it.status] || ISSUE_STATUS.open).label, it.plan || it.cause || '-'];
      });
    var recRows = state.recurring.slice()
      .sort(function (a, b) { return a.nextDate < b.nextDate ? -1 : 1; })
      .map(function (r) {
        return [r.title, cycleLabel(r), r.nextDate, r.owner || '-', r.category || '-', String((r.history || []).length)];
      });
    var logHtml = state.logs.slice(0, 15).map(function (l) {
      var k = LOG_KINDS[l.kind] || LOG_KINDS.memo;
      return '<li><span class="pr-log-time">' + esc(fmtLogTime(l.at)) + ' · ' + k.label + '</span><b>' + esc(l.refTitle || '') + '</b> ' +
        esc(l.text || '') + (l.progress != null ? ' (' + l.progress + '%)' : '') + '</li>';
    }).join('');

    el.innerHTML =
      '<div class="pr-head"><p class="pr-eyebrow">WORK REPORT</p><h1>회사 업무 현황 보고서</h1>' +
        '<p class="pr-date">' + esc(fmtKoDate(today)) + ' ' + pad2(now.getHours()) + ':' + pad2(now.getMinutes()) + ' 기준 · 보드 ' + esc(sync.boardId) + '</p></div>' +
      '<div class="pr-kpis">' +
        '<div class="pr-kpi"><span>오늘 마감·지연</span><b>' + (overdue.length + dueTodayTasks.length) + '</b><small>지연 ' + overdue.length + ' · 오늘 ' + dueTodayTasks.length + '</small></div>' +
        '<div class="pr-kpi"><span>진행 중 업무</span><b>' + state.tasks.filter(function (t) { return t.status === 'doing'; }).length + '</b><small>전체 ' + state.tasks.length + '건</small></div>' +
        '<div class="pr-kpi"><span>미해결 이슈</span><b>' + openIssues.length + '</b><small>전체 ' + state.issues.length + '건</small></div>' +
        '<div class="pr-kpi"><span>반복업무(이번 주)</span><b>' + rs.weekPct + '%</b><small>' + rs.doneWeek + '/' + rs.totalWeek + ' 완료</small></div>' +
        '<div class="pr-kpi"><span>평균 진행률</span><b>' + (avg == null ? 0 : avg) + '%</b><small>미완료 업무 기준</small></div>' +
      '</div>' +
      '<h2>1. 마감 임박 · 지연 업무</h2>' + prTable(['업무', '카테고리', '담당', '마감일', 'D-day', '상태', '진행률'], dueRows, '등록된 마감 업무가 없습니다.') +
      '<h2>2. 다가오는 주요 일정</h2>' + prTable(['날짜', '시간', '유형', '일정', '장소', '참석자'], schedRows, '다가오는 일정이 없습니다.') +
      '<p class="pr-note">할 일에 마감일(D-day)을 등록한 업무는 중복 없이 위 1번 「마감 임박 · 지연 업무」 표에 함께 정리됩니다.</p>' +
      '<h2>3. 미해결 이슈</h2>' + prTable(['심각도', '이슈', '담당', '목표 해결일', 'D-day', '상태', '대응 계획'], issueRows, '미해결 이슈가 없습니다.') +
      '<h2>4. 주기별 반복업무</h2>' + prTable(['반복업무', '주기', '다음 예정일', '담당', '카테고리', '완료 횟수'], recRows, '등록된 반복업무가 없습니다.') +
      '<h2>5. 최근 진행상황</h2>' + (logHtml ? '<ul class="pr-log">' + logHtml + '</ul>' : '<p class="pr-empty">기록된 진행상황이 없습니다.</p>') +
      '<p class="pr-foot">회사 업무관리(Work Manager)에서 자동 생성한 보고서입니다. · 인쇄 대화상자에서 "PDF로 저장"을 선택하면 PDF 파일로 보관할 수 있어요.</p>';
  }
  function printReport() {
    buildPrintReport();
    try { window.print(); } catch (e) { /* 무시 */ }
  }

  /* ============================================================
     이벤트 처리
     ============================================================ */
  function setView(v) {
    if (VIEWS.indexOf(v) < 0) return;
    ui.view = v;
    try { localStorage.setItem(VIEW_KEY, v); } catch (e) { /* 무시 */ }
    render();
    try { window.scrollTo(0, 0); } catch (e) { /* 무시 */ }
  }
  function shiftMonth(delta) {
    var d = new Date(ui.calYear, ui.calMonth + delta, 1);
    ui.calYear = d.getFullYear();
    ui.calMonth = d.getMonth();
    renderView();
  }
  function onDocumentClick(e) {
    var t = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
    if (!t) return;
    var act = t.getAttribute('data-act');
    var id = t.getAttribute('data-id') || '';
    switch (act) {
      case 'go-view': setView(t.getAttribute('data-view')); break;
      case 'open-quick-add': openQuickAdd(); break;
      case 'settings': openSettingsModal(); break;
      case 'close-modal': closeModal(); break;
      case 'confirm-ok': {
        var fn = pendingConfirm;
        closeModal();
        if (typeof fn === 'function') fn();
        break;
      }
      case 'new-schedule':
        if (modalState.type === 'quickadd') closeModal();
        openScheduleModal(null, t.getAttribute('data-date'));
        break;
      case 'new-task':
        if (modalState.type === 'quickadd') closeModal();
        openTaskModal(null, { status: t.getAttribute('data-status') || 'todo' });
        break;
      case 'new-issue':
        if (modalState.type === 'quickadd') closeModal();
        openIssueModal(null);
        break;
      case 'new-recurring':
        if (modalState.type === 'quickadd') closeModal();
        openRecurringModal(null);
        break;
      case 'edit-schedule': openScheduleModal(id); break;
      case 'edit-task': openTaskModal(id); break;
      case 'edit-issue': openIssueModal(id); break;
      case 'edit-recurring': openRecurringModal(id); break;
      case 'toggle-task': toggleTaskDone(id); break;
      case 'toggle-schedule': toggleScheduleDone(id); break;
      case 'toggle-issue': toggleIssueResolved(id); break;
      case 'complete-recurring': completeRecurring(id); break;
      case 'undo-recurring': undoRecurring(id); break;
      case 'toggle-history': ui.openHist[id] = !ui.openHist[id]; renderView(); break;
      case 'task-log': openLogModal('task', id); break;
      case 'issue-log': openLogModal('issue', id); break;
      case 'sched-log': openLogModal('schedule', id); break;
      case 'delete-entity': {
        var ent = t.getAttribute('data-entity') || '';
        var label = { schedule: '일정', task: '업무', issue: '이슈', recurring: '반복업무' }[ent] || '항목';
        (function (entity, targetId, lb) {
          openConfirm(lb + ' 삭제', '이 ' + lb + '을(를) 삭제할까요? 삭제한 내용은 되돌릴 수 없어요.', '삭제', true, function () {
            var ok = deleteEntity(entity, targetId);
            afterEdit();
            toast(ok ? lb + '을(를) 삭제했어요' : '이미 삭제된 항목이에요');
          });
        })(ent, id, label);
        break;
      }
      case 'task-view': ui.taskView = (t.getAttribute('data-mode') === 'kanban') ? 'kanban' : 'list'; renderView(); break;
      case 'toggle-task-overdue': ui.taskOverdue = !ui.taskOverdue; renderView(); break;
      case 'issue-mode': ui.issueMode = (t.getAttribute('data-mode') === 'all') ? 'all' : 'open'; renderView(); break;
      case 'log-filter': ui.logFilter = t.getAttribute('data-kind') || 'all'; renderView(); break;
      case 'sched-filter': ui.schedFilter = t.getAttribute('data-mode') || 'all'; ui.schedDate = ''; renderView(); break;
      case 'clear-date': ui.schedDate = ''; renderView(); break;
      case 'cal-prev': shiftMonth(-1); break;
      case 'cal-next': shiftMonth(1); break;
      case 'cal-today': {
        var nd = new Date();
        ui.calYear = nd.getFullYear();
        ui.calMonth = nd.getMonth();
        ui.schedDate = todayStr();
        renderView();
        break;
      }
      case 'sched-pick': {
        var ds = t.getAttribute('data-date') || '';
        ui.schedDate = (ui.schedDate === ds) ? '' : ds;
        renderView();
        break;
      }
      case 'comp-kind':
        ui.comp.kind = t.getAttribute('data-kind') || 'task';
        ui.comp.refId = '';
        ui.comp.progress = null;
        renderView();
        break;
      case 'copy-board': copyAny(sync.boardId, '보드 코드를 복사했어요'); break;
      case 'copy-link': copyAny(boardLink(), '보드 링크를 복사했어요 — 다른 기기에서 열면 같은 보드로 이어져요'); break;
      case 'apply-board': {
        var inp = $('setBoardInput');
        switchBoard(inp ? inp.value : '', {});
        break;
      }
      case 'new-board': switchBoard(makeBoardId(), { fresh: true }); break;
      case 'export-json': exportJson(); break;
      case 'import-json': {
        var fi = $('importFile');
        if (fi) fi.click();
        break;
      }
      case 'export-csv': exportCsv(); break;
      case 'print-report': printReport(); break;
      case 'fill-example':
        openConfirm('예시 데이터 다시 채우기', '지금 보드의 모든 일정·업무·이슈·반복업무·로그를 중립적인 예시 데이터로 바꿉니다. 계속할까요?', '예시로 채우기', false, function () {
          state = buildExampleData();
          afterEdit();
          toast('✨ 예시 데이터를 채웠어요');
        });
        break;
      case 'start-empty':
        openConfirm('빈 보드로 시작', '지금 보드의 모든 데이터를 지우고 빈 보드로 시작합니다. 되돌릴 수 없으니 필요하면 먼저 JSON 내보내기로 백업해 두세요.', '모두 지우고 시작', true, function () {
          state = emptyState();
          state.updatedAt = Date.now();
          afterEdit();
          setView('dashboard');
          toast('🧹 빈 보드로 시작했어요');
        });
        break;
      default: break;
    }
  }
  function onChange(e) {
    var el = e.target;
    if (!el || !el.id) return;
    var id = el.id;
    if (id === 'taskStatusSel') { ui.taskStatus = el.value; renderView(); }
    else if (id === 'taskPrioSel') { ui.taskPrio = el.value; renderView(); }
    else if (id === 'schedTypeSel') { ui.schedType = el.value; renderView(); }
    else if (id === 'issueSevSel') { ui.issueSev = el.value; renderView(); }
    else if (id === 'issueStatusSel') { ui.issueStatus = el.value; renderView(); }
    else if (id === 'compRef') { ui.comp.refId = el.value; ui.comp.progress = null; renderView(); }
    else if (id === 'setLocalOnly') { setLocalOnly(el.checked); }
    else if (id === 'fAllDay') { toggleScheduleTimeFields(); }
    else if (id === 'fRCycle' || id === 'fRNext') { updateRecurCycleFields(true); }
    else if (id === 'fTStatus') {
      var rng = $('fTProg'), out = $('fTProgOut');
      if (rng) {
        if (el.value === 'done') rng.value = 100;
        else if (Number(rng.value) >= 100) rng.value = 90;
        if (out) out.textContent = rng.value + '%';
      }
    }
  }
  function onInput(e) {
    var el = e.target;
    if (!el || !el.id) return;
    var id = el.id;
    if (id === 'taskSearch') { ui.taskSearch = el.value; ui.focusId = 'taskSearch'; renderView(); }
    else if (id === 'fTProg') { var out = $('fTProgOut'); if (out) out.textContent = el.value + '%'; }
    else if (id === 'qlProg') { var qo = $('qlProgVal'); if (qo) qo.textContent = el.value + '%'; }
    else if (id === 'compProg') { ui.comp.progress = Number(el.value); var co = $('compProgVal'); if (co) co.textContent = el.value + '%'; }
    else if (id === 'compText') { ui.comp.text = el.value; }
  }
  function onSubmit(e) {
    var form = e.target;
    if (!form) return;
    if (form.id === 'logComposer') { e.preventDefault(); submitComposer(); return; }
    if (form.id !== 'modalForm') return;
    e.preventDefault();
    var kind = form.getAttribute('data-form');
    var id = form.getAttribute('data-id') || '';
    if (kind === 'schedule') saveSchedule(id, form);
    else if (kind === 'task') saveTask(id, form);
    else if (kind === 'issue') saveIssue(id, form);
    else if (kind === 'recurring') saveRecurring(id, form);
    else if (kind === 'quicklog') saveQuickLog(form.getAttribute('data-kind') || '', id, form);
  }
  function onKeydown(e) {
    if (e.key === 'Escape' && $('modalBackdrop') && !$('modalBackdrop').hidden) closeModal();
  }

  /* ============================================================
     초기화
     ============================================================ */
  function init() {
    sync.localOnly = (function () { try { return localStorage.getItem(LOCAL_ONLY_KEY) === '1'; } catch (e) { return false; } })();
    sync.boardId = resolveBoardId();
    var local = loadLocal();
    hadLocalState = !!local;
    state = local ? normalize(local) : buildExampleData();
    if (!local) writeLocal();

    var savedView = '';
    try { savedView = localStorage.getItem(VIEW_KEY) || ''; } catch (e) { savedView = ''; }
    if (VIEWS.indexOf(savedView) >= 0) ui.view = savedView;

    var now = new Date();
    ui.calYear = now.getFullYear();
    ui.calMonth = now.getMonth();

    var badge = $('syncBadge');
    if (badge) badge.addEventListener('click', openSettingsModal);
    document.addEventListener('click', onDocumentClick);
    document.addEventListener('change', onChange);
    document.addEventListener('input', onInput);
    document.addEventListener('submit', onSubmit);
    document.addEventListener('keydown', onKeydown);
    var fi = $('importFile');
    if (fi) fi.addEventListener('change', onImportFile);
    var mb = $('modalBackdrop');
    if (mb) mb.addEventListener('click', function (e) { if (e.target === mb) closeModal(); });
    window.addEventListener('beforeprint', buildPrintReport);
    window.addEventListener('offline', function () {
      if (!sync.localOnly && sync.status === 'online') setSyncStatus('offline');
    });

    render();
    if (sync.localOnly) setSyncStatus('local');
    else startSync();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

})();
