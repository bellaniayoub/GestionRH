from typing import List, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field


class CamelModel(BaseModel):
    model_config = ConfigDict(from_attributes=True, populate_by_name=True)


# ===== AUTH & USERS =====
class UserOut(CamelModel):
    id: str
    username: str
    full_name: str = Field(..., alias="fullName")
    role: str
    is_admin: bool = Field(False, alias="isAdmin")
    is_active: bool = Field(True, alias="isActive")
    company_id: str = Field(..., alias="companyId")
    company_name: str = Field("", alias="companyName")


class AdminUserOut(UserOut):
    employee_count: int = Field(0, alias="employeeCount")
    site_count: int = Field(0, alias="siteCount")


class AdminUserCreate(CamelModel):
    username: str = Field(..., min_length=3, max_length=100)
    full_name: str = Field(..., alias="fullName", min_length=2, max_length=255)
    company_name: str = Field(..., alias="companyName", min_length=2, max_length=255)
    password: str = Field(..., min_length=6, max_length=128)
    role: str = "Responsable RH"
    is_admin: bool = Field(False, alias="isAdmin")


class AdminUserUpdate(CamelModel):
    full_name: Optional[str] = Field(None, alias="fullName", min_length=2, max_length=255)
    company_name: Optional[str] = Field(None, alias="companyName", min_length=2, max_length=255)
    role: Optional[str] = None
    is_active: Optional[bool] = Field(None, alias="isActive")
    password: Optional[str] = Field(None, min_length=6, max_length=128)


class LoginRequest(CamelModel):
    username: str = Field(..., min_length=1)
    password: str = Field(..., min_length=1)


class AuthResponse(CamelModel):
    access_token: str = Field(..., alias="accessToken")
    token_type: str = Field("bearer", alias="tokenType")
    user: UserOut


class ChangePasswordRequest(CamelModel):
    current_password: str = Field(..., alias="currentPassword", min_length=1)
    new_password: str = Field(..., alias="newPassword", min_length=6, max_length=128)


# ===== SITES =====
class SiteBase(CamelModel):
    name: str = Field(..., min_length=1)
    client: str = ""
    address: str = ""
    manager: str = ""
    status: str = "Actif"


class SiteCreate(SiteBase):
    id: Optional[str] = None


class SiteUpdate(SiteBase):
    pass


class SiteOut(SiteBase):
    id: str


# ===== EMPLOYEES =====
class EmployeeBase(CamelModel):
    name: str = Field(..., min_length=1)
    poste: str = ""
    site: str = ""
    status: str = "Actif"
    cin: str = ""
    telephone: str = ""
    date_embauche: str = Field("", alias="dateEmbauche")
    salaire: float = Field(0.0, ge=0)
    contrat: str = "Sans contrat"
    date_fin_contrat: str = Field("", alias="dateFinContrat")
    adresse: str = ""
    observations: str = ""
    date_sortie: Optional[str] = Field(None, alias="dateSortie")
    motif_sortie: Optional[str] = Field(None, alias="motifSortie")


class EmployeeCreate(EmployeeBase):
    id: Optional[str] = None


class EmployeeUpdate(EmployeeBase):
    pass


class EmployeeOut(EmployeeBase):
    id: str


# ===== ATTENDANCE / POINTAGE =====
AttendanceStatus = Literal["Présent", "Demi-shift", "Absent", "Repos", "Congé"]


class AttendanceBase(CamelModel):
    employee_id: str = Field(..., alias="employeeId")
    date: str
    status: AttendanceStatus
    entry_time: str = Field("", alias="entryTime")
    exit_time: str = Field("", alias="exitTime")
    overtime: float = Field(0.0, ge=0, le=2)
    note: str = ""


class AttendanceCreate(AttendanceBase):
    id: Optional[str] = None


class AttendanceOut(AttendanceBase):
    id: str


# ===== PLANNING =====
PlanningStatus = Literal["Travail", "Repos"]


class PlanningBase(CamelModel):
    employee_id: str = Field(..., alias="employeeId")
    date: str
    site: str = ""
    status: PlanningStatus
    observation: str = ""


class PlanningCreate(PlanningBase):
    id: Optional[str] = None


class PlanningOut(PlanningBase):
    id: str


class PlanningValidateRequest(CamelModel):
    date: str


# ===== LEAVES / CONGES =====
LeaveStatus = Literal["En attente", "Accepté", "Refusé"]


class LeaveBase(CamelModel):
    employee_id: str = Field(..., alias="employeeId")
    type: str
    date_debut: str = Field(..., alias="dateDebut")
    date_fin: str = Field(..., alias="dateFin")
    motif: str = ""
    status: LeaveStatus = "En attente"
    commentaire: str = ""


class LeaveCreate(LeaveBase):
    id: Optional[str] = None


class LeaveUpdate(CamelModel):
    status: Optional[LeaveStatus] = None
    commentaire: Optional[str] = None


class LeaveOut(LeaveBase):
    id: str


# ===== CONTRACTS / CONTRATS =====
ContractStatus = Literal["En cours", "Résilié", "Terminé"]
ContractType = Literal["CDI", "CDD", "ANAPEC", "Autre"]


class ContractBase(CamelModel):
    employee_id: str = Field(..., alias="employeeId")
    salaire: float = Field(..., ge=0)
    type: ContractType
    date_debut: str = Field(..., alias="dateDebut")
    date_fin: str = Field("", alias="dateFin")
    statut: ContractStatus = "En cours"


class ContractCreate(ContractBase):
    id: Optional[str] = None


class ContractOut(ContractBase):
    id: str


# ===== REMISES / PAIE =====
class RemiseBase(CamelModel):
    employee_id: str = Field(..., alias="employeeId")
    type: str
    motif: str = ""
    montant: float = Field(..., gt=0)


class RemiseCreate(RemiseBase):
    id: Optional[str] = None


class RemiseOut(RemiseBase):
    id: str


# ===== RAPPORTS =====
class ReportBase(CamelModel):
    titre: str = Field(..., min_length=1)
    date: str
    auteur: str = Field(..., min_length=1)
    contenu: str = ""


class ReportCreate(ReportBase):
    id: Optional[str] = None


class ReportOut(ReportBase):
    id: str


# ===== EXCEL / BULK IMPORT =====
class SiteImportRow(CamelModel):
    row_number: Optional[int] = Field(None, alias="rowNumber")
    name: str = ""
    client: str = ""
    address: str = ""
    manager: str = ""
    status: str = "Actif"


class SiteImportRequest(CamelModel):
    rows: List[SiteImportRow] = Field(..., max_length=1000)
    update_existing: bool = Field(False, alias="updateExisting")


class EmployeeImportRow(CamelModel):
    row_number: Optional[int] = Field(None, alias="rowNumber")
    name: str = ""
    poste: str = ""
    site: str = ""
    status: str = "Actif"
    cin: str = ""
    telephone: str = ""
    date_embauche: str = Field("", alias="dateEmbauche")
    salaire: float = 0.0
    contrat: str = "Sans contrat"
    date_fin_contrat: str = Field("", alias="dateFinContrat")
    adresse: str = ""
    observations: str = ""
    date_sortie: Optional[str] = Field(None, alias="dateSortie")
    motif_sortie: Optional[str] = Field(None, alias="motifSortie")


class EmployeeImportRequest(CamelModel):
    rows: List[EmployeeImportRow] = Field(..., max_length=1000)
    update_existing: bool = Field(False, alias="updateExisting")
    auto_create_sites: bool = Field(True, alias="autoCreateSites")


class ContractImportRow(CamelModel):
    row_number: Optional[int] = Field(None, alias="rowNumber")
    employee_id: str = Field("", alias="employeeId")
    cin: str = ""
    employee_name: str = Field("", alias="employeeName")
    salaire: float = 0.0
    type: str = "CDI"
    date_debut: str = Field("", alias="dateDebut")
    date_fin: str = Field("", alias="dateFin")
    statut: str = "En cours"


class ContractImportRequest(CamelModel):
    rows: List[ContractImportRow] = Field(..., max_length=1000)
    update_existing: bool = Field(False, alias="updateExisting")


class ImportRowError(CamelModel):
    row: int
    message: str


class ImportResultOut(CamelModel):
    created: int
    updated: int
    skipped: int
    errors: List[ImportRowError]

