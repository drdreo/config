"""Exercise the real SQLite transactions with fixture Core/App observations."""
import concurrent.futures
import json
from pathlib import Path
import runpy
import sqlite3
import tempfile
import unittest
import uuid
from unittest.mock import patch

store = runpy.run_path(str(Path(__file__).resolve().parents[1] / 'bin/dreo-pr-store'))
A = 'https://github.com/example/widgets/pull/17'
B = 'https://github.com/example/widgets/pull/42'


class Store(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        home = patch.object(Path, 'home', return_value=Path(tmp.name))
        home.start()
        self.addCleanup(home.stop)
        self.nodes = {}
        for i, parent in enumerate((None, 't0', 't1', 't0', 't2')):
            self.nodes[f't{i}'] = dict(address=f't{i}', state='live', parent=parent, foreground={'pid': i+100}, created_ms=i, labels={})
        self.tabs = []
        for i, name in ((0,'Coordinator'), (1,'Task'), (3,'Other')):
            self.nodes[f't{i}']['labels'].update({'herdr.space':'space', 'herdr.tab':f'tab{i}'})
            self.tabs.append(dict(id=f'tab{i}',name=name,terminals=[{'terminal':f't{i}'}]))
        self.world = dict(machine=None, id='space', tabs=self.tabs)
        self.s = [str(uuid.uuid4()) for _ in range(5)]
        self.db = store['database']()
        self.addCleanup(self.db.close)

    def call(self, cmd, *args):
        if cmd == 'hc':
            return json.dumps(self.nodes[args[1]])
        self.assertEqual((cmd, args), ('herdr-app', ('ls',)))
        return json.dumps(dict(spaces=[self.world]))

    def do(self, op, i, *extra, db=None):
        args = [op, f't{i}'] if op == 'list' else [op,self.s[i],str(i+100),*extra]
        label = lambda t,k,v: self.nodes[t]['labels'].update({k:v})
        with patch.dict(store['get'].__globals__, call=self.call):
            return store['operate'](db or self.db, args, f't{i}', label=label)

    def test_membership(self):
        # A specialist kept in its lead's tab remains a contributor, not a second lead.
        self.nodes['t2']['labels'].update({'herdr.space':'space', 'herdr.tab':'tab1'})
        for i in [1,2,3,4]: self.do('bind',i)
        self.do('add',1,'paste',A)
        self.do('add',2,'read',B)
        self.do('add',4,'read',A)
        self.nodes['t2']['state'] = self.nodes['t4']['state'] = 'finished'
        self.assertEqual(self.do('list',1), [A,B])
        self.assertEqual(self.do('list',3), [])
        with self.assertRaises((ValueError,TypeError)): self.do('list',0)
        old = self.s[1]
        self.s[1] = str(uuid.uuid4())
        self.do('bind',1)
        self.assertEqual(self.do('list',1), [])
        self.do('unbind',1)
        self.s[1] = old
        self.do('bind',1)
        self.assertEqual(self.do('list',1), [A,B])
        self.nodes['t1']['foreground']['pid'] += 1
        self.assertEqual(self.do('list',1), [])

    def test_ownership_change(self):
        self.do('bind',1); self.do('bind',2)
        self.s[1] = str(uuid.uuid4()); self.do('bind',1)
        self.do('add',2,'read',A)
        self.assertEqual(self.do('list',1), [])
        self.nodes['t2']['parent'] = 't2'
        with self.assertRaises(ValueError): self.do('add',2,'read',B)
        for target in ['https://github.com.evil/a/b/pull/4', 'https://github.com/o/../pull/1', A+'?q=x', B+';echo']:
            with self.assertRaises(ValueError): self.do('add',1,'read',target)
        self.world['machine'] = 'remote'
        with self.assertRaises(ValueError): self.do('list',1)

    def test_binding_diagnostics_leave_failed_sessions_unbound(self):
        def rejected(code, i):
            with self.assertRaises(store['BindingUnavailable']) as error: self.do('bind',i)
            self.assertEqual(error.exception.code, code)
            self.assertIsNone(store['current'](self.db, self.nodes[f't{i}']))
        rejected(3, 0)  # Coordinator
        self.nodes['t3']['parent'] = None
        rejected(3, 3)  # Independent tab, even though its labels and pane match
        rejected(5, 4)  # Deep helper before the lead binds
        self.nodes['t1']['foreground']['pid'] += 1
        rejected(4, 1)
        self.nodes['t1']['foreground']['pid'] -= 1
        self.do('bind',1); self.do('bind',4)
        marker = self.nodes['t1']['labels'][store['LABEL']]
        self.nodes['t1']['labels'][store['LABEL']] = 'stale'
        self.do('add',4,'read',A)
        self.assertEqual(self.do('list',1), [])
        self.assertEqual(self.db.execute('SELECT count(*) FROM contribution').fetchone(), (0,))
        self.nodes['t1']['labels'][store['LABEL']] = marker
        self.nodes['t1']['created_ms'] += 1
        with self.assertRaises(ValueError): self.do('add',1,'manual',B)

    def test_concurrent_writers(self):
        self.do('bind',1); self.do('bind',2)
        def add(i):
            db = store['database']()
            try:
                store['operate'](db, ['add',self.s[2],'102','read',f'https://github.com/o/r/pull/{i}'], 't2', label=lambda *a: None)
            finally: db.close()
        with patch.dict(store['get'].__globals__, call=self.call), concurrent.futures.ThreadPoolExecutor(8) as pool:
            list(pool.map(add, range(1,33)))
        self.assertEqual(len(self.do('list',1)),32)


if __name__ == '__main__': unittest.main()
