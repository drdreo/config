import io
import json
from pathlib import Path
import runpy
import unittest
from contextlib import redirect_stdout
from unittest.mock import patch
from types import SimpleNamespace

rows = runpy.run_path(str(Path(__file__).resolve().parents[1] / 'bin/dreo-pr-rows'))
url = 'https://github.com/example/test/pull/42'
sha = 'a' * 40


class Rows(unittest.TestCase):
    def setUp(self):
        self.page = {'pageInfo': {'hasNextPage': False}, 'nodes': [{'__typename': 'CheckRun'}], 'totalCount': 1}
        self.commit = {'oid': sha, 'statusCheckRollup': {'state': 'PENDING', 'contexts': self.page}}
        self.pr = {'url': url, 'state': 'OPEN', 'isDraft': True, 'headRefOid': sha, 'title': 'Fixture',
                   'additions': 2, 'deletions': 3, 'commits': {'nodes': [{'commit': self.commit}]}}
        self.body = {'data': {'viewer': {'id': 'viewer'}, 'p0': {'pullRequest': self.pr}}}

    def row(self):
        return rows['result']([url], self.body)['rows'][0]

    def test_batch(self):
        out = io.StringIO()
        with patch('subprocess.run', return_value=SimpleNamespace(stdout=json.dumps(self.body), stderr=b'', returncode=0)) as run, redirect_stdout(out):
            rows['main']([url])
        args, = run.call_args.args
        self.assertEqual(args[:5], ['gh', 'api', '--hostname', 'github.com', 'graphql'])
        self.assertIn('o0=example', args)
        self.assertNotIn('mutation', ' '.join(args))
        self.assertEqual(json.loads(out.getvalue())['rows'][0]['state'], 'DRAFT')

    def test_checks(self):
        self.assertEqual(self.row()['checks'], 'Checks pending')
        self.page['pageInfo']['hasNextPage'] = True
        self.assertEqual(self.row()['checks'], 'Checks partial')
        self.commit['statusCheckRollup'] = None
        self.assertEqual(self.row()['checks'], 'No checks')
        self.commit['oid'] = 'b' * 40
        self.assertEqual(self.row()['checks'], 'Checks unknown')

    def test_access(self):
        self.body['errors'] = [{'path': ['p0', 'pullRequest', 'commits']}]
        self.assertEqual(self.row()['checks'], 'Checks unknown')
        self.body['errors'] = [{'path': ['p0'], 'type': 'NOT_FOUND'}]
        self.assertIsNone(self.row())
        self.body.pop('errors')
        self.body['data']['viewer'] = None
        self.assertIsNone(self.row())

    def test_targets(self):
        for args in ([], [url] * 5, [url.replace('github.com', 'elsewhere.test')], [url + '\n'], [url + '?x'], [url.replace('/test/', '/../')]):
            with self.assertRaises(ValueError):
                rows['request'](args)


if __name__ == '__main__':
    unittest.main()
