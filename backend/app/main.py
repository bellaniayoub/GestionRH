import os
import re
import time
import unicodedata
import uuid
from contextlib import asynccontextmanager
from datetime import date as dt_date, timedelta
from typing import List

from fastapi import Depends, FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.orm import Session

from . import models, schemas
from .auth import (
    create_access_token,
    get_admin_user,
    get_current_user,
    hash_password,
    verify_password,
)
from .database import Base, SessionLocal, engine, get_db
from .migrations import run_schema_migrations
from .seed import seed_initial_data


def _iter_leave_dates(date_debut: str, date_fin: str) -> List[str]:
    """Return inclusive YYYY-MM-DD dates for a leave range (capped at 366 days)."""
    try:
        start = dt_date.fromisoformat(date_debut)
        end = dt_date.fromisoformat(date_fin)
    except ValueError:
        return []
    if end < start:
        return []
    days = min((end - start).days + 1, 366)
    return [(start + timedelta(days=offset)).isoformat() for offset in range(days)]


def _sync_employee_leaves(
    db: Session,
    company_id: str,
    employee_id: str,
) -> None:
    """Sync accepted leaves for an employee into pointages ('Congé') strictly for leave dates."""
    accepted = (
        db.query(models.Leave)
        .filter(
            models.Leave.company_id == company_id,
            models.Leave.employee_id == employee_id,
            models.Leave.status == "Accepté",
        )
        .all()
    )

    leave_dates: dict[str, str] = {}
    for lv in accepted:
        note_label = f"Congé : {lv.type}" if lv.type else "Congé accepté"
        for day_str in _iter_leave_dates(lv.date_debut, lv.date_fin):
            leave_dates[day_str] = note_label

    existing_records = (
        db.query(models.Attendance)
        .filter(
            models.Attendance.company_id == company_id,
            models.Attendance.employee_id == employee_id,
        )
        .all()
    )
    existing_by_date = {rec.date: rec for rec in existing_records}

    for day_str, note_label in leave_dates.items():
        rec = existing_by_date.get(day_str)
        if rec:
            rec.status = "Congé"
            rec.entry_time = ""
            rec.exit_time = ""
            rec.overtime = 0
            rec.note = note_label
        else:
            db.add(
                models.Attendance(
                    id=f"CNG-{employee_id}-{day_str}-{uuid.uuid4().hex[:6]}",
                    company_id=company_id,
                    employee_id=employee_id,
                    date=day_str,
                    status="Congé",
                    entry_time="",
                    exit_time="",
                    overtime=0,
                    note=note_label,
                )
            )

    for rec in existing_records:
        if (
            rec.status == "Congé"
            and rec.date not in leave_dates
            and (rec.note.startswith("Congé") or rec.id.startswith("CNG-"))
        ):
            db.delete(rec)


def _sync_all_accepted_leaves(db: Session) -> None:
    """Backfill pointages for any existing accepted leaves."""
    pairs = (
        db.query(models.Leave.company_id, models.Leave.employee_id)
        .filter(models.Leave.status == "Accepté")
        .distinct()
        .all()
    )
    for company_id, employee_id in pairs:
        _sync_employee_leaves(db, company_id, employee_id)
    db.commit()


def _sync_employee_contract_field(
    db: Session, company_id: str, employee_id: str
) -> None:
    """Keep employee.contrat synced with their active contract when contracts exist."""
    contracts = (
        db.query(models.Contract)
        .filter(
            models.Contract.company_id == company_id,
            models.Contract.employee_id == employee_id,
        )
        .order_by(models.Contract.date_debut.desc())
        .all()
    )
    if not contracts:
        return

    employee = (
        db.query(models.Employee)
        .filter(
            models.Employee.company_id == company_id,
            models.Employee.id == employee_id,
        )
        .first()
    )
    if not employee:
        return

    active_contract = next((c for c in contracts if c.statut == "En cours"), None)
    employee.contrat = active_contract.type if active_contract else "Sans contrat"
    employee.date_fin_contrat = active_contract.date_fin if active_contract else ""


def _sync_contract_from_employee(db: Session, employee: models.Employee) -> None:
    """Sync employee's contract fields into the contracts table."""
    today_str = dt_date.today().isoformat()
    active_contracts = (
        db.query(models.Contract)
        .filter(
            models.Contract.company_id == employee.company_id,
            models.Contract.employee_id == employee.id,
            models.Contract.statut == "En cours",
        )
        .order_by(models.Contract.date_debut.desc())
        .all()
    )

    if employee.contrat in ("CDI", "CDD", "ANAPEC"):
        is_expired = (
            bool(employee.date_fin_contrat)
            and employee.date_fin_contrat < today_str
        )
        target_statut = "Terminé" if is_expired else "En cours"

        if active_contracts:
            primary = active_contracts[0]
            primary.type = employee.contrat
            primary.salaire = employee.salaire
            if employee.date_embauche:
                primary.date_debut = employee.date_embauche
            primary.date_fin = employee.date_fin_contrat
            primary.statut = target_statut
        elif employee.date_embauche:
            db.add(
                models.Contract(
                    id=f"CTR-{uuid.uuid4().hex[:10]}",
                    company_id=employee.company_id,
                    employee_id=employee.id,
                    salaire=employee.salaire,
                    type=employee.contrat,
                    date_debut=employee.date_embauche,
                    date_fin=employee.date_fin_contrat,
                    statut=target_statut,
                )
            )

        if is_expired:
            employee.contrat = "Sans contrat"
            employee.date_fin_contrat = ""
    elif employee.contrat == "Sans contrat":
        for active in active_contracts:
            active.statut = "Terminé"


def _sync_expired_contracts(
    db: Session, company_id: str | None = None
) -> None:
    """Auto-mark expired 'En cours' contracts as 'Terminé' and sync employee.contrat."""
    today_str = dt_date.today().isoformat()
    query = db.query(models.Contract).filter(
        models.Contract.statut == "En cours",
        models.Contract.date_fin != "",
        models.Contract.date_fin < today_str,
    )
    if company_id is not None:
        query = query.filter(models.Contract.company_id == company_id)

    expired = query.all()
    affected_pairs: set[tuple[str, str]] = set()
    for contract in expired:
        contract.statut = "Terminé"
        affected_pairs.add((contract.company_id, contract.employee_id))

    emp_query = db.query(models.Employee).filter(
        models.Employee.contrat.in_(["CDD", "ANAPEC"]),
        models.Employee.date_fin_contrat != "",
        models.Employee.date_fin_contrat < today_str,
    )
    if company_id is not None:
        emp_query = emp_query.filter(models.Employee.company_id == company_id)

    expired_emps = emp_query.all()
    if not expired and not expired_emps:
        return

    db.flush()
    for cid, eid in affected_pairs:
        _sync_employee_contract_field(db, cid, eid)
    for emp in expired_emps:
        if (emp.company_id, emp.id) not in affected_pairs:
            emp.contrat = "Sans contrat"
            emp.date_fin_contrat = ""
    db.commit()


def init_db() -> None:
    run_schema_migrations()
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_initial_data(db)
        _sync_all_accepted_leaves(db)
        _sync_expired_contracts(db)
    finally:
        db.close()


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    yield


app = FastAPI(
    title="GestionRH API",
    description="API backend Python + PostgreSQL pour la gestion des ressources humaines",
    version="1.0.0",
    lifespan=lifespan,
)

cors_origins = [
    origin.strip()
    for origin in os.getenv(
        "CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173,https://rhmanager.ma,https://www.rhmanager.ma",
    ).split(",")
    if origin.strip()
]

cors_origin_regex = (
    os.getenv(
        "CORS_ORIGIN_REGEX",
        r"^https://(.*\.vercel\.app|(www\.)?rhmanager\.ma)$",
    ).strip()
    or None
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_origin_regex=cors_origin_regex,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _get_company_employee(
    db: Session, employee_id: str, company_id: str
) -> models.Employee:
    employee = (
        db.query(models.Employee)
        .filter(
            models.Employee.id == employee_id,
            models.Employee.company_id == company_id,
        )
        .first()
    )
    if not employee:
        raise HTTPException(status_code=404, detail="Employé introuvable.")
    return employee


@app.get("/api/health")
def health_check(db: Session = Depends(get_db)):
    db.execute(text("SELECT 1"))
    return {"status": "ok", "database": "connected"}


# =========================
# AUTHENTICATION
# =========================


@app.post("/api/auth/login", response_model=schemas.AuthResponse)
def login(payload: schemas.LoginRequest, db: Session = Depends(get_db)):
    username = payload.username.strip().lower()
    user = (
        db.query(models.User)
        .filter(models.User.username.ilike(username))
        .first()
    )
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Identifiant ou mot de passe incorrect.",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Ce compte est désactivé.",
        )

    token = create_access_token(user.id, user.username)
    return schemas.AuthResponse(
        access_token=token,
        token_type="bearer",
        user=schemas.UserOut.model_validate(user),
    )


@app.get("/api/auth/me", response_model=schemas.UserOut)
def get_me(current_user: models.User = Depends(get_current_user)):
    return current_user


@app.post("/api/auth/change-password")
def change_password(
    payload: schemas.ChangePasswordRequest,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not verify_password(payload.current_password, current_user.password_hash):
        raise HTTPException(
            status_code=400,
            detail="Le mot de passe actuel est incorrect.",
        )

    current_user.password_hash = hash_password(payload.new_password)
    db.commit()
    return {"message": "Mot de passe mis à jour avec succès."}


# =========================
# ADMIN: COMPANY ACCOUNTS & USERS
# =========================


def _serialize_admin_user(user: models.User, db: Session) -> schemas.AdminUserOut:
    emp_count = (
        db.query(models.Employee)
        .filter(models.Employee.company_id == user.company_id)
        .count()
    )
    site_count = (
        db.query(models.Site)
        .filter(models.Site.company_id == user.company_id)
        .count()
    )
    return schemas.AdminUserOut(
        id=user.id,
        username=user.username,
        full_name=user.full_name,
        role=user.role,
        is_admin=user.is_admin,
        is_active=user.is_active,
        company_id=user.company_id,
        company_name=user.company_name,
        employee_count=emp_count,
        site_count=site_count,
    )


@app.get("/api/admin/users", response_model=List[schemas.AdminUserOut])
def list_users_admin(
    db: Session = Depends(get_db),
    _: models.User = Depends(get_admin_user),
):
    users = db.query(models.User).order_by(models.User.created_at.asc()).all()
    return [_serialize_admin_user(u, db) for u in users]


@app.post(
    "/api/admin/users",
    response_model=schemas.AdminUserOut,
    status_code=status.HTTP_201_CREATED,
)
def create_user_admin(
    payload: schemas.AdminUserCreate,
    db: Session = Depends(get_db),
    _: models.User = Depends(get_admin_user),
):
    username = payload.username.strip().lower()
    if (
        db.query(models.User)
        .filter(models.User.username.ilike(username))
        .first()
    ):
        raise HTTPException(
            status_code=400,
            detail="Ce nom d'utilisateur existe déjà.",
        )

    company = models.Company(
        id=f"CMP-{uuid.uuid4().hex[:8].upper()}",
        name=payload.company_name.strip(),
    )
    db.add(company)
    db.flush()

    user = models.User(
        id=f"USR-{uuid.uuid4().hex[:8].upper()}",
        username=username,
        full_name=payload.full_name.strip(),
        role=payload.role.strip() or "Responsable RH",
        password_hash=hash_password(payload.password),
        is_active=True,
        is_admin=payload.is_admin,
        company_id=company.id,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return _serialize_admin_user(user, db)


@app.patch("/api/admin/users/{user_id}", response_model=schemas.AdminUserOut)
def update_user_admin(
    user_id: str,
    payload: schemas.AdminUserUpdate,
    db: Session = Depends(get_db),
    admin_user: models.User = Depends(get_admin_user),
):
    user = db.query(models.User).filter(models.User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="Utilisateur introuvable.")

    if user.id == admin_user.id and payload.is_active is False:
        raise HTTPException(
            status_code=400,
            detail="Impossible de désactiver votre propre compte administrateur.",
        )

    if payload.full_name is not None:
        user.full_name = payload.full_name.strip()
    if payload.role is not None:
        user.role = payload.role.strip() or user.role
    if payload.is_active is not None:
        user.is_active = payload.is_active
    if payload.password:
        user.password_hash = hash_password(payload.password)
    if payload.company_name is not None and user.company:
        user.company.name = payload.company_name.strip()

    db.commit()
    db.refresh(user)
    return _serialize_admin_user(user, db)


@app.delete("/api/admin/users/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_user_admin(
    user_id: str,
    db: Session = Depends(get_db),
    admin_user: models.User = Depends(get_admin_user),
):
    if user_id == admin_user.id:
        raise HTTPException(
            status_code=400,
            detail="Vous ne pouvez pas supprimer votre propre compte.",
        )

    user = db.query(models.User).filter(models.User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="Utilisateur introuvable.")

    company_id = user.company_id
    other_users_count = (
        db.query(models.User)
        .filter(models.User.company_id == company_id, models.User.id != user.id)
        .count()
    )

    db.delete(user)
    db.flush()

    if other_users_count == 0:
        company = (
            db.query(models.Company).filter(models.Company.id == company_id).first()
        )
        if company:
            db.delete(company)

    db.commit()


# =========================
# SITES
# =========================


@app.get("/api/sites", response_model=List[schemas.SiteOut])
def list_sites(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    return (
        db.query(models.Site)
        .filter(models.Site.company_id == current_user.company_id)
        .order_by(models.Site.created_at.asc(), models.Site.id.asc())
        .all()
    )


@app.post("/api/sites", response_model=schemas.SiteOut, status_code=status.HTTP_201_CREATED)
def create_site(
    payload: schemas.SiteCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    name = payload.name.strip()
    existing = (
        db.query(models.Site)
        .filter(
            models.Site.company_id == current_user.company_id,
            models.Site.name.ilike(name),
        )
        .first()
    )
    if existing:
        raise HTTPException(status_code=400, detail="Ce site existe déjà.")

    site_id = payload.id or f"SITE{int(time.time() * 1000) % 1000000:06d}"
    while db.query(models.Site).filter(models.Site.id == site_id).first():
        site_id = f"SITE{uuid.uuid4().hex[:6].upper()}"

    site = models.Site(
        id=site_id,
        company_id=current_user.company_id,
        name=name,
        client=payload.client,
        address=payload.address,
        manager=payload.manager,
        status=payload.status,
    )
    db.add(site)
    db.commit()
    db.refresh(site)
    return site


@app.put("/api/sites/{site_id}", response_model=schemas.SiteOut)
def update_site(
    site_id: str,
    payload: schemas.SiteUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    site = (
        db.query(models.Site)
        .filter(
            models.Site.id == site_id,
            models.Site.company_id == current_user.company_id,
        )
        .first()
    )
    if not site:
        raise HTTPException(status_code=404, detail="Site introuvable.")

    new_name = payload.name.strip()
    duplicate = (
        db.query(models.Site)
        .filter(
            models.Site.company_id == current_user.company_id,
            models.Site.name.ilike(new_name),
            models.Site.id != site_id,
        )
        .first()
    )
    if duplicate:
        raise HTTPException(status_code=400, detail="Ce site existe déjà.")

    old_name = site.name
    site.name = new_name
    site.client = payload.client
    site.address = payload.address
    site.manager = payload.manager
    site.status = payload.status

    if old_name != new_name:
        db.query(models.Employee).filter(
            models.Employee.company_id == current_user.company_id,
            models.Employee.site == old_name,
        ).update({models.Employee.site: new_name}, synchronize_session=False)
        db.query(models.PlanningEntry).filter(
            models.PlanningEntry.company_id == current_user.company_id,
            models.PlanningEntry.site == old_name,
        ).update({models.PlanningEntry.site: new_name}, synchronize_session=False)

    db.commit()
    db.refresh(site)
    return site


@app.delete("/api/sites/{site_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_site(
    site_id: str,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    site = (
        db.query(models.Site)
        .filter(
            models.Site.id == site_id,
            models.Site.company_id == current_user.company_id,
        )
        .first()
    )
    if not site:
        raise HTTPException(status_code=404, detail="Site introuvable.")

    assigned_count = (
        db.query(models.Employee)
        .filter(
            models.Employee.company_id == current_user.company_id,
            models.Employee.site == site.name,
        )
        .count()
    )
    if assigned_count > 0:
        raise HTTPException(
            status_code=400,
            detail=f"Ce site contient {assigned_count} employé(s). Réaffectez-les avant de supprimer le site.",
        )

    db.delete(site)
    db.commit()


# =========================
# EMPLOYEES
# =========================


@app.get("/api/employees", response_model=List[schemas.EmployeeOut])
def list_employees(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    _sync_expired_contracts(db, current_user.company_id)
    return (
        db.query(models.Employee)
        .filter(models.Employee.company_id == current_user.company_id)
        .order_by(models.Employee.created_at.asc(), models.Employee.id.asc())
        .all()
    )


def _validate_employee_contract_dates(
    contrat: str, date_embauche: str, date_fin_contrat: str
) -> str:
    effective_end = "" if contrat in ("CDI", "Sans contrat") else date_fin_contrat
    if contrat in ("CDD", "ANAPEC") and not effective_end:
        raise HTTPException(
            status_code=400,
            detail="La date de fin de contrat est obligatoire pour un contrat CDD ou ANAPEC.",
        )
    if effective_end and date_embauche and effective_end < date_embauche:
        raise HTTPException(
            status_code=400,
            detail="La date de fin de contrat doit être après la date d'embauche.",
        )
    return effective_end


@app.post("/api/employees", response_model=schemas.EmployeeOut, status_code=status.HTTP_201_CREATED)
def create_employee(
    payload: schemas.EmployeeCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    effective_end = _validate_employee_contract_dates(
        payload.contrat, payload.date_embauche, payload.date_fin_contrat
    )
    emp_id = payload.id or str(uuid.uuid4())
    if db.query(models.Employee).filter(models.Employee.id == emp_id).first():
        emp_id = str(uuid.uuid4())

    employee = models.Employee(
        id=emp_id,
        company_id=current_user.company_id,
        name=payload.name.strip(),
        poste=payload.poste,
        site=payload.site,
        status=payload.status,
        cin=payload.cin,
        telephone=payload.telephone,
        date_embauche=payload.date_embauche,
        salaire=payload.salaire,
        contrat=payload.contrat,
        date_fin_contrat=effective_end,
        adresse=payload.adresse,
        observations=payload.observations,
        date_sortie=payload.date_sortie,
        motif_sortie=payload.motif_sortie,
    )
    db.add(employee)
    db.flush()
    _sync_contract_from_employee(db, employee)
    db.commit()
    db.refresh(employee)
    return employee


@app.put("/api/employees/{employee_id}", response_model=schemas.EmployeeOut)
def update_employee(
    employee_id: str,
    payload: schemas.EmployeeUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    employee = _get_company_employee(db, employee_id, current_user.company_id)
    effective_end = _validate_employee_contract_dates(
        payload.contrat, payload.date_embauche, payload.date_fin_contrat
    )

    employee.name = payload.name.strip()
    employee.poste = payload.poste
    employee.site = payload.site
    employee.status = payload.status
    employee.cin = payload.cin
    employee.telephone = payload.telephone
    employee.date_embauche = payload.date_embauche
    employee.salaire = payload.salaire
    employee.contrat = payload.contrat
    employee.date_fin_contrat = effective_end
    employee.adresse = payload.adresse
    employee.observations = payload.observations
    employee.date_sortie = payload.date_sortie
    employee.motif_sortie = payload.motif_sortie

    db.flush()
    _sync_contract_from_employee(db, employee)
    db.commit()
    db.refresh(employee)
    return employee


@app.delete("/api/employees/{employee_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_employee(
    employee_id: str,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    employee = _get_company_employee(db, employee_id, current_user.company_id)
    db.delete(employee)
    db.commit()


# =========================
# ATTENDANCE / POINTAGE
# =========================


@app.get("/api/attendance", response_model=List[schemas.AttendanceOut])
def list_attendance(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    return (
        db.query(models.Attendance)
        .filter(models.Attendance.company_id == current_user.company_id)
        .order_by(models.Attendance.date.desc())
        .all()
    )


@app.post("/api/attendance", response_model=schemas.AttendanceOut, status_code=status.HTTP_201_CREATED)
def upsert_attendance(
    payload: schemas.AttendanceCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    employee = _get_company_employee(db, payload.employee_id, current_user.company_id)

    on_accepted_leave = (
        db.query(models.Leave)
        .filter(
            models.Leave.company_id == current_user.company_id,
            models.Leave.employee_id == payload.employee_id,
            models.Leave.status == "Accepté",
            models.Leave.date_debut <= payload.date,
            models.Leave.date_fin >= payload.date,
        )
        .first()
    )
    if on_accepted_leave and payload.status != "Congé":
        raise HTTPException(
            status_code=400,
            detail=f"{employee.name} est en congé accepté du {on_accepted_leave.date_debut} au {on_accepted_leave.date_fin}.",
        )

    normalized_overtime = (
        payload.overtime
        if payload.status in ("Présent", "Demi-shift")
        else 0.0
    )

    existing = (
        db.query(models.Attendance)
        .filter(
            models.Attendance.company_id == current_user.company_id,
            models.Attendance.employee_id == payload.employee_id,
            models.Attendance.date == payload.date,
        )
        .first()
    )

    if existing:
        existing.status = payload.status
        existing.entry_time = payload.entry_time
        existing.exit_time = payload.exit_time
        existing.overtime = normalized_overtime
        existing.note = payload.note
        db.commit()
        db.refresh(existing)
        return existing

    record = models.Attendance(
        id=payload.id or f"PTR-{payload.employee_id}-{payload.date}-{int(time.time() * 1000)}",
        company_id=current_user.company_id,
        employee_id=payload.employee_id,
        date=payload.date,
        status=payload.status,
        entry_time=payload.entry_time,
        exit_time=payload.exit_time,
        overtime=normalized_overtime,
        note=payload.note,
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    return record


@app.delete("/api/attendance/{record_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_attendance(
    record_id: str,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    record = (
        db.query(models.Attendance)
        .filter(
            models.Attendance.id == record_id,
            models.Attendance.company_id == current_user.company_id,
        )
        .first()
    )
    if not record:
        raise HTTPException(status_code=404, detail="Pointage introuvable.")
    db.delete(record)
    db.commit()


# =========================
# PLANNING
# =========================


@app.get("/api/planning", response_model=List[schemas.PlanningOut])
def list_planning(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    return (
        db.query(models.PlanningEntry)
        .filter(models.PlanningEntry.company_id == current_user.company_id)
        .order_by(models.PlanningEntry.date.asc())
        .all()
    )


@app.post("/api/planning", response_model=schemas.PlanningOut, status_code=status.HTTP_201_CREATED)
def create_planning(
    payload: schemas.PlanningCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    _get_company_employee(db, payload.employee_id, current_user.company_id)

    duplicate = (
        db.query(models.PlanningEntry)
        .filter(
            models.PlanningEntry.company_id == current_user.company_id,
            models.PlanningEntry.employee_id == payload.employee_id,
            models.PlanningEntry.date == payload.date,
        )
        .first()
    )
    if duplicate:
        raise HTTPException(
            status_code=400,
            detail="Cet employé possède déjà une affectation pour cette date.",
        )

    if payload.status == "Travail":
        on_leave = (
            db.query(models.Leave)
            .filter(
                models.Leave.company_id == current_user.company_id,
                models.Leave.employee_id == payload.employee_id,
                models.Leave.status == "Accepté",
                models.Leave.date_debut <= payload.date,
                models.Leave.date_fin >= payload.date,
            )
            .first()
        )
        if on_leave:
            raise HTTPException(
                status_code=400,
                detail="Cet employé est en congé accepté durant cette période.",
            )

    entry = models.PlanningEntry(
        id=payload.id or str(uuid.uuid4()),
        company_id=current_user.company_id,
        employee_id=payload.employee_id,
        date=payload.date,
        site="" if payload.status == "Repos" else payload.site,
        status=payload.status,
        observation=payload.observation,
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return entry


@app.put("/api/planning/{entry_id}", response_model=schemas.PlanningOut)
def update_planning(
    entry_id: str,
    payload: schemas.PlanningCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    entry = (
        db.query(models.PlanningEntry)
        .filter(
            models.PlanningEntry.id == entry_id,
            models.PlanningEntry.company_id == current_user.company_id,
        )
        .first()
    )
    if not entry:
        raise HTTPException(status_code=404, detail="Affectation introuvable.")

    _get_company_employee(db, payload.employee_id, current_user.company_id)

    duplicate = (
        db.query(models.PlanningEntry)
        .filter(
            models.PlanningEntry.company_id == current_user.company_id,
            models.PlanningEntry.employee_id == payload.employee_id,
            models.PlanningEntry.date == payload.date,
            models.PlanningEntry.id != entry_id,
        )
        .first()
    )
    if duplicate:
        raise HTTPException(
            status_code=400,
            detail="Cet employé possède déjà une affectation pour cette date.",
        )

    entry.employee_id = payload.employee_id
    entry.date = payload.date
    entry.site = "" if payload.status == "Repos" else payload.site
    entry.status = payload.status
    entry.observation = payload.observation

    db.commit()
    db.refresh(entry)
    return entry


@app.delete("/api/planning/{entry_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_planning(
    entry_id: str,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    entry = (
        db.query(models.PlanningEntry)
        .filter(
            models.PlanningEntry.id == entry_id,
            models.PlanningEntry.company_id == current_user.company_id,
        )
        .first()
    )
    if not entry:
        raise HTTPException(status_code=404, detail="Affectation introuvable.")
    db.delete(entry)
    db.commit()


@app.post("/api/planning/validate", response_model=List[schemas.AttendanceOut])
def validate_planning(
    payload: schemas.PlanningValidateRequest,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    date = payload.date
    day_entries = (
        db.query(models.PlanningEntry)
        .filter(
            models.PlanningEntry.company_id == current_user.company_id,
            models.PlanningEntry.date == date,
        )
        .all()
    )
    accepted_leaves = (
        db.query(models.Leave)
        .filter(
            models.Leave.company_id == current_user.company_id,
            models.Leave.status == "Accepté",
            models.Leave.date_debut <= date,
            models.Leave.date_fin >= date,
        )
        .all()
    )

    accepted_leave_emp_ids = {leave.employee_id for leave in accepted_leaves}
    company_emps = {
        e.id: e
        for e in db.query(models.Employee)
        .filter(models.Employee.company_id == current_user.company_id)
        .all()
    }

    def _is_exited_for_date(emp_id: str) -> bool:
        emp = company_emps.get(emp_id)
        if not emp or emp.status != "Sorti":
            return False
        if not emp.date_sortie:
            return True
        return date[:7] > emp.date_sortie[:7] or date > emp.date_sortie

    for entry in day_entries:
        if entry.employee_id in accepted_leave_emp_ids or _is_exited_for_date(entry.employee_id):
            continue
        att_status = "Présent" if entry.status == "Travail" else "Repos"
        existing = (
            db.query(models.Attendance)
            .filter(
                models.Attendance.company_id == current_user.company_id,
                models.Attendance.employee_id == entry.employee_id,
                models.Attendance.date == date,
            )
            .first()
        )
        if existing:
            existing.status = att_status
            existing.note = entry.observation
        else:
            db.add(
                models.Attendance(
                    id=str(uuid.uuid4()),
                    company_id=current_user.company_id,
                    employee_id=entry.employee_id,
                    date=date,
                    status=att_status,
                    entry_time="",
                    exit_time="",
                    overtime=0,
                    note=entry.observation,
                )
            )

    for leave in accepted_leaves:
        if _is_exited_for_date(leave.employee_id):
            continue
        note_label = f"Congé : {leave.type}" if leave.type else "Congé accepté"
        existing = (
            db.query(models.Attendance)
            .filter(
                models.Attendance.company_id == current_user.company_id,
                models.Attendance.employee_id == leave.employee_id,
                models.Attendance.date == date,
            )
            .first()
        )
        if existing:
            existing.status = "Congé"
            existing.entry_time = ""
            existing.exit_time = ""
            existing.overtime = 0
            existing.note = note_label
        else:
            db.add(
                models.Attendance(
                    id=str(uuid.uuid4()),
                    company_id=current_user.company_id,
                    employee_id=leave.employee_id,
                    date=date,
                    status="Congé",
                    entry_time="",
                    exit_time="",
                    overtime=0,
                    note=note_label,
                )
            )

    db.commit()
    return (
        db.query(models.Attendance)
        .filter(models.Attendance.company_id == current_user.company_id)
        .order_by(models.Attendance.date.desc())
        .all()
    )


# =========================
# LEAVES / CONGES
# =========================


@app.get("/api/leaves", response_model=List[schemas.LeaveOut])
def list_leaves(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    return (
        db.query(models.Leave)
        .filter(models.Leave.company_id == current_user.company_id)
        .order_by(models.Leave.date_debut.desc())
        .all()
    )


@app.post("/api/leaves", response_model=schemas.LeaveOut, status_code=status.HTTP_201_CREATED)
def create_leave(
    payload: schemas.LeaveCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    _get_company_employee(db, payload.employee_id, current_user.company_id)
    if payload.date_fin < payload.date_debut:
        raise HTTPException(
            status_code=400,
            detail="La date de fin doit être après la date de début.",
        )

    leave = models.Leave(
        id=payload.id or str(uuid.uuid4()),
        company_id=current_user.company_id,
        employee_id=payload.employee_id,
        type=payload.type,
        date_debut=payload.date_debut,
        date_fin=payload.date_fin,
        motif=payload.motif,
        status=payload.status,
        commentaire=payload.commentaire,
    )
    db.add(leave)
    db.flush()
    if leave.status == "Accepté":
        _sync_employee_leaves(
            db,
            current_user.company_id,
            leave.employee_id,
        )
    db.commit()
    db.refresh(leave)
    return leave


@app.patch("/api/leaves/{leave_id}", response_model=schemas.LeaveOut)
def update_leave(
    leave_id: str,
    payload: schemas.LeaveUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    leave = (
        db.query(models.Leave)
        .filter(
            models.Leave.id == leave_id,
            models.Leave.company_id == current_user.company_id,
        )
        .first()
    )
    if not leave:
        raise HTTPException(status_code=404, detail="Demande de congé introuvable.")

    previous_status = leave.status
    if payload.status is not None:
        leave.status = payload.status
    if payload.commentaire is not None:
        leave.commentaire = payload.commentaire

    db.flush()

    if payload.status is not None and payload.status != previous_status:
        _sync_employee_leaves(
            db,
            current_user.company_id,
            leave.employee_id,
        )

    db.commit()
    db.refresh(leave)
    return leave


@app.delete("/api/leaves/{leave_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_leave(
    leave_id: str,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    leave = (
        db.query(models.Leave)
        .filter(
            models.Leave.id == leave_id,
            models.Leave.company_id == current_user.company_id,
        )
        .first()
    )
    if not leave:
        raise HTTPException(status_code=404, detail="Demande de congé introuvable.")
    employee_id = leave.employee_id
    was_accepted = leave.status == "Accepté"
    db.delete(leave)
    db.flush()
    if was_accepted:
        _sync_employee_leaves(
            db,
            current_user.company_id,
            employee_id,
        )
    db.commit()


# =========================
# CONTRACTS / CONTRATS
# =========================


@app.get("/api/contracts", response_model=List[schemas.ContractOut])
def list_contracts(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    _sync_expired_contracts(db, current_user.company_id)
    return (
        db.query(models.Contract)
        .filter(models.Contract.company_id == current_user.company_id)
        .order_by(models.Contract.date_debut.desc())
        .all()
    )


def _validate_contract_dates(
    contract_type: str, date_debut: str, date_fin: str
) -> str:
    effective_end = "" if contract_type == "CDI" else date_fin
    if contract_type in ("CDD", "ANAPEC") and not effective_end:
        raise HTTPException(
            status_code=400,
            detail="La date de fin est obligatoire pour un contrat CDD ou ANAPEC.",
        )
    if effective_end and effective_end < date_debut:
        raise HTTPException(
            status_code=400,
            detail="La date de fin doit être après la date de début.",
        )
    return effective_end


@app.post("/api/contracts", response_model=schemas.ContractOut, status_code=status.HTTP_201_CREATED)
def create_contract(
    payload: schemas.ContractCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    _get_company_employee(db, payload.employee_id, current_user.company_id)
    effective_end = _validate_contract_dates(
        payload.type, payload.date_debut, payload.date_fin
    )
    today_str = dt_date.today().isoformat()
    effective_statut = (
        "Terminé"
        if payload.statut == "En cours" and effective_end and effective_end < today_str
        else payload.statut
    )

    contract = models.Contract(
        id=payload.id or str(int(time.time() * 1000)),
        company_id=current_user.company_id,
        employee_id=payload.employee_id,
        salaire=payload.salaire,
        type=payload.type,
        date_debut=payload.date_debut,
        date_fin=effective_end,
        statut=effective_statut,
    )
    db.add(contract)
    db.flush()
    _sync_employee_contract_field(db, current_user.company_id, payload.employee_id)
    db.commit()
    db.refresh(contract)
    return contract


@app.put("/api/contracts/{contract_id}", response_model=schemas.ContractOut)
def update_contract(
    contract_id: str,
    payload: schemas.ContractCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    contract = (
        db.query(models.Contract)
        .filter(
            models.Contract.id == contract_id,
            models.Contract.company_id == current_user.company_id,
        )
        .first()
    )
    if not contract:
        raise HTTPException(status_code=404, detail="Contrat introuvable.")
    _get_company_employee(db, payload.employee_id, current_user.company_id)
    effective_end = _validate_contract_dates(
        payload.type, payload.date_debut, payload.date_fin
    )
    today_str = dt_date.today().isoformat()
    effective_statut = (
        "Terminé"
        if payload.statut == "En cours" and effective_end and effective_end < today_str
        else payload.statut
    )

    previous_employee_id = contract.employee_id
    contract.employee_id = payload.employee_id
    contract.salaire = payload.salaire
    contract.type = payload.type
    contract.date_debut = payload.date_debut
    contract.date_fin = effective_end
    contract.statut = effective_statut

    db.flush()
    _sync_employee_contract_field(db, current_user.company_id, payload.employee_id)
    if previous_employee_id != payload.employee_id:
        _sync_employee_contract_field(db, current_user.company_id, previous_employee_id)
    db.commit()
    db.refresh(contract)
    return contract


@app.delete("/api/contracts/{contract_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_contract(
    contract_id: str,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    contract = (
        db.query(models.Contract)
        .filter(
            models.Contract.id == contract_id,
            models.Contract.company_id == current_user.company_id,
        )
        .first()
    )
    if not contract:
        raise HTTPException(status_code=404, detail="Contrat introuvable.")
    employee_id = contract.employee_id
    db.delete(contract)
    db.flush()
    _sync_employee_contract_field(db, current_user.company_id, employee_id)
    db.commit()


# =========================
# REMISES / PAIE
# =========================


@app.get("/api/remises", response_model=List[schemas.RemiseOut])
def list_remises(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    return (
        db.query(models.Remise)
        .filter(models.Remise.company_id == current_user.company_id)
        .all()
    )


@app.post("/api/remises", response_model=schemas.RemiseOut, status_code=status.HTTP_201_CREATED)
def create_remise(
    payload: schemas.RemiseCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    _get_company_employee(db, payload.employee_id, current_user.company_id)

    remise = models.Remise(
        id=payload.id or str(uuid.uuid4()),
        company_id=current_user.company_id,
        employee_id=payload.employee_id,
        type=payload.type,
        motif=payload.motif,
        montant=payload.montant,
    )
    db.add(remise)
    db.commit()
    db.refresh(remise)
    return remise


@app.delete("/api/remises/{remise_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_remise(
    remise_id: str,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    remise = (
        db.query(models.Remise)
        .filter(
            models.Remise.id == remise_id,
            models.Remise.company_id == current_user.company_id,
        )
        .first()
    )
    if not remise:
        raise HTTPException(status_code=404, detail="Remise introuvable.")
    db.delete(remise)
    db.commit()


# =========================
# REPORTS / RAPPORTS
# =========================


@app.get("/api/reports", response_model=List[schemas.ReportOut])
def list_reports(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    return (
        db.query(models.Report)
        .filter(models.Report.company_id == current_user.company_id)
        .order_by(models.Report.created_at.desc())
        .all()
    )


@app.post("/api/reports", response_model=schemas.ReportOut, status_code=status.HTTP_201_CREATED)
def create_report(
    payload: schemas.ReportCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    report = models.Report(
        id=payload.id or str(uuid.uuid4()),
        company_id=current_user.company_id,
        titre=payload.titre.strip(),
        date=payload.date,
        auteur=payload.auteur.strip(),
        contenu=payload.contenu,
    )
    db.add(report)
    db.commit()
    db.refresh(report)
    return report


@app.delete("/api/reports/{report_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_report(
    report_id: str,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    report = (
        db.query(models.Report)
        .filter(
            models.Report.id == report_id,
            models.Report.company_id == current_user.company_id,
        )
        .first()
    )
    if not report:
        raise HTTPException(status_code=404, detail="Rapport introuvable.")
    db.delete(report)
    db.commit()


# =========================
# EXCEL / BULK IMPORT
# =========================


def _strip_accents(value: str) -> str:
    return "".join(
        ch
        for ch in unicodedata.normalize("NFKD", value)
        if not unicodedata.combining(ch)
    ).lower().strip()


def _normalize_import_date(raw: str) -> str:
    value = (raw or "").strip()
    if not value:
        return ""
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
        dt_date.fromisoformat(value)
        return value
    m = re.fullmatch(r"(\d{1,2})[/-](\d{1,2})[/-](\d{4})", value)
    if m:
        day, month, year = int(m.group(1)), int(m.group(2)), int(m.group(3))
        return dt_date(year, month, day).isoformat()
    raise ValueError(f"Format de date invalide '{value}' (attendu AAAA-MM-JJ).")


def _normalize_site_status(raw: str) -> str:
    key = _strip_accents(raw or "actif")
    if key in ("", "actif", "active"):
        return "Actif"
    if key in ("inactif", "inactive"):
        return "Inactif"
    raise ValueError(f"Statut de site invalide '{raw}' (attendu Actif ou Inactif).")


def _normalize_employee_status(raw: str) -> str:
    key = _strip_accents(raw or "actif")
    if key in ("", "actif", "active"):
        return "Actif"
    if key in ("conge", "en conge"):
        return "Congé"
    if key in ("suspendu", "suspendue"):
        return "Suspendu"
    if key in ("sorti", "sortie"):
        return "Sorti"
    raise ValueError(
        f"Statut employé invalide '{raw}' (attendu Actif, Congé, Suspendu ou Sorti)."
    )


def _normalize_employee_contrat(raw: str) -> str:
    key = _strip_accents(raw or "sans contrat")
    if key in ("", "sans contrat", "aucun", "none"):
        return "Sans contrat"
    if key == "cdi":
        return "CDI"
    if key == "cdd":
        return "CDD"
    if key == "anapec":
        return "ANAPEC"
    if key == "autre":
        return "Autre"
    raise ValueError(
        f"Type de contrat invalide '{raw}' (attendu CDI, CDD, ANAPEC, Sans contrat ou Autre)."
    )


def _normalize_contract_type(raw: str) -> str:
    key = _strip_accents(raw or "")
    if key == "cdi":
        return "CDI"
    if key == "cdd":
        return "CDD"
    if key == "anapec":
        return "ANAPEC"
    if key == "autre":
        return "Autre"
    raise ValueError(
        f"Type de contrat invalide '{raw}' (attendu CDI, CDD, ANAPEC ou Autre)."
    )


def _normalize_contract_status(raw: str) -> str:
    key = _strip_accents(raw or "en cours")
    if key in ("", "en cours", "actif"):
        return "En cours"
    if key in ("resilie", "annule"):
        return "Résilié"
    if key in ("termine", "expire"):
        return "Terminé"
    raise ValueError(
        f"Statut de contrat invalide '{raw}' (attendu En cours, Terminé ou Résilié)."
    )


@app.post("/api/import/sites", response_model=schemas.ImportResultOut)
def import_sites(
    payload: schemas.SiteImportRequest,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    existing_sites = (
        db.query(models.Site)
        .filter(models.Site.company_id == current_user.company_id)
        .all()
    )
    by_name = {s.name.strip().lower(): s for s in existing_sites}

    created = 0
    updated = 0
    skipped = 0
    errors: List[schemas.ImportRowError] = []

    for idx, row in enumerate(payload.rows, start=2):
        row_num = row.row_number or idx
        name = (row.name or "").strip()
        if not name:
            errors.append(
                schemas.ImportRowError(
                    row=row_num, message="Le nom du site (nom / name) est obligatoire."
                )
            )
            continue

        try:
            site_status = _normalize_site_status(row.status)
        except ValueError as exc:
            errors.append(schemas.ImportRowError(row=row_num, message=str(exc)))
            continue

        key = name.lower()
        existing = by_name.get(key)
        if existing:
            if payload.update_existing:
                existing.name = name
                existing.client = (row.client or "").strip()
                existing.address = (row.address or "").strip()
                existing.manager = (row.manager or "").strip()
                existing.status = site_status
                updated += 1
            else:
                skipped += 1
            continue

        site = models.Site(
            id=f"SITE{uuid.uuid4().hex[:6].upper()}",
            company_id=current_user.company_id,
            name=name,
            client=(row.client or "").strip(),
            address=(row.address or "").strip(),
            manager=(row.manager or "").strip(),
            status=site_status,
        )
        db.add(site)
        by_name[key] = site
        created += 1

    db.commit()
    return schemas.ImportResultOut(
        created=created, updated=updated, skipped=skipped, errors=errors
    )


@app.post("/api/import/employees", response_model=schemas.ImportResultOut)
def import_employees(
    payload: schemas.EmployeeImportRequest,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    existing_employees = (
        db.query(models.Employee)
        .filter(models.Employee.company_id == current_user.company_id)
        .all()
    )
    by_cin = {
        e.cin.strip().lower(): e for e in existing_employees if e.cin.strip()
    }
    by_name = {
        e.name.strip().lower(): e for e in existing_employees if e.name.strip()
    }

    existing_sites = (
        db.query(models.Site)
        .filter(models.Site.company_id == current_user.company_id)
        .all()
    )
    sites_by_lower = {s.name.strip().lower(): s.name for s in existing_sites}

    created = 0
    updated = 0
    skipped = 0
    errors: List[schemas.ImportRowError] = []

    for idx, row in enumerate(payload.rows, start=2):
        row_num = row.row_number or idx
        name = (row.name or "").strip()
        if not name:
            errors.append(
                schemas.ImportRowError(
                    row=row_num,
                    message="Le nom complet de l'employé (nom / name) est obligatoire.",
                )
            )
            continue

        try:
            emp_status = _normalize_employee_status(row.status)
            emp_contrat = _normalize_employee_contrat(row.contrat)
            date_embauche = _normalize_import_date(row.date_embauche)
            date_fin_raw = _normalize_import_date(row.date_fin_contrat)
            date_sortie = (
                _normalize_import_date(row.date_sortie)
                if row.date_sortie
                else None
            )
        except ValueError as exc:
            errors.append(schemas.ImportRowError(row=row_num, message=str(exc)))
            continue

        if not date_embauche:
            errors.append(
                schemas.ImportRowError(
                    row=row_num,
                    message="La date d'embauche (dateEmbauche) est obligatoire.",
                )
            )
            continue

        if row.salaire < 0:
            errors.append(
                schemas.ImportRowError(
                    row=row_num, message="Le salaire ne peut pas être négatif."
                )
            )
            continue

        effective_end = (
            "" if emp_contrat in ("CDI", "Sans contrat") else date_fin_raw
        )
        if emp_contrat in ("CDD", "ANAPEC") and not effective_end:
            errors.append(
                schemas.ImportRowError(
                    row=row_num,
                    message="La date de fin de contrat (dateFinContrat) est obligatoire pour CDD ou ANAPEC.",
                )
            )
            continue
        if effective_end and effective_end < date_embauche:
            errors.append(
                schemas.ImportRowError(
                    row=row_num,
                    message="La date de fin de contrat doit être postérieure ou égale à la date d'embauche.",
                )
            )
            continue

        site_raw = (row.site or "").strip()
        resolved_site = ""
        if site_raw:
            canonical_site = sites_by_lower.get(site_raw.lower())
            if canonical_site:
                resolved_site = canonical_site
            elif payload.auto_create_sites:
                new_site = models.Site(
                    id=f"SITE{uuid.uuid4().hex[:6].upper()}",
                    company_id=current_user.company_id,
                    name=site_raw,
                    client="",
                    address="",
                    manager="",
                    status="Actif",
                )
                db.add(new_site)
                sites_by_lower[site_raw.lower()] = site_raw
                resolved_site = site_raw
            else:
                resolved_site = site_raw

        cin = (row.cin or "").strip()
        existing = None
        if cin:
            existing = by_cin.get(cin.lower())
        if existing is None:
            existing = by_name.get(name.lower())

        if existing:
            if not payload.update_existing:
                skipped += 1
                continue

            existing.name = name
            existing.poste = (row.poste or "").strip()
            existing.site = resolved_site
            existing.status = emp_status
            existing.cin = cin
            existing.telephone = (row.telephone or "").strip()
            existing.date_embauche = date_embauche
            existing.salaire = float(row.salaire)
            existing.contrat = emp_contrat
            existing.date_fin_contrat = effective_end
            existing.adresse = (row.adresse or "").strip()
            existing.observations = (row.observations or "").strip()
            existing.date_sortie = date_sortie
            existing.motif_sortie = (
                (row.motif_sortie or "").strip() if row.motif_sortie else None
            )
            db.flush()
            _sync_contract_from_employee(db, existing)
            updated += 1
            continue

        employee = models.Employee(
            id=str(uuid.uuid4()),
            company_id=current_user.company_id,
            name=name,
            poste=(row.poste or "").strip(),
            site=resolved_site,
            status=emp_status,
            cin=cin,
            telephone=(row.telephone or "").strip(),
            date_embauche=date_embauche,
            salaire=float(row.salaire),
            contrat=emp_contrat,
            date_fin_contrat=effective_end,
            adresse=(row.adresse or "").strip(),
            observations=(row.observations or "").strip(),
            date_sortie=date_sortie,
            motif_sortie=(
                (row.motif_sortie or "").strip() if row.motif_sortie else None
            ),
        )
        db.add(employee)
        db.flush()
        _sync_contract_from_employee(db, employee)
        if cin:
            by_cin[cin.lower()] = employee
        by_name[name.lower()] = employee
        created += 1

    db.commit()
    return schemas.ImportResultOut(
        created=created, updated=updated, skipped=skipped, errors=errors
    )


@app.post("/api/import/contracts", response_model=schemas.ImportResultOut)
def import_contracts(
    payload: schemas.ContractImportRequest,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    company_employees = (
        db.query(models.Employee)
        .filter(models.Employee.company_id == current_user.company_id)
        .all()
    )
    by_id = {e.id: e for e in company_employees}
    by_cin = {e.cin.strip().lower(): e for e in company_employees if e.cin.strip()}
    by_name: dict[str, List[models.Employee]] = {}
    for emp in company_employees:
        key = emp.name.strip().lower()
        if key:
            by_name.setdefault(key, []).append(emp)

    existing_contracts = (
        db.query(models.Contract)
        .filter(models.Contract.company_id == current_user.company_id)
        .all()
    )
    contracts_by_key = {
        (c.employee_id, c.type, c.date_debut): c for c in existing_contracts
    }

    today_str = dt_date.today().isoformat()
    created = 0
    updated = 0
    skipped = 0
    errors: List[schemas.ImportRowError] = []
    affected_employee_ids: set[str] = set()

    for idx, row in enumerate(payload.rows, start=2):
        row_num = row.row_number or idx
        emp = None
        if (row.employee_id or "").strip():
            emp = by_id.get(row.employee_id.strip())
        if emp is None and (row.cin or "").strip():
            emp = by_cin.get(row.cin.strip().lower())
        if emp is None and (row.employee_name or "").strip():
            matches = by_name.get(row.employee_name.strip().lower(), [])
            if len(matches) == 1:
                emp = matches[0]
            elif len(matches) > 1:
                errors.append(
                    schemas.ImportRowError(
                        row=row_num,
                        message=f"Plusieurs employés portent le nom '{row.employee_name}'. Précisez le CIN.",
                    )
                )
                continue

        if emp is None:
            ident = row.cin or row.employee_name or row.employee_id or "vide"
            errors.append(
                schemas.ImportRowError(
                    row=row_num,
                    message=f"Employé introuvable ({ident}). Importez d'abord les employés ou vérifiez le nom/CIN.",
                )
            )
            continue

        try:
            contract_type = _normalize_contract_type(row.type)
            contract_status = _normalize_contract_status(row.statut)
            date_debut = _normalize_import_date(row.date_debut)
            date_fin_raw = _normalize_import_date(row.date_fin)
        except ValueError as exc:
            errors.append(schemas.ImportRowError(row=row_num, message=str(exc)))
            continue

        if not date_debut:
            errors.append(
                schemas.ImportRowError(
                    row=row_num,
                    message="La date de début (dateDebut) est obligatoire.",
                )
            )
            continue

        if row.salaire < 0:
            errors.append(
                schemas.ImportRowError(
                    row=row_num, message="Le salaire ne peut pas être négatif."
                )
            )
            continue

        effective_end = "" if contract_type == "CDI" else date_fin_raw
        if contract_type in ("CDD", "ANAPEC") and not effective_end:
            errors.append(
                schemas.ImportRowError(
                    row=row_num,
                    message="La date de fin (dateFin) est obligatoire pour un contrat CDD ou ANAPEC.",
                )
            )
            continue
        if effective_end and effective_end < date_debut:
            errors.append(
                schemas.ImportRowError(
                    row=row_num,
                    message="La date de fin doit être postérieure ou égale à la date de début.",
                )
            )
            continue

        effective_statut = (
            "Terminé"
            if contract_status == "En cours"
            and effective_end
            and effective_end < today_str
            else contract_status
        )

        key = (emp.id, contract_type, date_debut)
        existing = contracts_by_key.get(key)
        if existing:
            if not payload.update_existing:
                skipped += 1
                continue
            if effective_statut == "En cours":
                for c in contracts_by_key.values():
                    if c.employee_id == emp.id and c.id != existing.id and c.statut == "En cours":
                        c.statut = "Terminé"
            existing.salaire = float(row.salaire)
            existing.date_fin = effective_end
            existing.statut = effective_statut
            updated += 1
            affected_employee_ids.add(emp.id)
            continue

        if effective_statut == "En cours":
            for c in contracts_by_key.values():
                if c.employee_id == emp.id and c.statut == "En cours":
                    c.statut = "Terminé"

        contract = models.Contract(
            id=f"CTR-{uuid.uuid4().hex[:10]}",
            company_id=current_user.company_id,
            employee_id=emp.id,
            salaire=float(row.salaire),
            type=contract_type,
            date_debut=date_debut,
            date_fin=effective_end,
            statut=effective_statut,
        )
        db.add(contract)
        contracts_by_key[key] = contract
        created += 1
        affected_employee_ids.add(emp.id)

    db.flush()
    for emp_id in affected_employee_ids:
        _sync_employee_contract_field(db, current_user.company_id, emp_id)

    db.commit()
    return schemas.ImportResultOut(
        created=created, updated=updated, skipped=skipped, errors=errors
    )

