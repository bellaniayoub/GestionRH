import type {
  AdminUser,
  AdminUserCreatePayload,
  AdminUserUpdatePayload,
  Attendance,
  AuthResponse,
  AuthUser,
  Contract,
  ContractImportPayloadRow,
  Employee,
  EmployeeImportPayloadRow,
  ImportResult,
  Leave,
  PlanningEntry,
  Remise,
  Report,
  Site,
  SiteImportPayloadRow,
} from "./types";

const API_BASE = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "");
const AUTH_TOKEN_KEY = "rh-auth-token";

export class UnauthorizedError extends Error {
  constructor(message = "Session expirée ou invalide.") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

export function getStoredToken(): string | null {
  return localStorage.getItem(AUTH_TOKEN_KEY);
}

export function setStoredToken(token: string): void {
  localStorage.setItem(AUTH_TOKEN_KEY, token);
}

export function clearStoredToken(): void {
  localStorage.removeItem(AUTH_TOKEN_KEY);
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...((options?.headers as Record<string, string> | undefined) ?? {}),
  };

  if (token && !headers.Authorization) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (!response.ok) {
    let detail = `Erreur serveur (${response.status})`;
    try {
      const data = await response.json();
      if (typeof data?.detail === "string") {
        detail = data.detail;
      }
    } catch {
      // ignore non-JSON error bodies
    }

    if (response.status === 401) {
      throw new UnauthorizedError(detail);
    }

    throw new Error(detail);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export const api = {
  health: () => request<{ status: string; database: string }>("/api/health"),

  // Auth
  login: (username: string, password: string) =>
    request<AuthResponse>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),
  me: () => request<AuthUser>("/api/auth/me"),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ message: string }>("/api/auth/change-password", {
      method: "POST",
      body: JSON.stringify({ currentPassword, newPassword }),
    }),

  // Admin: Company Accounts & Users
  getAdminUsers: () => request<AdminUser[]>("/api/admin/users"),
  createAdminUser: (payload: AdminUserCreatePayload) =>
    request<AdminUser>("/api/admin/users", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateAdminUser: (userId: string, payload: AdminUserUpdatePayload) =>
    request<AdminUser>(`/api/admin/users/${encodeURIComponent(userId)}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteAdminUser: (userId: string) =>
    request<void>(`/api/admin/users/${encodeURIComponent(userId)}`, {
      method: "DELETE",
    }),

  // Employees
  getEmployees: () => request<Employee[]>("/api/employees"),
  createEmployee: (employee: Employee) =>
    request<Employee>("/api/employees", {
      method: "POST",
      body: JSON.stringify(employee),
    }),
  updateEmployee: (employee: Employee) =>
    request<Employee>(`/api/employees/${encodeURIComponent(employee.id)}`, {
      method: "PUT",
      body: JSON.stringify(employee),
    }),
  deleteEmployee: (id: string) =>
    request<void>(`/api/employees/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),

  // Sites
  getSites: () => request<Site[]>("/api/sites"),
  createSite: (site: Site) =>
    request<Site>("/api/sites", {
      method: "POST",
      body: JSON.stringify(site),
    }),
  updateSite: (site: Site) =>
    request<Site>(`/api/sites/${encodeURIComponent(site.id)}`, {
      method: "PUT",
      body: JSON.stringify(site),
    }),
  deleteSite: (id: string) =>
    request<void>(`/api/sites/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),

  // Attendance / Pointage
  getAttendance: () => request<Attendance[]>("/api/attendance"),
  upsertAttendance: (record: Attendance) =>
    request<Attendance>("/api/attendance", {
      method: "POST",
      body: JSON.stringify(record),
    }),
  deleteAttendance: (id: string) =>
    request<void>(`/api/attendance/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),

  // Planning
  getPlanning: () => request<PlanningEntry[]>("/api/planning"),
  createPlanning: (entry: PlanningEntry) =>
    request<PlanningEntry>("/api/planning", {
      method: "POST",
      body: JSON.stringify(entry),
    }),
  updatePlanning: (entry: PlanningEntry) =>
    request<PlanningEntry>(`/api/planning/${encodeURIComponent(entry.id)}`, {
      method: "PUT",
      body: JSON.stringify(entry),
    }),
  deletePlanning: (id: string) =>
    request<void>(`/api/planning/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),
  validatePlanning: (date: string) =>
    request<Attendance[]>("/api/planning/validate", {
      method: "POST",
      body: JSON.stringify({ date }),
    }),

  // Leaves / Congés
  getLeaves: () => request<Leave[]>("/api/leaves"),
  createLeave: (leave: Leave) =>
    request<Leave>("/api/leaves", {
      method: "POST",
      body: JSON.stringify(leave),
    }),
  updateLeave: (
    id: string,
    patch: Partial<Pick<Leave, "status" | "commentaire">>
  ) =>
    request<Leave>(`/api/leaves/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),
  deleteLeave: (id: string) =>
    request<void>(`/api/leaves/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),

  // Contracts / Contrats
  getContracts: () => request<Contract[]>("/api/contracts"),
  createContract: (contract: Contract) =>
    request<Contract>("/api/contracts", {
      method: "POST",
      body: JSON.stringify(contract),
    }),
  updateContract: (contract: Contract) =>
    request<Contract>(`/api/contracts/${encodeURIComponent(contract.id)}`, {
      method: "PUT",
      body: JSON.stringify(contract),
    }),
  deleteContract: (id: string) =>
    request<void>(`/api/contracts/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),

  // Remises / Paie
  getRemises: () => request<Remise[]>("/api/remises"),
  createRemise: (remise: Remise) =>
    request<Remise>("/api/remises", {
      method: "POST",
      body: JSON.stringify(remise),
    }),
  deleteRemise: (id: string) =>
    request<void>(`/api/remises/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),

  // Reports / Rapports
  getReports: () => request<Report[]>("/api/reports"),
  createReport: (report: Omit<Report, "id"> & { id?: string }) =>
    request<Report>("/api/reports", {
      method: "POST",
      body: JSON.stringify(report),
    }),
  deleteReport: (id: string) =>
    request<void>(`/api/reports/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),

  // Excel Bulk Import
  importSites: (rows: SiteImportPayloadRow[], updateExisting: boolean) =>
    request<ImportResult>("/api/import/sites", {
      method: "POST",
      body: JSON.stringify({ rows, updateExisting }),
    }),
  importEmployees: (
    rows: EmployeeImportPayloadRow[],
    updateExisting: boolean,
    autoCreateSites: boolean
  ) =>
    request<ImportResult>("/api/import/employees", {
      method: "POST",
      body: JSON.stringify({ rows, updateExisting, autoCreateSites }),
    }),
  importContracts: (
    rows: ContractImportPayloadRow[],
    updateExisting: boolean
  ) =>
    request<ImportResult>("/api/import/contracts", {
      method: "POST",
      body: JSON.stringify({ rows, updateExisting }),
    }),
};
