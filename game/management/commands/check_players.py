"""List the colonies: who leads them, since when, and what they own. It reads the last save of the world, a few seconds old."""
from django.core.management.base import BaseCommand

from game.economy import royals
from game.models import Clock, Player


def age(seconds):
    days, hours, minutes = int(seconds // 86400), int(seconds // 3600 % 24), int(seconds // 60 % 60)
    return f'{days}d {hours}h' if days else f'{hours}h {minutes}m' if hours else f'{minutes}m'


class Command(BaseCommand):
    help = __doc__

    def handle(self, *args, **options):
        now = Clock.objects.get(pk=1).time
        line = '{:<16} {:<8} {:<8} {:>8} {:>10} {:>5} {:>7} {:>6} {:>8}'.format
        self.stdout.write(line('COLONY', 'SPECIES', 'LED BY', 'SINCE', 'LAST SEEN', 'ANTS', 'ROYALS', 'SUGAR', 'PROTEIN'))
        for player in Player.objects.order_by('arrived_at', 'pk'):
            self.stdout.write(line(
                player.name, 'thief' if player.thief else 'amazon' if player.amazon else 'dark', 'on trial' if player.trial_until else 'player' if player.token else 'AI' if player.ai else 'nobody',
                age(now - player.arrived_at), age(now - player.seen_at) if player.token else '-', player.units.filter(type__category='ant').count(),
                royals(player), int(player.sugar), int(player.protein)))
