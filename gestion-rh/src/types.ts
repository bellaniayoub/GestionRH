export type AuthUser = {
  id: string;
  username: string;
  fullName: string;
  role: string;
  isAdmin: boolean;
  isActive: boolean;
  companyId: string;
  companyName: string;
};

export type AdminUser = AuthUser & {
  employeeCount: number;
  siteCount: number;
};

export type AdminUserCreatePayload = {
  username: string;
  fullName: string;
  companyName: string;
  password: string;
  role: string;
  isAdmin: boolean;
};

export type AdminUserUpdatePayload = {
  fullName?: string;
  companyName?: string;
  role?: string;
  isActive?: boolean;
  password?: string;
};

export type AuthResponse = {
  accessToken: string;
  tokenType: string;
  user: AuthUser;
};

export type Employee = {
  id: string;
  name: string;
  poste: string;
  site: string;
  status: string;
  cin: string;
  telephone: string;
  dateEmbauche: string;
  salaire: number;
  contrat: string;
  dateFinContrat?: string;
  adresse: string;
  observations: string;
  dateSortie?: string;
  motifSortie?: string;
};

export type Site = {
  id: string;
  name: string;
  client: string;
  address: string;
  manager: string;
  status: string;
};

export type Leave = {
  id: string;
  employeeId: string;
  type: string;
  dateDebut: string;
  dateFin: string;
  motif: string;
  status: "En attente" | "Accepté" | "Refusé";
  commentaire: string;
};

export type Attendance = {
  id: string;
  employeeId: string;
  date: string;
  status: "Présent" | "Demi-shift" | "Absent" | "Repos" | "Congé";
  entryTime: string;
  exitTime: string;
  overtime: number;
  note: string;
};

export type PlanningEntry = {
  id: string;
  employeeId: string;
  date: string;
  site: string;
  status: "Travail" | "Repos";
  observation: string;
};

export type ContractStatus = "En cours" | "Résilié" | "Terminé";
export type ContractType = "CDI" | "CDD" | "ANAPEC" | "Autre";

export type Contract = {
  id: string;
  employeeId: string;
  salaire: number;
  type: ContractType;
  dateDebut: string;
  dateFin: string;
  statut: ContractStatus;
};

export type Remise = {
  id: string;
  employeeId: string;
  type: string;
  motif: string;
  montant: number;
};

export type Report = {
  id: string;
  titre: string;
  date: string;
  auteur: string;
  contenu: string;
};

export type ImportTarget = "sites" | "employees" | "contracts";

export type ImportRowError = {
  row: number;
  message: string;
};

export type ImportResult = {
  created: number;
  updated: number;
  skipped: number;
  errors: ImportRowError[];
};

export type SiteImportPayloadRow = {
  rowNumber: number;
  name: string;
  client: string;
  address: string;
  manager: string;
  status: string;
};

export type EmployeeImportPayloadRow = {
  rowNumber: number;
  name: string;
  poste: string;
  site: string;
  status: string;
  cin: string;
  telephone: string;
  dateEmbauche: string;
  salaire: number;
  contrat: string;
  dateFinContrat: string;
  adresse: string;
  observations: string;
  dateSortie?: string | null;
  motifSortie?: string | null;
};

export type ContractImportPayloadRow = {
  rowNumber: number;
  employeeId: string;
  cin: string;
  employeeName: string;
  salaire: number;
  type: string;
  dateDebut: string;
  dateFin: string;
  statut: string;
};
