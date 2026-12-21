import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  api,
  clearStoredToken,
  getStoredToken,
  UnauthorizedError,
} from "./api";
import "./App.css";
import BrandLogo from "./BrandLogo";
import Conges from "./Conges";
import Contrats from "./Contrats";
import Employees from "./Employees";
import ExcelImportModal from "./ExcelImportModal";
import Login from "./Login";
import Paie from "./Paie";
import Planning from "./Planning";
import Pointage from "./Pointage";
import Rapports from "./Rapports";
import SearchableSelect from "./SearchableSelect";
import Sites from "./Sites";
import UsersAdmin from "./UsersAdmin";
import type {
  Attendance,
  AuthUser,
  Contract,
  Employee,
  ImportTarget,
  Leave,
  PlanningEntry,
  Remise,
  Report,
  Site,
} from "./types";

function getInitials(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("") || "RH";
}

function App() {
  const [authChecking, setAuthChecking] = useState(true);
  const [user, setUser] = useState<AuthUser | null>(null);

  const [todayStr] = useState(() => new Date().toLocaleDateString("en-CA"));
  const [active, setActive] = useState("Dashboard");
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const [showAccountMenu, setShowAccountMenu] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement>(null);

  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrentPwd, setShowCurrentPwd] = useState(false);
  const [showNewPwd, setShowNewPwd] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordStatus, setPasswordStatus] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [employees, setEmployees] = useState<Employee[]>([]);
  const [sites, setSites] = useState<Site[]>([]);
  const [attendance, setAttendance] = useState<Attendance[]>([]);
  const [planning, setPlanning] = useState<PlanningEntry[]>([]);
  const [leaves, setLeaves] = useState<Leave[]>([]);
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [remises, setRemises] = useState<Remise[]>([]);
  const [reports, setReports] = useState<Report[]>([]);

  const [dashSearch, setDashSearch] = useState("");
  const [dashPoste, setDashPoste] = useState("");
  const [dashSite, setDashSite] = useState("");
  const [dashContrat, setDashContrat] = useState("");
  const [dashStatus, setDashStatus] = useState("");
  const [importTarget, setImportTarget] = useState<ImportTarget | null>(null);

  const handleLogout = useCallback(() => {
    clearStoredToken();
    setUser(null);
    setEmployees([]);
    setSites([]);
    setAttendance([]);
    setPlanning([]);
    setLeaves([]);
    setContracts([]);
    setRemises([]);
    setReports([]);
    setShowAccountMenu(false);
    setShowPasswordModal(false);
    setActive("Dashboard");
  }, []);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (
        accountMenuRef.current &&
        !accountMenuRef.current.contains(event.target as Node)
      ) {
        setShowAccountMenu(false);
      }
    }

    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const handleApiError = useCallback(
    (err: unknown) => {
      if (err instanceof UnauthorizedError) {
        handleLogout();
        return;
      }
      throw err;
    },
    [handleLogout]
  );

  const fetchAllData = useCallback(async () => {
    await api.health();
    const [
      empData,
      siteData,
      attData,
      planData,
      leaveData,
      contractData,
      remiseData,
      reportData,
    ] = await Promise.all([
      api.getEmployees(),
      api.getSites(),
      api.getAttendance(),
      api.getPlanning(),
      api.getLeaves(),
      api.getContracts(),
      api.getRemises(),
      api.getReports(),
    ]);

    setEmployees(empData);
    setSites(siteData);
    setAttendance(attData);
    setPlanning(planData);
    setLeaves(leaveData);
    setContracts(contractData);
    setRemises(remiseData);
    setReports(reportData);
    setApiError(null);
  }, []);

  const loadAllData = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      await fetchAllData();
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        handleLogout();
        return;
      }
      setApiError(
        err instanceof Error
          ? err.message
          : "Impossible de joindre le serveur."
      );
    } finally {
      setLoading(false);
    }
  }, [fetchAllData, handleLogout]);

  useEffect(() => {
    let activeEffect = true;
    const token = getStoredToken();
    if (!token) {
      setAuthChecking(false);
      return;
    }

    api
      .me()
      .then((authenticatedUser) => {
        if (!activeEffect) return;
        setUser(authenticatedUser);
        setLoading(true);
        return fetchAllData();
      })
      .catch((err) => {
        if (!activeEffect) return;
        if (err instanceof UnauthorizedError) {
          clearStoredToken();
          setUser(null);
          return;
        }
        setApiError(
          err instanceof Error
            ? err.message
            : "Impossible de joindre le serveur."
        );
      })
      .finally(() => {
        if (activeEffect) {
          setAuthChecking(false);
          setLoading(false);
        }
      });

    return () => {
      activeEffect = false;
    };
  }, [fetchAllData]);

  function handleLoginSuccess(authenticatedUser: AuthUser) {
    setUser(authenticatedUser);
    void loadAllData();
  }

  function openPasswordModal() {
    setShowAccountMenu(false);
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setShowCurrentPwd(false);
    setShowNewPwd(false);
    setPasswordStatus(null);
    setShowPasswordModal(true);
  }

  async function submitPasswordChange(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPasswordStatus(null);

    if (newPassword.length < 6) {
      setPasswordStatus({
        type: "error",
        text: "Le nouveau mot de passe doit contenir au moins 6 caractères.",
      });
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordStatus({
        type: "error",
        text: "La confirmation ne correspond pas au nouveau mot de passe.",
      });
      return;
    }

    if (newPassword === currentPassword) {
      setPasswordStatus({
        type: "error",
        text: "Le nouveau mot de passe doit être différent de l'actuel.",
      });
      return;
    }

    setSavingPassword(true);
    try {
      const res = await api.changePassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordStatus({ type: "success", text: res.message });
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        handleLogout();
        return;
      }
      setPasswordStatus({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Erreur lors de la modification.",
      });
    } finally {
      setSavingPassword(false);
    }
  }

  async function addEmployee(employee: Employee) {
    try {
      const created = await api.createEmployee(employee);
      setEmployees((prev) => [...prev, created]);
      setContracts(await api.getContracts());
    } catch (err) {
      handleApiError(err);
    }
  }

  async function updateEmployee(updated: Employee) {
    try {
      const saved = await api.updateEmployee(updated);
      setEmployees((prev) => prev.map((e) => (e.id === saved.id ? saved : e)));
      setContracts(await api.getContracts());
    } catch (err) {
      handleApiError(err);
    }
  }

  async function deleteEmployee(id: string) {
    try {
      await api.deleteEmployee(id);
      setEmployees((prev) => prev.filter((e) => e.id !== id));
      setAttendance((prev) => prev.filter((a) => a.employeeId !== id));
      setPlanning((prev) => prev.filter((p) => p.employeeId !== id));
      setLeaves((prev) => prev.filter((l) => l.employeeId !== id));
      setContracts((prev) => prev.filter((c) => c.employeeId !== id));
      setRemises((prev) => prev.filter((r) => r.employeeId !== id));
    } catch (err) {
      handleApiError(err);
    }
  }

  async function addSite(site: Site) {
    try {
      const created = await api.createSite(site);
      setSites((prev) => [...prev, created]);
    } catch (err) {
      handleApiError(err);
    }
  }

  async function updateSite(updated: Site) {
    try {
      const previousSite = sites.find((s) => s.id === updated.id);
      const saved = await api.updateSite(updated);

      if (previousSite && previousSite.name !== saved.name) {
        setEmployees((prev) =>
          prev.map((employee) =>
            employee.site === previousSite.name
              ? { ...employee, site: saved.name }
              : employee
          )
        );
        setPlanning((prev) =>
          prev.map((entry) =>
            entry.site === previousSite.name
              ? { ...entry, site: saved.name }
              : entry
          )
        );
      }

      setSites((prev) => prev.map((s) => (s.id === saved.id ? saved : s)));
    } catch (err) {
      handleApiError(err);
    }
  }

  async function deleteSite(id: string) {
    try {
      await api.deleteSite(id);
      setSites((prev) => prev.filter((s) => s.id !== id));
    } catch (err) {
      handleApiError(err);
    }
  }

  async function saveAttendance(record: Attendance) {
    try {
      const saved = await api.upsertAttendance(record);
      setAttendance((prev) => {
        const index = prev.findIndex(
          (r) =>
            r.id === saved.id ||
            (r.employeeId === saved.employeeId && r.date === saved.date)
        );
        if (index !== -1) {
          const next = [...prev];
          next[index] = saved;
          return next;
        }
        return [...prev, saved];
      });
    } catch (err) {
      handleApiError(err);
    }
  }

  async function deleteAttendance(id: string) {
    try {
      await api.deleteAttendance(id);
      setAttendance((prev) => prev.filter((record) => record.id !== id));
    } catch (err) {
      handleApiError(err);
    }
  }

  async function savePlanningEntry(entry: PlanningEntry, isEdit: boolean) {
    try {
      if (isEdit) {
        const saved = await api.updatePlanning(entry);
        setPlanning((prev) => prev.map((p) => (p.id === saved.id ? saved : p)));
      } else {
        const created = await api.createPlanning(entry);
        setPlanning((prev) => [...prev, created]);
      }
    } catch (err) {
      handleApiError(err);
    }
  }

  async function deletePlanningEntry(id: string) {
    try {
      await api.deletePlanning(id);
      setPlanning((prev) => prev.filter((record) => record.id !== id));
    } catch (err) {
      handleApiError(err);
    }
  }

  async function validatePlanning(date: string) {
    try {
      const updatedAttendance = await api.validatePlanning(date);
      setAttendance(updatedAttendance);
    } catch (err) {
      handleApiError(err);
    }
  }

  async function syncEmployeesAndAttendance() {
    const [empData, attData] = await Promise.all([
      api.getEmployees(),
      api.getAttendance(),
    ]);
    setEmployees(empData);
    setAttendance(attData);
  }

  async function addLeave(leave: Leave) {
    try {
      const created = await api.createLeave(leave);
      setLeaves((prev) => [created, ...prev]);
      if (created.status === "Accepté") {
        await syncEmployeesAndAttendance();
      }
    } catch (err) {
      handleApiError(err);
    }
  }

  async function updateLeave(
    id: string,
    patch: Partial<Pick<Leave, "status" | "commentaire">>
  ) {
    try {
      const saved = await api.updateLeave(id, patch);
      setLeaves((prev) => prev.map((l) => (l.id === saved.id ? saved : l)));
      if (patch.status !== undefined) {
        await syncEmployeesAndAttendance();
      }
    } catch (err) {
      handleApiError(err);
    }
  }

  async function deleteLeave(id: string) {
    try {
      const target = leaves.find((l) => l.id === id);
      await api.deleteLeave(id);
      setLeaves((prev) => prev.filter((l) => l.id !== id));
      if (target?.status === "Accepté") {
        await syncEmployeesAndAttendance();
      }
    } catch (err) {
      handleApiError(err);
    }
  }

  async function saveContract(contract: Contract, isEdit: boolean) {
    try {
      if (isEdit) {
        const saved = await api.updateContract(contract);
        setContracts((prev) => prev.map((c) => (c.id === saved.id ? saved : c)));
      } else {
        const created = await api.createContract(contract);
        setContracts((prev) => [created, ...prev]);
      }
      setEmployees(await api.getEmployees());
    } catch (err) {
      handleApiError(err);
    }
  }

  async function deleteContract(id: string) {
    try {
      await api.deleteContract(id);
      setContracts((prev) => prev.filter((c) => c.id !== id));
      setEmployees(await api.getEmployees());
    } catch (err) {
      handleApiError(err);
    }
  }

  async function addRemise(remise: Remise) {
    try {
      const created = await api.createRemise(remise);
      setRemises((prev) => [...prev, created]);
    } catch (err) {
      handleApiError(err);
    }
  }

  async function deleteRemise(id: string) {
    try {
      await api.deleteRemise(id);
      setRemises((prev) => prev.filter((r) => r.id !== id));
    } catch (err) {
      handleApiError(err);
    }
  }

  async function saveReport(report: Omit<Report, "id">) {
    try {
      const created = await api.createReport(report);
      setReports((prev) => [created, ...prev]);
    } catch (err) {
      handleApiError(err);
    }
  }

  async function deleteReport(id: string) {
    try {
      await api.deleteReport(id);
      setReports((prev) => prev.filter((r) => r.id !== id));
    } catch (err) {
      handleApiError(err);
    }
  }

  if (authChecking) {
    return (
      <div className="auth-page">
        <div className="auth-card" style={{ textAlign: "center" }}>
          <h2 style={{ margin: "0 0 8px" }}>RHManager</h2>
          <p style={{ color: "var(--rh-text-muted)" }}>
            Vérification de la session...
          </p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Login onSuccess={handleLoginSuccess} />;
  }

  const menu = [
    "Dashboard",
    "Employés",
    "Sites",
    "Pointage",
    "Planning",
    "Congés",
    "Paie",
    "Contrats",
    "Rapports",
    ...(user.isAdmin ? ["Comptes"] : []),
  ];

  const leaveEmployeeIds = new Set<string>([
    ...employees.filter((e) => e.status === "Congé").map((e) => e.id),
    ...leaves
      .filter(
        (l) =>
          l.status === "Accepté" &&
          l.dateDebut <= todayStr &&
          l.dateFin >= todayStr
      )
      .map((l) => l.employeeId),
  ]);
  const getDisplayStatus = (employee: Employee) => {
    if (employee.status === "Sorti") return "Sorti";
    if (leaveEmployeeIds.has(employee.id)) return "Congé";
    return employee.status;
  };
  const activeCount = employees.filter(
    (e) => getDisplayStatus(e) === "Actif"
  ).length;
  const leaveCount = leaveEmployeeIds.size;

  const dashPostes = Array.from(
    new Set(employees.map((e) => e.poste.trim()).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));

  const dashSites = Array.from(
    new Set([
      ...sites.map((s) => s.name.trim()).filter(Boolean),
      ...employees.map((e) => e.site.trim()).filter(Boolean),
    ])
  ).sort((a, b) => a.localeCompare(b));

  const dashContrats = Array.from(
    new Set([
      "CDI",
      "CDD",
      "ANAPEC",
      "Sans contrat",
      ...employees.map((e) => (e.contrat || "Sans contrat").trim()),
    ])
  );

  const filteredDashboardEmployees = employees.filter((e) => {
    const q = dashSearch.trim().toLowerCase();
    if (q) {
      const hay = `${e.id} ${e.name} ${e.poste} ${e.site} ${e.cin} ${e.telephone} ${e.contrat}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (dashPoste && e.poste !== dashPoste) return false;
    if (dashSite === "__none__") {
      if (e.site.trim() !== "") return false;
    } else if (dashSite && e.site !== dashSite) {
      return false;
    }
    if (dashContrat && (e.contrat || "Sans contrat") !== dashContrat) {
      return false;
    }
    if (dashStatus && getDisplayStatus(e) !== dashStatus) return false;
    return true;
  });

  const hasDashFilters = Boolean(
    dashSearch || dashPoste || dashSite || dashContrat || dashStatus
  );

  function resetDashFilters() {
    setDashSearch("");
    setDashPoste("");
    setDashSite("");
    setDashContrat("");
    setDashStatus("");
  }

  const printPageCss =
    active === "Rapports"
      ? "@media print { @page { size: A4 portrait; margin: 12mm; } }"
      : "@media print { @page { size: A4 landscape; margin: 8mm; } }";

  return (
    <div className="app">
      <style>{printPageCss}</style>
      <aside className="sidebar no-print">
        <h2 className="sidebar-brand">
          <BrandLogo size={34} className="sidebar-brand-icon" />
          <span className="sidebar-brand-text">
            RH<strong>Manager</strong>
          </span>
        </h2>
        <p className="menu-label">MENU PRINCIPAL</p>

        {menu.map((item) => (
          <button
            key={item}
            className={active === item ? "menu-item active" : "menu-item"}
            onClick={() => setActive(item)}
          >
            {item}
          </button>
        ))}

        <div className="sidebar-bottom" ref={accountMenuRef}>
          <button
            type="button"
            className="account-trigger"
            onClick={() => setShowAccountMenu((prev) => !prev)}
            aria-expanded={showAccountMenu}
            aria-haspopup="menu"
          >
            <div className="avatar">{getInitials(user.fullName)}</div>
            <div>
              <strong>{user.fullName}</strong>
              <small>{user.role}</small>
            </div>
            <span className="account-caret">▾</span>
          </button>

          {showAccountMenu && (
            <div className="account-menu" role="menu">
              <div className="account-menu-header">
                <strong>{user.fullName}</strong>
                <span>
                  {user.companyName} · @{user.username}
                </span>
              </div>
              <button
                type="button"
                className="account-menu-item"
                role="menuitem"
                onClick={openPasswordModal}
              >
                Changer le mot de passe
              </button>
              <button
                type="button"
                className="account-menu-item danger"
                role="menuitem"
                onClick={handleLogout}
              >
                Déconnexion
              </button>
            </div>
          )}
        </div>
      </aside>

      {showPasswordModal && (
        <div
          className="password-modal-backdrop no-print"
          onClick={() => setShowPasswordModal(false)}
        >
          <section
            className="panel password-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="password-modal-header">
              <h3>Changer le mot de passe</h3>
              <button
                type="button"
                className="modal-close-button"
                onClick={() => setShowPasswordModal(false)}
                aria-label="Fermer"
              >
                ×
              </button>
            </div>

            {passwordStatus && (
              <div
                className={`api-banner ${
                  passwordStatus.type === "success" ? "loading" : "error"
                }`}
              >
                <span>{passwordStatus.text}</span>
              </div>
            )}

            <form
              className="auth-form"
              onSubmit={(e) => void submitPasswordChange(e)}
            >
              <label>
                Mot de passe actuel
                <div className="password-field">
                  <input
                    type={showCurrentPwd ? "text" : "password"}
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    className="password-toggle"
                    onClick={() => setShowCurrentPwd((prev) => !prev)}
                  >
                    {showCurrentPwd ? "Masquer" : "Afficher"}
                  </button>
                </div>
              </label>

              <label>
                Nouveau mot de passe (min. 6 caractères)
                <div className="password-field">
                  <input
                    type={showNewPwd ? "text" : "password"}
                    autoComplete="new-password"
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    className="password-toggle"
                    onClick={() => setShowNewPwd((prev) => !prev)}
                  >
                    {showNewPwd ? "Masquer" : "Afficher"}
                  </button>
                </div>
              </label>

              <label>
                Confirmer le nouveau mot de passe
                <input
                  type={showNewPwd ? "text" : "password"}
                  autoComplete="new-password"
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                />
              </label>

              <div className="form-actions">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => setShowPasswordModal(false)}
                >
                  Fermer
                </button>
                <button
                  type="submit"
                  className="primary-button"
                  disabled={savingPassword}
                >
                  {savingPassword ? "Enregistrement..." : "Mettre à jour"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      <main className="main">
        <header className="topbar no-print">
          <div>
            <h1>{active}</h1>
            <p>
              {user.companyName} — Bienvenue, {user.fullName}
            </p>
          </div>
        </header>

        {loading && (
          <div className="api-banner loading no-print">
            <span>Chargement des données RH...</span>
          </div>
        )}

        {apiError && (
          <div className="api-banner error no-print">
            <span>Erreur backend : {apiError}</span>
            <button
              type="button"
              className="secondary-button"
              onClick={() => void loadAllData()}
            >
              Réessayer
            </button>
          </div>
        )}

        {active === "Dashboard" && (
          <>
            <section className="stats">
              <div className="stat-card">
                <span>Total employés</span>
                <h2>{employees.length}</h2>
                <small>Effectif enregistré</small>
              </div>

              <div className="stat-card">
                <span>Employés actifs</span>
                <h2>{activeCount}</h2>
                <small className="green">● En activité</small>
              </div>

              <div className="stat-card">
                <span>Sites</span>
                <h2>{sites.length}</h2>
                <small>Sites enregistrés</small>
              </div>

              <div className="stat-card">
                <span>Congés</span>
                <h2>{leaveCount}</h2>
                <small>Employés en congé</small>
              </div>
            </section>

            {(employees.length === 0 || sites.length === 0) && (
              <section className="panel cold-start-card">
                <div>
                  <h2>Démarrage rapide — Importer vos fichiers Excel</h2>
                  <p>
                    Votre espace est encore vide. Importez rapidement vos{" "}
                    <strong>Sites</strong>, <strong>Employés</strong> et{" "}
                    <strong>Contrats</strong> depuis Excel (.xlsx, .xls, .csv)
                    avec modèles téléchargeables et guide des colonnes.
                  </p>
                </div>
                <div className="cold-start-actions">
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => setImportTarget("sites")}
                  >
                    1. Importer Sites
                  </button>
                  <button
                    type="button"
                    className="primary-button"
                    onClick={() => setImportTarget("employees")}
                  >
                    2. Importer Employés
                  </button>
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => setImportTarget("contracts")}
                  >
                    3. Importer Contrats
                  </button>
                </div>
              </section>
            )}

            <section className="panel">
              <div className="panel-header">
                <div>
                  <h2>Liste des employés</h2>
                  <p>Suivi de votre personnel</p>
                </div>
                <div className="header-actions-group">
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => setImportTarget("employees")}
                  >
                    Importer Excel
                  </button>
                  <button
                    className="add-button"
                    onClick={() => setActive("Employés")}
                  >
                    Gérer les employés →
                  </button>
                </div>
              </div>

              <div className="filter-bar">
                <label className="filter-field filter-search">
                  Recherche
                  <input
                    type="search"
                    placeholder="Matricule, nom, CIN, tél., poste, site..."
                    value={dashSearch}
                    onChange={(e) => setDashSearch(e.target.value)}
                  />
                </label>

                <label className="filter-field">
                  Poste
                  <select
                    value={dashPoste}
                    onChange={(e) => setDashPoste(e.target.value)}
                  >
                    <option value="">Tous les postes</option>
                    {dashPostes.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="filter-field">
                  Site
                  <SearchableSelect
                    value={dashSite}
                    onChange={setDashSite}
                    placeholder="Tous les sites..."
                    emptyOptionLabel="Tous les sites"
                    options={[
                      { value: "__none__", label: "Sans site" },
                      ...dashSites.map((s) => ({ value: s, label: s })),
                    ]}
                  />
                </label>

                <label className="filter-field">
                  Contrat
                  <select
                    value={dashContrat}
                    onChange={(e) => setDashContrat(e.target.value)}
                  >
                    <option value="">Tous les contrats</option>
                    {dashContrats.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="filter-field">
                  Statut
                  <select
                    value={dashStatus}
                    onChange={(e) => setDashStatus(e.target.value)}
                  >
                    <option value="">Tous les statuts</option>
                    <option value="Actif">Actif</option>
                    <option value="Congé">Congé</option>
                    <option value="Suspendu">Suspendu</option>
                    <option value="Sorti">Sorti</option>
                  </select>
                </label>

                <div className="filter-bar-actions">
                  <span className="filter-count">
                    {filteredDashboardEmployees.length} / {employees.length} employé(s)
                  </span>
                  {hasDashFilters && (
                    <button
                      type="button"
                      className="filter-reset-btn"
                      onClick={resetDashFilters}
                    >
                      Réinitialiser
                    </button>
                  )}
                </div>
              </div>

              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Matricule</th>
                      <th>Employé</th>
                      <th>Poste</th>
                      <th>Site</th>
                      <th>Contrat</th>
                      <th>Statut</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredDashboardEmployees.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="empty-table">
                          Aucun employé ne correspond aux filtres sélectionnés.
                        </td>
                      </tr>
                    ) : (
                      filteredDashboardEmployees.map((e) => {
                        const displayStatus = getDisplayStatus(e);
                        return (
                          <tr key={e.id}>
                            <td>{e.id.slice(0, 8)}</td>
                            <td>
                              <strong>{e.name}</strong>
                            </td>
                            <td>{e.poste}</td>
                            <td>{e.site || "—"}</td>
                            <td>{e.contrat || "Sans contrat"}</td>
                            <td>
                              <span
                                className={`status-badge ${
                                  displayStatus === "Sorti"
                                    ? "status-sorti"
                                    : displayStatus === "Actif"
                                    ? "status-actif"
                                    : "status-other"
                                }`}
                              >
                                {displayStatus}
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}

        {active === "Employés" && (
          <Employees
            employees={employees}
            sites={sites}
            leaves={leaves}
            contracts={contracts}
            onAdd={addEmployee}
            onUpdate={updateEmployee}
            onDelete={deleteEmployee}
            onOpenImport={() => setImportTarget("employees")}
          />
        )}

        {active === "Sites" && (
          <Sites
            sites={sites}
            employees={employees}
            onAdd={addSite}
            onUpdate={updateSite}
            onDelete={deleteSite}
            onOpenImport={() => setImportTarget("sites")}
          />
        )}

        {active === "Pointage" && (
          <Pointage
            employees={employees}
            records={attendance}
            leaves={leaves}
            onSave={saveAttendance}
            onDelete={deleteAttendance}
          />
        )}

        {active === "Planning" && (
          <Planning
            employees={employees}
            sites={sites}
            records={planning}
            attendance={attendance}
            leaves={leaves}
            onSaveEntry={savePlanningEntry}
            onDeleteEntry={deletePlanningEntry}
            onValidate={validatePlanning}
          />
        )}

        {active === "Congés" && (
          <Conges
            employees={employees}
            leaves={leaves}
            onAdd={addLeave}
            onUpdate={updateLeave}
            onDelete={deleteLeave}
          />
        )}

        {active === "Paie" && (
          <Paie
            employees={employees}
            attendance={attendance}
            leaves={leaves}
            remises={remises}
            onAddRemise={addRemise}
            onDeleteRemise={deleteRemise}
          />
        )}

        {active === "Contrats" && (
          <Contrats
            employees={employees}
            attendance={attendance}
            contracts={contracts}
            onSaveContract={saveContract}
            onDeleteContract={deleteContract}
            onOpenImport={() => setImportTarget("contracts")}
          />
        )}

        {active === "Rapports" && (
          <Rapports
            reports={reports}
            onSaveReport={saveReport}
            onDeleteReport={deleteReport}
          />
        )}

        {active === "Comptes" && user.isAdmin && (
          <UsersAdmin currentUserId={user.id} />
        )}
      </main>

      {importTarget && (
        <ExcelImportModal
          initialTarget={importTarget}
          onClose={() => setImportTarget(null)}
          onImported={fetchAllData}
        />
      )}
    </div>
  );
}

export default App;
