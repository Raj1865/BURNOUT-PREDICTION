require('./helpers');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const engine = require('../backend/services/engine');
const { addDays, startOfDay, dayKey } = require('../backend/utils/dates');

const TODAY = '2026-03-15';
const at = (n) => new Date(startOfDay(addDays(TODAY, n)).getTime() + 10 * 3600000);
const task = (n, type, hours, extra = {}) => ({ title: `${type} ${n}`, type, deadline: at(n), estimatedEffort: hours, completed: false, ...extra });
const event = (n, eventType, length = 0) => ({ title: eventType, eventType, startDate: at(n), endDate: at(n + length) });
const grade = (n, percentage, subject = 'Maths') => ({ subject, percentage, date: at(n) });
const data = (d = {}) => ({ tasks: [], events: [], grades: [], ...d });

describe('days', () => {
  test('a late-night deadline counts on the local day', () => {
    assert.equal(dayKey('2026-03-15T17:30:00Z'), '2026-03-15'); // 11 pm in India
    assert.equal(dayKey('2026-03-15T19:00:00Z'), '2026-03-16'); // 12.30 am in India
    assert.equal(startOfDay('2026-03-15').toISOString(), '2026-03-14T18:30:00.000Z');
  });
});

describe('workload', () => {
  test('weights tasks and events as documented', () => {
    const days = engine.dailyLoads(data({ tasks: [task(0, 'exam', 5), task(0, 'assignment', 3)], events: [event(0, 'exam')] }), TODAY, TODAY);
    assert.deepEqual(days.get(TODAY), { date: TODAY, taskScore: 19.5, eventScore: 8, total: 27.5, taskCount: 2, eventCount: 1 });
  });
  test('holidays add no load and multi-day events count every day', () => {
    const days = engine.dailyLoads(data({ events: [event(0, 'holiday'), event(-1, 'exam', 2)] }), addDays(TODAY, -1), addDays(TODAY, 2));
    assert.deepEqual([...days.values()].map((d) => d.total), [8, 8, 8, 0]);
  });
});

describe('collision', () => {
  const hit = (d) => engine.detectCollision(data(d), TODAY).detected;
  test('three major items in a week', () => assert.equal(hit({ tasks: [1, 3, 5].map((n) => task(n, 'exam', 2)) }), true));
  test('two major items are fine', () => assert.equal(hit({ tasks: [1, 3].map((n) => task(n, 'exam', 2)) }), false));
  test('50 hours in a week', () => assert.equal(hit({ tasks: [task(2, 'assignment', 25), task(4, 'assignment', 25)] }), true));
  test('finds a cluster that spans two calendar weeks', () => assert.equal(hit({ tasks: [5, 7, 9].map((n) => task(n, 'project', 4)) }), true));
  test('ignores completed tasks, spread-out work, holidays and anything past 14 days', () => {
    assert.equal(hit({ tasks: [1, 3, 5].map((n) => task(n, 'exam', 2, { completed: true })) }), false);
    assert.equal(hit({ tasks: [0, 6, 13].map((n) => task(n, 'exam', 2)) }), false);
    assert.equal(hit({ events: [1, 2, 3, 4, 5, 6].map((n) => event(n, 'holiday')) }), false);
    assert.equal(hit({ tasks: [15, 16, 17].map((n) => task(n, 'exam', 2)) }), false);
  });
});

describe('volatility', () => {
  const run = (hours) => engine.detectVolatility(data({ tasks: hours.map((h, i) => task(-24 + i * 7, 'other', h)) }), TODAY);
  test('bands follow the documented points', () => {
    assert.equal(run([20, 20, 20, 28]).points, 0);
    assert.equal(run([20, 20, 20, 32]).points, 15);
    assert.equal(run([20, 20, 20, 45]).points, 20);
    assert.equal(run([20, 20, 20, 65]).points, 25);
  });
  test('needs a baseline and a meaningful week', () => {
    assert.equal(run([0, 0, 20, 60]).points, 0);
    assert.equal(run([1, 1, 1, 9]).points, 0);
  });
});

describe('recovery', () => {
  const run = (days) => engine.detectRecovery(data({ tasks: days.map((n) => task(n, 'other', 12)) }), TODAY);
  test('seven heavy days in a row', () => assert.deepEqual([run([0, -1, -2, -3, -4, -5, -6]).points, run([0, -1, -2, -3, -4, -5]).points], [25, 0]));
  test('a light day resets the streak', () => assert.equal(run([0, -1, -2, -4, -5, -6, -7, -8, -9, -10]).streak, 3));
  test('an empty today does not end the streak early', () => assert.equal(run([-1, -2, -3, -4, -5, -6, -7]).detected, true));
});

describe('drift', () => {
  const months = [-95, -65, -35, -5];
  const run = (loads, marks) => engine.detectDrift(data({
    tasks: loads.map((h, i) => task(months[i], 'other', h)), grades: marks.map((m, i) => grade(months[i], m))
  }), TODAY);
  test('rising load with falling marks', () => assert.equal(run([10, 20, 30, 40], [85, 78, 70, 62]).points, 20));
  test('rising load with steady or better marks', () => assert.equal(run([10, 20, 30, 40], [70, 74, 78, 82]).points, 0));
  test('needs three months', () => assert.equal(run([10, 40], [85, 60]).points, 0));
});

describe('grades', () => {
  const run = (grades) => engine.analyzeGrades(data({ grades }), TODAY);
  test('counts weak subjects, not weak papers', () => assert.equal(run([grade(-1, 40), grade(-2, 45)]).weakSubjects.length, 1));
  test('falling marks count even when the average is fine', () => {
    const result = run([70, 70, 70, 90, 90, 90].map((m, i) => grade(-i - 1, m)));
    assert.equal(result.declining, true);
    assert.equal(result.points, 15);
  });
  test('strong results lower the score; the worst case is capped at 40', () => {
    assert.equal(run([grade(-1, 90)]).points, -5);
    assert.equal(run([30, 30, 30, 55, 55, 55].map((m, i) => grade(-i - 1, m, i % 2 ? 'Maths' : 'Physics'))).points, 40);
  });
});

describe('score', () => {
  test('an empty account scores zero', () => {
    const result = engine.evaluate(data(), TODAY);
    assert.deepEqual([result.score, result.risk, result.reasons], [0, 'low', []]);
  });
  test('risk bands are 0-29, 30-59 and 60-100', () => {
    assert.deepEqual([29, 30, 59, 60, 100].map(engine.riskFor), ['low', 'medium', 'medium', 'high', 'high']);
  });
  test('never exceeds 100 and matches its factors', () => {
    const worst = engine.evaluate(data({
      tasks: [...Array(10).keys()].map((n) => task(-n, 'exam', 12))
        .concat([1, 2, 3].map((n) => task(n, 'exam', 20)), [-10, -17, -24].map((n) => task(n, 'other', 2)), [-95, -65, -35].map((n, i) => task(n, 'other', 1 + i))),
      grades: [80, 60, 45, 20, 20, 20].map((m, i) => grade([-95, -65, -35, -4, -3, -2][i], m, i % 2 ? 'A' : 'B'))
    }), TODAY);
    assert.equal(worst.risk, 'high');
    assert.ok(worst.score <= 100);
    assert.equal(worst.score, Math.min(100, worst.factors.reduce((a, f) => a + f.points, 0)));
  });
  test('outlook warns about a crowded week before it arrives', () => {
    const d = data({ tasks: [22, 23, 24].map((n) => task(n, 'exam', 6)) });
    assert.equal(engine.evaluate(d, TODAY).score, 0);
    const weeks = engine.outlook(d, TODAY);
    assert.deepEqual(weeks.map((w) => w.risk), ['low', 'medium', 'medium']);
    assert.equal(weeks.length, 3);
  });
});
