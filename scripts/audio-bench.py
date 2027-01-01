"""Run from the repo after building audio_bench. Uses only synthetic loopback traffic."""
import argparse
import csv
from collections import Counter
import os
from pathlib import Path
import statistics
import subprocess
import sys
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('runs', nargs='?', type=int, default=10)
parser.add_argument('--verify', action='store_true', help='verify HLS without BASS')
parser.add_argument('--startup', action='store_true', help='time manual switches up to the first PCM write')
parser.add_argument('--build-dir', type=Path, default=Path('out/build'))
args = parser.parse_args()
root = Path(__file__).resolve().parents[1]
build = root / args.build_dir
work = root / 'out/audio-bench'
verify = args.verify
startup = args.startup
fixtures = build / 'hls-fixtures' if verify or startup else work / 'fixtures'
fixtures.mkdir(parents=True, exist_ok=True)
runs = 1 if verify else args.runs
env = os.environ.copy()
env['PATH'] = os.pathsep.join(str(root / p) for p in
    ['out/audio-bench/x64', '.tools/bin', '.tools/compiler/Tools/mingw1310_64/bin']) + os.pathsep + env['PATH']
for name, args in [('tone.m4a', []), ('ts.m3u8', ['-f','hls','-hls_time','3','-hls_playlist_type','vod']),
                   ('mp4.m3u8', ['-f','hls','-hls_time','3','-hls_playlist_type','vod','-hls_segment_type','fmp4'])]:
    subprocess.run(['ffmpeg','-nostdin','-v','error','-y','-f','lavfi','-i',
        'aevalsrc=0.25*sin(2*PI*(300+40*floor(t))*t):s=48000:d=45',
        '-ac','2','-c:a','aac','-b:a','160k',*args,name],cwd=fixtures,check=True)

class Handler(SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def __init__(self,*args):
        super().__init__(*args,directory=str(fixtures))

    def handle(self):
        try:
            super().handle()
        except ConnectionError:
            pass

    def guess_type(self,path):
        return {".m3u8":"application/vnd.apple.mpegurl",".ts":"video/mp2t",".m4s":"audio/mp4"}.get(Path(path).suffix,super().guess_type(path))

    def log_message(self,*args):
        pass

    def do_GET(self):
        hits[self.path] += 1
        if mode=='interrupt' and self.path=='/ts0.ts' and hits[self.path]==1:
            time.sleep(4)
            self.close_connection = True
            return
        if mode=='retry' and self.path in {'/mp4.m3u8','/init.mp4','/mp40.m4s','/mp42.m4s'} and hits[self.path]==1:
            self.send_error(503)
            return
        if mode=='denied' and self.path=='/mp41.m4s':
            self.send_error(403)
            return
        if self.path=='/mp41.m4s' and (mode=='broken' or (mode=='damaged' and hits[self.path]==1)):
            self.send_response(200)
            self.send_header('Content-Length','12')
            self.end_headers()
            self.wfile.write(b'\x00\x00\x00\x0cmdatjunk')
            return
        time.sleep(0.06)
        try:
            super().do_GET()
        except (ConnectionResetError, BrokenPipeError, ConnectionAbortedError):
            pass

mode = ''
hits = Counter()
server = ThreadingHTTPServer(('127.0.0.1',0),Handler)
threading.Thread(target=server.serve_forever,daemon=True).start()
if startup:
    timings = {0: [], 90: [], 350: []}
    try:
        for _ in range(runs):
            p = subprocess.run([build/'hls_check.exe',f'http://127.0.0.1:{server.server_port}/mp4.m3u8','startup'],
                               env=env,timeout=15,check=True,capture_output=True,text=True)
            for row in p.stdout.splitlines():
                lead,ms,reused = map(int,row.split())
                timings[lead].append((ms,reused))
        for lead,rows in timings.items():
            print(f'lead {lead} ms: median {statistics.median(ms for ms,_ in rows)} ms, reused {sum(r for _,r in rows)}/{runs}')
        print('manifest requests:',hits['/mp4.m3u8'])
    finally:
        server.shutdown()
    sys.exit(0)
if verify:
    try:
        for name in ['ts.m3u8','mp4.m3u8']:
            print(name,flush=True)
            subprocess.run([build/'hls_check.exe',f'http://127.0.0.1:{server.server_port}/{name}'],
                           env=env,timeout=25,check=True)
        for mode in ['retry','denied','damaged','broken','hover','pick','prime','next','decks']:
            hits.clear()
            subprocess.run([build/'hls_check.exe',f'http://127.0.0.1:{server.server_port}/mp4.m3u8',mode],
                           env=env,timeout=25,check=True)
            if mode=='decks':
                print('manual switch with three busy decoders OK',flush=True)
                continue
            if mode in {'hover','prime'} and hits!=Counter({'/mp4.m3u8':1,'/init.mp4':1,'/mp40.m4s':1}):
                raise RuntimeError(f'unexpected {mode} requests {hits}')
            if mode in {'pick','next'} and (hits['/mp4.m3u8']!=1 or hits['/mp40.m4s']!=1):
                raise RuntimeError(f'restarted after {mode} {hits}')
            expected = 2 if mode in {'damaged','broken'} else 1
            if mode not in {'hover','prime'} and hits['/mp41.m4s']!=expected:
                raise RuntimeError(f'{mode}: unexpected repeated prefetch {hits}')
            if mode=='damaged' and hits['/mp42.m4s']!=1:
                raise RuntimeError(f'repair discarded the next segment {hits}')
            if mode=='retry' and any(hits[path]!=2 for path in ['/mp4.m3u8','/init.mp4','/mp40.m4s','/mp42.m4s']):
                raise RuntimeError(f'{mode}: unexpected retry count {hits}')
            print(f'{mode}: request counts OK',flush=True)
        mode = 'interrupt'
        hits.clear()
        subprocess.run([build/'hls_check.exe',f'http://127.0.0.1:{server.server_port}/ts0.ts',mode],
                       env=env,timeout=10,check=True)
        if hits['/ts0.ts']<2:
            raise RuntimeError('progressive stream did not reopen')
    finally:
        server.shutdown()
    sys.exit(0)
results = {}
with (work/'results.csv').open('w',newline='') as f:
    writer = csv.writer(f)
    writer.writerow(['run','fixture','engine','target_ms','first_pcm_ms','hz','valid','error'])
    for run in range(runs):
        for name in ['tone.m4a','ts.m3u8','mp4.m3u8']:
            src = str(fixtures/name) if name.endswith('.m4a') else f'http://127.0.0.1:{server.server_port}/{name}'
            for engine in (['ffmpeg','bass'] if run%2==0 else ['bass','ffmpeg']):
                p = subprocess.run([build/'audio_bench.exe',engine,src],env=env,
                    cwd=work/'x64',capture_output=True,text=True,timeout=25,check=True)
                (work/f"{engine}-{name}.log").write_text(p.stderr)
                for target,ms,hz,valid,error in csv.reader(p.stdout.splitlines()):
                    writer.writerow([run,name,engine,target,ms,hz,valid,error])
                    key = (name,engine,'start' if target=='-1' else 'seek')
                    results.setdefault(key,[]).append(float(ms) if valid=='1' else None)
                f.flush()
server.shutdown()
for key, data in results.items():
    valid = [x for x in data if x is not None]
    print(*key, f'{len(valid)}/{len(data)} valid, median ms:',statistics.median(valid) if valid else '-')
