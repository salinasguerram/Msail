from django.urls import path

from . import views

app_name = "events"

urlpatterns = [
    path("", views.EventListView.as_view(), name="list"),
    path("featured/", views.FeaturedEventsView.as_view(), name="featured"),
    path("tracks/<int:pk>/", views.RaceTrackView.as_view(), name="track"),
    path("<slug:slug>/", views.EventDetailView.as_view(), name="detail"),
    path("<slug:slug>/media/", views.EventMediaView.as_view(), name="media"),
    path("<slug:slug>/follow/", views.EventFollowView.as_view(), name="follow"),
    path("<slug:slug>/fleet/", views.EventFleetView.as_view(), name="fleet"),
]
