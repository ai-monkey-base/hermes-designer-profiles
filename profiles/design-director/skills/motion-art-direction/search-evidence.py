"""Use Hermes web_search and keep full public results out of the conversation."""

import hashlib
import json
from pathlib import Path
import tempfile


def _save(path, record, *, replace=False):
    with tempfile.NamedTemporaryFile(mode='w', encoding='utf-8', dir=path.parent, delete=False) as handle:
        temporary = Path(handle.name)
        try:
            json.dump(record, handle, ensure_ascii=False, indent=2)
            handle.close()
            if replace:
                temporary.replace(path)
            else:
                try:
                    path.hardlink_to(temporary)
                except FileExistsError:
                    return json.loads(path.read_text(encoding='utf-8'))
        finally:
            temporary.unlink(missing_ok=True)
    return record


def collect_web_references(search, queries, directory, limit=5):
    """Return small result rows; keep native responses in this revision's evidence directory."""
    root = Path(directory).resolve()
    root.mkdir(parents=True, exist_ok=True)
    summary = []
    for query in dict.fromkeys(queries):
        key = hashlib.sha256(json.dumps([query, limit]).encode()).hexdigest()[:20]
        path = root / f'web-{key}.json'
        if path.is_file():
            saved = json.loads(path.read_text(encoding='utf-8'))
        else:
            saved = {'query': query, 'limit': limit, 'response': search(query=query, limit=limit)}
            if saved['response'].get('success') is True:
                saved = _save(path, saved)
        if saved['query'] != query or saved['limit'] != limit:
            raise ValueError(f'Search evidence does not match the query: {path}')
        response = saved['response']
        if response.get('success') is not True:
            failure = root / f'web-{key}-error.json'
            _save(failure, saved, replace=True)
            summary.append({'query': query, 'evidence': str(failure),
                            'error': str(response.get('error', 'Web search failed'))[:200]})
            continue
        rows = response['data']['web']
        candidates = [
            {'title': row.get('title', ''), 'url': row['url'],
             'description': ' '.join((row.get('description') or '').split())[:180]}
            for row in rows if row.get('url')
        ]
        summary.append({'query': query, 'evidence': str(path), 'candidates': candidates})
    return summary
