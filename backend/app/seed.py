from sqlalchemy.orm import Session
from .auth import hash_password
from .models import Employee, Site, User


def seed_initial_data(db: Session) -> None:
    """Populate default admin user, initial sites, and employees when empty."""
    if db.query(User).count() == 0:
        default_admin = User(
            id="USR001",
            username="admin",
            full_name="Administrateur",
            role="Gestion RH",
            password_hash=hash_password("admin123"),
            is_active=True,
        )
        db.add(default_admin)
        db.flush()

    if db.query(Site).count() == 0:
        initial_sites = [
            Site(
                id="SITE001",
                name="Marrakech Centre",
                client="Client A",
                address="Marrakech",
                manager="Responsable 1",
                status="Actif",
            ),
            Site(
                id="SITE002",
                name="Guéliz",
                client="Client B",
                address="Guéliz, Marrakech",
                manager="Responsable 2",
                status="Actif",
            ),
        ]
        db.add_all(initial_sites)
        db.flush()

    if db.query(Employee).count() == 0:
        initial_employees = [
            Employee(
                id="EMP001",
                name="Ahmed Benali",
                poste="Agent de sécurité",
                site="Marrakech Centre",
                status="Actif",
                cin="",
                telephone="",
                date_embauche="",
                salaire=3500,
                contrat="CDI",
                adresse="",
                observations="",
            ),
            Employee(
                id="EMP002",
                name="Youssef Amrani",
                poste="Superviseur",
                site="Guéliz",
                status="Actif",
                cin="",
                telephone="",
                date_embauche="",
                salaire=4500,
                contrat="CDI",
                adresse="",
                observations="",
            ),
        ]
        db.add_all(initial_employees)

    db.commit()
