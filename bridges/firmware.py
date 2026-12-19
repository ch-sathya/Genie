"""Bounded structural inventory. No extraction or execution."""
import sys, uuid, struct, re
from pathlib import Path
b=Path(sys.argv[1]).read_bytes()
def guid(i):
    return str(uuid.UUID(bytes_le=b[i:i+16]))
found=0
for match in re.finditer(b'_FVH',b):
    start=match.start()-40
    if start<0 or start+56>len(b):
        continue
    size,=struct.unpack_from("<Q",b,start+32)
    header,=struct.unpack_from("<H",b,start+48)
    if not 56<=header<=size<=len(b)-start or header%2:
        continue
    if sum(struct.unpack_from("<%dH"%(header//2),b,start))%65536:
        continue
    print(f"UEFI volume {start:#x} length {size} filesystem {guid(start+16)}")
    found+=1
    p=start+((header+7)&~7)
    while p+24<=start+size and found<256:
        length=int.from_bytes(b[p+20:p+23],"little")
        if length<24 or length==0xffffff or p+length>start+size:
            break
        print(f"FFS component {guid(p)} offset {p:#x} type {b[p+18]:#x} length {length}")
        found+=1
        p+=(length+7)&~7
    if found>=256:
        break
for sig,name in [(b"hsqs","SquashFS"),(b"UBI#","UBI"),(b"070701","CPIO"),(b"ustar\x00","tar"),(b"\x7fELF","ELF"),(b"\x1f\x8b\x08","gzip")]:
    for m in re.finditer(re.escape(sig),b):
        if found>=256:
            break
        print(f"{name} signature candidate at {m.start():#x}")
        found+=1
if not found:
    print("No supported volume or filesystem identified")
