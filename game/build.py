"""Compiles engine.cpp when it has changed. `manage.py` does it at each start."""
import os
import subprocess
import sys
import sysconfig
from hashlib import sha256
from pathlib import Path

HERE = Path(__file__).parent
SOURCE, STAMP = HERE / 'engine.cpp', HERE / '_engine.sha'


def build():
    library = HERE / f'_engine{sysconfig.get_config_var("EXT_SUFFIX")}'
    stamp = f'{sha256(SOURCE.read_bytes()).hexdigest()} {library.name}'
    if library.exists() and STAMP.exists() and STAMP.read_text() == stamp:
        return
    print('Compiling the engine…', file=sys.stderr)
    fresh = library.with_name(f'{library.name}.{os.getpid()}')   # others may be using the last one
    command = [os.environ.get('CXX', 'c++'), '-O2', '-std=c++17', '-shared', '-fPIC', '-ffp-contract=off', f'-I{sysconfig.get_path("include")}', str(SOURCE), '-o', str(fresh)]
    if sys.platform == 'darwin':
        command += ['-undefined', 'dynamic_lookup']
    try:
        subprocess.run(command, check=True)
    except FileNotFoundError:
        sys.exit('The engine of the game needs a C++ compiler: "sudo apt install build-essential" on Ubuntu or Debian, "xcode-select --install" on a Mac.')
    fresh.replace(library)
    STAMP.write_text(stamp)


if __name__ == '__main__':
    build()
