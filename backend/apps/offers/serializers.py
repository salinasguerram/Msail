from django.utils.translation import gettext_lazy as _
from rest_framework import serializers

from apps.geo.models import Country
from apps.sailing.models import BoatClass

from .models import Offer, OfferInterest, OfferKind, OfferPhoto
from .services import display_name

CURRENCIES = ["USD", "EUR", "GBP", "MXN", "ARS", "BRL", "CLP", "UYU", "AUD", "NZD", "CAD", "CHF"]


def absolute(request, file):
    if not file:
        return None
    url = file.url
    return request.build_absolute_uri(url) if request and not url.startswith("http") else url


class OfferPhotoSerializer(serializers.ModelSerializer):
    image = serializers.SerializerMethodField()

    class Meta:
        model = OfferPhoto
        fields = ["id", "image"]

    def get_image(self, photo):
        return absolute(self.context.get("request"), photo.image)


class OfferListSerializer(serializers.ModelSerializer):
    country = serializers.CharField(source="country.iso_code", read_only=True)
    country_name = serializers.CharField(source="country.name", read_only=True)
    boat_class = serializers.CharField(source="boat_class.name", read_only=True, default=None)
    cover = serializers.SerializerMethodField()

    class Meta:
        model = Offer
        fields = [
            "id", "kind", "title", "city", "country", "country_name", "boat_class", "price", "currency", "date",
            "cover", "approved_at",
        ]

    def get_cover(self, offer):
        photos = list(offer.photos.all())  # usa el prefetch
        return absolute(self.context.get("request"), photos[0].image) if photos else None


class OfferDetailSerializer(OfferListSerializer):
    photos = OfferPhotoSerializer(many=True, read_only=True)
    author = serializers.SerializerMethodField()
    author_id = serializers.IntegerField(source="user_id", read_only=True)
    is_mine = serializers.SerializerMethodField()
    my_interest = serializers.SerializerMethodField()

    class Meta(OfferListSerializer.Meta):
        fields = OfferListSerializer.Meta.fields + ["description", "photos", "author", "author_id", "is_mine", "my_interest", "expires_at"]

    def _user(self):
        request = self.context.get("request")
        return request.user if request and request.user.is_authenticated else None

    def get_author(self, offer):
        return display_name(offer.user)

    def get_is_mine(self, offer):
        user = self._user()
        return bool(user and offer.user_id == user.id)

    def get_my_interest(self, offer):
        user = self._user()
        if not user:
            return None
        interest = offer.interests.filter(user=user).first()
        return {"message": interest.message, "updated_at": interest.updated_at} if interest else None


class MyOfferSerializer(serializers.ModelSerializer):
    """Mi aviso: lo creo o lo edito. La revisión, la fecha de vencimiento y la ubicación las pone el servidor."""

    country = serializers.SlugRelatedField(slug_field="iso_code", queryset=Country.objects.all())
    country_name = serializers.CharField(source="country.name", read_only=True)
    boat_class = serializers.SlugRelatedField(slug_field="slug", queryset=BoatClass.objects.all(), required=False, allow_null=True)
    boat_class_name = serializers.CharField(source="boat_class.name", read_only=True, default=None)
    currency = serializers.ChoiceField(choices=CURRENCIES, required=False)
    photos = OfferPhotoSerializer(many=True, read_only=True)
    interests_count = serializers.SerializerMethodField()
    is_expired = serializers.BooleanField(read_only=True)
    is_visible = serializers.BooleanField(read_only=True)
    can_renew = serializers.BooleanField(read_only=True)

    class Meta:
        model = Offer
        fields = [
            "id", "kind", "title", "description", "country", "country_name", "city", "boat_class", "boat_class_name",
            "price", "currency", "date", "status", "review_note", "is_active", "approved_at", "expires_at",
            "is_expired", "is_visible", "can_renew", "photos", "interests_count", "created_at",
        ]
        read_only_fields = ["id", "status", "review_note", "approved_at", "expires_at", "created_at"]

    def get_interests_count(self, offer):
        return offer.interests.count()

    def validate_title(self, value):
        value = value.strip()
        if len(value) < 5:
            raise serializers.ValidationError(_("Escribí un título más claro (mínimo 5 caracteres)."))
        return value

    def validate_description(self, value):
        value = value.strip()
        if len(value) < 20:
            raise serializers.ValidationError(_("Contá un poco más (mínimo 20 caracteres)."))
        return value

    def validate_city(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError(_("Escribí la ciudad."))
        return value

    def validate(self, attrs):
        kind = attrs.get("kind", getattr(self.instance, "kind", None))
        price = attrs.get("price", getattr(self.instance, "price", None))
        if kind == OfferKind.BOAT and price is None:
            raise serializers.ValidationError({"price": [_("Poné el precio del barco.")]})
        return attrs


class OfferInterestInput(serializers.Serializer):
    message = serializers.CharField(max_length=1000)

    def validate_message(self, value):
        value = value.strip()
        if len(value) < 10:
            raise serializers.ValidationError(_("Contale un poco más (mínimo 10 caracteres)."))
        return value


class OfferInterestSerializer(serializers.ModelSerializer):
    """Para quien publicó: quién está interesado y cómo contactarlo."""

    name = serializers.SerializerMethodField()
    email = serializers.EmailField(source="user.email", read_only=True)
    user_id = serializers.IntegerField(read_only=True)

    class Meta:
        model = OfferInterest
        fields = ["id", "user_id", "name", "email", "message", "created_at", "updated_at"]

    def get_name(self, interest):
        return interest.user.get_full_name() or display_name(interest.user)
