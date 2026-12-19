"""Recover the pinned model after an interrupted initial download."""
import concurrent.futures, hashlib, subprocess
from pathlib import Path
url="https://huggingface.co/Qwen/Qwen2.5-Coder-3B-Instruct-GGUF/resolve/f74adce6aa16316c625447af059dbebe4983757c/qwen2.5-coder-3b-instruct-q4_k_m.gguf"
size=2104932800
digest="724fb256bec1ff062b2f65e4569e871ad2e95ab2a3989723d1769c54294730b7"
dest=Path("models/coder3.gguf")
partial=dest.with_suffix(".gguf.part")
cache=Path(".cache/model-parts")
cache.mkdir(exist_ok=True, parents=True)
block=32*1024**2
def fetch(start):
    file=cache/str(start)
    end=min(start+block,size)
    if file.exists() and file.stat().st_size==end-start:
        return file
    if partial.exists() and partial.stat().st_size>=end:
        with partial.open("rb") as src:
            src.seek(start)
            chunk=src.read(end-start)
        if len(chunk)==end-start:
            file.write_bytes(chunk)
            return file
    subprocess.run(["curl.exe","-fsSL","--proto","=https","--retry","4","--max-time","180","--range",f"{start}-{end-1}","-o",str(file),url],check=True)
    if file.stat().st_size!=end-start:
        raise ValueError("Incomplete range")
    return file
if not dest.exists():
    out=dest.with_suffix(".gguf.recovered")
    h=hashlib.sha256()
    with concurrent.futures.ThreadPoolExecutor(3) as pool,out.open("wb") as stream:
        for f in pool.map(fetch,range(0,size,block)):
            chunk=f.read_bytes()
            h.update(chunk)
            stream.write(chunk)
            print(stream.tell(),flush=True)
    if h.hexdigest()!=digest:
        raise ValueError("Checksum mismatch")
    if not dest.exists():
        out.rename(dest)
