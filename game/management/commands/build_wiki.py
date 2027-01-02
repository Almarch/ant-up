"""Makes doc/ stand alone: copies in there what it takes from the game. Updates in spec/ the numbers of params.json and the diagrams of the database.

Browsers do not load modules from plain files, hence a single classic script, doc/game.js.
"""
import json
import re

from django.apps import apps
from django.conf import settings
from django.core.management.base import BaseCommand

from game.params import PARAMS
from game.serializers import specimens

# Each module after those it needs.
MODULES = ('util', 'ants', 'critters', 'seeds', 'insects', 'units', 'garden', 'plants', 'anthill', 'fungus')

# Diagrams of spec/database.md: every model is detailed in one of them.
THEMES = {
    'Maps and plants': ('Instance', 'Portal', 'Rock', 'Antlion', 'Plant', 'Branch', 'Leaf'),
    'Anthill': ('RoomType', 'Room', 'Tunnel'),
    'Units and items': ('UnitType', 'Unit', 'ItemType', 'Item', 'Quest', 'Laying'),
    'Factions and time': ('Player', 'Exploration', 'Magic', 'Epitaph', 'Clock'),
}
DIAGRAMS = '<!-- diagrams -->'


def wiki():
    """The generated files of the wiki, and the specifications, up to date: {path: content}."""
    static, doc, spec = settings.BASE_DIR / 'game' / 'static' / 'game', settings.BASE_DIR / 'doc', settings.BASE_DIR / 'spec'
    script = ['// Written by `python manage.py build_wiki`: do not edit.', 'const Game = {};']
    for module in MODULES:
        code = (static / 'js' / f'{module}.js').read_text()
        names = re.findall(r'^export (?:function|const) (\w+)', code, re.M)
        code = re.sub(r"^import (\{.*?\}) from './(\w+)\.js';", r'const \1 = Game.\2;', code, flags=re.M | re.S)
        code = re.sub(r'^export ', '', code, flags=re.M)
        script.append(f'Game.{module} = (() => {{\n{code}\nreturn {{ {", ".join(names)} }};\n}})();')
    script.append(f'Game.rooms = {json.dumps(specimens())};')
    page = (settings.BASE_DIR / 'game' / 'templates' / 'game' / 'world.html').read_text()
    icons = dict(re.findall(r'(?:id|value)="(\w+)"[^>]*>\s*(<svg.*?</svg>)', page, re.S))
    script.append(f'Game.icons = {json.dumps(icons)};\n')
    files = {doc / 'game.js': '\n'.join(script), doc / 'fungus.css': (static / 'css' / 'fungus.css').read_text()}
    for page in spec.glob('*.md'):
        files[page] = re.sub(r'<b data-p="([^"]+)"( data-as="%")?>[^<]*</b>', number, page.read_text())
    database = spec / 'database.md'
    files[database] = files[database].split(DIAGRAMS)[0] + DIAGRAMS + diagrams()
    return files


def diagrams():
    """The models of the game in Mermaid: all their links first, then their fields by theme."""
    models = {model.__name__: model for model in apps.get_app_config('game').get_models()}
    text = '\n\n## Overview\n\n' + diagram([line for model in models.values() for line in links(model)])
    for theme, names in THEMES.items():
        lines = []
        for name in names:
            lines += [f'{name} {{', *map(column, models[name]._meta.concrete_fields), '}', *links(models[name])]
        text += f'\n## {theme}\n\n' + diagram(lines)
    return text


def diagram(lines):
    return '\n'.join(['```mermaid', 'erDiagram', *(f'    {line}' for line in lines), '```', ''])


def links(model):
    return [f'{model.__name__} {"|o" if field.one_to_one else "}o"}--{"o|" if field.null else "||"} {field.related_model.__name__} : {field.name}'
            for field in model._meta.concrete_fields if field.is_relation]


def column(field):
    key = ' PK' if field.primary_key else ' FK' if field.is_relation else ' UK' if field.unique else ''
    kind = next(c.__name__ for c in type(field).__mro__ if c.__module__.startswith('django.'))   # ours are refinements of those
    return f'    {kind} {field.attname}{key}{" \"or null\"" if field.null else ""}'


def number(match):
    path, percent = match.groups()
    value = PARAMS
    for key in path.split('.'):
        value = value[int(key)] if isinstance(value, list) else value[key]
    return f'<b data-p="{path}"{percent or ""}>{f"{value * 100:.0f} %" if percent else f"{value:g}"}</b>'


class Command(BaseCommand):
    help = 'Update what the wiki and the specifications take from the game.'

    def handle(self, **options):
        for file, content in wiki().items():
            if not file.exists() or file.read_text() != content:
                file.write_text(content)
