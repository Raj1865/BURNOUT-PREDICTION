// The burnout engine. Everything here is a pure function of { tasks, events, grades }
// and a day, so the same rules score today, rebuild history and project forward.
const C = require('../config/constants');
const { dayKey, addDays, rangeKeys } = require('../utils/dates');

const round = (n, places = 1) => Number(n.toFixed(places));
const sum = (list) => list.reduce((a, b) => a + b, 0);
const mean = (list) => (list.length ? sum(list) / list.length : 0);

// ---------- Workload ----------

// Map of day -> { taskScore, eventScore, total, taskCount, eventCount } for the range.
function dailyLoads({ tasks, events }, from, to) {
  const days = new Map(rangeKeys(from, to).map((key) =>
    [key, { date: key, taskScore: 0, eventScore: 0, total: 0, taskCount: 0, eventCount: 0 }]));

  for (const task of tasks) {
    const day = days.get(dayKey(task.deadline));
    if (!day) continue;
    day.taskScore += task.estimatedEffort * (C.TASK_WEIGHTS[task.type] ?? 1);
    day.taskCount += 1;
  }
  for (const event of events) {
    const points = C.EVENT_WEIGHTS[event.eventType] ?? 3;
    const start = dayKey(event.startDate);
    const end = dayKey(event.endDate || event.startDate);
    for (let key = start < from ? from : start; key <= end && key <= to; key = addDays(key, 1)) {
      const day = days.get(key);
      day.eventScore += points;
      if (points > 0) day.eventCount += 1;
    }
  }
  for (const day of days.values()) {
    day.taskScore = round(day.taskScore);
    day.eventScore = round(day.eventScore);
    day.total = round(day.taskScore + day.eventScore);
  }
  return days;
}

const totals = (data, from, to) => [...dailyLoads(data, from, to).values()].map((d) => d.total);

// ---------- Detectors ----------

// Too many deadlines inside any 7-day window of the next 14 days.
function detectCollision({ tasks, events }, today) {
  const rule = C.COLLISION;
  const last = addDays(today, rule.lookaheadDays - 1);
  const items = [
    ...tasks.filter((t) => !t.completed).map((t) => ({
      kind: 'task', title: t.title, type: t.type, day: dayKey(t.deadline), hours: t.estimatedEffort,
      major: rule.majorTaskTypes.includes(t.type)
    })),
    ...events.filter((e) => !rule.ignoredEventTypes.includes(e.eventType)).map((e) => ({
      kind: 'event', title: e.title, type: e.eventType, day: dayKey(e.startDate), hours: C.EVENT_HOURS,
      major: rule.majorEventTypes.includes(e.eventType)
    }))
  ].filter((i) => i.day >= today && i.day <= last).sort((a, b) => a.day.localeCompare(b.day));

  let worst = null;
  for (let offset = 0; offset <= rule.lookaheadDays - rule.windowDays; offset += 1) {
    const from = addDays(today, offset);
    const to = addDays(from, rule.windowDays - 1);
    const inside = items.filter((i) => i.day >= from && i.day <= to);
    const major = inside.filter((i) => i.major).length;
    const hours = sum(inside.map((i) => i.hours));
    const hit = major >= rule.majorItems || hours >= rule.hours || inside.length >= rule.anyItems;
    if (hit && (!worst || hours > worst.hours)) worst = { from, to, major, hours: round(hours), items: inside };
  }
  return {
    detected: Boolean(worst), points: worst ? rule.points : 0, window: worst,
    upcomingTasks: items.filter((i) => i.kind === 'task').length,
    upcomingEvents: items.filter((i) => i.kind === 'event').length
  };
}

// This week against the average of the three weeks before it.
function detectVolatility(data, today) {
  const rule = C.VOLATILITY;
  const days = totals(data, addDays(today, -27), today);
  const weeks = [0, 7, 14, 21].map((i) => round(sum(days.slice(i, i + 7))));
  const baseline = mean(weeks.slice(0, 3));
  const current = weeks[3];
  // Needs a real baseline: some load at least three weeks ago, and more than a trivial week now.
  if (weeks[0] === 0 || current < rule.minWeeklyLoad) {
    return { detected: false, points: 0, weeks, baseline: round(baseline), current };
  }
  const change = Math.round(((current - baseline) / baseline) * 100);
  const level = rule.levels.find((l) => change >= l.over);
  return { detected: Boolean(level), points: level?.points || 0, severity: level?.severity, change, weeks, baseline: round(baseline), current };
}

// Unbroken run of heavy days that is still going (today may not have filled up yet).
function detectRecovery(data, today) {
  const rule = C.RECOVERY;
  const days = [...dailyLoads(data, addDays(today, -(rule.lookbackDays - 1)), today).values()].reverse();
  const start = days[0].total > rule.highLoad ? 0 : 1;
  let streak = 0;
  while (start + streak < days.length && days[start + streak].total > rule.highLoad) streak += 1;
  const detected = streak >= rule.streakDays;
  return { detected, points: detected ? rule.points : 0, streak, lastRestDay: days[start + streak]?.date || null };
}

function pearson(xs, ys) {
  const mx = mean(xs);
  const my = mean(ys);
  const cov = sum(xs.map((x, i) => (x - mx) * (ys[i] - my)));
  const spread = Math.sqrt(sum(xs.map((x) => (x - mx) ** 2)) * sum(ys.map((y) => (y - my) ** 2)));
  return spread === 0 ? 0 : cov / spread;
}

const slope = (ys) => sum(ys.map((y, i) => (i - (ys.length - 1) / 2) * y));

// Working more while scoring less, month over month.
function detectDrift(data, today) {
  const rule = C.DRIFT;
  const from = addDays(today, -Math.round(rule.lookbackMonths * 30.4));
  const load = new Map();
  for (const day of dailyLoads(data, from, today).values()) {
    const month = day.date.slice(0, 7);
    load.set(month, [...(load.get(month) || []), day.total]);
  }
  const marks = new Map();
  for (const grade of data.grades) {
    const key = dayKey(grade.date);
    if (key < from || key > today) continue;
    marks.set(key.slice(0, 7), [...(marks.get(key.slice(0, 7)) || []), grade.percentage]);
  }
  const months = [...marks.keys()].sort()
    .map((month) => ({ month, load: round(mean(load.get(month) || [])), grade: round(mean(marks.get(month))) }))
    .filter((m) => m.load > 0);
  if (months.length < rule.minMonths) return { detected: false, points: 0, months };
  const correlation = round(pearson(months.map((m) => m.load), months.map((m) => m.grade)), 2);
  const detected = correlation < rule.correlation && slope(months.map((m) => m.load)) > 0 && slope(months.map((m) => m.grade)) < 0;
  return { detected, points: detected ? rule.points : 0, correlation, months };
}

// Low averages, weak subjects and falling marks.
function analyzeGrades({ grades }, today) {
  const rule = C.GRADES;
  const recent = grades.filter((g) => dayKey(g.date) <= today).sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 20);
  if (!recent.length) return { detected: false, points: 0, average: null, weakSubjects: [], declining: false };

  const bySubject = new Map();
  for (const g of recent) {
    const key = g.subject.trim().toLowerCase();
    if (!bySubject.has(key)) bySubject.set(key, { subject: g.subject.trim(), marks: [] });
    bySubject.get(key).marks.push(g.percentage);
  }
  const average = round(mean(recent.map((g) => g.percentage)));
  const weakSubjects = [...bySubject.values()].map((s) => ({ subject: s.subject, average: round(mean(s.marks)) }))
    .filter((s) => s.average < rule.lowAverage).sort((a, b) => a.average - b.average);
  const declining = recent.length >= 6
    && mean(recent.slice(0, 3).map((g) => g.percentage)) < mean(recent.slice(3, 6).map((g) => g.percentage)) - rule.declinePoints;

  let points = 0;
  if (average < rule.lowAverage) points += 15;
  if (weakSubjects.length >= 2) points += 15;
  else if (weakSubjects.length === 1) points += 10;
  if (declining) points += 15;
  const strong = points === 0 && average > rule.strongAverage;
  return {
    detected: points > 0, strong, points: strong ? -5 : Math.min(points, rule.maxPoints), average, weakSubjects, declining
  };
}

// ---------- Score ----------

const riskFor = (score) => (score >= C.RISK.high ? 'high' : score >= C.RISK.medium ? 'medium' : 'low');
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function evaluate(data, today = dayKey()) {
  const signals = {
    collision: detectCollision(data, today),
    volatility: detectVolatility(data, today),
    recovery: detectRecovery(data, today),
    drift: detectDrift(data, today),
    grades: analyzeGrades(data, today)
  };
  const { collision, volatility, recovery, drift, grades } = signals;

  const gradeNotes = [];
  if (grades.average !== null && grades.average < C.GRADES.lowAverage) gradeNotes.push(`average is ${grades.average}%`);
  if (grades.weakSubjects.length) gradeNotes.push(`${plural(grades.weakSubjects.length, 'subject')} below ${C.GRADES.lowAverage}%`);
  if (grades.declining) gradeNotes.push('recent marks are falling');

  const factors = [
    { key: 'collision', label: 'Deadline collision', max: 30, points: collision.points,
      detail: collision.detected
        ? `${plural(collision.window.items.length, 'item')} and about ${collision.window.hours} hours of work due within one week`
        : 'No crowded week in the next 14 days' },
    { key: 'volatility', label: 'Workload spike', max: 25, points: volatility.points,
      detail: volatility.detected ? `This week is ${volatility.change}% heavier than your three-week average`
        : 'This week is in line with recent weeks' },
    { key: 'recovery', label: 'Missed recovery', max: 25, points: recovery.points,
      detail: recovery.detected ? `${recovery.streak} heavy days in a row without a lighter day`
        : recovery.streak > 1 ? `${recovery.streak} heavy days in a row so far` : 'You have had recent lighter days' },
    { key: 'drift', label: 'Effort and grades diverging', max: 20, points: drift.points,
      detail: drift.detected ? `Workload rose while marks fell over ${drift.months.length} months`
        : drift.months.length < C.DRIFT.minMonths ? 'Needs three months with both tasks and grades' : 'Marks are holding up against workload' },
    { key: 'grades', label: 'Grades', max: C.GRADES.maxPoints, points: grades.points,
      detail: grades.average === null ? 'No grades recorded yet'
        : grades.detected ? gradeNotes.join(', ').replace(/^./, (c) => c.toUpperCase())
          : `Average ${grades.average}%${grades.strong ? ', a strong result that lowers your score' : ''}` }
  ];
  const score = Math.max(0, Math.min(100, sum(factors.map((f) => f.points))));
  return { day: today, score, risk: riskFor(score), factors, reasons: factors.filter((f) => f.points > 0).map((f) => f.detail), signals };
}

// Projects the score over the coming weeks from work that is already scheduled.
function outlook(data, today = dayKey()) {
  return Array.from({ length: C.OUTLOOK_WEEKS }, (_, i) => {
    const from = addDays(today, i * 7 + 1);
    const to = addDays(from, 6);
    const days = rangeKeys(from, to).map((key) => evaluate(data, key));
    const peak = days.reduce((a, b) => (b.score > a.score ? b : a));
    const load = [...dailyLoads(data, from, to).values()];
    return {
      week: i + 1, from, to, score: peak.score, risk: peak.risk, peakDay: peak.day, reasons: peak.reasons,
      load: round(sum(load.map((d) => d.total))), taskCount: sum(load.map((d) => d.taskCount))
    };
  });
}

function workloadSummary(data, today, days) {
  const list = [...dailyLoads(data, addDays(today, -(days - 1)), today).values()];
  const last28 = totals(data, addDays(today, -27), today);
  const weeks = [0, 7, 14, 21].map((i) => sum(last28.slice(i, i + 7)));
  return {
    days: list,
    highLoad: C.RECOVERY.highLoad,
    stats: {
      dailyAverage: round(mean(list.map((d) => d.total))),
      peak: list.reduce((a, b) => (b.total > a.total ? b : a)),
      thisWeek: round(weeks[3]),
      typicalWeek: round(mean(weeks.slice(0, 3))),
      heavyDays: list.filter((d) => d.total > C.RECOVERY.highLoad).length
    }
  };
}

module.exports = {
  dailyLoads, detectCollision, detectVolatility, detectRecovery, detectDrift, analyzeGrades,
  evaluate, outlook, workloadSummary, riskFor
};
