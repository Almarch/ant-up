from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent

# Local development settings: single player, no authentication, localhost only.
SECRET_KEY = 'local-development-only'
DEBUG = True
DEV_TOOLS = False   # the "Dev" menu: no fog, and time skips
ALLOWED_HOSTS = ['localhost', '127.0.0.1']

INSTALLED_APPS = [
    'django.contrib.staticfiles',
    'game',
]

MIDDLEWARE = [
    'game.memory.one_at_a_time',
    'django.middleware.security.SecurityMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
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
        'NAME': BASE_DIR / 'db.sqlite3',
        # Take the write lock up front: several tabs may advance the world at once.
        'OPTIONS': {'transaction_mode': 'IMMEDIATE', 'timeout': 10},
    }
}
DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'

USE_TZ = True
STATIC_URL = 'static/'
