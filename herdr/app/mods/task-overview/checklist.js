import { div, svg } from 'gpui-kit';
import { Button, h_flex, v_flex } from 'gpui-base';
import { feed } from './model.js';

const states = {completed: 'Completed', in_progress: 'In progress', pending: 'Pending'};

function item([state, subject], t) {
  const active = state === 'in_progress';
  const description = `${states[state]}: ${subject}`;
  return h_flex().role('list_item').accessibility_label(description).tooltip(description)
    .items_start().gap(9).py(3)
    .child(svg(`mods/task-overview/${state}.svg`).size(14).mt(2).flex_none().text_color(active ? t.foreground : t.muted))
    .child(div().min_w(0).flex_1().whitespace_normal().overflow_hidden().text_size(13)
      .text_color(active ? t.foreground : t.muted).when(active, el => el.font_medium()).child(subject));
}

export function checklist({tasks, title, coordinator}, t, folds, toggle) {
  const counts = {completed: 0, in_progress: 0, pending: 0};
  const lists = [], notes = [];
  let total = 0;
  for (const {tab, rows} of tasks) for (const {agent} of rows) {
    const data = feed(agent);
    const owner = agent.name || agent.address;
    const source = [coordinator && tab.name, rows.length > 1 && owner].filter(Boolean).join(' · ');
    if (!data.items) {
      notes.push(`${source || owner}: checklist ${data.overflow ? 'too large' : 'unavailable'}.`);
      continue;
    }
    total += data.items.length;
    for (const [state] of data.items) counts[state]++;
    const visible = data.items.filter(([state]) => folds[state] !== false);
    if (visible.length) lists.push({source, visible});
  }
  const label = text => div().min_w(0).whitespace_normal().text_size(11).text_color(t.muted).child(text);
  const button = (key, text, hint, open) => Button.new(`toggle-${key}`).cursor_pointer().rounded(4).px(4).py(2)
    .accessibility_label(hint).tooltip(hint).hover(el => el.bg(t.hover))
    .on_click((_e, cx) => toggle(key, !open, cx)).child(label(text));
  const summary = `${counts.completed} of ${total}${notes.length ? ' known' : ''} done`;
  const filtering = Object.keys(states).some(key => counts[key] && folds[key] === false);
  const body = v_flex().flex_none().min_w(0).gap(7).px(3).pt(3)
    .child(h_flex().items_center().justify_between().flex_wrap().gap(3)
      .child(label(title)).when(total > 0, el => el.child(button('filters', `${summary}${filtering ? ' · filtered' : ''} ${folds.filters ? '▴' : '▾'}`,
        `${summary}. ${folds.filters ? 'Hide' : 'Show'} status filters`, !!folds.filters))));
  if (folds.filters) {
    const filters = h_flex().gap(3).flex_wrap();
    for (const [state, name] of Object.entries(states)) if (counts[state]) {
      const open = folds[state] !== false;
      filters.child(button(state, `${open ? '▾' : '▸'} ${name} ${counts[state]}`, `${open ? 'Hide' : 'Show'} ${name} todos`, open));
    }
    body.child(filters);
  }
  for (const {source, visible} of lists) {
    body.child(v_flex().min_w(0).flex_none().gap(4)
      .when(Boolean(source), el => el.child(label(source)))
      .child(v_flex().role('list').min_w(0).px(10).py(6).rounded(9).border_1().border_color(t.border).bg(t.surface)
        .children(visible.map(row => item(row, t)))));
  }
  if (!total) body.child(label(!tasks.length ? 'No live tasks for this Coordinator.' : notes.length ? 'No known todos.' : 'No todos yet.'));
  if (total && !lists.length) body.child(label('All statuses hidden.'));
  if (notes.length) body.child(v_flex().gap(4).children(notes.map(label)));
  return body;
}
