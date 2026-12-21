// Decides whether a student at elevated risk should take on another commitment.
const { RISK } = require('../config/constants');

function checkNewTask(score, { type, estimatedEffort }) {
  const major = ['exam', 'project'].includes(type);
  if (score >= RISK.high && (major || estimatedEffort > 5)) {
    return {
      allowed: false,
      reason: major
        ? `Your burnout score is ${score}/100, so new exams and projects are paused until it drops below ${RISK.high}.`
        : `Your burnout score is ${score}/100, so tasks over 5 hours are paused until it drops below ${RISK.high}.`,
      recommendations: [
        'Finish or tick off work you have already completed',
        major ? 'Ask your instructor whether the date can move' : 'Split this into tasks of 5 hours or less',
        'Talk to your proctor about which deadlines matter most'
      ]
    };
  }
  if (score >= 40 && estimatedEffort > 8) {
    return {
      allowed: false,
      reason: `Your burnout score is ${score}/100, so single tasks over 8 hours are paused for now.`,
      recommendations: ['Split this into smaller tasks with their own deadlines', 'Spread the work over more than one week']
    };
  }
  if (score >= RISK.medium && major) {
    return {
      allowed: true, warning: true,
      reason: `Your burnout score is ${score}/100. This ${type} was added, but plan it carefully.`,
      recommendations: ['Keep other major deadlines out of the same week', 'Block a lighter day after it is done']
    };
  }
  return { allowed: true, warning: false };
}

module.exports = { checkNewTask };
