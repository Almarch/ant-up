"""Copy the database while the game goes on."""
import sqlite3

from django.core.management.base import BaseCommand
from django.db import connection


class Command(BaseCommand):
    help = __doc__

    def add_arguments(self, parser):
        parser.add_argument('path')

    def handle(self, *args, path, **options):
        connection.ensure_connection()
        copy = sqlite3.connect(path)
        connection.connection.backup(copy)
        copy.close()
