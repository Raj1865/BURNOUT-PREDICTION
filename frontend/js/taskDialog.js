import { h, field, form, dialog, options, localInput, notice, post, put, toast, dayOf } from './core.js';

const TYPES = options('assignment', 'exam', 'project', 'quiz', 'placement', 'hackathon', 'other');

export function showBlocked(info) {
  dialog('Not added, to protect your week', (close) => h('div', { class: 'stack' }, notice('high', info.reason),
    h('div', null, h('h3', null, 'What you can do instead'), h('ul', { class: 'steps', style: { gap: '0' } }, h('li', null, h('ul', null, info.recommendations.map((r) => h('li', null, r)))))),
    h('div', { class: 'dialog-foot', style: { marginTop: 0 } }, h('button', { class: 'btn primary', type: 'button', onclick: close }, 'OK'))));
}

export function taskDialog(task, onsaved, day) {
  const tomorrow = new Date(Date.now() + 86400000);
  dialog(task ? 'Edit task' : 'Add task', (close) => form({
    submit: task ? 'Save changes' : 'Add task', cancel: close,
    onsubmit: async (values) => {
      const body = { ...values, deadline: new Date(values.deadline).toISOString() };
      try {
        const result = task ? await put(`/tasks/${task._id}`, body) : await post('/tasks', body);
        close();
        toast(result.warning || (task ? 'Changes saved' : 'Task added'));
        onsaved();
      } catch (error) {
        if (!error.data?.blocked) throw error;
        close();
        showBlocked(error.data);
      }
    }
  },
  field('Title', 'title', { value: task?.title, maxLength: 200 }),
  h('div', { class: 'cols' },
    field('Type', 'type', { options: TYPES, value: task?.type }), field('Subject', 'subject', { value: task?.subject, maxLength: 100 }),
    field('Due', 'deadline', { type: 'datetime-local', value: task ? localInput(task.deadline) : `${day || dayOf(tomorrow)}T23:59` }),
    field('Estimated effort (hours)', 'estimatedEffort', { type: 'number', min: 0.5, max: 100, step: 0.5, value: task?.estimatedEffort }))));
}
