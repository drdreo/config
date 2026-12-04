import { View, div } from 'gpui-kit';
import { v_flex, h_flex } from 'gpui-base';
import { checking, exec, home, appHome, layout, panes, spaces, terminals, theme, window } from 'herdr';
import { context, shown, membership } from './model.js';

const PAGE = 4, FRESH = 120000;
function activeContext() {
  const w = window();
  if (checking() || !w?.visible || !w.active || appHome() !== home() + '/.config/herdr-app' || !shown(layout())) return null;
  return context(spaces(), panes(), terminals());
}
function readTool(name, args) {
  return exec(home() + '/.local/bin/' + name, args, {cwd: home(), timeout: 20000}).then(r => {
    if (r.code !== 0) throw Error('Read failed');
    return r.stdout;
  });
}
function button(id, label, action) {
  return div().id(id).px(4).text_color(theme().accent).child(label).on_click((_e,cx) => action(cx));
}

export default class SessionPRs extends View {
  init(_props, cx) {
    this.visit = null;
    this.retryAt = 0;
    if (!checking()) cx.timer.every(1000, cx => this.sync(cx)); // Hidden copies still run timers. No hidden reads.
  }
  sync(cx, rendering = false) {
    const ctx = activeContext();
    let v = this.visit;
    if ((ctx?.key !== v?.key) || ctx?.update !== v?.update) {
      this.visit = ctx ? {...ctx, page: ctx.key === v?.key ? v.page : 0, urls: [], rows: [], needed: true} : null;
      v = this.visit;
      if (!rendering) cx.notify();
    }
    if (!v) return;
    if (v.verified && Date.now() - v.verified >= FRESH) {
      v.verified = 0; v.rows = []; v.note = 'Out of date · Refresh'; if (!rendering) cx.notify();
    }
    if (rendering || this.busy || !v.needed) return;
    v.needed = false;
    this.busy = true;
    const current = () => {
      const now = activeContext();
      return this.visit === v && now?.key === v.key && now.update === v.update;
    };
    cx.spawn(async cx => {
      try {
        if (!current()) return;
        v.urls = []; // Don't expose the previous membership if the store rejects this binding.
        const urls = membership(await readTool('dreo-pr-store', ['list', v.lead]));
        if (!current()) return;
        v.urls = urls;
        v.page = Math.min(v.page, Math.max(0, Math.ceil(urls.length / PAGE) - 1));
        const page = urls.slice(v.page * PAGE, (v.page+1) * PAGE);
        v.note = '';
        cx.notify();
        if (!page.length) return;
        if (Date.now() < this.retryAt) { v.note = 'Rate limited · retry later'; return; }
        const result = JSON.parse(await readTool('dreo-pr-rows', page));
        if (result.limited) this.retryAt = Date.now() + 60000;
        if (!current()) return;
        if (!Array.isArray(result.rows) || result.rows.length !== page.length) throw Error('Read failed');
        v.rows = result.rows; v.verified = Date.now();
        if (result.limited) v.note = 'Rate limited · retry later';
      } catch {
        if (current()) { v.rows = []; v.note = 'Unavailable · check access or refresh'; }
      } finally {
        this.busy = false;
        cx.notify();
      }
    });
  }
  reload(cx, page) {
    const v = this.visit;
    if (!v || this.busy) return;
    v.page = page; v.verified = 0; v.rows = []; v.note = ''; v.needed = true;
    this.sync(cx); cx.notify();
  }
  render(cx) {
    this.sync(cx, true);
    const v = this.visit, t = theme();
    const root = v_flex().size_full().p(6).gap(3).bg(t.surface).text_color(t.foreground).text_size(12);
    const header = h_flex().justify_between().child(div().font_semibold().child('Session PRs · this task'));
    if (v) header.child(button('refresh','Refresh', cx => this.reload(cx, v.page)));
    root.child(header);
    if (!v) {
      const w = window();
      const message = !w?.visible || !w.active ? 'Focus this window to load Session PRs' :
        appHome() !== home() + '/.config/herdr-app' ? 'Unavailable in this Herdr profile' :
        !shown(layout()) ? 'Open Changes to load Session PRs' : 'No bound Pi task in this tab';
      return root.child(message);
    }
    const page = v.urls.slice(v.page * PAGE, (v.page+1) * PAGE);
    const list = v_flex().id('rows').flex_1().min_h(0).overflow_y_scroll().gap(4);
    page.forEach((url,i) => {
      const r = v.rows[i], id = url.slice(19).replace('/pull/', '#');
      const item = v_flex().id('pr-' + i).flex_none().cursor_pointer().on_click((_e,cx) => cx.open_url(url));
      item.child(div().text_color(t.accent).truncate().child(r ? `${id} · ${r.title}` : id));
      item.child(div().text_color(t.muted).truncate().child(r ? `${r.state} · +${r.additions} −${r.deletions} · ${r.checks}` : this.busy ? 'Loading…' : v.note || 'Unavailable / access required'));
      list.child(item);
    });
    if (!page.length || v.note) list.child(v.note || (this.busy || v.needed ? 'Loading…' : 'No PRs recorded'));
    root.child(list);
    const pages = Math.ceil(v.urls.length / PAGE);
    if (pages > 1) {
      const nav = h_flex().justify_between().child(`${v.page+1} / ${pages}`);
      if (v.page) nav.child(button('prev','Previous',cx => this.reload(cx, v.page-1)));
      if (v.page+1 < pages) nav.child(button('next','Show more',cx => this.reload(cx, v.page+1)));
      root.child(nav);
    }
    if (v.verified) root.child(div().text_color(t.dim).child('Retrieved ' + new Date(v.verified).toISOString().slice(11,19) + ' UTC'));
    return root;
  }
}
