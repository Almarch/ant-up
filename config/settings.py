import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent

# Local development by default. The image sets DEBUG=0, for production: it then wants a SECRET_KEY and HOSTS, and HTTPS in front of it.
DEBUG = os.environ.get('DEBUG', '1') == '1'
SECRET_KEY = 'local-development-only' if DEBUG else os.environ['SECRET_KEY']
DEV_TOOLS = False   # the "Dev" menu: no fog, and time skips
ALLOWED_HOSTS = os.environ.get('HOSTS', 'localhost,127.0.0.1').split(',')
TURNSTILE_SITE_KEY, TURNSTILE_SECRET = os.environ.get('TURNSTILE_SITE_KEY'), os.environ.get('TURNSTILE_SECRET')   # without them, robots can play too

INSTALLED_APPS = [
    'django.contrib.staticfiles',
    'game',
]

MIDDLEWARE = [
    'game.humans.humans_only',
    'game.memory.one_at_a_time',
    'django.middleware.security.SecurityMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
]

ROOT_URLCONF = 'config.urls'
WSGI_APPLICATION = 'config.wsgi.application'

TEMPLATES = [{
    'BACKEND': 'django.template.backends.django.DjangoTemplates',
    'APP_DIRS': True,
    'OPTIONS': {'context_processors': ['django.template.context_processors.request']},
}]

DATABASES = {
    'default': {
        'ENGINE': 'django.db.backends.sqlite3',
        'NAME': os.environ.get('DATABASE', BASE_DIR / 'db.sqlite3'),
        # Take the write lock up front: several tabs may advance the world at once.
        'OPTIONS': {'transaction_mode': 'IMMEDIATE', 'timeout': 10},
    }
}
DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'

USE_TZ = True

if not DEBUG:
    SECURE_PROXY_SSL_HEADER = ('HTTP_X_FORWARDED_PROTO', 'https')   # told by nginx
    CSRF_COOKIE_SECURE = True
    LOGGING = {   # otherwise Django keeps its errors to itself
        'version': 1, 'disable_existing_loggers': False,
        'handlers': {'console': {'class': 'logging.StreamHandler'}},
        'root': {'handlers': ['console'], 'level': 'WARNING'},
        'loggers': {'django.security.DisallowedHost': {'level': 'CRITICAL'}},   # robots that only know the address of the server
    }

STATIC_URL = 'static/'
