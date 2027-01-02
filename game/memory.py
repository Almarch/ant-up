"""The units and the items live in memory: the database is only where they are saved. See spec/architecture.md.

`Unit.objects.filter(...)` and the like are answered from here, without any SQL. Queries that are too clever for it go to
the database, which is brought up to date first. So does any SQL that mentions these tables, whoever sends it.
"""
import atexit
import json
import operator
import os
import random
import re
import threading
from collections import deque
from functools import lru_cache

from django.core.exceptions import EmptyResultSet
from django.db import connection, models, transaction
from django.db.models import Q
from django.db.models.fields.related_descriptors import ForwardManyToOneDescriptor
from django.db.models.query_utils import DeferredAttribute

TURN, waiting = threading.Condition(), deque()   # one request at a time, in the order they came
CHECK = bool(os.environ.get('ANTS_CHECK'))   # compare each answer with that of the database
LOOKUPS = {
    'exact': '==', 'lt': '<', 'lte': '<=', 'gt': '>', 'gte': '>=',
}
WRITES = re.compile(r'(?:UPDATE|INSERT INTO|INSERT OR IGNORE INTO|DELETE FROM) "(\w+)"')
ONE = re.compile(r'UPDATE "(\w+)" SET .* WHERE "\w+"\."id" = %s$', re.S)
DETACH = re.compile(r'UPDATE "\w+" SET "(\w+)" = (?:NULL|%s) WHERE "\w+"."id" IN \(')
ANYHOW = random.SystemRandom()


class TooClever(Exception):
    """A query that only the database can answer."""


class Store:
    """All the rows of a model, and where to find them."""

    def __init__(self, model, indexed):
        self.model, self.indexed = model, [model._meta.get_field(name).attname for name in indexed]
        fields = model._meta.concrete_fields
        self.names = [field.attname for field in fields]
        self.values = operator.attrgetter(*self.names)
        self.keys = operator.attrgetter(*self.indexed)
        self.json = [i for i, field in enumerate(fields) if isinstance(field, models.JSONField)]
        columns = [f'"{field.column}"' for field in fields]
        self.table = model._meta.db_table
        self.upsert = (f'INSERT INTO "{self.table}" ({", ".join(columns)}) VALUES ({", ".join(["%s"] * len(columns))}) '
                       f'ON CONFLICT(id) DO UPDATE SET {", ".join(f"{c} = excluded.{c}" for c in columns[1:])}')
        self.forget()

    def forget(self):
        self.rows, self.index, self.filed, self.changed, self.gone = {}, {name: {} for name in self.indexed}, {}, set(), set()

    def read(self):
        for row in models.QuerySet(self.model).order_by('pk'):
            self.rows[row.pk] = row
            self.file(row)
        with connection.cursor() as cursor:
            cursor.execute('SELECT seq FROM sqlite_sequence WHERE name = %s', [self.table])
            self.last = (cursor.fetchone() or (0,))[0]

    def file(self, row):
        """Put it where its indexed fields say."""
        keys, old = self.keys(row), self.filed.get(row.pk)
        if keys == old:
            return
        for i, name in enumerate(self.indexed):
            if old is None or old[i] != keys[i]:
                if old is not None:
                    del self.index[name][old[i]][row.pk]
                self.index[name].setdefault(keys[i], {})[row.pk] = row
        self.filed[row.pk] = keys

    def drop(self, row):
        for name, key in zip(self.indexed, self.filed.pop(row.pk)):
            del self.index[name][key][row.pk]
        del self.rows[row.pk]

    def saved(self, row):
        values = [*self.values(row)]
        for i in self.json:
            values[i] = None if values[i] is None else json.dumps(values[i])
        return values


class Memory:
    def __init__(self):
        self.stores, self.loaded, self.busy = {}, False, False
        self.versions, self.pools, self.answers = {}, {}, {}
        self.world, self.saved_at, self.effort = None, 0, 0   # effort: seconds that the last step of the world took
        self.news = 0         # number of changes of the world
        self.journal = None   # what an order has changed so far, in case it is refused

    def remember(self, model, *indexed):
        self.stores[model] = Store(model, indexed)

    def of(self, model):
        if not self.loaded:
            self.busy = True
            for store in self.stores.values():
                store.read()
            self.busy, self.loaded = False, True
        return self.stores[model]

    def drop(self):
        """Forget everything, unsaved changes included: the database has changed on its own."""
        for store in self.stores.values():
            store.forget()
        self.loaded = False
        self.pools.clear()
        self.answers.clear()

    def check(self):
        """Start again if another world was put in the database."""
        with connection.cursor() as cursor:
            cursor.execute('SELECT sha FROM game_instance ORDER BY id LIMIT 1')
            world, = cursor.fetchone()
        if world != self.world:
            if self.world:
                self.drop()
            self.world = world

    # ---------------------------------------------------------------- changes

    def touch(self, store, row):
        store.file(row)
        row.stamp += 1
        self.news += 1
        store.changed.add(row.pk)
        if self.journal is not None:
            self.journal.add((store.model, row.pk))

    def save(self, row):
        store = self.of(type(row))
        if row.pk is None:
            store.last += 1
            row.pk = store.last
        known = store.rows.get(row.pk)
        if known is None:
            store.rows[row.pk] = known = row
            row._state.adding, row._state.db = False, 'default'
        elif known is not row:
            for name in store.names:
                setattr(known, name, getattr(row, name))
        self.touch(store, known)

    def delete(self, row):
        store = self.of(type(row))
        pk, row = row.pk, store.rows.get(row.pk)
        if row is None:
            return
        for other in self.stores.values():
            for field in other.model._meta.concrete_fields:
                if field.related_model is store.model and field.attname in other.index:
                    for one in [*other.index[field.attname].get(pk, {}).values()]:
                        setattr(one, field.attname, None)
                        self.touch(other, one)
        store.drop(row)
        store.changed.discard(pk)
        store.gone.add(pk)
        self.news += 1
        if self.journal is not None:
            self.journal.add((store.model, pk))

    def first(self, model, name, pk):
        """A row that points to another one."""
        rows = self.of(model).index[name + '_id'].get(pk)
        return next(iter(rows.values())) if rows else None

    def flush(self):
        """Write what has changed."""
        if self.busy or not self.loaded or not any(store.changed or store.gone for store in self.stores.values()):
            return
        self.busy = True
        try:
            with transaction.atomic(), connection.cursor() as cursor:
                for store in self.stores.values():
                    if store.gone:
                        for link in store.model._meta.related_objects:
                            if link.related_model not in self.stores:   # goes away with it
                                cursor.executemany(f'DELETE FROM "{link.related_model._meta.db_table}" WHERE "{link.field.column}" = %s', [(pk,) for pk in store.gone])
                        cursor.executemany(f'DELETE FROM "{store.table}" WHERE id = %s', [(pk,) for pk in store.gone])
                for store in self.stores.values():
                    if store.changed:   # those that carry something come last: somebody else may just have let it go
                        rows = sorted((store.rows[pk] for pk in store.changed), key=lambda row: row.carrier_id is not None)
                        cursor.executemany(store.upsert, [store.saved(row) for row in rows])
        finally:
            self.busy = False
        for store in self.stores.values():
            store.changed, store.gone = set(), set()

    def reload(self, model=None, pks=None):
        """Bring the same objects back to what the database says: all of them, or only some."""
        self.busy = True
        for store in self.stores.values():
            if model and store.model is not model:
                continue
            wanted = models.QuerySet(store.model).order_by('pk')
            fresh = {row.pk: row for row in (wanted if pks is None else wanted.filter(pk__in=pks))}
            for pk in [pk for pk in (store.rows if pks is None else pks) if pk not in fresh and pk in store.rows]:
                store.drop(store.rows[pk])
            for pk, row in fresh.items():
                known = store.rows.setdefault(pk, row)
                if known is not row:
                    for name in store.names:
                        setattr(known, name, getattr(row, name))
                store.file(known)
        self.busy = False

    def undoable(self, act):
        """Decorator of an order: nothing is left of it, here either, when it is refused."""
        def wrapped(*args, **kwargs):
            if self.journal is not None:
                return act(*args, **kwargs)
            self.flush()
            self.journal = set()
            try:
                with transaction.atomic():
                    return act(*args, **kwargs)
            except BaseException:
                changed, self.journal = self.journal, None
                self.pools.clear()
                self.answers.clear()
                for store in self.stores.values():
                    store.changed, store.gone = set(), set()
                for model in self.stores:
                    self.reload(model, {pk for other, pk in changed if other is model})
                raise
            finally:
                self.journal = None
        return wrapped

    def watch(self, execute, sql, params, many, context):
        """Around all the SQL of the game."""
        if self.busy:
            return execute(sql, params, many, context)
        written = WRITES.match(sql)
        mine = self.loaded and [store for store in self.stores.values() if f'"{store.table}"' in sql]
        if mine:
            self.flush()
        result = execute(sql, params, many, context)
        if written:
            table = written[1]
            self.versions[table] = self.versions.get(table, 0) + 1
            if not many and ONE.match(sql):
                self.pools.get(table, {}).pop(params[-1], None)
            elif not sql.startswith('INSERT'):
                self.pools.pop(table, None)
            self.news += 1
            store = next((store for store in mine or () if store.table == table), None)
            if store and (detached := DETACH.match(sql)) and (len(params) == sql.count('%s')):
                value, ids = (params[0], params[1:]) if sql[:detached.end()].count('%s') else (None, params)
                name = next(f.attname for f in store.model._meta.concrete_fields if f.column == detached[1])
                for pk in ids:
                    if row := store.rows.get(pk):
                        setattr(row, name, value)
                        store.file(row)
            elif store:
                self.reload(store.model)
        return result

    # ---------------------------------------------------------------- what the others are linked to

    def find(self, model, pk):
        """The object of a foreign key. Those of the other tables are kept as long as nobody writes them."""
        if model in self.stores:
            return self.of(model).rows.get(pk)
        pool = self.pools.setdefault(model._meta.db_table, {})
        if pk not in pool:
            if (row := models.QuerySet(model).filter(pk=pk).first()) is None:
                return None
            pool[pk] = row
        return pool[pk]

    def those(self, model, path, value):
        """Ids of the rows of another table that fit a condition."""
        if isinstance(value, models.QuerySet):
            return {*models.QuerySet(model).filter(**{path: value}).values_list('pk', flat=True)}
        value = value.pk if isinstance(value, models.Model) else value if isinstance(value, str) or not hasattr(value, '__iter__') else tuple(value)
        key = model, path, value
        answer = self.answers.get(key)
        if not answer or any(self.versions.get(table) != version for table, version in answer[1]):
            found = models.QuerySet(model).filter(**{path: value}).values_list('pk', flat=True)
            try:
                tables = {*re.findall(r'"(game_\w+)"', str(found.query))}
            except EmptyResultSet:
                tables = ()
            answer = self.answers[key] = {*found}, [(table, self.versions.get(table)) for table in tables]
        return answer[0]

    def kept(self, key, make, *models):
        """Something worked out from the rows of other tables, as long as they do not change."""
        version = [self.versions.get(model._meta.db_table) for model in models]
        answer = self.answers.get(key)
        if not answer or answer[1] != version:
            answer = self.answers[key] = make(), version
        return answer[0]


memory = Memory()


@atexit.register
def farewell():
    with TURN:
        if TURN.wait_for(lambda: not waiting, timeout=5) and memory.loaded:
            memory.check()
            memory.flush()


# ---------------------------------------------------------------- conditions

def scalar(value):
    return value.pk if isinstance(value, models.Model) else value


def condition(model, path, value, given, row='r'):
    """(Python test of a row, field, values): the last two when it comes down to a field being one of some values.

    `given` collects the values that the test refers to, as v0, v1…
    """
    def named(value):
        given.append(value)
        return f'v{len(given) - 1}'

    name, *rest = path.split('__')
    field = model._meta.pk if name == 'pk' else model._meta.get_field(name)
    attname, it = field.attname, f'{row}.{field.attname}'
    if rest and rest[0] not in ('in', 'isnull', *LOOKUPS):
        other, path = field.related_model, '__'.join(rest)
        if other is None or hasattr(value, 'resolve_expression') and not isinstance(value, models.QuerySet):
            raise TooClever
        if other in memory.stores:
            one = f'r{len(given)}'
            return f'(({one} := {named(memory.of(other).rows)}.get({it})) is not None and {condition(other, path, value, given, one)[0]})', None, None
        ids = memory.those(other, path, value)
        if value is None or rest[-1] == 'isnull' and value:
            return f'({it} is None or {it} in {named(ids)})', None, None
        return f'{it} in {named(ids)}', attname, ids
    lookup = rest[0] if rest else 'exact'
    if lookup == 'isnull':
        return f'{it} is {"" if value else "not "}None', *((attname, {None}) if value else (None, None))
    if lookup == 'in':
        if isinstance(value, Live):
            value = value.scalars()
        values = {next(iter(v.values())) if isinstance(v, dict) else scalar(v) for v in value} - {None}
        return f'{it} in {named(values)}', attname, values
    if hasattr(value, 'resolve_expression'):
        raise TooClever
    value = scalar(value)
    if lookup == 'exact':
        return f'{it} is None' if value is None else f'{it} == {named(value)}', attname, {value}
    return f'({it} is not None and {it} {LOOKUPS[lookup]} {named(value)})', None, None


def conditions(model, q, given):
    """Conditions of a Q, all of which have to be met."""
    if isinstance(q, tuple):
        return [condition(model, *q, given)]
    if not isinstance(q, Q):
        raise TooClever
    parts = [conditions(model, child, given) for child in q.children]
    if q.connector == Q.AND and not q.negated:
        return [part for several in parts for part in several]
    tests = ['(' + ' and '.join(test for test, *_ in several) + ')' for several in parts]
    test = f'({f" {q.connector.lower()} ".join(tests)})'
    return [(f'not {test}' if q.negated else test, None, None)]


@lru_cache(maxsize=None)
def picker(tests, count):
    """The same questions come back all the time: each is compiled once."""
    return eval(f'lambda rows, {", ".join(f"v{i}" for i in range(count))}: [r for r in rows if {tests}]')


def follow(model, path):
    """Value at the end of a path such as `quest__far`, an id when it is a link."""
    *links, last = path.split('__')
    if not links and last != 'pk':
        return operator.attrgetter(model._meta.get_field(last).attname)

    def value(row):
        for link in links:
            row = row and getattr(row, link)
        found = row and getattr(row, last)
        return found.pk if isinstance(found, models.Model) else found
    return value


class Known(models.QuerySet):
    """Asks the database, and answers with the objects in memory."""

    def _fetch_all(self):
        fresh = self._result_cache is None
        super()._fetch_all()
        if fresh and self._iterable_class is models.query.ModelIterable:
            rows = memory.of(self.model).rows
            self._result_cache = [rows[row.pk] for row in self._result_cache]


class Live(models.QuerySet):
    """A query on what is in memory. It is only noted down, then worked out at once when somebody looks at it."""

    def __init__(self, model=None, query=None, using=None, hints=None):
        super().__init__(model, query or 0, using, hints)
        self.steps, self.asked = (), None

    def then(self, *step):
        other = Live(self.model, using=self._db)
        other.steps = (*self.steps, step)
        return other

    def _clone(self):
        other = Live(self.model, using=self._db)
        other.steps = self.steps
        return other

    def filter(self, *args, **kwargs): return self.then('filter', args, kwargs)
    def exclude(self, *args, **kwargs): return self.then('exclude', args, kwargs)
    def order_by(self, *args): return self.then('order_by', args, {})
    def select_related(self, *args): return self.then('select_related', args, {})
    def only(self, *args): return self.then('only', args, {})
    def values(self, *args, **kwargs): return self.then('values', args, kwargs)
    def values_list(self, *args, **kwargs): return self.then('values_list', args, kwargs)
    def distinct(self, *args): return self.then('distinct', args, {})
    def annotate(self, *args, **kwargs): return self.then('annotate', args, kwargs)
    def none(self): return self.then('none', (), {})
    def all(self): return self._clone()
    def using(self, alias): return self
    def iterator(self, chunk_size=None): return iter([*self])
    def aggregate(self, *args, **kwargs): return self.database().aggregate(*args, **kwargs)

    def database(self):
        if self.asked is None:
            self.asked = Known(self.model)
            for name, args, kwargs in self.steps:
                self.asked = getattr(self.asked, name)(*args, **kwargs)
        return self.asked

    @property
    def query(self):
        """For those who make a part of another query out of it."""
        return self.database().query

    @query.setter
    def query(self, value):
        raise TooClever

    def _fetch_all(self):
        if self._result_cache is None:
            try:
                self._result_cache = self.answer()
            except TooClever:
                self._result_cache = [*self.database()]
            else:
                if CHECK:
                    self.compare()

    def compare(self):
        mine, theirs = ([getattr(one, 'pk', one) for one in result] for result in (self._result_cache, self.database()))
        ordered = any(name == 'order_by' for name, *_ in self.steps)
        if any('?' in args for name, args, _ in self.steps) or not ordered:
            mine, theirs = sorted(mine, key=str), sorted(theirs, key=str)
        if mine != theirs:
            print('DIFFERS', self.steps, [x for x in mine if x not in theirs][:5], [x for x in theirs if x not in mine][:5])

    def answer(self):
        store = memory.of(self.model)
        tests, given, order, shape, once = [], [], (), None, False
        for name, args, kwargs in self.steps:
            if name in ('filter', 'exclude'):
                q = Q(*args, **kwargs)
                if q.children:
                    tests += conditions(self.model, q if name == 'filter' else ~q, given)
            elif name == 'order_by':
                order = args
            elif name in ('values', 'values_list'):
                if not args or not all(isinstance(arg, str) for arg in args):
                    raise TooClever
                shape = name, args, kwargs.get('flat')
            elif name == 'distinct':
                once = True
            elif name == 'none':
                return []
            elif name not in ('select_related', 'only'):
                raise TooClever
        # Start from the smallest part of the rows that is sure to hold them all.
        rows, best = store.rows, len(store.rows)
        for _, name, values in tests:
            if name == 'id':
                found = {pk: store.rows[pk] for pk in values if pk in store.rows}
            elif name in store.index:
                found = [part for value in values if (part := store.index[name].get(value))]
                if sum(map(len, found)) >= best:
                    continue
                found = {pk: row for part in found for pk, row in part.items()} if len(found) != 1 else found[0]
            else:
                continue
            if len(found) < best:
                rows, best = found, len(found)
        rows = [rows[pk] for pk in sorted(rows)] if rows is not store.rows else [*rows.values()]
        if tests:
            rows = picker(' and '.join(test for test, *_ in tests), len(given))(rows, *given)
        for key in reversed(order):
            if key == '?':
                ANYHOW.shuffle(rows)
            elif not isinstance(key, str):
                raise TooClever
            elif key != 'pk' or len(order) > 1:
                value = operator.attrgetter('pk' if key.lstrip('-') == 'pk' else self.model._meta.get_field(key.lstrip('-')).attname)
                rows.sort(key=lambda row: ((v := value(row)) is not None, v), reverse=key[0] == '-')
        if shape:
            name, paths, flat = shape
            ways = [follow(self.model, path) for path in paths]
            rows = [ways[0](row) for row in rows] if flat else [
                tuple(way(row) for way in ways) for row in rows] if name == 'values_list' else [
                {path: way(row) for path, way in zip(paths, ways)} for row in rows]
        return [*dict.fromkeys(rows)] if once else rows

    def scalars(self):
        """Its values, when it is used as a part of a condition."""
        shape = next((args for name, args, _ in reversed(self.steps) if name in ('values', 'values_list')), None)
        return [row if not isinstance(row, dict) else row[shape[0]] for row in self.now()]

    def __getitem__(self, k):
        if isinstance(k, slice) and k.stop == 0:
            return []
        return self.now()[k]

    def now(self):
        """What it holds at this very moment, unless it was already looked at, like any query."""
        return [*(self if self._result_cache is not None else self._clone())]

    def first(self): return next(iter(self.now()), None)
    def last(self): return next(reversed(self.now()), None)
    def count(self): return len(self.now())
    def exists(self): return bool(self.now())

    def get(self, *args, **kwargs):
        found = (self.filter(*args, **kwargs) if args or kwargs else self).now()
        if len(found) == 1:
            return found[0]
        raise (self.model.MultipleObjectsReturned if found else self.model.DoesNotExist)(f'{len(found)} {self.model.__name__}')

    def update(self, **changes):
        if any(hasattr(value, 'resolve_expression') for value in changes.values()):
            return self.database().update(**changes)
        store, rows = memory.of(self.model), self.now()
        changes = {self.model._meta.get_field(name).attname: scalar(value) for name, value in changes.items()}
        for row in rows:
            for name, value in changes.items():
                setattr(row, name, value)
            memory.touch(store, row)
        return len(rows)

    def delete(self):
        for row in self.now():
            row.delete()

    def bulk_create(self, rows, **_):
        for row in rows:
            row.save()
        return rows

    def bulk_update(self, rows, fields, **_):
        for row in rows:
            row.save()


# ---------------------------------------------------------------- models

class Remembered(models.Model):
    """A model that lives in memory."""

    objects = models.Manager.from_queryset(Live)()
    stamp, shown = 0, None   # number of changes, and what the pages were last told of it
    pk = property(operator.attrgetter('id'), models.Model._set_pk_val)   # the same as in Django, without the detours
    __hash__ = models.Model.__hash__

    class Meta:
        abstract = True

    def __eq__(self, other):
        return self is other or super().__eq__(other)

    def save(self, *args, **kwargs):
        memory.save(self)

    def delete(self, *args, **kwargs):
        memory.delete(self)
        self.pk = None

    def refresh_from_db(self, *args, **kwargs):
        if self.pk is None or memory.of(type(self)).rows.get(self.pk) is not self:   # else there is nothing fresher
            super().refresh_from_db(*args, **kwargs)


class Link(ForwardManyToOneDescriptor):
    """A foreign key that goes through the memory."""

    def __init__(self, field):
        super().__init__(field)
        self.attname = field.attname

    def __get__(self, instance, cls=None):
        if instance is None:
            return self
        pk = getattr(instance, self.attname)
        return None if pk is None else memory.find(self.field.related_model, pk)

    def __set__(self, instance, value):
        setattr(instance, self.attname, None if value is None else value.pk)


class LinkField(models.ForeignKey):
    forward_related_accessor_class = Link
    descriptor_class = DeferredAttribute   # a plain attribute: there is no cached object to keep in step with the id

    def deconstruct(self):
        name, _, args, kwargs = super().deconstruct()
        return name, 'django.db.models.ForeignKey', args, kwargs


class SingleLinkField(models.OneToOneField):
    forward_related_accessor_class = Link
    descriptor_class = DeferredAttribute

    def deconstruct(self):
        name, _, args, kwargs = super().deconstruct()
        return name, 'django.db.models.OneToOneField', args, kwargs


def one_at_a_time(respond):
    """Middleware: the requests share the memory."""
    def wait(request):
        me = object()
        with TURN:
            waiting.append(me)
            TURN.wait_for(lambda: waiting[0] is me)
        try:
            return respond(request)
        finally:
            with TURN:
                waiting.popleft()
                TURN.notify_all()
    return wait
