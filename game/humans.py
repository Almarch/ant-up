"""Keeps robots away from the places of the garden, with Cloudflare Turnstile."""
import json
from urllib.error import URLError
from urllib.parse import urlencode
from urllib.request import urlopen

from django.conf import settings
from django.http import JsonResponse

VERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify'


def humans_only(get_response):
    """Middleware, ahead of the one that holds the world: the game does not stop while Cloudflare answers."""
    def middleware(request):
        if settings.TURNSTILE_SECRET and request.path == '/api/enter/':
            proof = {'secret': settings.TURNSTILE_SECRET, 'response': request.headers.get('X-Turnstile', '')}
            try:
                with urlopen(VERIFY, urlencode(proof).encode(), timeout=5) as answer:
                    human = json.load(answer)['success']
            except (URLError, TimeoutError):
                return JsonResponse({'error': 'Nobody can tell ants from robots right now. Try again in a minute.'}, status=503)
            if not human:
                return JsonResponse({'error': 'You look like a robot. Try again in a moment.'}, status=403)
        return get_response(request)
    return middleware
