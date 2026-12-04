"""Start a parent-linked task in a new tab of the calling coordinator's space."""

import argparse
import json
import os
import subprocess
import sys
import time
import uuid


def query(*argv):
    return json.loads(subprocess.check_output(argv, text=True, timeout=15))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--name', required=True)
    parser.add_argument('--title', required=True)
    parser.add_argument('--cwd', required=True)
    parser.add_argument('argv', nargs=argparse.REMAINDER)
    args = parser.parse_args()
    if args.argv[:1] != ['--'] or len(args.argv) < 2:
        parser.error('pass the interactive agent and task after --')
    me = os.environ.get('HC_TERMINAL_ID')
    if not me:
        sys.exit('No calling Core terminal')
    caller = query('hc', 'get', me, '--json')
    space = caller.get('labels', {}).get('herdr.space')
    spaces = query('herdr-app', 'ls')['spaces']
    tabs = [t for s in spaces if s['id'] == space for t in s['tabs'] if t['name'] == 'Coordinator']
    if caller['parent'] or len(tabs) != 1 or [t['terminal'] for t in tabs[0]['terminals']] != [me]:
        sys.exit('Expected the sole root terminal in one Coordinator tab in its own local space')
    tab = 'tb' + uuid.uuid4().hex
    child = query('hc', 'run', '--bg', '--json', '--parent', me, '--name', args.name,
                  '--cwd', args.cwd, '--label', 'herdr.space=' + space, '--label', 'herdr.tab=' + tab,
                  '--', *args.argv[1:])
    print(json.dumps({'terminal': child['address'], 'parent': me, 'space': space, 'tab': tab}), flush=True)
    for _ in range(20):
        visible = query('herdr-app', 'ls')['spaces']
        if any(t['id'] == tab and any(p['terminal'] == child['address'] for p in t['terminals'])
               for s in visible if s['id'] == space for t in s['tabs']):
            subprocess.run(['herdr-app', 'do', 'tab.rename', json.dumps({'id': tab, 'name': args.title})], check=True)
            return
        time.sleep(0.1)
    sys.exit('Child started; app adoption unverified. Inspect that terminal; do not relaunch.')


if __name__ == '__main__':
    main()
