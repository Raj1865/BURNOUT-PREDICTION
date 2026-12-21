import { h, field, form, dialog, options, dayOf, post, put, toast } from './core.js';

const TYPES = options('event', 'exam', 'deadline', 'registration', 'holiday', 'academic', 'other');

// base is '/calendar/personal' for own events or '/admin/calendar' for shared ones.
export function eventDialog(base, event, onsaved, day = dayOf(new Date())) {
  dialog(event ? 'Edit event' : 'Add event', (close) => form({
    submit: event ? 'Save changes' : 'Add event', cancel: close,
    onsubmit: async (values) => {
      await (event ? put(`${base}/${event._id}`, values) : post(base, values));
      close();
      toast(event ? 'Changes saved' : 'Event added');
      onsaved();
    }
  },
  field('Title', 'title', { value: event?.title, maxLength: 200 }),
  h('div', { class: 'cols' },
    field('Type', 'type', { options: TYPES, value: event?.type }), field('Priority', 'priority', { options: options('medium', 'high', 'low'), value: event?.priority }),
    field('Starts', 'startDate', { type: 'date', value: event ? dayOf(event.startDate) : day }),
    field('Ends (optional)', 'endDate', { type: 'date', required: false, value: event ? dayOf(event.endDate) : '' })),
  field('Venue (optional)', 'venue', { required: false, value: event?.venue, maxLength: 100 }),
  field('Notes (optional)', 'description', { type: 'textarea', required: false, value: event?.description, maxLength: 500 })));
}
