'use strict';

const STORAGE_KEY = 'kuanglema_state_v1';
const DAY_LABELS = { 1: '周一', 2: '周二', 3: '周三', 4: '周四', 5: '周五', 6: '周六', 7: '周日' };
const RECORD_LABELS = { late: '迟到', early: '早退', absent: '缺课' };

const DEFAULT_TIME_SLOTS = [
  { id: 'slot1', label: '08:00-09:40', start: '08:00', end: '09:40' },
  { id: 'slot2', label: '10:00-11:40', start: '10:00', end: '11:40' },
  { id: 'slot3', label: '14:00-15:40', start: '14:00', end: '15:40' },
  { id: 'slot4', label: '16:00-17:40', start: '16:00', end: '17:40' },
  { id: 'slot5', label: '19:00-20:40', start: '19:00', end: '20:40' }
];

function uid(prefix = 'id') {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function createDefaultState() {
  const semId = 'sem_2026_spring';
  return {
    activeSemesterId: semId,
    currentWeek: 1,
    semesters: [
      {
        id: semId,
        name: '2026-2027 春季学期',
        totalWeeks: 16,
        archived: false,
        archivedAt: null,
        rules: {
          failRatio: 1 / 3,
          latePerAbsent: 3,
          showWeekend: false
        },
        timeSlots: DEFAULT_TIME_SLOTS.map((s) => ({ ...s })),
        courses: [
          {
            id: 'c_eng3',
            name: '大学英语3',
            location: '教428',
            teacher: '陈老师',
            dayOfWeek: 2,
            slotId: 'slot1',
            startWeek: 1,
            endWeek: 16,
            weekType: 'all',
            totalSessions: 16,
            maxAbsencesOverride: null
          },
          {
            id: 'c_design',
            name: '设计表现技法',
            location: '教513',
            teacher: '林老师',
            dayOfWeek: 2,
            slotId: 'slot2',
            startWeek: 1,
            endWeek: 16,
            weekType: 'all',
            totalSessions: 16,
            maxAbsencesOverride: null
          },
          {
            id: 'c_pe3',
            name: '体育3',
            location: '气膜馆',
            teacher: '王教练',
            dayOfWeek: 4,
            slotId: 'slot3',
            startWeek: 1,
            endWeek: 16,
            weekType: 'all',
            totalSessions: 16,
            maxAbsencesOverride: null
          },
          {
            id: 'c_media',
            name: '数字媒体概论',
            location: '教305',
            teacher: '周老师',
            dayOfWeek: 1,
            slotId: 'slot2',
            startWeek: 2,
            endWeek: 16,
            weekType: 'even',
            totalSessions: 8,
            maxAbsencesOverride: null
          },
          {
            id: 'c_history',
            name: '设计史论',
            location: '艺204',
            teacher: '张老师',
            dayOfWeek: 3,
            slotId: 'slot3',
            startWeek: 3,
            endWeek: 15,
            weekType: 'odd',
            totalSessions: 7,
            maxAbsencesOverride: null
          }
        ],
        records: [
          {
            id: 'r_demo_1',
            courseId: 'c_eng3',
            week: 1,
            dayOfWeek: 2,
            date: '2026-03-10',
            type: 'absent',
            createdAt: 1773100800000
          },
          {
            id: 'r_demo_2',
            courseId: 'c_pe3',
            week: 1,
            dayOfWeek: 4,
            date: '2026-03-05',
            type: 'absent',
            createdAt: 1772668800000
          },
          {
            id: 'r_demo_3',
            courseId: 'c_pe3',
            week: 1,
            dayOfWeek: 4,
            date: '2026-03-12',
            type: 'absent',
            createdAt: 1773273600000
          },
          {
            id: 'r_demo_4',
            courseId: 'c_pe3',
            week: 1,
            dayOfWeek: 4,
            date: '2026-03-19',
            type: 'late',
            createdAt: 1773878400000
          }
        ]
      }
    ]
  };
}

// ==================== PURE ATTENDANCE & PARSER LOGIC ====================

function isCourseActiveInWeek(course, week) {
  if (!course) return false;
  if (week < course.startWeek || week > course.endWeek) return false;
  if (course.weekType === 'odd') return week % 2 === 1;
  if (course.weekType === 'even') return week % 2 === 0;
  return true;
}

function calcMaxAllowedAbsences(course, rules) {
  if (course.maxAbsencesOverride !== null && course.maxAbsencesOverride !== undefined && course.maxAbsencesOverride !== '') {
    return Math.max(0, Number(course.maxAbsencesOverride) || 0);
  }
  const sessions = Math.max(1, Number(course.totalSessions) || 16);
  const ratio = Number(rules?.failRatio ?? (1 / 3));
  if (!ratio || ratio <= 0) return 3;
  // Strict < ratio rule (e.g. 16 * 1/3 = 5.33 -> ceil 6 - 1 = 5 max safe absences)
  return Math.max(0, Math.ceil(sessions * ratio) - 1);
}

function calcCourseStats(course, records, rules) {
  const courseRecords = (records || []).filter((r) => r.courseId === course.id);
  let late = 0;
  let early = 0;
  let absent = 0;
  for (const r of courseRecords) {
    if (r.type === 'late') late += 1;
    else if (r.type === 'early') early += 1;
    else if (r.type === 'absent') absent += 1;
  }
  const latePerAbsent = Number(rules?.latePerAbsent ?? 3);
  const convertedFromLate = latePerAbsent > 0 ? Math.floor((late + early) / latePerAbsent) : 0;
  const equivalentAbsences = absent + convertedFromLate;
  const maxAllowed = calcMaxAllowedAbsences(course, rules);
  const remainingSafe = Math.max(0, maxAllowed - equivalentAbsences);
  const exceeded = equivalentAbsences > maxAllowed;
  const totalSessions = Math.max(1, Number(course.totalSessions) || 16);
  const attendanceRate = Math.max(0, Math.round(((totalSessions - equivalentAbsences) / totalSessions) * 1000) / 10);

  let healthPct = 100;
  if (maxAllowed > 0) {
    healthPct = exceeded ? 0 : Math.max(0, Math.min(100, Math.round((remainingSafe / maxAllowed) * 100)));
  } else {
    healthPct = equivalentAbsences > 0 ? 0 : 100;
  }

  let status = 'safe';
  if (exceeded) status = 'danger';
  else if (remainingSafe <= 1) status = 'warning';

  return {
    late,
    early,
    absent,
    convertedFromLate,
    equivalentAbsences,
    maxAllowed,
    remainingSafe,
    exceeded,
    healthPct,
    attendanceRate,
    status,
    records: courseRecords
  };
}

function simulateAbsence(course, records, rules, extraAbsences) {
  const extra = Math.max(0, Number(extraAbsences) || 0);
  const before = calcCourseStats(course, records, rules);
  const totalSessions = Math.max(1, Number(course.totalSessions) || 16);
  const afterEquivalent = before.equivalentAbsences + extra;
  const afterRemaining = Math.max(0, before.maxAllowed - afterEquivalent);
  const afterExceeded = afterEquivalent > before.maxAllowed;
  const afterRate = Math.max(0, Math.round(((totalSessions - afterEquivalent) / totalSessions) * 1000) / 10);

  let verdict = 'safe';
  let message = `安全：再旷 ${extra} 次后，仍可旷 ${afterRemaining} 次（出勤率 ${afterRate}%）。`;
  if (afterExceeded) {
    verdict = 'danger';
    message = `警告：再旷 ${extra} 次将超出挂科红线（等效缺课 ${afterEquivalent} 次 > 上限 ${before.maxAllowed} 次），极易取消考试资格！`;
  } else if (afterRemaining === 0) {
    verdict = 'warning';
    message = `踩线提醒：再旷 ${extra} 次后额度将耗尽（剩余 0 次），之后不能再缺课！`;
  } else if (afterRemaining === 1) {
    verdict = 'warning';
    message = `临界提醒：再旷 ${extra} 次后仅剩 1 次可旷额度（出勤率 ${afterRate}%），请谨慎选择。`;
  }

  return {
    before,
    extra,
    afterEquivalent,
    afterRemaining,
    afterExceeded,
    afterRate,
    verdict,
    message
  };
}

function encodeBase64Url(str) {
  if (typeof Buffer !== 'undefined' && typeof TextEncoder === 'undefined') {
    return Buffer.from(str, 'utf8').toString('base64url');
  }
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const b64 = typeof btoa === 'function' ? btoa(binary) : Buffer.from(bytes).toString('base64');
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function decodeBase64Url(b64url) {
  const norm = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const padded = norm + '='.repeat((4 - (norm.length % 4)) % 4);
  if (typeof atob === 'function') {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  }
  return Buffer.from(padded, 'base64').toString('utf8');
}

function encodeShareToken(courses, semesterName = '共享课表') {
  const packed = (courses || []).map((c) => [
    c.name || '未命名课程',
    c.location || '',
    Number(c.dayOfWeek) || 1,
    c.slotId || 'slot1',
    Number(c.startWeek) || 1,
    Number(c.endWeek) || 16,
    c.weekType || 'all',
    Number(c.totalSessions) || 16
  ]);
  const payload = JSON.stringify({ v: 1, s: semesterName, c: packed });
  const token = `KLM1:${encodeBase64Url(payload)}`;
  return `【旷了吗·课表口令】复制整段文字，打开「旷了吗」粘贴即可一键导入课表 👉 ${token} 👈`;
}

function decodeShareToken(rawText) {
  const match = String(rawText || '').match(/KLM1:([A-Za-z0-9_-]+)/);
  if (!match) {
    throw new Error('未检测到有效的 KLM1: 课表口令');
  }
  const jsonText = decodeBase64Url(match[1]);
  const parsed = JSON.parse(jsonText);
  if (!parsed || parsed.v !== 1 || !Array.isArray(parsed.c)) {
    throw new Error('口令格式已损坏或版本不兼容');
  }
  const courses = parsed.c.map((row) => ({
    id: uid('c'),
    name: String(row[0] || '未命名课程').slice(0, 40),
    location: String(row[1] || '').slice(0, 30),
    teacher: '',
    dayOfWeek: Math.min(7, Math.max(1, Number(row[2]) || 1)),
    slotId: DEFAULT_TIME_SLOTS.some((s) => s.id === row[3]) ? row[3] : 'slot1',
    startWeek: Math.max(1, Number(row[4]) || 1),
    endWeek: Math.max(1, Number(row[5]) || 16),
    weekType: ['all', 'odd', 'even'].includes(row[6]) ? row[6] : 'all',
    totalSessions: Math.max(1, Number(row[7]) || 16),
    maxAbsencesOverride: null
  }));
  return { semesterName: String(parsed.s || '共享课表'), courses };
}

function parseDayFromText(text) {
  const map = { '一': 1, '1': 1, '二': 2, '2': 2, '三': 3, '3': 3, '四': 4, '4': 4, '五': 5, '5': 5, '六': 6, '6': 6, '日': 7, '天': 7, '7': 7 };
  const m = text.match(/(?:星期|周|礼拜)([一二三四五六日天1-7])/);
  return m ? map[m[1]] : null;
}

function matchSlotFromText(text) {
  const timeMatch = text.match(/(\d{1,2})[:：](\d{2})\s*[-–~至]\s*(\d{1,2})[:：](\d{2})/);
  if (timeMatch) {
    const startHour = Number(timeMatch[1]);
    if (startHour < 10) return 'slot1';
    if (startHour < 13) return 'slot2';
    if (startHour < 16) return 'slot3';
    if (startHour < 18) return 'slot4';
    return 'slot5';
  }
  const secMatch = text.match(/第?\s*(\d{1,2})\s*[-–~]\s*(\d{1,2})\s*节/);
  if (secMatch) {
    const first = Number(secMatch[1]);
    if (first <= 2) return 'slot1';
    if (first <= 4) return 'slot2';
    if (first <= 6) return 'slot3';
    if (first <= 8) return 'slot4';
    return 'slot5';
  }
  return 'slot1';
}

function parseTimetableText(rawText) {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 2);

  const parsed = [];
  for (const line of lines) {
    // Skip obvious headers
    if (/^(时间|周一|星期一|课程名称)/.test(line) && line.length < 18) continue;

    let work = line;
    const dayOfWeek = parseDayFromText(work) || 1;
    work = work.replace(/(?:星期|周|礼拜)[一二三四五六日天1-7]/g, ' ');

    const slotId = matchSlotFromText(work);
    work = work.replace(/\d{1,2}[:：]\d{2}\s*[-–~至]\s*\d{1,2}[:：]\d{2}/g, ' ');
    work = work.replace(/第?\s*\d{1,2}\s*[-–~]\s*\d{1,2}\s*节/g, ' ');

    let startWeek = 1;
    let endWeek = 16;
    let weekType = 'all';
    const weekMatch = work.match(/(\d{1,2})\s*[-–~至]\s*(\d{1,2})\s*周(?:\s*[（(]?\s*([单双])周?\s*[)）]?)?/);
    if (weekMatch) {
      startWeek = Math.max(1, Number(weekMatch[1]));
      endWeek = Math.max(startWeek, Number(weekMatch[2]));
      if (weekMatch[3] === '单') weekType = 'odd';
      else if (weekMatch[3] === '双') weekType = 'even';
      work = work.replace(weekMatch[0], ' ');
    } else if (/单周/.test(work)) {
      weekType = 'odd';
      work = work.replace(/单周/g, ' ');
    } else if (/双周/.test(work)) {
      weekType = 'even';
      work = work.replace(/双周/g, ' ');
    }

    let location = '';
    const locMatch = work.match(/((?:教|教学楼|实验楼?|艺|信息楼?|综合楼?|气膜馆|体育馆|操场|机房|[A-Za-z]{1,2}\d?)[\dA-Za-z-]{1,8}|[\u4e00-\u9fa5]{1,4}\d{2,4})/);
    if (locMatch) {
      location = locMatch[1].trim();
      work = work.replace(locMatch[0], ' ');
    }

    const name = work.replace(/[\s,，|/\\]+/g, ' ').trim();
    if (!name) continue;

    let totalSessions = endWeek - startWeek + 1;
    if (weekType !== 'all') totalSessions = Math.max(1, Math.ceil(totalSessions / 2));

    parsed.push({
      id: uid('c'),
      name: name.slice(0, 40),
      location: location.slice(0, 30),
      teacher: '',
      dayOfWeek,
      slotId,
      startWeek,
      endWeek,
      weekType,
      totalSessions,
      maxAbsencesOverride: null
    });
  }

  return parsed;
}

// ==================== APP CONTROLLER (BROWSER ONLY) ====================

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  const ui = {
    activeTab: 'today',
    selectedDay: null, // 1..7
    simCourseId: null,
    simCount: 1,
    simLastResult: null,
    importRows: [],
    shareDecodedCourses: null,
    splashTimer: null,
    splashCountdownTimer: null
  };

  let state = null;
  state = loadState();

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.semesters) && parsed.semesters.length > 0) {
          return parsed;
        }
      }
    } catch (_) {
      // ignore corrupted storage
    }
    const fresh = createDefaultState();
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
    } catch (_) {
      // ignore quota errors
    }
    return fresh;
  }

  function saveState(nextState = state) {
    state = nextState;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {
      // ignore quota errors
    }
  }

  function getActiveSemester() {
    return state.semesters.find((s) => s.id === state.activeSemesterId) || state.semesters[0];
  }

  function getRealDayOfWeek() {
    const jsDay = new Date().getDay();
    return jsDay === 0 ? 7 : jsDay;
  }

  function formatTodayBanner(day) {
    const now = new Date();
    const m = now.getMonth() + 1;
    const d = now.getDate();
    return `${m}月${d}日 ${DAY_LABELS[day] || '周二'}`;
  }

  function resolveInitialSelectedDay(sem) {
    const realDay = getRealDayOfWeek();
    const hasRealDayCourses = sem.courses.some(
      (c) => c.dayOfWeek === realDay && isCourseActiveInWeek(c, state.currentWeek)
    );
    if (hasRealDayCourses) return realDay;
    const tuesdayHasCourses = sem.courses.some(
      (c) => c.dayOfWeek === 2 && isCourseActiveInWeek(c, state.currentWeek)
    );
    if (tuesdayHasCourses) return 2;
    const firstCourse = sem.courses.find((c) => isCourseActiveInWeek(c, state.currentWeek));
    return firstCourse ? firstCourse.dayOfWeek : realDay;
  }

  // ---- Toast ----
  function showToast(message, undoFn = null) {
    const container = document.getElementById('toast-container');
    const el = document.createElement('div');
    el.className = 'toast';
    const textSpan = document.createElement('span');
    textSpan.textContent = message;
    el.appendChild(textSpan);
    if (typeof undoFn === 'function') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'toast-undo';
      btn.textContent = '撤销';
      btn.addEventListener('click', () => {
        undoFn();
        el.remove();
      });
      el.appendChild(btn);
    }
    container.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, 3600);
  }

  // ---- Splash Screen ----
  function dismissSplash() {
    const splash = document.getElementById('splash-screen');
    if (!splash || splash.hidden) return;
    clearTimeout(ui.splashTimer);
    clearInterval(ui.splashCountdownTimer);
    splash.classList.add('is-leaving');
    const meta = document.getElementById('theme-color-meta');
    if (meta) meta.setAttribute('content', '#2563EB');
    setTimeout(() => {
      splash.hidden = true;
      splash.classList.remove('is-leaving');
    }, 440);
  }

  function startSplashScreen() {
    const splash = document.getElementById('splash-screen');
    const countdownEl = document.getElementById('splash-countdown');
    if (!splash) return;
    clearTimeout(ui.splashTimer);
    clearInterval(ui.splashCountdownTimer);

    const meta = document.getElementById('theme-color-meta');
    if (meta) meta.setAttribute('content', '#F6F6F6');

    splash.classList.remove('is-leaving');
    splash.hidden = false;

    let remain = 3;
    if (countdownEl) countdownEl.textContent = `${remain}s`;
    ui.splashCountdownTimer = setInterval(() => {
      remain -= 1;
      if (remain > 0 && countdownEl) {
        countdownEl.textContent = `${remain}s`;
      }
    }, 950);

    ui.splashTimer = setTimeout(() => {
      dismissSplash();
    }, 2800);
  }

  // ---- Modals ----
  function openModal(id) {
    const el = document.getElementById(id);
    if (el) el.hidden = false;
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.hidden = true;
  }

  // ---- Rendering ----
  function renderAll() {
    const sem = getActiveSemester();
    if (!ui.selectedDay) {
      ui.selectedDay = resolveInitialSelectedDay(sem);
    }
    if (!ui.simCourseId || !sem.courses.some((c) => c.id === ui.simCourseId)) {
      ui.simCourseId = sem.courses[0]?.id || null;
    }

    renderRail(sem);
    renderTodayView(sem);
    renderWeekPillsAndGrid(sem, 'desktop-week-pills', 'desktop-timetable-grid');
    renderWeekPillsAndGrid(sem, 'mobile-week-pills', 'mobile-timetable-grid');
    renderQuantList(sem, 'desktop-quant-list');
    renderQuantList(sem, 'mobile-quant-list');
    renderSimulator(sem, 'desktop');
    renderSimulator(sem, 'mobile');

    const ratioText = sem.rules.failRatio === 0.25 ? '< 1/4' : sem.rules.failRatio === 0.2 ? '< 1/5' : '< 1/3';
    const lateText = sem.rules.latePerAbsent > 0 ? `${sem.rules.latePerAbsent}次迟到/早退=1次缺课` : '迟到早退不折算';
    const desktopHint = document.getElementById('desktop-rule-hint');
    if (desktopHint) desktopHint.textContent = `红线 ${ratioText} · ${lateText}`;
    const mobHint = document.getElementById('mobile-analytics-subtitle');
    if (mobHint) mobHint.textContent = `红线规则：缺课 ${ratioText} · ${lateText}`;
    const schedSub = document.getElementById('mobile-schedule-subtitle');
    if (schedSub) schedSub.textContent = `第 ${state.currentWeek} 周 · 点击格子可新增或编辑`;
  }

  function renderRail(sem) {
    const semName = document.getElementById('rail-semester-name');
    const curWeek = document.getElementById('rail-current-week');
    if (semName) semName.textContent = sem.archived ? `${sem.name} (已归档)` : sem.name;
    if (curWeek) curWeek.textContent = String(state.currentWeek);
  }

  function renderTodayView(sem) {
    const realDay = getRealDayOfWeek();
    const dateLabel = document.getElementById('today-date-label');
    const previewPill = document.getElementById('today-preview-pill');
    if (dateLabel) dateLabel.textContent = formatTodayBanner(ui.selectedDay);
    if (previewPill) {
      if (ui.selectedDay !== realDay) {
        previewPill.hidden = false;
        previewPill.textContent = `今日(${DAY_LABELS[realDay]})无课 · 预览${DAY_LABELS[ui.selectedDay]}`;
      } else {
        previewPill.hidden = true;
      }
    }

    // Weekday strip
    const strip = document.getElementById('today-weekday-strip');
    if (strip) {
      const maxDays = sem.rules.showWeekend ? 7 : 5;
      let html = '';
      for (let d = 1; d <= maxDays; d++) {
        const hasCourses = sem.courses.some((c) => c.dayOfWeek === d && isCourseActiveInWeek(c, state.currentWeek));
        const activeCls = ui.selectedDay === d ? ' active' : '';
        const dotCls = hasCourses ? ' has-dot' : '';
        html += `<button type="button" class="weekday-chip${activeCls}${dotCls}" data-select-day="${d}">${DAY_LABELS[d]}</button>`;
      }
      strip.innerHTML = html;
    }

    // Today's courses sorted by slot order
    const list = document.getElementById('today-course-list');
    if (!list) return;

    const slotOrder = new Map(sem.timeSlots.map((s, idx) => [s.id, idx]));
    const slotMap = new Map(sem.timeSlots.map((s) => [s.id, s]));

    const dayCourses = sem.courses
      .filter((c) => c.dayOfWeek === ui.selectedDay && isCourseActiveInWeek(c, state.currentWeek))
      .sort((a, b) => (slotOrder.get(a.slotId) ?? 99) - (slotOrder.get(b.slotId) ?? 99));

    if (dayCourses.length === 0) {
      list.innerHTML = `
        <div class="empty-hint">
          第 ${state.currentWeek} 周 ${DAY_LABELS[ui.selectedDay]} 暂无排课。<br>
          <button type="button" class="text-link-btn" style="margin-top:8px;" id="empty-add-course-btn">+ 点击为这一天添加课程</button>
        </div>
      `;
      return;
    }

    list.innerHTML = dayCourses
      .map((course) => {
        const slot = slotMap.get(course.slotId) || { label: '08:00-09:40' };
        const stats = calcCourseStats(course, sem.records, sem.rules);
        const weekRecords = sem.records.filter(
          (r) => r.courseId === course.id && r.week === state.currentWeek && r.dayOfWeek === ui.selectedDay
        );
        const loggedTypes = new Set(weekRecords.map((r) => r.type));
        const badgeText = stats.exceeded
          ? `已超红线 ${stats.equivalentAbsences}/${stats.maxAllowed}`
          : `还可旷 ${stats.remainingSafe} 次`;

        return `
          <article class="course-card" data-course-id="${escapeHtml(course.id)}">
            <div class="course-card-top">
              <h3 class="course-name">${escapeHtml(course.name)}</h3>
              <button type="button" class="course-badge ${stats.status}" data-open-history="${escapeHtml(course.id)}">${badgeText}</button>
            </div>
            <div class="course-meta">
              <span class="course-meta-item">
                <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
                  <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.4"/>
                  <path d="M8 4.8V8l2.2 1.4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>
                </svg>
                ${escapeHtml(slot.label.replace('-', '–'))}
              </span>
              <span class="course-meta-item">
                <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
                  <path d="M8 14s4.5-4 4.5-7.5a4.5 4.5 0 10-9 0C3.5 10 8 14 8 14z" fill="none" stroke="currentColor" stroke-width="1.4"/>
                  <circle cx="8" cy="6.5" r="1.4" fill="currentColor"/>
                </svg>
                ${escapeHtml(course.location || '未设教室')}
              </span>
            </div>
            <div class="course-actions">
              <button type="button" class="att-btn late${loggedTypes.has('late') ? ' logged' : ''}" data-log-type="late" data-course-id="${escapeHtml(course.id)}">迟到${loggedTypes.has('late') ? ' ✓' : ''}</button>
              <button type="button" class="att-btn early${loggedTypes.has('early') ? ' logged' : ''}" data-log-type="early" data-course-id="${escapeHtml(course.id)}">早退${loggedTypes.has('early') ? ' ✓' : ''}</button>
              <button type="button" class="att-btn absent${loggedTypes.has('absent') ? ' logged' : ''}" data-log-type="absent" data-course-id="${escapeHtml(course.id)}">缺课${loggedTypes.has('absent') ? ' ✓' : ''}</button>
            </div>
          </article>
        `;
      })
      .join('');
  }

  function renderWeekPillsAndGrid(sem, pillsId, gridId) {
    const pillsEl = document.getElementById(pillsId);
    const gridEl = document.getElementById(gridId);
    if (!pillsEl || !gridEl) return;

    const totalWeeks = Math.max(4, Number(sem.totalWeeks) || 16);
    let pillsHtml = '';
    for (let w = 1; w <= totalWeeks; w++) {
      pillsHtml += `<button type="button" class="week-pill${w === state.currentWeek ? ' active' : ''}" data-set-week="${w}">${w}周</button>`;
    }
    pillsEl.innerHTML = pillsHtml;

    const maxDays = sem.rules.showWeekend ? 7 : 5;
    // Show first 3 slots by default, plus slot4/slot5 if any course uses them
    const usedSlots = new Set(sem.courses.map((c) => c.slotId));
    const visibleSlots = sem.timeSlots.filter((s, idx) => idx < 3 || usedSlots.has(s.id));

    let tableHtml = '<table class="tt-grid"><thead><tr><th class="tt-time-col">时间</th>';
    for (let d = 1; d <= maxDays; d++) {
      tableHtml += `<th>${DAY_LABELS[d]}</th>`;
    }
    tableHtml += '</tr></thead><tbody>';

    for (const slot of visibleSlots) {
      tableHtml += `<tr><td class="tt-time">${escapeHtml(slot.label)}</td>`;
      for (let d = 1; d <= maxDays; d++) {
        const match = sem.courses.find(
          (c) => c.dayOfWeek === d && c.slotId === slot.id && isCourseActiveInWeek(c, state.currentWeek)
        );
        if (match) {
          const stats = calcCourseStats(match, sem.records, sem.rules);
          const riskCls = stats.status === 'safe' ? '' : ` risk-${stats.status}`;
          tableHtml += `<td class="tt-cell" data-edit-course="${escapeHtml(match.id)}" title="点击编辑 ${escapeHtml(match.name)}">
            <div class="tt-course${riskCls}">
              <span class="tt-course-name">${escapeHtml(match.name)}</span>
              <span class="tt-course-room">${escapeHtml(match.location || '')}</span>
            </div>
          </td>`;
        } else {
          tableHtml += `<td class="tt-cell" data-add-slot="${escapeHtml(slot.id)}" data-add-day="${d}" title="点击排课"></td>`;
        }
      }
      tableHtml += '</tr>';
    }
    tableHtml += '</tbody></table>';
    gridEl.innerHTML = tableHtml;
  }

  function renderQuantList(sem, containerId) {
    const el = document.getElementById(containerId);
    if (!el) return;

    if (sem.courses.length === 0) {
      el.innerHTML = '<div class="empty-hint">还没有课程，请先添加课程或使用「便捷导入」。</div>';
      return;
    }

    // Sort so courses with active attendance issues or matching showcase appear first cleanly
    const sorted = [...sem.courses].sort((a, b) => {
      const sa = calcCourseStats(a, sem.records, sem.rules);
      const sb = calcCourseStats(b, sem.records, sem.rules);
      return sa.healthPct - sb.healthPct;
    });

    el.innerHTML = sorted
      .map((course) => {
        const stats = calcCourseStats(course, sem.records, sem.rules);
        const pillText = stats.exceeded ? '已超红线' : `还可旷 ${stats.remainingSafe} 次`;
        return `
          <button type="button" class="quant-row" data-open-history="${escapeHtml(course.id)}">
            <span class="quant-name">${escapeHtml(course.name)}</span>
            <div class="progress-track" aria-label="剩余安全额度 ${stats.healthPct}%">
              <div class="progress-fill ${stats.status}" style="width: ${stats.healthPct}%"></div>
            </div>
            <span class="quant-pill ${stats.status}">${pillText}</span>
          </button>
        `;
      })
      .join('');
  }

  function renderSimulator(sem, prefix) {
    const selectEl = document.getElementById(`${prefix}-sim-course`);
    const countEl = document.getElementById(`${prefix}-sim-count`);
    const resultEl = document.getElementById(`${prefix}-sim-result`);
    if (!selectEl || !countEl || !resultEl) return;

    if (sem.courses.length === 0) {
      selectEl.innerHTML = '<option value="">暂无课程</option>';
      resultEl.hidden = true;
      return;
    }

    selectEl.innerHTML = sem.courses
      .map((c) => `<option value="${escapeHtml(c.id)}"${c.id === ui.simCourseId ? ' selected' : ''}>${escapeHtml(c.name)}</option>`)
      .join('');
    countEl.textContent = `${ui.simCount}次`;

    const targetCourse = sem.courses.find((c) => c.id === ui.simCourseId) || sem.courses[0];
    const sim = simulateAbsence(targetCourse, sem.records, sem.rules, ui.simCount);
    resultEl.hidden = false;
    resultEl.className = `sim-result ${sim.verdict}`;
    resultEl.innerHTML = `
      <strong>${escapeHtml(targetCourse.name)}</strong>（当前等效缺课 ${sim.before.equivalentAbsences}/${sim.before.maxAllowed} 次）：
      ${escapeHtml(sim.message)}
    `;
  }

  // ---- Course Attendance Logging ----
  function logAttendance(courseId, type) {
    const sem = getActiveSemester();
    if (sem.archived) {
      showToast('当前学期已归档，请先取消归档再打卡');
      return;
    }
    const course = sem.courses.find((c) => c.id === courseId);
    if (!course) return;

    const record = {
      id: uid('r'),
      courseId,
      week: state.currentWeek,
      dayOfWeek: ui.selectedDay || course.dayOfWeek,
      date: new Date().toISOString().slice(0, 10),
      type,
      createdAt: Date.now()
    };

    sem.records.push(record);
    saveState();
    renderAll();

    const stats = calcCourseStats(course, sem.records, sem.rules);
    const label = RECORD_LABELS[type] || type;
    const statusHint = stats.exceeded
      ? '已触发挂科红线'
      : `还可旷 ${stats.remainingSafe} 次`;

    showToast(`已记录「${course.name}」${label} · ${statusHint}`, () => {
      sem.records = sem.records.filter((r) => r.id !== record.id);
      saveState();
      renderAll();
    });
  }

  // ---- Course Add / Edit Modal ----
  function openCourseModal(courseId = null, presetDay = null, presetSlot = null) {
    const sem = getActiveSemester();
    const slotSelect = document.getElementById('cf-slot');
    slotSelect.innerHTML = sem.timeSlots
      .map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.label)}</option>`)
      .join('');

    const delBtn = document.getElementById('cf-delete-btn');
    const titleEl = document.getElementById('course-modal-title');

    if (courseId) {
      const course = sem.courses.find((c) => c.id === courseId);
      if (!course) return;
      titleEl.textContent = '编辑课程';
      document.getElementById('cf-id').value = course.id;
      document.getElementById('cf-name').value = course.name;
      document.getElementById('cf-location').value = course.location || '';
      document.getElementById('cf-teacher').value = course.teacher || '';
      document.getElementById('cf-day').value = String(course.dayOfWeek);
      document.getElementById('cf-slot').value = course.slotId;
      document.getElementById('cf-start-week').value = String(course.startWeek);
      document.getElementById('cf-end-week').value = String(course.endWeek);
      document.getElementById('cf-week-type').value = course.weekType || 'all';
      document.getElementById('cf-total-sessions').value = String(course.totalSessions);
      document.getElementById('cf-max-override').value =
        course.maxAbsencesOverride !== null && course.maxAbsencesOverride !== undefined
          ? String(course.maxAbsencesOverride)
          : '';
      delBtn.hidden = false;
    } else {
      titleEl.textContent = '添加课程';
      document.getElementById('cf-id').value = '';
      document.getElementById('cf-name').value = '';
      document.getElementById('cf-location').value = '';
      document.getElementById('cf-teacher').value = '';
      document.getElementById('cf-day').value = String(presetDay || ui.selectedDay || 2);
      document.getElementById('cf-slot').value = presetSlot || 'slot1';
      document.getElementById('cf-start-week').value = '1';
      document.getElementById('cf-end-week').value = String(sem.totalWeeks || 16);
      document.getElementById('cf-week-type').value = 'all';
      document.getElementById('cf-total-sessions').value = String(sem.totalWeeks || 16);
      document.getElementById('cf-max-override').value = '';
      delBtn.hidden = true;
    }

    openModal('course-modal');
  }

  // ---- History Modal ----
  function openHistoryModal(courseId) {
    const sem = getActiveSemester();
    const course = sem.courses.find((c) => c.id === courseId);
    if (!course) return;

    const stats = calcCourseStats(course, sem.records, sem.rules);
    const body = document.getElementById('history-modal-body');
    const title = document.getElementById('history-modal-title');
    title.textContent = `${course.name} · 考勤明细`;

    const recordsHtml = stats.records.length === 0
      ? '<div class="empty-hint">暂无考勤扣分记录，继续保持全勤！</div>'
      : [...stats.records]
          .sort((a, b) => b.createdAt - a.createdAt)
          .map((r) => `
            <div class="history-row">
              <div>
                <strong>${RECORD_LABELS[r.type] || r.type}</strong>
                <span style="color:var(--text-muted);margin-left:8px;">第${r.week}周 ${DAY_LABELS[r.dayOfWeek] || ''} · ${escapeHtml(r.date || '')}</span>
              </div>
              <button type="button" class="text-link-btn" style="color:var(--absent-text);" data-del-record="${escapeHtml(r.id)}" data-course-id="${escapeHtml(course.id)}">删除</button>
            </div>
          `)
          .join('');

    body.innerHTML = `
      <div class="history-summary-card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
          <strong>${escapeHtml(course.location || '未设教室')} · 第 ${course.startWeek}-${course.endWeek} 周</strong>
          <span class="quant-pill ${stats.status}">${stats.exceeded ? '已超红线' : `还可旷 ${stats.remainingSafe} 次`}</span>
        </div>
        <div style="font-size:12.5px;color:var(--text-secondary);line-height:1.6;">
          总课次：${course.totalSessions} 次 · 允许最大等效缺课：${stats.maxAllowed} 次<br>
          已记录：缺课 ${stats.absent} 次 · 迟到 ${stats.late} 次 · 早退 ${stats.early} 次（折算等效缺课 ${stats.equivalentAbsences} 次，出勤率 ${stats.attendanceRate}%）
        </div>
      </div>
      <div class="history-records">${recordsHtml}</div>
      <div class="modal-footer">
        <button type="button" class="btn btn-soft" data-edit-from-history="${escapeHtml(course.id)}">编辑课程设置</button>
        <div class="spacer"></div>
        <button type="button" class="btn btn-primary" data-close-modal="history-modal">完成</button>
      </div>
    `;
    openModal('history-modal');
  }

  // ---- Import Modal (OCR + Text Parser) ----
  function renderImportReviewRows() {
    const list = document.getElementById('import-review-list');
    if (!list) return;
    const sem = getActiveSemester();
    if (ui.importRows.length === 0) {
      list.innerHTML = '<div class="empty-hint">上传截图或解析文本后，可在此逐条核对并修正课程信息。</div>';
      return;
    }

    list.innerHTML = ui.importRows
      .map((row, idx) => {
        const slotOptions = sem.timeSlots
          .map((s) => `<option value="${escapeHtml(s.id)}"${row.slotId === s.id ? ' selected' : ''}>${escapeHtml(s.label)}</option>`)
          .join('');
        const dayOptions = [1, 2, 3, 4, 5, 6, 7]
          .map((d) => `<option value="${d}"${row.dayOfWeek === d ? ' selected' : ''}>${DAY_LABELS[d]}</option>`)
          .join('');
        return `
          <div class="review-row" data-review-idx="${idx}">
            <input type="text" data-field="name" value="${escapeHtml(row.name)}" placeholder="课程名">
            <select data-field="dayOfWeek">${dayOptions}</select>
            <select data-field="slotId">${slotOptions}</select>
            <input type="text" data-field="location" value="${escapeHtml(row.location)}" placeholder="教室">
            <input type="number" data-field="totalSessions" min="1" max="100" value="${Number(row.totalSessions) || 16}" title="总课次">
            <button type="button" class="review-del" data-del-review="${idx}" aria-label="删除此行">✕</button>
          </div>
        `;
      })
      .join('');
  }

  let tesseractPromise = null;
  function loadTesseract() {
    if (window.Tesseract) return Promise.resolve(window.Tesseract);
    if (!tesseractPromise) {
      tesseractPromise = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
        script.async = true;
        script.onload = () => (window.Tesseract ? resolve(window.Tesseract) : reject(new Error('OCR 引擎加载失败')));
        script.onerror = () => reject(new Error('无法加载 OCR 引擎，请检查网络或改用「文本粘贴解析」'));
        document.head.appendChild(script);
      });
    }
    return tesseractPromise;
  }

  async function runOcrOnFile(file) {
    const previewWrap = document.getElementById('ocr-preview-wrap');
    const previewImg = document.getElementById('ocr-preview-img');
    const statusText = document.getElementById('ocr-status-text');
    const progressBar = document.getElementById('ocr-progress-bar');

    previewWrap.hidden = false;
    previewImg.src = URL.createObjectURL(file);
    statusText.textContent = '正在加载本地 OCR 识别引擎...';
    progressBar.style.width = '10%';

    try {
      const Tesseract = await loadTesseract();
      statusText.textContent = '正在识别课表文字（首次需下载字库）...';
      const result = await Tesseract.recognize(file, 'chi_sim+eng', {
        logger: (m) => {
          if (m.status === 'recognizing text' && typeof m.progress === 'number') {
            const pct = Math.max(15, Math.round(m.progress * 100));
            progressBar.style.width = `${pct}%`;
            statusText.textContent = `识别中 ${pct}%...`;
          }
        }
      });
      const text = result?.data?.text || '';
      const parsed = parseTimetableText(text);
      progressBar.style.width = '100%';

      if (parsed.length > 0) {
        ui.importRows = parsed;
        renderImportReviewRows();
        statusText.textContent = `识别完成，共提取 ${parsed.length} 门课程，请在下方核对后导入。`;
      } else {
        statusText.textContent = '已完成识别，但未自动匹配到标准课程行，已将原文填入「文本粘贴解析」供微调。';
        document.getElementById('import-raw-text').value = text.trim();
      }
    } catch (err) {
      progressBar.style.width = '0%';
      statusText.textContent = err.message || '截图识别失败，请切换到「文本粘贴解析」。';
    }
  }

  // ---- Share Modal ----
  function openShareModal() {
    const sem = getActiveSemester();
    document.getElementById('share-export-text').value = encodeShareToken(sem.courses, sem.name);
    document.getElementById('share-preview-box').hidden = true;
    document.getElementById('apply-share-btn').disabled = true;
    ui.shareDecodedCourses = null;
    openModal('share-modal');
  }

  // ---- Data / Semester Modal ----
  function openDataModal() {
    const sem = getActiveSemester();
    document.getElementById('rule-fail-ratio').value =
      sem.rules.failRatio === 0.25 ? '0.25' : sem.rules.failRatio === 0.2 ? '0.2' : '0.3333333333';
    document.getElementById('rule-late-per-absent').value = String(sem.rules.latePerAbsent ?? 3);
    document.getElementById('rule-total-weeks').value = String(sem.totalWeeks || 16);
    document.getElementById('rule-show-weekend').checked = Boolean(sem.rules.showWeekend);

    renderSemesterList();
    openModal('data-modal');
  }

  function renderSemesterList() {
    const el = document.getElementById('semester-list');
    if (!el) return;
    el.innerHTML = state.semesters
      .map((s) => {
        const isActive = s.id === state.activeSemesterId;
        const archiveBtnLabel = s.archived ? '取消归档' : '归档';
        return `
          <div class="semester-item${isActive ? ' is-active' : ''}">
            <div>
              <strong>${escapeHtml(s.name)}</strong>
              ${isActive ? '<span class="preview-hint-pill" style="margin-left:6px;">当前</span>' : ''}
              ${s.archived ? '<span class="preview-hint-pill" style="margin-left:6px;background:#F3F4F6;color:#6B7280;">已归档</span>' : ''}
              <div class="semester-meta">${s.courses.length} 门课程 · ${s.records.length} 条考勤记录 · 共 ${s.totalWeeks} 周</div>
            </div>
            <div class="semester-btns">
              ${!isActive ? `<button type="button" class="btn btn-soft btn-sm" data-switch-sem="${escapeHtml(s.id)}">切换</button>` : ''}
              <button type="button" class="btn btn-ghost btn-sm" data-toggle-archive="${escapeHtml(s.id)}">${archiveBtnLabel}</button>
              ${state.semesters.length > 1 ? `<button type="button" class="btn btn-danger-soft btn-sm" data-del-sem="${escapeHtml(s.id)}">删除</button>` : ''}
            </div>
          </div>
        `;
      })
      .join('');
  }

  // ---- Event Wiring ----
  function bindEvents() {
    // Splash screen skip & tap-to-dismiss
    const splash = document.getElementById('splash-screen');
    const skipBtn = document.getElementById('splash-skip-btn');
    if (skipBtn) {
      skipBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        dismissSplash();
      });
    }
    if (splash) {
      splash.addEventListener('click', () => dismissSplash());
    }

    // Tab switching
    document.querySelectorAll('[data-switch-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.getAttribute('data-switch-tab');
        ui.activeTab = target;
        document.querySelectorAll('.tabbar-item').forEach((b) => {
          b.classList.toggle('active', b.getAttribute('data-switch-tab') === target);
        });
        document.querySelectorAll('.tab-panel').forEach((p) => {
          p.classList.toggle('active', p.getAttribute('data-tab') === target);
        });
      });
    });

    // Rail controls
    document.getElementById('rail-add-course-btn')?.addEventListener('click', () => openCourseModal());
    document.getElementById('mobile-add-course-btn')?.addEventListener('click', () => openCourseModal());
    document.getElementById('schedule-add-course-btn')?.addEventListener('click', () => openCourseModal());
    document.getElementById('desktop-add-course-link')?.addEventListener('click', () => openCourseModal());
    document.getElementById('rail-rules-btn')?.addEventListener('click', openDataModal);
    document.getElementById('rail-semester-btn')?.addEventListener('click', openDataModal);
    document.getElementById('rail-replay-splash-btn')?.addEventListener('click', startSplashScreen);
    document.getElementById('modal-replay-splash-btn')?.addEventListener('click', () => {
      closeModal('data-modal');
      startSplashScreen();
    });

    document.getElementById('rail-week-prev')?.addEventListener('click', () => {
      state.currentWeek = Math.max(1, state.currentWeek - 1);
      saveState();
      renderAll();
    });

    document.getElementById('rail-week-next')?.addEventListener('click', () => {
      const sem = getActiveSemester();
      state.currentWeek = Math.min(sem.totalWeeks || 16, state.currentWeek + 1);
      saveState();
      renderAll();
    });

    // Delegated clicks across app
    document.addEventListener('click', (e) => {
      const target = e.target;
      if (!(target instanceof Element)) return;

      const closeId = target.closest('[data-close-modal]')?.getAttribute('data-close-modal');
      if (closeId) {
        closeModal(closeId);
        return;
      }

      if (target.classList.contains('modal-backdrop')) {
        target.hidden = true;
        return;
      }

      const actionBtn = target.closest('[data-action]');
      if (actionBtn) {
        const act = actionBtn.getAttribute('data-action');
        if (act === 'open-import') {
          renderImportReviewRows();
          openModal('import-modal');
        } else if (act === 'open-share') {
          openShareModal();
        } else if (act === 'open-data') {
          openDataModal();
        } else if (act === 'replay-splash') {
          startSplashScreen();
        }
        return;
      }

      const dayBtn = target.closest('[data-select-day]');
      if (dayBtn) {
        ui.selectedDay = Number(dayBtn.getAttribute('data-select-day'));
        renderTodayView(getActiveSemester());
        return;
      }

      if (target.id === 'empty-add-course-btn') {
        openCourseModal(null, ui.selectedDay);
        return;
      }

      const attBtn = target.closest('[data-log-type]');
      if (attBtn) {
        logAttendance(attBtn.getAttribute('data-course-id'), attBtn.getAttribute('data-log-type'));
        return;
      }

      const histBtn = target.closest('[data-open-history]');
      if (histBtn) {
        openHistoryModal(histBtn.getAttribute('data-open-history'));
        return;
      }

      const weekBtn = target.closest('[data-set-week]');
      if (weekBtn) {
        state.currentWeek = Number(weekBtn.getAttribute('data-set-week'));
        saveState();
        renderAll();
        return;
      }

      const editCell = target.closest('[data-edit-course]');
      if (editCell) {
        openCourseModal(editCell.getAttribute('data-edit-course'));
        return;
      }

      const addCell = target.closest('[data-add-slot]');
      if (addCell) {
        openCourseModal(null, Number(addCell.getAttribute('data-add-day')), addCell.getAttribute('data-add-slot'));
        return;
      }

      const delRecBtn = target.closest('[data-del-record]');
      if (delRecBtn) {
        const recId = delRecBtn.getAttribute('data-del-record');
        const cId = delRecBtn.getAttribute('data-course-id');
        const sem = getActiveSemester();
        sem.records = sem.records.filter((r) => r.id !== recId);
        saveState();
        renderAll();
        openHistoryModal(cId);
        return;
      }

      const editFromHist = target.closest('[data-edit-from-history]');
      if (editFromHist) {
        closeModal('history-modal');
        openCourseModal(editFromHist.getAttribute('data-edit-from-history'));
        return;
      }

      const delReview = target.closest('[data-del-review]');
      if (delReview) {
        const idx = Number(delReview.getAttribute('data-del-review'));
        ui.importRows.splice(idx, 1);
        renderImportReviewRows();
        return;
      }

      const switchSem = target.closest('[data-switch-sem]');
      if (switchSem) {
        state.activeSemesterId = switchSem.getAttribute('data-switch-sem');
        state.currentWeek = 1;
        ui.selectedDay = null;
        saveState();
        renderAll();
        renderSemesterList();
        showToast('已切换当前学期');
        return;
      }

      const toggleArch = target.closest('[data-toggle-archive]');
      if (toggleArch) {
        const sId = toggleArch.getAttribute('data-toggle-archive');
        const sem = state.semesters.find((s) => s.id === sId);
        if (sem) {
          sem.archived = !sem.archived;
          sem.archivedAt = sem.archived ? new Date().toISOString() : null;
          saveState();
          renderAll();
          renderSemesterList();
        }
        return;
      }

      const delSem = target.closest('[data-del-sem]');
      if (delSem) {
        const sId = delSem.getAttribute('data-del-sem');
        if (state.semesters.length <= 1) return;
        state.semesters = state.semesters.filter((s) => s.id !== sId);
        if (state.activeSemesterId === sId) {
          state.activeSemesterId = state.semesters[0].id;
        }
        saveState();
        renderAll();
        renderSemesterList();
      }
    });

    // Simulator controls (sync desktop & mobile)
    ['desktop', 'mobile'].forEach((prefix) => {
      document.getElementById(`${prefix}-sim-course`)?.addEventListener('change', (e) => {
        ui.simCourseId = e.target.value;
        renderSimulator(getActiveSemester(), 'desktop');
        renderSimulator(getActiveSemester(), 'mobile');
      });
      document.getElementById(`${prefix}-sim-minus`)?.addEventListener('click', () => {
        ui.simCount = Math.max(1, ui.simCount - 1);
        renderSimulator(getActiveSemester(), 'desktop');
        renderSimulator(getActiveSemester(), 'mobile');
      });
      document.getElementById(`${prefix}-sim-plus`)?.addEventListener('click', () => {
        ui.simCount = Math.min(20, ui.simCount + 1);
        renderSimulator(getActiveSemester(), 'desktop');
        renderSimulator(getActiveSemester(), 'mobile');
      });
      document.getElementById(`${prefix}-sim-run`)?.addEventListener('click', () => {
        renderSimulator(getActiveSemester(), 'desktop');
        renderSimulator(getActiveSemester(), 'mobile');
        showToast('已完成缺课前试算');
      });
    });

    // Course Form Submit & Delete
    document.getElementById('course-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const sem = getActiveSemester();
      if (sem.archived) {
        showToast('已归档学期不可修改课程');
        return;
      }
      const id = document.getElementById('cf-id').value;
      const startWeek = Math.max(1, Number(document.getElementById('cf-start-week').value) || 1);
      const endWeek = Math.max(startWeek, Number(document.getElementById('cf-end-week').value) || 16);
      const overrideVal = document.getElementById('cf-max-override').value.trim();

      const payload = {
        id: id || uid('c'),
        name: document.getElementById('cf-name').value.trim() || '未命名课程',
        location: document.getElementById('cf-location').value.trim(),
        teacher: document.getElementById('cf-teacher').value.trim(),
        dayOfWeek: Number(document.getElementById('cf-day').value) || 1,
        slotId: document.getElementById('cf-slot').value || 'slot1',
        startWeek,
        endWeek,
        weekType: document.getElementById('cf-week-type').value || 'all',
        totalSessions: Math.max(1, Number(document.getElementById('cf-total-sessions').value) || 16),
        maxAbsencesOverride: overrideVal === '' ? null : Math.max(0, Number(overrideVal))
      };

      if (id) {
        const idx = sem.courses.findIndex((c) => c.id === id);
        if (idx >= 0) sem.courses[idx] = payload;
      } else {
        sem.courses.push(payload);
        ui.selectedDay = payload.dayOfWeek;
      }

      saveState();
      closeModal('course-modal');
      renderAll();
      showToast(id ? '课程已更新' : '课程已添加');
    });

    document.getElementById('cf-delete-btn')?.addEventListener('click', () => {
      const id = document.getElementById('cf-id').value;
      if (!id) return;
      const sem = getActiveSemester();
      sem.courses = sem.courses.filter((c) => c.id !== id);
      sem.records = sem.records.filter((r) => r.courseId !== id);
      saveState();
      closeModal('course-modal');
      renderAll();
      showToast('课程已删除');
    });

    // Import Modal Events
    document.querySelectorAll('[data-import-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.getAttribute('data-import-mode');
        document.querySelectorAll('[data-import-mode]').forEach((b) => {
          b.classList.toggle('active', b.getAttribute('data-import-mode') === mode);
        });
        document.getElementById('import-ocr-pane').hidden = mode !== 'ocr';
        document.getElementById('import-text-pane').hidden = mode !== 'text';
      });
    });

    const ocrInput = document.getElementById('ocr-file-input');
    const ocrDrop = document.getElementById('ocr-dropzone');
    ocrInput?.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (file) runOcrOnFile(file);
    });
    ocrDrop?.addEventListener('dragover', (e) => {
      e.preventDefault();
    });
    ocrDrop?.addEventListener('drop', (e) => {
      e.preventDefault();
      const file = e.dataTransfer?.files?.[0];
      if (file) runOcrOnFile(file);
    });

    document.getElementById('fill-sample-import-btn')?.addEventListener('click', () => {
      document.getElementById('import-raw-text').value =
        '高等数学A 周一 08:00-09:40 教201 1-16周\n大学物理 周三 10:00-11:40 实验楼302 1-16周(双周)\n计算机组成原理 周五 14:00-15:40 信息楼405 1-16周';
    });

    document.getElementById('parse-text-btn')?.addEventListener('click', () => {
      const raw = document.getElementById('import-raw-text').value;
      const parsed = parseTimetableText(raw);
      if (parsed.length === 0) {
        showToast('未识别到有效课程行，请检查格式');
        return;
      }
      ui.importRows = parsed;
      renderImportReviewRows();
      showToast(`已解析 ${parsed.length} 门课程，请核对`);
    });

    document.getElementById('add-review-row-btn')?.addEventListener('click', () => {
      ui.importRows.push({
        id: uid('c'),
        name: '新课程',
        location: '教101',
        teacher: '',
        dayOfWeek: 1,
        slotId: 'slot1',
        startWeek: 1,
        endWeek: 16,
        weekType: 'all',
        totalSessions: 16,
        maxAbsencesOverride: null
      });
      renderImportReviewRows();
    });

    document.getElementById('import-review-list')?.addEventListener('input', (e) => {
      const rowEl = e.target.closest('[data-review-idx]');
      if (!rowEl) return;
      const idx = Number(rowEl.getAttribute('data-review-idx'));
      const field = e.target.getAttribute('data-field');
      if (!ui.importRows[idx] || !field) return;
      if (field === 'dayOfWeek' || field === 'totalSessions') {
        ui.importRows[idx][field] = Number(e.target.value) || 1;
      } else {
        ui.importRows[idx][field] = e.target.value;
      }
    });

    document.getElementById('confirm-import-btn')?.addEventListener('click', () => {
      if (ui.importRows.length === 0) {
        showToast('核对列表为空，请先识别或添加课程');
        return;
      }
      const sem = getActiveSemester();
      if (sem.archived) {
        showToast('已归档学期不可导入课程');
        return;
      }
      const replace = document.getElementById('import-replace-mode').checked;
      const valid = ui.importRows
        .filter((r) => String(r.name || '').trim().length > 0)
        .map((r) => ({ ...r, id: uid('c') }));

      if (replace) {
        sem.courses = valid;
        sem.records = [];
      } else {
        sem.courses.push(...valid);
      }
      saveState();
      closeModal('import-modal');
      renderAll();
      showToast(`成功导入 ${valid.length} 门课程`);
    });

    // Share Token Modal Events
    document.getElementById('copy-share-token-btn')?.addEventListener('click', async () => {
      const text = document.getElementById('share-export-text').value;
      try {
        await navigator.clipboard.writeText(text);
        showToast('课表口令已复制到剪贴板');
      } catch (_) {
        document.getElementById('share-export-text').select();
        document.execCommand('copy');
        showToast('课表口令已复制');
      }
    });

    document.getElementById('paste-clipboard-btn')?.addEventListener('click', async () => {
      try {
        const text = await navigator.clipboard.readText();
        document.getElementById('share-import-text').value = text;
        showToast('已粘贴剪贴板内容');
      } catch (_) {
        showToast('浏览器未授权读取剪贴板，请长按输入框手动粘贴');
      }
    });

    document.getElementById('parse-share-btn')?.addEventListener('click', () => {
      const raw = document.getElementById('share-import-text').value;
      const box = document.getElementById('share-preview-box');
      const applyBtn = document.getElementById('apply-share-btn');
      try {
        const decoded = decodeShareToken(raw);
        ui.shareDecodedCourses = decoded.courses;
        box.hidden = false;
        box.innerHTML = `识别成功：来自「<strong>${escapeHtml(decoded.semesterName)}</strong>」，共 <strong>${decoded.courses.length}</strong> 门课程（${decoded.courses.map((c) => escapeHtml(c.name)).join('、')}）。`;
        applyBtn.disabled = false;
      } catch (err) {
        ui.shareDecodedCourses = null;
        box.hidden = false;
        box.textContent = err.message || '口令解析失败';
        applyBtn.disabled = true;
      }
    });

    document.getElementById('apply-share-btn')?.addEventListener('click', () => {
      if (!ui.shareDecodedCourses || ui.shareDecodedCourses.length === 0) return;
      const sem = getActiveSemester();
      if (sem.archived) {
        showToast('已归档学期不可导入课表');
        return;
      }
      const replace = document.getElementById('share-replace-mode').checked;
      if (replace) {
        sem.courses = ui.shareDecodedCourses;
        sem.records = [];
      } else {
        sem.courses.push(...ui.shareDecodedCourses);
      }
      saveState();
      closeModal('share-modal');
      renderAll();
      showToast(`已导入 ${ui.shareDecodedCourses.length} 门共享课程`);
    });

    // Data / Rules / Archive Events
    document.getElementById('save-rules-btn')?.addEventListener('click', () => {
      const sem = getActiveSemester();
      sem.rules.failRatio = Number(document.getElementById('rule-fail-ratio').value) || (1 / 3);
      sem.rules.latePerAbsent = Number(document.getElementById('rule-late-per-absent').value);
      sem.totalWeeks = Math.max(4, Math.min(25, Number(document.getElementById('rule-total-weeks').value) || 16));
      sem.rules.showWeekend = document.getElementById('rule-show-weekend').checked;
      state.currentWeek = Math.min(state.currentWeek, sem.totalWeeks);
      saveState();
      renderAll();
      renderSemesterList();
      showToast('考勤规则已保存');
    });

    document.getElementById('new-semester-btn')?.addEventListener('click', () => {
      const name = prompt('请输入新学期名称：', '2027-2028 秋季学期');
      if (!name || !name.trim()) return;
      const cur = getActiveSemester();
      const newSem = {
        id: uid('sem'),
        name: name.trim(),
        totalWeeks: 16,
        archived: false,
        archivedAt: null,
        rules: { ...cur.rules },
        timeSlots: DEFAULT_TIME_SLOTS.map((s) => ({ ...s })),
        courses: [],
        records: []
      };
      state.semesters.unshift(newSem);
      state.activeSemesterId = newSem.id;
      state.currentWeek = 1;
      saveState();
      renderAll();
      renderSemesterList();
      showToast(`已创建并切换到「${newSem.name}」`);
    });

    document.getElementById('export-json-btn')?.addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `kuanglema-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('已导出本地 JSON 备份');
    });

    document.getElementById('import-json-input')?.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result || ''));
          if (!parsed || !Array.isArray(parsed.semesters) || parsed.semesters.length === 0) {
            throw new Error('备份文件缺少学期数据');
          }
          saveState(parsed);
          ui.selectedDay = null;
          renderAll();
          renderSemesterList();
          showToast('本地备份恢复成功');
        } catch (err) {
          showToast(`恢复失败：${err.message || '格式无效'}`);
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });

    document.getElementById('reset-demo-btn')?.addEventListener('click', () => {
      if (!confirm('确定恢复为初始示例数据吗？当前自定义数据将被替换。')) return;
      const fresh = createDefaultState();
      saveState(fresh);
      ui.selectedDay = null;
      renderAll();
      renderSemesterList();
      showToast('已恢复初始示例课表');
    });
  }

  function registerServiceWorker() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        // ignore sw failure in unsupported contexts
      });
    }
  }

  function updateClock() {
    const el = document.getElementById('live-clock');
    if (!el) return;
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    el.textContent = `${hh}:${mm}`;
  }

  function boot() {
    bindEvents();
    renderAll();
    updateClock();
    setInterval(updateClock, 30000);
    startSplashScreen();
    registerServiceWorker();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    createDefaultState,
    isCourseActiveInWeek,
    calcMaxAllowedAbsences,
    calcCourseStats,
    simulateAbsence,
    encodeShareToken,
    decodeShareToken,
    parseTimetableText
  };
}
