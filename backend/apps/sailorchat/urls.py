from django.urls import path

from . import views

app_name = "sailorchat"

urlpatterns = [
    path("", views.SailorChatView.as_view(), name="room"),
]
