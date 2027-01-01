"""Every number to tune, read from params.json when the server starts."""
import json

from django.conf import settings

PARAMS_FILE = settings.BASE_DIR / 'params.json'
PARAMS = json.loads(PARAMS_FILE.read_text())
