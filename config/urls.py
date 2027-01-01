from django.contrib.staticfiles.views import serve
from django.urls import include, path

urlpatterns = [
    path('', include('game.urls')),
    path('static/<path:path>', serve, {'insecure': True}),   # without DEBUG too
]
