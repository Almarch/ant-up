from django.apps import AppConfig
from django.db.backends.signals import connection_created
from django.utils.autoreload import autoreload_started

from .params import PARAMS_FILE


def watch_params(sender, **kwargs):
    sender.watch_dir(PARAMS_FILE.parent, PARAMS_FILE.name)


def watch_sql(connection, **kwargs):
    from .memory import memory   # once the models can be loaded
    connection.execute_wrappers.append(memory.watch)


class GameConfig(AppConfig):
    name = 'game'

    def ready(self):
        # Saving params.json restarts the development server.
        autoreload_started.connect(watch_params)
        connection_created.connect(watch_sql)
