// Rule-based next steps, built from the student's own data. Always available.
const { RISK } = require('../config/constants');
const { displayDay } = require('../utils/dates');

function buildActions({ score, risk, signals }) {
  const { collision, volatility, recovery, drift, grades } = signals;
  const actions = [];
  const add = (priority, title, description, steps) => actions.push({ priority, title, description, steps });

  if (collision.detected) {
    const { window } = collision;
    const largest = [...window.items].filter((i) => i.kind === 'task').sort((a, b) => b.hours - a.hours).slice(0, 2);
    add('high', 'Spread out your busiest week',
      `${window.items.length} items need about ${window.hours} hours between ${displayDay(window.from)} and ${displayDay(window.to)}.`, [
        largest.length ? `Start early on ${largest.map((i) => `"${i.title}" (${i.hours}h)`).join(' and ')}` : 'Prepare for the first of these events now',
        'Ask for an extension on the least important deadline, ideally before the week begins',
        'Break anything over 5 hours into parts with their own deadlines'
      ]);
  }
  if (recovery.detected) {
    add('high', 'Take a lighter day', `You have had ${recovery.streak} heavy days in a row.`, [
      'Keep one day in the next three free of deadlines', 'Protect 7-8 hours of sleep tonight and tomorrow',
      'Move one non-urgent task to next week'
    ]);
  }
  if (volatility.detected) {
    add(volatility.points >= 20 ? 'high' : 'medium', 'Steady a sudden jump in workload',
      `This week scores ${volatility.current} against a typical ${volatility.baseline}.`, [
        'List everything due this week and mark what truly cannot move', 'Set a daily limit and stop when you reach it',
        'Work in 25-minute blocks with short breaks'
      ]);
  }
  if (drift.detected) {
    add('high', 'Change how you study, not how long', 'Your workload has gone up over recent months while your marks have gone down.', [
      'Swap re-reading for practice questions and self-testing', 'Ask an instructor to review one recent answer script with you',
      'Discuss your course load with your proctor'
    ]);
  }
  if (grades.detected) {
    const weak = grades.weakSubjects.slice(0, 3).map((s) => `${s.subject} (${s.average}%)`);
    add(grades.average < 50 ? 'high' : 'medium', 'Get support in weaker subjects',
      weak.length ? `Focus first on ${weak.join(', ')}.` : 'Your recent marks are lower than the ones before.', [
        'Book office hours for your lowest subject this week', 'Work through one past paper per weak subject',
        'Join or form a small study group'
      ]);
  }
  if (risk !== 'low') {
    add(risk === 'high' ? 'high' : 'medium', 'Talk to someone', 'You do not have to manage this alone.', [
      'Tell your proctor or a friend how the week is going', 'Contact your campus counselling service',
      'If you feel unsafe or in crisis, call your local emergency number straight away'
    ]);
  }
  if (!actions.length) {
    add('low', 'Keep your current rhythm', 'Nothing in your schedule suggests rising burnout risk.', [
      'Add new deadlines as soon as you hear about them', 'Keep at least one light day each week'
    ]);
  }

  const order = { high: 0, medium: 1, low: 2 };
  actions.sort((a, b) => order[a.priority] - order[b.priority]);
  const limits = score >= RISK.high ? 'New exams, projects and tasks over 5 hours are paused until your score drops below 60.'
    : score >= 40 ? 'Single tasks over 8 hours are paused until your score drops below 40.' : null;
  return { actions, limits };
}

module.exports = { buildActions };
