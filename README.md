<h1 align="center"><img src="doc/logo_head.webp" alt="Ant up!" width="275"></h1>

An ant colony game for the browser. Start with a single queen in a vast garden, found your anthill, raise aphids, and mind the neighbours. Lead dark ants, or play a parasitic species: amazons or thief ants.

- **Play**: [ant-up.fr](https://ant-up.fr)
- **Learn**: [the wiki](https://almarch.github.io/ant-up/), starting with [the controls](https://almarch.github.io/ant-up/controls.html)
- **Report a bug, share an idea**: [open a ticket](https://github.com/Almarch/ant-up/issues)

## Play solo

You need [conda](https://conda-forge.org/download/), `make` and a C++ compiler: `sudo apt install build-essential` on Ubuntu or Debian, `xcode-select --install` on a Mac.

```sh
git clone https://github.com/Almarch/ant-up.git && cd ant-up
conda env create -f environment.yml   # once
make run
```

Then open http://localhost:8000. Ctrl + C saves the world and stops it, `make run` goes on, `make reset` draws a new one.

## Contribute

Ideas, bug reports, drawings and code are very welcome. [spec/](spec/README.md) holds every rule of the game, its [architecture](spec/architecture.md) and [how to host it](spec/architecture.md#toward-deployment). Coding agents start with [AGENTS.md](AGENTS.md).

## License

[GPL v3](LICENSE), © Alexandre Marchal. In short: [what is okay, and what is not](https://almarch.github.io/ant-up/license.html).
