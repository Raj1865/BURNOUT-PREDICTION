// Every number the burnout engine uses lives here.
module.exports = {
  TASK_TYPES: ['exam', 'project', 'assignment', 'quiz', 'placement', 'hackathon', 'other'],
  EVENT_TYPES: ['exam', 'assignment', 'project', 'quiz', 'holiday', 'institutional', 'personal',
    'event', 'registration', 'deadline', 'academic', 'other'],
  EXAM_TYPES: ['cat1', 'cat2', 'mid-term', 'final', 'quiz', 'assignment', 'course-project'],
  DEPARTMENTS: ['CSE', 'ECE', 'EEE', 'MECH', 'CIVIL', 'IT', 'OTHER'],
  PRIORITIES: ['high', 'medium', 'low'],
  INTERVENTION_TYPES: ['suggestion', 'warning', 'counseling', 'task-reschedule', 'other'],

  // Task score = estimated hours x weight, counted on the deadline day.
  TASK_WEIGHTS: { exam: 3, project: 2.5, hackathon: 2.5, assignment: 1.5, placement: 1.5, quiz: 1, other: 1 },

  // Event score = fixed points for each day the event covers.
  EVENT_WEIGHTS: { exam: 8, project: 4, deadline: 4, registration: 4, assignment: 3, quiz: 3, event: 3,
    institutional: 3, personal: 3, other: 3, academic: 0, holiday: 0 },
  EVENT_HOURS: 3,

  COLLISION: {
    lookaheadDays: 14, windowDays: 7, majorItems: 3, hours: 50, anyItems: 5, points: 30,
    majorTaskTypes: ['exam', 'project'],
    majorEventTypes: ['exam', 'project', 'deadline', 'registration'],
    ignoredEventTypes: ['holiday', 'academic']
  },
  VOLATILITY: {
    minWeeklyLoad: 15,
    levels: [
      { over: 200, severity: 'extreme', points: 25 },
      { over: 100, severity: 'high', points: 20 },
      { over: 50, severity: 'moderate', points: 15 }
    ]
  },
  RECOVERY: { lookbackDays: 30, highLoad: 10, streakDays: 7, points: 25 },
  DRIFT: { lookbackMonths: 6, minMonths: 3, correlation: -0.5, points: 20 },
  GRADES: { lowAverage: 60, strongAverage: 80, declinePoints: 10, maxPoints: 40 },

  RISK: { medium: 30, high: 60 },
  OUTLOOK_WEEKS: 3
};
