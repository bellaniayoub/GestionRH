from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship
from .database import Base


def utc_now():
    return datetime.now(timezone.utc)


class Company(Base):
    __tablename__ = "companies"

    id = Column(String(64), primary_key=True, index=True)
    name = Column(String(255), nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    users = relationship("User", back_populates="company")


class User(Base):
    __tablename__ = "users"

    id = Column(String(64), primary_key=True, index=True)
    username = Column(String(100), unique=True, nullable=False, index=True)
    full_name = Column(String(255), nullable=False)
    role = Column(String(50), nullable=False, default="Responsable RH")
    password_hash = Column(String(255), nullable=False)
    is_active = Column(Boolean, nullable=False, default=True)
    is_admin = Column(Boolean, nullable=False, default=False)
    company_id = Column(
        String(64),
        ForeignKey("companies.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    company = relationship("Company", back_populates="users")

    @property
    def company_name(self) -> str:
        return self.company.name if self.company else ""


class Site(Base):
    __tablename__ = "sites"
    __table_args__ = (
        UniqueConstraint("company_id", "name", name="uq_site_company_name"),
    )

    id = Column(String(64), primary_key=True, index=True)
    company_id = Column(
        String(64),
        ForeignKey("companies.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    name = Column(String(255), nullable=False, index=True)
    client = Column(String(255), nullable=False, default="")
    address = Column(String(500), nullable=False, default="")
    manager = Column(String(255), nullable=False, default="")
    status = Column(String(50), nullable=False, default="Actif")
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)


class Employee(Base):
    __tablename__ = "employees"

    id = Column(String(64), primary_key=True, index=True)
    company_id = Column(
        String(64),
        ForeignKey("companies.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    name = Column(String(255), nullable=False, index=True)
    poste = Column(String(255), nullable=False, default="")
    site = Column(String(255), nullable=False, default="")
    status = Column(String(50), nullable=False, default="Actif")
    cin = Column(String(100), nullable=False, default="")
    telephone = Column(String(100), nullable=False, default="")
    date_embauche = Column(String(20), nullable=False, default="")
    salaire = Column(Float, nullable=False, default=0.0)
    contrat = Column(String(100), nullable=False, default="Sans contrat")
    date_fin_contrat = Column(String(20), nullable=False, default="")
    adresse = Column(String(500), nullable=False, default="")
    observations = Column(Text, nullable=False, default="")
    date_sortie = Column(String(20), nullable=True)
    motif_sortie = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)


class Attendance(Base):
    __tablename__ = "pointages"
    __table_args__ = (
        UniqueConstraint("employee_id", "date", name="uq_pointage_employee_date"),
    )

    id = Column(String(100), primary_key=True, index=True)
    company_id = Column(
        String(64),
        ForeignKey("companies.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    employee_id = Column(
        String(64),
        ForeignKey("employees.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    date = Column(String(20), nullable=False, index=True)
    status = Column(String(50), nullable=False)
    entry_time = Column(String(20), nullable=False, default="")
    exit_time = Column(String(20), nullable=False, default="")
    overtime = Column(Float, nullable=False, default=0.0)
    note = Column(Text, nullable=False, default="")


class PlanningEntry(Base):
    __tablename__ = "planning_entries"
    __table_args__ = (
        UniqueConstraint("employee_id", "date", name="uq_planning_employee_date"),
    )

    id = Column(String(100), primary_key=True, index=True)
    company_id = Column(
        String(64),
        ForeignKey("companies.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    employee_id = Column(
        String(64),
        ForeignKey("employees.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    date = Column(String(20), nullable=False, index=True)
    site = Column(String(255), nullable=False, default="")
    status = Column(String(50), nullable=False)
    observation = Column(Text, nullable=False, default="")


class Leave(Base):
    __tablename__ = "conges"

    id = Column(String(100), primary_key=True, index=True)
    company_id = Column(
        String(64),
        ForeignKey("companies.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    employee_id = Column(
        String(64),
        ForeignKey("employees.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    type = Column(String(100), nullable=False)
    date_debut = Column(String(20), nullable=False)
    date_fin = Column(String(20), nullable=False)
    motif = Column(Text, nullable=False, default="")
    status = Column(String(50), nullable=False, default="En attente")
    commentaire = Column(Text, nullable=False, default="")


class Contract(Base):
    __tablename__ = "contrats"

    id = Column(String(100), primary_key=True, index=True)
    company_id = Column(
        String(64),
        ForeignKey("companies.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    employee_id = Column(
        String(64),
        ForeignKey("employees.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    salaire = Column(Float, nullable=False)
    type = Column(String(50), nullable=False)
    date_debut = Column(String(20), nullable=False)
    date_fin = Column(String(20), nullable=False, default="")
    statut = Column(String(50), nullable=False, default="En cours")


class Remise(Base):
    __tablename__ = "remises"

    id = Column(String(100), primary_key=True, index=True)
    company_id = Column(
        String(64),
        ForeignKey("companies.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    employee_id = Column(
        String(64),
        ForeignKey("employees.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    type = Column(String(100), nullable=False)
    motif = Column(Text, nullable=False, default="")
    montant = Column(Float, nullable=False)


class Report(Base):
    __tablename__ = "rapports"

    id = Column(String(100), primary_key=True, index=True)
    company_id = Column(
        String(64),
        ForeignKey("companies.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    titre = Column(String(255), nullable=False)
    date = Column(String(20), nullable=False)
    auteur = Column(String(255), nullable=False)
    contenu = Column(Text, nullable=False, default="")
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
