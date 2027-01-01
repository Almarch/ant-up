"""Make a token that starts a game with a species, whatever the number of players."""
import secrets

from django.core.management.base import BaseCommand

from game.models import Magic
from game.players import QUEEN, digest


class Command(BaseCommand):
    help = __doc__

    def add_arguments(self, parser):
        parser.add_argument('--sp', required=True, choices=QUEEN, help='species')

    def handle(self, *args, sp, **options):
        token = secrets.token_urlsafe(18)
        Magic.objects.create(token=digest(token), species=sp)   # the queen lands when somebody comes with it: the server holds the world
        self.stdout.write(token)
