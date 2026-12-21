#!/usr/bin/env python3
"""Read Hermes token counters for specific Studio sessions."""

import argparse
import json
import os
from pathlib import Path
import re
import sqlite3
from contextlib import closing


COUNTERS = ('api_call_count', 'input_tokens', 'cache_read_tokens', 'cache_write_tokens', 'output_tokens', 'reasoning_tokens')


def session_usage(home, item):
    profile, separator, session_id = item.partition(':')
    if not separator or not session_id or not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_-]*', profile):
        raise ValueError(f'Use profile:session-id, got {item!r}')
    folder = home if profile == 'default' else home / 'profiles' / profile
    with closing(sqlite3.connect(f'{(folder / "state.db").as_uri()}?mode=ro', uri=True)) as db:
        db.row_factory = sqlite3.Row
        columns = ', '.join(COUNTERS)
        main = db.execute(f'SELECT {columns} FROM sessions WHERE id = ?', (session_id,)).fetchone()
        if main is None:
            raise ValueError(f'Session not found: {item}')
        main = {key: int(main[key] or 0) for key in COUNTERS}
        result = {'profile': profile, 'session_id': session_id, 'main': main}
        if db.execute("SELECT 1 FROM sqlite_master WHERE name = 'session_model_usage'").fetchone():
            sums = ', '.join(f'COALESCE(SUM({name}), 0) AS {name}' for name in COUNTERS)
            extra = db.execute(
                f"SELECT task, {sums} FROM session_model_usage WHERE session_id = ? AND task <> '' GROUP BY task",
                (session_id,),
            )
            result['auxiliary'] = {row['task']: {key: row[key] for key in COUNTERS} for row in extra}
        else:
            result['auxiliary'] = None
        return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--home', type=Path, default=Path(os.environ.get('HERMES_HOME') or '~/.hermes'))
    parser.add_argument('sessions', nargs='+', metavar='profile:session-id')
    args = parser.parse_args()
    home = args.home.expanduser().resolve()
    try:
        sessions = [session_usage(home, item) for item in dict.fromkeys(args.sessions)]
    except (ValueError, sqlite3.Error) as error:
        parser.exit(1, f'{error}\n')
    rows = [counts for session in sessions for counts in [session['main'], *(session['auxiliary'] or {}).values()]]
    totals = {key: sum(row[key] for row in rows) for key in COUNTERS}
    totals['prompt_tokens'] = sum(totals[key] for key in ('input_tokens', 'cache_read_tokens', 'cache_write_tokens'))
    print(json.dumps({'sessions': sessions, 'totals': totals}, indent=2))


if __name__ == '__main__':
    main()
