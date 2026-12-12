from sqlalchemy.orm import Session
from .auth import hash_password
from .migrations import DEFAULT_COMPANY_ID, DEFAULT_COMPANY_NAME
from .models import Company, Employee, Site, User


def seed_initial_data(db: Session) -> None:
    """Populate default company, admin user, initial sites, and employees when empty."""
    company = db.query(Company).filter(Company.id == DEFAULT_COMPANY_ID).first()
    if not company:
        company = Company(
            id=DEFAULT_COMPANY_ID,
            name=DEFAULT_COMPANY_NAME,
        )
        db.add(company)
        db.flush()

    if db.query(User).count() == 0:
        default_admin = User(
            id="USR001",
            username="admin",
            full_name="Administrateur",
            role="Gestion RH",
            password_hash=hash_password("admin123"),
            is_active=True,
            is_admin=True,
            company_id=company.id,
        )
        db.add(default_admin)
        db.flush()
    else:
        admin_user = db.query(User).filter(User.username.ilike("admin")).first()
        if admin_user and not admin_user.is_admin:
            admin_user.is_admin = True
            db.flush()

    if db.query(Site).count() == 0:
        initial_sites = [
            Site(
                id="SITE001",
                company_id=company.id,
                name="Marrakech Centre",
                client="Client A",
                address="Marrakech",
                manager="Responsable 1",
                status="Actif",
            ),
            Site(
                id="SITE002",
                company_id=company.id,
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
                company_id=company.id,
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
                company_id=company.id,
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
