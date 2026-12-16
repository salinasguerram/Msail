from django.urls import path

from . import views

app_name = "offers"

urlpatterns = [
    path("", views.OfferListView.as_view(), name="list"),
    path("filters/", views.OfferFilterOptionsView.as_view(), name="filters"),
    path("mine/", views.MyOffersView.as_view(), name="mine"),
    path("mine/<int:pk>/", views.MyOfferDetailView.as_view(), name="mine-detail"),
    path("mine/<int:pk>/renew/", views.RenewOfferView.as_view(), name="mine-renew"),
    path("mine/<int:pk>/photos/", views.MyOfferPhotosView.as_view(), name="mine-photos"),
    path("mine/<int:pk>/photos/<int:photo_id>/", views.MyOfferPhotoDetailView.as_view(), name="mine-photo"),
    path("mine/<int:pk>/interests/", views.MyOfferInterestsView.as_view(), name="mine-interests"),
    path("<int:pk>/", views.OfferDetailView.as_view(), name="detail"),
    path("<int:pk>/interest/", views.OfferInterestView.as_view(), name="interest"),
]
