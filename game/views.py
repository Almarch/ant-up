import json
import math
import time

from django.conf import settings
from django.core.exceptions import PermissionDenied
from django.http import Http404, JsonResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.views.decorators.csrf import ensure_csrf_cookie
from django.views.decorators.http import require_GET, require_POST

from . import collective, players, population, serializers, world
from .memory import memory
from .models import DEEPEST, Instance, Player, Unit
from .params import PARAMS


def current_player(request):
    """Whose token the browser holds. The page goes back to the first screen on a refusal."""
    player = players.led_by(request.COOKIES.get('token'))
    if not player:
        raise PermissionDenied
    return player


def pk_of(sha):
    return Unit.objects.filter(sha=sha).values_list('pk', flat=True).first()


@ensure_csrf_cookie
def welcome(request):
    """The first screen: a species to choose, or a token to come back with."""
    token = request.COOKIES.get('token')
    player = players.led_by(token)
    lost = token and not player and (players.epitaph(token) or 'Nobody remembers why.')
    response = render(request, 'game/welcome.html', {
        'player': player, 'lost': lost, 'refusals': {species: players.refusal(species) for species in players.QUEEN}, 'rules': PARAMS['players'],
        'turnstile': settings.TURNSTILE_SITE_KEY})
    return response


def let_in(body, token):
    response = JsonResponse(body)
    response.set_cookie('token', token, max_age=365 * 86400, httponly=True, samesite='Lax', secure=not settings.DEBUG)
    return response


@require_POST
def enter(request):
    """Start with a species. The only time its token is told."""
    try:
        species = json.loads(request.body)['species']
        if species not in players.QUEEN:
            raise ValueError
    except (ValueError, KeyError, TypeError):
        return JsonResponse({'error': 'Malformed choice.'}, status=400)
    if refusal := players.refusal(species):
        return JsonResponse({'error': refusal}, status=409)
    token = players.enter(species, world.game_time(time.time()))
    memory.flush()
    return let_in({'token': token}, token)


@require_POST
def log_in(request):
    try:
        token = json.loads(request.body)['token'].strip()
    except (ValueError, KeyError, TypeError, AttributeError):
        return JsonResponse({'error': 'Malformed token.'}, status=400)
    if not players.log_in(token, world.game_time(time.time())):
        return JsonResponse({'error': f'Your colony is lost. {end}' if (end := players.epitaph(token)) else 'No colony answers to this token.'}, status=404)
    memory.flush()
    return let_in({}, token)


@ensure_csrf_cookie
def play(request, kind, sha=None, depth=1):
    player, now = players.led_by(request.COOKIES.get('token')), world.game_time(time.time())
    if not player:
        return redirect('welcome')
    if player.trial_until:
        Player.objects.filter(pk=player.pk).update(trial_until=min(player.trial_until, now + PARAMS['players']['order_within_seconds']))
    instances = Instance.objects.filter(kind=kind)
    if kind == Instance.Kind.INTERIOR:
        instances = instances.filter(level=-depth)
    if sha:
        instances = instances.filter(sha=sha)
    instance = get_object_or_404(instances)
    return render(request, 'game/world.html', {
        'instance': instance, 'debug': settings.DEV_TOOLS, 'depths': range(1, 1 - DEEPEST), 'layout': serializers.layout(instance, player, now)})


@require_GET
def state(request, sha):
    instance = get_object_or_404(Instance, sha=sha)
    player = current_player(request)
    population.watched[player.pk, instance.pk] = time.time()
    now = world.visit(player, time.time(), pk_of(request.GET.get('selected')))
    page, got = request.GET.get('page'), int(request.GET.get('got', 0))
    if page and serializers.up_to_date(page, got):
        return JsonResponse({'now': now})
    player = current_player(request)   # it may just have lost its colony
    if now - player.seen_at > 60:
        Player.objects.filter(pk=player.pk).update(seen_at=now)
    known = request.GET.get('explored', '')
    state = serializers.state(instance, player, now, int(known) if known.isdecimal() else None)
    return JsonResponse(serializers.changes(state, page, got) if page else state)


def answer(act, player, *args, **kwargs):
    """Response to an action of the player. The first one ends the trial."""
    try:
        result = act(player, *args, **kwargs)
    except world.Refused as refusal:
        return JsonResponse({'error': str(refusal)}, status=409)
    if player.trial_until:
        Player.objects.filter(pk=player.pk).update(trial_until=None)
    return JsonResponse(result if isinstance(result, dict) else {})


@require_GET
def garden(request, sha):
    return JsonResponse(serializers.garden(get_object_or_404(Instance, sha=sha, kind='exterior'), current_player(request), world.game_time(time.time())))


@require_GET
def underground(request, sha):
    instance = get_object_or_404(Instance, sha=sha, kind='interior')
    return JsonResponse(serializers.underground(instance, current_player(request), world.game_time(time.time())))


def point(value):
    x, y = map(float, value)
    if not (math.isfinite(x) and math.isfinite(y)):
        raise ValueError
    return x, y


@require_POST
def plans(request):
    """Sketch a room, stairs or a gallery on a floor, or have something filled in."""
    try:
        body = json.loads(request.body)
        tool = str(body['tool'])
        floor = Instance.objects.filter(sha=str(body['floor'])).exclude(kind='plant').first()
        if not floor:
            raise ValueError
        if tool == 'tunnel':
            where = {'path': [point(p) for p in body['path']]}
            if not 2 <= len(where['path']) <= 100:
                raise ValueError
        else:
            where = dict(zip('xy', point(body['at'])))
    except (ValueError, KeyError, TypeError):
        return JsonResponse({'error': 'Malformed plan.'}, status=400)
    return answer(world.sketch, current_player(request), world.game_time(time.time()), floor, tool, **where)


@require_POST
def cancel(request, kind, pk):
    """Give up a building site."""
    return answer(world.cancel, current_player(request), world.game_time(time.time()), kind, pk)


@require_POST
def skip(request):
    """Development tool, see `world.skip`. A little at a time, as the other requests wait meanwhile."""
    if not settings.DEV_TOOLS:
        raise Http404
    seconds = json.loads(request.body).get('seconds')
    if type(seconds) is not int or not 0 < seconds <= 600:
        return JsonResponse({'error': 'Seconds: from 1 to 600.'}, status=400)
    world.skip(current_player(request), time.time(), seconds)
    return JsonResponse({})


@require_POST
def fog(request):
    """Development tool: see everything, in the garden as underground."""
    if not settings.DEV_TOOLS:
        raise Http404
    player = current_player(request)
    Player.objects.filter(pk=player.pk).update(no_fog=not player.no_fog)
    return JsonResponse({})


@require_GET
def idle(request):
    """An ant with nothing to do, wherever it is; the next one after a given ant."""
    ant = collective.idle_ant(current_player(request), world.game_time(time.time()), pk_of(request.GET.get('after')) or 0)
    return JsonResponse({'ant': ant and {
        'id': ant.sha, 'instance': serializers.address(ant.instance)}})


@require_POST
def order(request, sha):
    try:
        body = json.loads(request.body)
        action = body.get('action', '')
        if action == Unit.Action.CUT:
            goal = {'action': action, 'leaf_id': int(body['leaf'])}
        elif action in (world.GRIND, Unit.Action.CARVE) or action == Unit.Action.GRAB and 'item' in body:
            goal = {'action': action, 'item_id': int(body['item'])}
        elif action in (Unit.Action.GRAB, Unit.Action.SIP, Unit.Action.FEED, Unit.Action.HUNT):
            goal = {'action': action, 'unit_id': pk_of(body['unit'])}
        elif action not in ('', Unit.Action.DROP, Unit.Action.DIG, Unit.Action.LOOT):
            raise ValueError
        elif 'portal' in body:
            goal = {'portal_id': int(body['portal'])}
        else:
            goal = {'x': float(body['x']), 'y': float(body['y'])}
            if not all(map(math.isfinite, goal.values())):
                raise ValueError
            goal['action'] = action
    except (ValueError, KeyError, TypeError, AttributeError):
        return JsonResponse({'error': 'Malformed order.'}, status=400)
    return answer(world.order, current_player(request), pk_of(sha), world.game_time(time.time()), **goal)


@require_POST
def laying(request, sha):
    try:
        body = json.loads(request.body)
        (field, value), = body.items()
        if field == 'minutes':
            if value is not None and not 1 <= value < PARAMS['laying']['max_minutes_between_eggs']:
                raise ValueError
        elif field != 'majors' or not 0 <= int(value) <= 100:
            raise ValueError
    except (ValueError, TypeError, AttributeError):
        return JsonResponse({'error': 'Malformed order.'}, status=400)
    return answer(world.set_laying, current_player(request), pk_of(sha), world.game_time(time.time()), **{field: value})


@require_POST
def shortcut(request, sha):
    """Digit from 0 to 9 that selects an ant."""
    try:
        key = json.loads(request.body)['key']
        if key not in range(10):
            raise ValueError
    except (ValueError, KeyError, TypeError):
        return JsonResponse({'error': 'Malformed order.'}, status=400)
    return answer(world.set_shortcut, current_player(request), pk_of(sha), int(key))
