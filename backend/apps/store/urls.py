from django.urls import path

from . import views

app_name = "store"

urlpatterns = [
    path("options/", views.StoreOptionsView.as_view(), name="options"),
    path("products/", views.ProductListView.as_view(), name="products"),
    path("products/<int:pk>/", views.ProductDetailView.as_view(), name="product"),
    path("checkout/", views.CheckoutView.as_view(), name="checkout"),
    path("orders/", views.OrderListView.as_view(), name="orders"),
    path("orders/<int:pk>/", views.OrderDetailView.as_view(), name="order"),
    path("orders/<int:pk>/<str:action>/", views.OrderActionView.as_view(), name="order-action"),
    path("seller/", views.MySellerView.as_view(), name="seller"),
    path("seller/stripe/", views.SellerStripeView.as_view(), name="seller-stripe"),
    path("seller/products/", views.MyProductsView.as_view(), name="my-products"),
    path("seller/products/<int:pk>/", views.MyProductDetailView.as_view(), name="my-product"),
    path("seller/products/<int:pk>/photos/", views.MyProductPhotosView.as_view(), name="my-product-photos"),
    path("seller/products/<int:pk>/photos/<int:photo_id>/", views.MyProductPhotoDetailView.as_view(), name="my-product-photo"),
    path("seller/shipping/", views.MyShippingView.as_view(), name="my-shipping"),
    path("seller/shipping/<int:pk>/", views.MyShippingDetailView.as_view(), name="my-shipping-detail"),
]
