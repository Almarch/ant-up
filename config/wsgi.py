import os
import threading

from django.core.wsgi import get_wsgi_application

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')
application = get_wsgi_application()

from game.world import go_on  # noqa: E402: once the models are loaded

threading.Thread(target=go_on, daemon=True).start()
