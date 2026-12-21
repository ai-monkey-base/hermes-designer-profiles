import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const helper = fileURLToPath(new URL('../profiles/design-director/skills/motion-art-direction/search-evidence.py', import.meta.url));

test('compact web search preserves every result URL and reuses successful evidence only', () => {
  execFileSync('python3', ['-c', `
import json, pathlib, runpy, sys, tempfile
collect = runpy.run_path(sys.argv[1])['collect_web_references']
urls = [f'https://example.test/composition/{i}' for i in range(8)]
rows = [dict(title='Reference', url=url, description='A full source description. ' * 60) for url in urls]
success = {'success': True, 'data': {'web': rows, 'served_by': 'fixture'}}
calls = []
def search(*, query, limit):
    calls.append(query)
    if query == 'retry' and calls.count(query) == 1:
        return {'success': False, 'error': 'Temporary failure'}
    return success
with tempfile.TemporaryDirectory() as directory:
    candidates, failure = collect(search, ['references', 'references', 'retry'], directory, limit=8)
    assert [row['url'] for row in candidates['candidates']] == urls
    assert len(candidates['candidates'][0]['description']) <= 180
    assert json.loads(pathlib.Path(candidates['evidence']).read_text())['response'] == success
    assert json.loads(pathlib.Path(failure['evidence']).read_text())['response']['success'] is False
    assert len(json.dumps(candidates)) < len(json.dumps(success)) / 3
    result = collect(search, ['references', 'retry'], directory, limit=8)
    assert calls == ['references', 'retry', 'retry']
    assert all(len(entry['candidates']) == 8 for entry in result)
`, helper]);
});
