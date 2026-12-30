"""Package only the files needed for Explore Content on a muOS card."""
import hashlib
from pathlib import Path
import sys
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

source = Path(sys.argv[1])
here = Path(__file__).resolve().parent
output = here / 'releases' / 'Xiangqi-muOS-arm64.zip'
output.parent.mkdir(exist_ok=True)

# Exclude user saves, logs and the alternate Applications launcher.
files = {
    'MUOS/info/launch/Xiangqi.cfg': b'Xiangqi.sh\n',
    'ROMS/Xiangqi/Xiangqi.sh': (here / 'Xiangqi.sh').read_bytes(),
}
for name in ('xiangqi', 'game.js', 'atlas.rgba', 'sounds.pcm', 'QuickJS-LICENSE.txt'):
    files['ports/xiangqi/' + name] = (source / name).read_bytes()

binary = files['ports/xiangqi/xiangqi']
if binary[:6] != b'\x7fELF\x02\x01' or binary[18:20] != b'\xb7\x00':
    raise SystemExit('Expected a little-endian ARM64 Linux executable.')

# Use a fixed timestamp and modes so the same files yield the same archive.
with ZipFile(output, 'w') as archive:
    for path, data in files.items():
        entry = ZipInfo(path)
        entry.create_system = 3
        entry.external_attr = (0o100755 if path.endswith(('/xiangqi', '.sh')) else 0o100644) << 16
        archive.writestr(entry, data, compress_type=ZIP_DEFLATED)
print(hashlib.sha256(output.read_bytes()).hexdigest(), output.name)
