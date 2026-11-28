"""Local HTML design viewer with live updates. Run: python3 serve.py"""
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlparse
import hashlib
import json
import threading
import argparse
import time
from build import read_files, read_folders

ROOT = Path(__file__).resolve().parent
DESIGN = ROOT / '.design'
SAVE_LOCK = threading.Lock()


def token(files):
    return hashlib.sha256(json.dumps(files, sort_keys=True).encode()).hexdigest()


def design_version():
    """Track directories and binary assets as well as text source changes."""
    entries = []
    for path in sorted(DESIGN.rglob('*')):
        try:
            if not path.resolve().is_relative_to(DESIGN.resolve()):
                continue
            stat = path.stat()
            entries.append((str(path.relative_to(DESIGN)), stat.st_mtime_ns, stat.st_size))
        except FileNotFoundError:
            continue
    return hashlib.sha256(json.dumps(entries).encode()).hexdigest()


class Handler(SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self):
        if not urlparse(self.path).path.startswith('/api/'):
            self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def json_response(self, code, value):
        data = json.dumps(value).encode()
        self.send_response(code)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        path = urlparse(self.path).path
        if path == '/api/events':
            return self.live_events()
        if path == '/api/workspace':
            with SAVE_LOCK:
                version = design_version()
                files = read_files()
                return self.json_response(200, {'files': files, 'token': token(files),
                    'folders': read_folders(), 'version': version})
        super().do_GET()

    def live_events(self):
        self.send_response(200)
        self.send_header('Content-Type', 'text/event-stream')
        self.send_header('Cache-Control', 'no-cache')
        self.send_header('Connection', 'keep-alive')
        self.end_headers()
        previous = None
        heartbeat = 0
        try:
            while True:
                current = design_version()
                if current != previous:
                    message = 'event: change\ndata: ' + json.dumps({'version': current}) + '\n\n'
                    self.wfile.write(message.encode())
                    self.wfile.flush()
                    previous = current
                elif time.monotonic() - heartbeat > 10:
                    self.wfile.write(b': keep-alive\n\n')
                    self.wfile.flush()
                    heartbeat = time.monotonic()
                time.sleep(0.4)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def do_POST(self):
        if self.path != '/api/save':
            return self.json_response(404, {'error': 'Unknown route'})
        origin = self.headers.get('Origin')
        if origin and urlparse(origin).netloc != self.headers.get('Host'):
            return self.json_response(403, {'error': 'Origin does not match this viewer'})
        length = int(self.headers.get('Content-Length', 0))
        if not 0 < length < 1_000_000:
            return self.json_response(400, {'error': 'Invalid request size'})
        try:
            data = json.loads(self.rfile.read(length))
            files = data['files']
            if not isinstance(files, dict) or not all(isinstance(v, str) for v in files.values()):
                raise ValueError('Invalid design source files')
            workspace = json.loads(files['workspace.json'])
            if not isinstance(workspace.get('frames'), list):
                raise ValueError('Invalid workspace metadata')
            with SAVE_LOCK:
                current = read_files()
                if data.get('token') != token(current):
                    return self.json_response(409, {'error': 'Files changed on disk'})
                if set(files) != set(current) | {'workspace.json'}:
                    raise ValueError('Only existing design files and workspace metadata can be updated')
                for name, source in files.items():
                    path = DESIGN / name
                    if not path.exists() or path.read_text() != source:
                        path.write_text(source)
                return self.json_response(200, {'token': token(files)})
        except (ValueError, KeyError, TypeError) as exc:
            self.json_response(400, {'error': str(exc)})


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', type=int, default=4174)
    args = parser.parse_args()
    server = ThreadingHTTPServer(('127.0.0.1', args.port), Handler)
    print(f'Design prototype: http://127.0.0.1:{args.port}', flush=True)
    print(f'Live source folder: {DESIGN}', flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        server.server_close()
