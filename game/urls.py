from django.conf import settings
from django.urls import path
from django.views.static import serve

from . import views

urlpatterns = [
    path('', views.welcome, name='welcome'),
    path('api/enter/', views.enter, name='enter'),
    path('api/login/', views.log_in, name='login'),
    path('exterior/', views.play, {'kind': 'exterior'}, name='exterior'),
    path('interior/', views.play, {'kind': 'interior'}, name='interior'),
    path('interior/<int:depth>/', views.play, {'kind': 'interior'}, name='floor'),
    path('plant/<slug:sha>/', views.play, {'kind': 'plant'}, name='plant'),
    path('doc/', serve, {'document_root': settings.BASE_DIR / 'doc', 'path': 'index.html'}, name='doc'),
    path('doc/<path:path>', serve, {'document_root': settings.BASE_DIR / 'doc'}),
    path('api/instances/<slug:sha>/state/', views.state, name='state'),
    path('api/instances/<slug:sha>/garden/', views.garden, name='garden'),
    path('api/instances/<slug:sha>/underground/', views.underground, name='underground'),
    path('api/plans/', views.plans, name='plans'),
    path('api/plans/<str:kind>/<int:pk>/cancel/', views.cancel, name='cancel'),
    path('api/skip/', views.skip, name='skip'),
    path('api/fog/', views.fog, name='fog'),
    path('api/idle/', views.idle, name='idle'),
    path('api/units/<slug:sha>/order/', views.order, name='order'),
    path('api/units/<slug:sha>/laying/', views.laying, name='laying'),
    path('api/units/<slug:sha>/shortcut/', views.shortcut, name='shortcut'),
]
