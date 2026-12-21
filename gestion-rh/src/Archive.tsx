import { useMemo, useState } from "react";
import type { Contract, Employee, Leave, Site } from "./types";

type Props = {
  employees: Employee[];
  sites: Site[];
  contracts: Contract[];
  leaves: Leave[];
  onRestoreEmployee: (employee: Employee) => Promise<void> | void;
  onDeleteEmployee: (id: string) => Promise<void> | void;
  onRestoreSite: (site: Site) => Promise<void> | void;
  onDeleteSite: (id: string) => Promise<void> | void;
  onDeleteContract: (id: string) => Promise<void> | void;
  onDeleteLeave: (id: string) => Promise<void> | void;
};

type ArchiveSection =
  | "employees"
  | "sites"
  | "clients"
  | "contracts"
  | "leaves";

export default function Archive({
  employees,
  sites,
  contracts,
  leaves,
  onRestoreEmployee,
  onDeleteEmployee,
  onRestoreSite,
  onDeleteSite,
  onDeleteContract,
  onDeleteLeave,
}: Props) {
  const [todayStr] = useState(() => new Date().toLocaleDateString("en-CA"));
  const [section, setSection] = useState<ArchiveSection>("employees");
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [selectedEmployee, setSelectedEmployee] = useState<Employee | null>(
    null
  );

  // 1. Ex-employees (Sorti)
  const exEmployees = useMemo(
    () =>
      employees
        .filter((e) => e.status === "Sorti")
        .sort((a, b) => (b.dateSortie || "").localeCompare(a.dateSortie || "")),
    [employees]
  );

  // 2. Ex-sites (Inactif)
  const exSites = useMemo(
    () => sites.filter((s) => s.status === "Inactif"),
    [sites]
  );

  // 3. Ex-clients (clients linked to inactive sites; flagged Ex-client if they have no active site)
  const exClients = useMemo(() => {
    const activeClientNames = new Set(
      sites
        .filter((s) => s.status === "Actif" && s.client.trim() !== "")
        .map((s) => s.client.trim().toLowerCase())
    );

    const grouped = new Map<
      string,
      {
        client: string;
        inactiveSites: Site[];
        hasOtherActiveSite: boolean;
      }
    >();

    for (const site of exSites) {
      const clientName = site.client.trim() || "Client non renseigné";
      const key = clientName.toLowerCase();
      const existing = grouped.get(key) ?? {
        client: clientName,
        inactiveSites: [],
        hasOtherActiveSite:
          site.client.trim() !== "" && activeClientNames.has(key),
      };
      existing.inactiveSites.push(site);
      grouped.set(key, existing);
    }

    return Array.from(grouped.values()).sort((a, b) =>
      a.client.localeCompare(b.client)
    );
  }, [exSites, sites]);

  // 4. Archived contracts (Terminé / Résilié)
  const archivedContracts = useMemo(
    () =>
      contracts
        .filter((c) => c.statut === "Terminé" || c.statut === "Résilié")
        .sort((a, b) => (b.dateFin || b.dateDebut).localeCompare(a.dateFin || a.dateDebut)),
    [contracts]
  );

  // 5. Archived leaves (Refusé or past Accepté)
  const archivedLeaves = useMemo(
    () =>
      leaves
        .filter(
          (l) =>
            l.status === "Refusé" ||
            (l.status === "Accepté" && l.dateFin < todayStr)
        )
        .sort((a, b) => b.dateFin.localeCompare(a.dateFin)),
    [leaves, todayStr]
  );

  // Filtered views
  const q = search.trim().toLowerCase();

  const filteredEmployees = exEmployees.filter((emp) => {
    if (q) {
      const hay = `${emp.id} ${emp.name} ${emp.cin} ${emp.poste} ${emp.site} ${emp.telephone} ${emp.motifSortie ?? ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (dateFrom && (!emp.dateSortie || emp.dateSortie < dateFrom)) return false;
    if (dateTo && (!emp.dateSortie || emp.dateSortie > dateTo)) return false;
    return true;
  });

  const filteredSites = exSites.filter((site) => {
    if (!q) return true;
    return `${site.name} ${site.client} ${site.address} ${site.manager}`
      .toLowerCase()
      .includes(q);
  });

  const filteredClients = exClients.filter((entry) => {
    if (!q) return true;
    const siteList = entry.inactiveSites
      .map((s) => `${s.name} ${s.address} ${s.manager}`)
      .join(" ");
    return `${entry.client} ${siteList}`.toLowerCase().includes(q);
  });

  const filteredContracts = archivedContracts.filter((contract) => {
    const emp = employees.find((e) => e.id === contract.employeeId);
    if (q) {
      const hay = `${emp?.name ?? ""} ${emp?.cin ?? ""} ${contract.type} ${contract.statut}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    const refDate = contract.dateFin || contract.dateDebut;
    if (dateFrom && refDate < dateFrom) return false;
    if (dateTo && refDate > dateTo) return false;
    return true;
  });

  const filteredLeaves = archivedLeaves.filter((leave) => {
    const emp = employees.find((e) => e.id === leave.employeeId);
    if (q) {
      const hay = `${emp?.name ?? ""} ${leave.type} ${leave.motif} ${leave.status} ${leave.commentaire}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (dateFrom && leave.dateFin < dateFrom) return false;
    if (dateTo && leave.dateDebut > dateTo) return false;
    return true;
  });

  const hasFilters = Boolean(search || dateFrom || dateTo);

  function resetFilters() {
    setSearch("");
    setDateFrom("");
    setDateTo("");
  }

  async function restoreEmployee(emp: Employee) {
    if (
      !window.confirm(
        `Réintégrer ${emp.name} dans la liste des employés actifs ?`
      )
    ) {
      return;
    }
    try {
      await onRestoreEmployee({
        ...emp,
        status: "Actif",
        dateSortie: "",
        motifSortie: "",
      });
      if (selectedEmployee?.id === emp.id) {
        setSelectedEmployee(null);
      }
    } catch (err) {
      alert(
        err instanceof Error ? err.message : "Erreur lors de la réintégration."
      );
    }
  }

  async function removeEmployee(emp: Employee) {
    if (
      !window.confirm(
        `Supprimer définitivement ${emp.name} et tout son historique ?`
      )
    ) {
      return;
    }
    try {
      await onDeleteEmployee(emp.id);
      if (selectedEmployee?.id === emp.id) {
        setSelectedEmployee(null);
      }
    } catch (err) {
      alert(
        err instanceof Error ? err.message : "Erreur lors de la suppression."
      );
    }
  }

  async function restoreSite(site: Site) {
    if (!window.confirm(`Réactiver le site "${site.name}" ?`)) {
      return;
    }
    try {
      await onRestoreSite({
        ...site,
        status: "Actif",
      });
    } catch (err) {
      alert(
        err instanceof Error ? err.message : "Erreur lors de la réactivation."
      );
    }
  }

  async function removeSite(site: Site) {
    const assigned = employees.filter((e) => e.site === site.name);
    if (assigned.length > 0) {
      alert(
        `Ce site contient encore ${assigned.length} employé(s) rattaché(s) (y compris archivés). Réaffectez-les ou supprimez-les d'abord.`
      );
      return;
    }
    if (!window.confirm(`Supprimer définitivement le site "${site.name}" ?`)) {
      return;
    }
    try {
      await onDeleteSite(site.id);
    } catch (err) {
      alert(
        err instanceof Error ? err.message : "Erreur lors de la suppression."
      );
    }
  }

  async function removeContract(id: string) {
    if (!window.confirm("Supprimer définitivement ce contrat archivé ?")) {
      return;
    }
    try {
      await onDeleteContract(id);
    } catch (err) {
      alert(
        err instanceof Error ? err.message : "Erreur lors de la suppression."
      );
    }
  }

  async function removeLeave(id: string) {
    if (!window.confirm("Supprimer définitivement cette demande archivée ?")) {
      return;
    }
    try {
      await onDeleteLeave(id);
    } catch (err) {
      alert(
        err instanceof Error ? err.message : "Erreur lors de la suppression."
      );
    }
  }

  return (
    <section className="panel archive-page">
      <div className="panel-header">
        <div>
          <h2>Archive &amp; Historique RH</h2>
          <p>
            Consultez, restaurez ou supprimez les ex-employés, ex-sites,
            ex-clients, contrats terminés et congés clôturés.
          </p>
        </div>
      </div>

      {/* Summary cards */}
      <div className="archive-stats">
        <button
          type="button"
          className={`archive-stat-card ${
            section === "employees" ? "active" : ""
          }`}
          onClick={() => setSection("employees")}
        >
          <span>Ex-employés</span>
          <strong>{exEmployees.length}</strong>
        </button>

        <button
          type="button"
          className={`archive-stat-card ${section === "sites" ? "active" : ""}`}
          onClick={() => setSection("sites")}
        >
          <span>Ex-sites</span>
          <strong>{exSites.length}</strong>
        </button>

        <button
          type="button"
          className={`archive-stat-card ${
            section === "clients" ? "active" : ""
          }`}
          onClick={() => setSection("clients")}
        >
          <span>Ex-clients</span>
          <strong>{exClients.length}</strong>
        </button>

        <button
          type="button"
          className={`archive-stat-card ${
            section === "contracts" ? "active" : ""
          }`}
          onClick={() => setSection("contracts")}
        >
          <span>Contrats archivés</span>
          <strong>{archivedContracts.length}</strong>
        </button>

        <button
          type="button"
          className={`archive-stat-card ${
            section === "leaves" ? "active" : ""
          }`}
          onClick={() => setSection("leaves")}
        >
          <span>Congés archivés</span>
          <strong>{archivedLeaves.length}</strong>
        </button>
      </div>

      {/* Filter Bar */}
      <div className="filter-bar">
        <label className="filter-field filter-search">
          Recherche dans l&apos;archive
          <input
            type="search"
            placeholder="Nom, CIN, site, client, motif..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>

        {(section === "employees" ||
          section === "contracts" ||
          section === "leaves") && (
          <>
            <label className="filter-field">
              Date du
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
              />
            </label>

            <label className="filter-field">
              Au
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
              />
            </label>
          </>
        )}

        <div className="filter-bar-actions">
          {hasFilters && (
            <button
              type="button"
              className="filter-reset-btn"
              onClick={resetFilters}
            >
              Réinitialiser
            </button>
          )}
        </div>
      </div>

      {/* 1. EX-EMPLOYÉS */}
      {section === "employees" && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Matricule</th>
                <th>Ex-employé</th>
                <th>Poste</th>
                <th>Dernier site</th>
                <th>Embauche</th>
                <th>Date de sortie</th>
                <th>Motif de sortie</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredEmployees.length === 0 ? (
                <tr>
                  <td colSpan={8} className="empty-table">
                    Aucun ex-employé archivé.
                  </td>
                </tr>
              ) : (
                filteredEmployees.map((emp) => (
                  <tr key={emp.id}>
                    <td>{emp.id.slice(0, 8)}</td>
                    <td>
                      <strong>{emp.name}</strong>
                      {emp.cin && (
                        <>
                          <br />
                          <small>CIN : {emp.cin}</small>
                        </>
                      )}
                    </td>
                    <td>{emp.poste || "—"}</td>
                    <td>{emp.site || "—"}</td>
                    <td>{emp.dateEmbauche || "—"}</td>
                    <td>
                      <span className="status-badge status-sorti">
                        {emp.dateSortie || "Sorti"}
                      </span>
                    </td>
                    <td>{emp.motifSortie || "—"}</td>
                    <td>
                      <div className="action-buttons">
                        <button
                          type="button"
                          className="details-button"
                          onClick={() => setSelectedEmployee(emp)}
                        >
                          Fiche
                        </button>
                        <button
                          type="button"
                          className="accept-button"
                          onClick={() => void restoreEmployee(emp)}
                        >
                          Réintégrer
                        </button>
                        <button
                          type="button"
                          className="delete-button"
                          onClick={() => void removeEmployee(emp)}
                        >
                          Supprimer
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* 2. EX-SITES */}
      {section === "sites" && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Ex-site</th>
                <th>Client</th>
                <th>Adresse</th>
                <th>Responsable</th>
                <th>Employés liés</th>
                <th>Statut</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredSites.length === 0 ? (
                <tr>
                  <td colSpan={7} className="empty-table">
                    Aucun site inactif dans l&apos;archive.
                  </td>
                </tr>
              ) : (
                filteredSites.map((site) => {
                  const linkedCount = employees.filter(
                    (e) => e.site === site.name
                  ).length;
                  return (
                    <tr key={site.id}>
                      <td>
                        <strong>{site.name}</strong>
                      </td>
                      <td>{site.client || "—"}</td>
                      <td>{site.address || "—"}</td>
                      <td>{site.manager || "—"}</td>
                      <td>{linkedCount}</td>
                      <td>
                        <span className="status-badge status-sorti">
                          Inactif
                        </span>
                      </td>
                      <td>
                        <div className="action-buttons">
                          <button
                            type="button"
                            className="accept-button"
                            onClick={() => void restoreSite(site)}
                          >
                            Réactiver
                          </button>
                          <button
                            type="button"
                            className="delete-button"
                            onClick={() => void removeSite(site)}
                          >
                            Supprimer
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* 3. EX-CLIENTS */}
      {section === "clients" && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Client</th>
                <th>Site(s) archivé(s)</th>
                <th>Adresse(s)</th>
                <th>Responsable(s)</th>
                <th>Statut client</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredClients.length === 0 ? (
                <tr>
                  <td colSpan={6} className="empty-table">
                    Aucun ex-client dans l&apos;archive.
                  </td>
                </tr>
              ) : (
                filteredClients.map((item) => (
                  <tr key={item.client}>
                    <td>
                      <strong>{item.client}</strong>
                    </td>
                    <td>
                      {item.inactiveSites.map((s) => s.name).join(", ")}
                    </td>
                    <td>
                      {item.inactiveSites
                        .map((s) => s.address)
                        .filter(Boolean)
                        .join(" · ") || "—"}
                    </td>
                    <td>
                      {item.inactiveSites
                        .map((s) => s.manager)
                        .filter(Boolean)
                        .join(", ") || "—"}
                    </td>
                    <td>
                      <span
                        className={`status-badge ${
                          item.hasOtherActiveSite
                            ? "status-other"
                            : "status-sorti"
                        }`}
                      >
                        {item.hasOtherActiveSite
                          ? "Autre site actif"
                          : "Ex-client"}
                      </span>
                    </td>
                    <td>
                      <div className="action-buttons">
                        {item.inactiveSites.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            className="accept-button"
                            onClick={() => void restoreSite(s)}
                          >
                            Réactiver {s.name}
                          </button>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* 4. CONTRATS ARCHIVÉS */}
      {section === "contracts" && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Employé</th>
                <th>Type</th>
                <th>Salaire</th>
                <th>Date début</th>
                <th>Date fin</th>
                <th>Statut</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredContracts.length === 0 ? (
                <tr>
                  <td colSpan={7} className="empty-table">
                    Aucun contrat terminé ou résilié.
                  </td>
                </tr>
              ) : (
                filteredContracts.map((contract) => {
                  const emp = employees.find(
                    (e) => e.id === contract.employeeId
                  );
                  const isExpired =
                    contract.statut === "Terminé" &&
                    Boolean(contract.dateFin) &&
                    contract.dateFin < todayStr;
                  return (
                    <tr key={contract.id}>
                      <td>
                        <strong>{emp?.name ?? "Employé supprimé"}</strong>
                        {emp?.status === "Sorti" && (
                          <span
                            className="status-badge status-sorti"
                            style={{ marginLeft: "6px" }}
                          >
                            Sorti
                          </span>
                        )}
                      </td>
                      <td>{contract.type}</td>
                      <td>{contract.salaire.toLocaleString("fr-FR")} DH</td>
                      <td>{contract.dateDebut}</td>
                      <td>{contract.dateFin || "—"}</td>
                      <td>
                        <span
                          className={`contrat-status ${
                            contract.statut === "Résilié" || isExpired
                              ? "status-cancelled"
                              : "status-finished"
                          }`}
                        >
                          {isExpired ? "Expiré" : contract.statut}
                        </span>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="delete-button"
                          onClick={() => void removeContract(contract.id)}
                        >
                          Supprimer
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* 5. CONGÉS ARCHIVÉS */}
      {section === "leaves" && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Employé</th>
                <th>Type</th>
                <th>Début</th>
                <th>Fin</th>
                <th>Motif</th>
                <th>Statut</th>
                <th>Commentaire RH</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredLeaves.length === 0 ? (
                <tr>
                  <td colSpan={8} className="empty-table">
                    Aucun congé clôturé ou refusé.
                  </td>
                </tr>
              ) : (
                filteredLeaves.map((leave) => {
                  const emp = employees.find((e) => e.id === leave.employeeId);
                  return (
                    <tr key={leave.id}>
                      <td>
                        <strong>{emp?.name ?? "Employé inconnu"}</strong>
                      </td>
                      <td>{leave.type}</td>
                      <td>{leave.dateDebut}</td>
                      <td>{leave.dateFin}</td>
                      <td>{leave.motif || "—"}</td>
                      <td>
                        <span
                          className={`status-badge ${
                            leave.status === "Accepté"
                              ? "status-actif"
                              : "status-sorti"
                          }`}
                        >
                          {leave.status === "Accepté" ? "Clôturé" : "Refusé"}
                        </span>
                      </td>
                      <td>{leave.commentaire || "—"}</td>
                      <td>
                        <button
                          type="button"
                          className="delete-button"
                          onClick={() => void removeLeave(leave.id)}
                        >
                          Supprimer
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Fiche Ex-Employé Modal */}
      {selectedEmployee && (
        <div
          className="password-modal-backdrop no-print"
          onClick={() => setSelectedEmployee(null)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="archive-emp-modal-title"
        >
          <section
            className="panel employee-details modal-dialog modal-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="details-header">
              <div>
                <h2 id="archive-emp-modal-title">{selectedEmployee.name}</h2>
                <p>
                  {selectedEmployee.poste || "Poste non renseigné"} ·{" "}
                  <strong>Archivé (Sorti)</strong>
                </p>
              </div>
              <div className="header-actions-group">
                <button
                  type="button"
                  className="accept-button"
                  onClick={() => void restoreEmployee(selectedEmployee)}
                >
                  Réintégrer
                </button>
                <button
                  type="button"
                  className="modal-close-button"
                  onClick={() => setSelectedEmployee(null)}
                  aria-label="Fermer"
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="details-grid">
              <div>
                <strong>CIN</strong>
                <span>{selectedEmployee.cin || "—"}</span>
              </div>
              <div>
                <strong>Téléphone</strong>
                <span>{selectedEmployee.telephone || "—"}</span>
              </div>
              <div>
                <strong>Dernier site</strong>
                <span>{selectedEmployee.site || "—"}</span>
              </div>
              <div>
                <strong>Date d&apos;embauche</strong>
                <span>{selectedEmployee.dateEmbauche || "—"}</span>
              </div>
              <div>
                <strong>Dernier salaire</strong>
                <span>{selectedEmployee.salaire} DH</span>
              </div>
              <div>
                <strong>Dernier contrat</strong>
                <span>{selectedEmployee.contrat || "—"}</span>
              </div>
              <div>
                <strong>Date de sortie</strong>
                <span>{selectedEmployee.dateSortie || "—"}</span>
              </div>
              <div>
                <strong>Adresse</strong>
                <span>{selectedEmployee.adresse || "—"}</span>
              </div>
              {selectedEmployee.motifSortie && (
                <div className="full-width">
                  <strong>Motif de sortie</strong>
                  <span>{selectedEmployee.motifSortie}</span>
                </div>
              )}
              {selectedEmployee.observations && (
                <div className="full-width">
                  <strong>Observations</strong>
                  <span>{selectedEmployee.observations}</span>
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </section>
  );
}
