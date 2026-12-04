import { View, div } from 'gpui-kit';
import { v_flex, h_flex } from 'gpui-base';
import { spaces, panes, terminals, layout, props, run, theme } from 'herdr';
import { checklist } from './checklist.js';
import { context } from './model.js';

const openTodos = () => {
  run('layout.select', {stack: 'panel-body', child: 'task-overview'});
  run('layout.show', {id: 'panel'});
};
const closePanel = () => run('layout.hide', {id: 'panel'});

export default class TaskOverview extends View {
  render() {
    const space = spaces().find(s => s.active);
    const scope = context(space, panes(), terminals());
    const t = theme();
    if (props()?.toggle) {
      const work = layout()?.children?.find(n => n.id === 'work');
      const panel = work?.children?.find(n => n.id === 'work-body')?.children?.find(n => n.id === 'panel');
      if (!panel) return div();
      const on = !panel.hidden && panel.children?.find(n => n.id === 'panel-body')?.active === 'task-overview';
      // Only apply defaults on context transitions. Closing Todos or selecting
      // stock Files/Changes is a user choice, not a reason to reopen Todos.
      if (this.key !== scope?.key || (!scope && on)) {
        this.key = scope?.key;
        if (scope?.coordinator && panel.hidden) openTodos();
        else if (!scope?.coordinator && on) closePanel();
      }
      if (!scope) return div();
      return h_flex().size_full().items_center().child(div().id('toggle-todos').px(8).py(4).rounded(6)
        .text_size(12).text_color(t.foreground).when(on, el => el.bg(t.selected)).cursor_pointer().hover(el => el.bg(t.hover))
        .on_mouse_down('left', (_e, cx) => cx.stop_propagation()).on_click(on ? closePanel : openTodos).child('Todos'));
    }
    if (!scope) return div();
    if (this.foldScope !== scope.key) {
      this.foldScope = scope.key;
      this.folds = {};
    }
    return v_flex().size_full().min_h(0).px(8).py(8).text_color(t.foreground)
      .child(v_flex().flex_1().min_h(0).overflow_y_scrollbar().child(checklist(scope, t, this.folds, (key, open, cx) => {
        this.folds[key] = open;
        cx.notify();
      })));
  }
}
