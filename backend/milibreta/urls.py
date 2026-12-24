from django.urls import path, re_path

from libreta import views

urlpatterns = [
    # API (con y sin barra final, para que un POST a /api no se redirija)
    path('api', views.api, name='api'),
    path('api/', views.api, name='api-slash'),
    # Cualquier otra ruta sirve la web construida (dist/index.html)
    re_path(r'^.*$', views.index, name='index'),
]
