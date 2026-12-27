"""Build the standalone web archive, excluding the extension, saves and test data."""
from pathlib import Path
import re
import sys
from zipfile import ZipFile, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parents[1]


def pack(output):
    files = [ROOT / 'index.html']
    for folder, types in [('ui', {'.js', '.css'}), ('systems', {'.js'}), ('data', {'.js'}),
                          ('assets', {'.svg', '.png', '.webp', '.woff2', '.txt'})]:
        for path in sorted((ROOT / folder).rglob('*')):
            if path.is_dir():
                continue
            if path.is_symlink() or path.suffix not in types:
                raise ValueError(f'Check unexpected file: {path}')
            files.append(path)
    names = [path.relative_to(ROOT).as_posix() for path in files]
    for name in names:
        if not re.fullmatch(r'[A-Za-z0-9._/-]+', name):
            raise ValueError(f'Invalid path: {name}')
    size = sum(path.stat().st_size for path in files)
    if size > 100_000_000:
        raise ValueError(f'Unpacked size exceeds 100 MB: {size}')
    output.parent.mkdir(parents=True, exist_ok=True)
    with ZipFile(output, 'w', compression=ZIP_DEFLATED) as archive:
        for path, name in zip(files, names):
            archive.write(path, name)
    print(f'{len(files)} files, {size} bytes unpacked, {output.stat().st_size} bytes packed')


if __name__ == '__main__':
    pack(Path(sys.argv[1]) if len(sys.argv)>1 else ROOT / 'dist' / 'GandM-web.zip')
