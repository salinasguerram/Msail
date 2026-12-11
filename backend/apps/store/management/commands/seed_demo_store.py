"""
Tiendas y productos de EJEMPLO, para ver la Tienda armada antes de tener vendedores reales.

Uso:
  python manage.py seed_demo_store            crea (o vuelve a crear) las tiendas de ejemplo
  python manage.py seed_demo_store --remove   las borra, con sus productos y sus usuarios

Quedan marcadas como «de ejemplo» (Seller.is_demo): se ven en la Tienda con un aviso, pero no se pueden comprar.
"""

from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from apps.geo.models import Country
from apps.sailing.models import BoatClass
from apps.store.models import Product, Seller, SellerStatus, ShippingOption

DOMAIN = "ejemplo.msail.invalid"

# (tienda, país, ciudad, descripción, entregas [(tipo, nombre, precio, demora)], productos [(nombre, categoría, precio, stock, clases, descripción)])
SHOPS = [
    (
        "Velería del Plata (ejemplo)",
        "AR",
        "Buenos Aires",
        "Velas de regata y reparaciones para clases olímpicas y juveniles.",
        [("shipping", "Envío a todo el país", "18", "3 a 5 días hábiles"), ("pickup", "Retiro en la velería (San Isidro)", "0", "")],
        [
            ("Vela ILCA 7 de regata", "sails", "690", 4, ["ilca-7"], "Dacron de alta resistencia, corte radial. Medida oficial."),
            ("Vela ILCA 6 de regata", "sails", "650", 3, ["ilca-6"], "Para viento medio y fuerte, con ventanas de PVC."),
            ("Vela Optimist de competición", "sails", "420", 6, ["optimist"], "Corte para chicos de 35 a 50 kg. Incluye numeración."),
            ("Reparación de vela (servicio)", "sails", "45", None, [], "Costuras, parches y sables. Precio base por vela."),
        ],
    ),
    (
        "Harbor Rigging Co. (ejemplo)",
        "US",
        "Miami",
        "Cabos, herrajes y kits de rigging listos para instalar.",
        [("shipping", "Envío nacional (USPS)", "12", "2 a 4 días"), ("pickup", "Retiro durante la regata", "0", "Coordinamos por mensaje")],
        [
            ("Kit de rigging J/70", "rigging", "210", 5, ["j70"], "Drizas y escotas de Dyneema a medida de la clase."),
            ("Cabo Dyneema 4 mm × 10 m", "rigging", "38", 40, [], "Para drizas, cunningham y controles. Muy bajo estiramiento."),
            ("Motón de 40 mm con rodamientos", "rigging", "54", 25, [], "Carga de trabajo de 400 kg. Compatible con grilletes blandos."),
            ("Stick extensible ILCA", "other", "120", 8, ["ilca-7", "ilca-6"], "Carbono, de 90 a 120 cm, con unión universal."),
            ("Pala de timón Optimist", "other", "260", 2, ["optimist"], "Fibra de vidrio laminada, medida oficial."),
        ],
    ),
    (
        "Rio Sailing Shop (ejemplo)",
        "BR",
        "Río de Janeiro",
        "Indumentaria técnica y seguridad para navegar.",
        [("shipping", "Envío a Sudamérica", "25", "5 a 10 días hábiles")],
        [
            ("Chaleco salvavidas de regata", "other", "95", 15, [], "Flotabilidad 50 N, bajo perfil, homologado ISO 12402-5."),
            ("Guantes de vela (dedos cortos)", "sportswear", "35", 30, [], "Palma reforzada con Amara, secado rápido."),
            ("Botas de navegación", "sportswear", "89", 12, [], "Suela antideslizante y caña alta de neoprene."),
            ("Compás táctico digital", "instruments", "349", 3, [], "Rumbo, bordadas y cuenta regresiva de largada."),
            ("Bolso estanco 60 L", "other", "49", 20, [], "Cierre enrollable, con correas de mochila."),
        ],
    ),
]


class Command(BaseCommand):
    help = "Crea (o con --remove borra) tiendas y productos de ejemplo."

    def add_arguments(self, parser):
        parser.add_argument("--remove", action="store_true", help="Borra todas las tiendas de ejemplo.")

    @transaction.atomic
    def handle(self, *args, **options):
        User = get_user_model()
        demo_users = User.objects.filter(email__endswith=f"@{DOMAIN}")
        removed = Seller.objects.filter(is_demo=True).count()
        Seller.objects.filter(is_demo=True).delete()
        demo_users.delete()
        if options["remove"]:
            self.stdout.write(self.style.SUCCESS(f"Tiendas de ejemplo borradas: {removed}."))
            return

        countries = {c.iso_code: c for c in Country.objects.filter(iso_code__in={s[1] for s in SHOPS})}
        if missing := {s[1] for s in SHOPS} - set(countries):
            raise CommandError(f"Faltan países en la base: {', '.join(sorted(missing))} (corré seed_base).")
        classes = {c.slug: c for c in BoatClass.objects.all()}
        products = 0
        for i, (name, iso, city, description, deliveries, items) in enumerate(SHOPS, start=1):
            user = User.objects.create_user(email=f"tienda{i}@{DOMAIN}", password=None, first_name=name)
            seller = Seller.objects.create(
                user=user,
                name=name,
                description=description,
                country=countries[iso],
                city=city,
                email=user.email,
                status=SellerStatus.APPROVED,
                is_demo=True,
            )
            for kind, label, price, days in deliveries:
                ShippingOption.objects.create(seller=seller, kind=kind, name=label, price=Decimal(price), days=days)
            for title, category, price, stock, slugs, text in items:
                product = Product.objects.create(
                    seller=seller, title=title, category=category, price=Decimal(price), stock=stock, description=text
                )
                product.boat_classes.set([classes[s] for s in slugs if s in classes])
                products += 1
        self.stdout.write(self.style.SUCCESS(f"Tienda de ejemplo: {len(SHOPS)} tiendas y {products} productos ({removed} anteriores borradas)."))
