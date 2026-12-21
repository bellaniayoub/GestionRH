import { useState } from "react";
import SearchableSelect from "./SearchableSelect";
import type {
  Attendance,
  Employee,
  Leave,
  PlanningEntry,
  Site,
} from "./types";

export type { PlanningEntry };

type Props = {
  employees: Employee[];
  sites: Site[];
  records: PlanningEntry[];
  attendance: Attendance[];
  leaves: Leave[];
  onSaveEntry: (entry: PlanningEntry, isEdit: boolean) => Promise<void> | void;
  onDeleteEntry: (id: string) => Promise<void> | void;
  onValidate: (date: string) => Promise<void> | void;
};

function formatDate(date: string) {
  if (!date) return "";
  const [year, month, day] = date.split("-");
  return `${day}/${month}/${year}`;
}

function getWeekDates(date: string) {
  const selected = new Date(`${date}T12:00:00`);
  const day = selected.getDay();
  const mondayOffset = day === 0 ? -6 : 1 - day;

  const monday = new Date(selected);
  monday.setDate(selected.getDate() + mondayOffset);

  return Array.from({ length: 7 }, (_, index) => {
    const current = new Date(monday);
    current.setDate(monday.getDate() + index);

    const year = current.getFullYear();
    const month = String(current.getMonth() + 1).padStart(2, "0");
    const dayNumber = String(current.getDate()).padStart(2, "0");

    return `${year}-${month}-${dayNumber}`;
  });
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

export default function Planning({
  employees,
  sites,
  records,
  attendance,
  leaves,
  onSaveEntry,
  onDeleteEntry,
  onValidate,
}: Props) {
  const [mode, setMode] = useState<"jour" | "semaine">("jour");
  const [selectedDate, setSelectedDate] = useState(
    () => new Date().toLocaleDateString("en-CA")
  );

  const [employeeId, setEmployeeId] = useState("");
  const [site, setSite] = useState("");
  const [status, setStatus] = useState<"Travail" | "Repos">("Travail");
  const [observation, setObservation] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);

  const [filterSearch, setFilterSearch] = useState("");
  const [filterEmployeeId, setFilterEmployeeId] = useState("");
  const [filterSite, setFilterSite] = useState("");
  const [filterEntryStatus, setFilterEntryStatus] = useState("");
  const [filterPoste, setFilterPoste] = useState("");

  const weekDates = getWeekDates(selectedDate);

  function isEmployeeExitedForDate(
    employee: Employee | undefined,
    dateStr: string
  ): boolean {
    if (!employee || employee.status !== "Sorti") return false;
    if (!employee.dateSortie) return true;
    return (
      dateStr.slice(0, 7) > employee.dateSortie.slice(0, 7) ||
      dateStr > employee.dateSortie
    );
  }

  const dayEntries = records.filter((record) => {
    if (record.date !== selectedDate) return false;
    const emp = employees.find((e) => e.id === record.employeeId);
    return !isEmployeeExitedForDate(emp, selectedDate);
  });

  const activeEmployees = employees.filter(
    (employee) =>
      employee.status === "Actif" &&
      !isEmployeeExitedForDate(employee, selectedDate)
  );

  const planningSites = Array.from(
    new Set([
      ...sites.map((s) => s.name.trim()).filter(Boolean),
      ...records.map((r) => r.site.trim()).filter(Boolean),
    ])
  ).sort((a, b) => a.localeCompare(b));

  const planningPostes = Array.from(
    new Set(employees.map((e) => e.poste.trim()).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));

  function matchesEntryFilters(entry: PlanningEntry) {
    const emp = employees.find((e) => e.id === entry.employeeId);
    const q = filterSearch.trim().toLowerCase();
    if (q) {
      const hay = `${emp?.name ?? ""} ${emp?.poste ?? ""} ${emp?.site ?? ""} ${entry.site} ${entry.status} ${entry.observation}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (filterEmployeeId && entry.employeeId !== filterEmployeeId) return false;
    if (filterSite === "__none__") {
      if (entry.site.trim() !== "") return false;
    } else if (filterSite && entry.site !== filterSite) {
      return false;
    }
    if (filterEntryStatus && entry.status !== filterEntryStatus) return false;
    if (filterPoste && emp?.poste !== filterPoste) return false;
    return true;
  }

  const filteredDayEntries = dayEntries.filter(matchesEntryFilters);

  const filteredWeekEmployees = activeEmployees.filter((emp) => {
    const weekEntriesForEmp = records.filter(
      (r) => r.employeeId === emp.id && weekDates.includes(r.date)
    );
    const q = filterSearch.trim().toLowerCase();
    if (q) {
      const obs = weekEntriesForEmp.map((r) => `${r.site} ${r.observation}`).join(" ");
      const hay = `${emp.name} ${emp.poste} ${emp.site} ${obs}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (filterEmployeeId && emp.id !== filterEmployeeId) return false;
    if (filterPoste && emp.poste !== filterPoste) return false;
    if (filterSite) {
      const hasMatchingSite = weekEntriesForEmp.some((r) =>
        filterSite === "__none__" ? r.site.trim() === "" : r.site === filterSite
      );
      if (!hasMatchingSite) return false;
    }
    if (filterEntryStatus) {
      const hasMatchingStatus = weekEntriesForEmp.some(
        (r) => r.status === filterEntryStatus
      );
      if (!hasMatchingStatus) return false;
    }
    return true;
  });

  const hasFilters = Boolean(
    filterSearch ||
      filterEmployeeId ||
      filterSite ||
      filterEntryStatus ||
      filterPoste
  );

  function resetFilters() {
    setFilterSearch("");
    setFilterEmployeeId("");
    setFilterSite("");
    setFilterEntryStatus("");
    setFilterPoste("");
  }

  function resetForm() {
    setEmployeeId("");
    setSite("");
    setStatus("Travail");
    setObservation("");
    setEditingId(null);
    setShowForm(false);
  }

  function openAdd() {
    setEmployeeId("");
    setSite("");
    setStatus("Travail");
    setObservation("");
    setEditingId(null);
    setShowForm(true);
  }

  async function saveEntry() {
    if (!employeeId) {
      alert("Veuillez sélectionner un employé.");
      return;
    }

    const employee = employees.find((e) => e.id === employeeId);

    if (!employee) {
      alert("Employé introuvable.");
      return;
    }

    if (isEmployeeExitedForDate(employee, selectedDate)) {
      alert(
        `${employee.name} est sorti(e) le ${employee.dateSortie || "—"} et ne peut pas être planifié(e) pour cette période.`
      );
      return;
    }

    const existingForEmployee = records.find(
      (record) =>
        record.employeeId === employeeId &&
        record.date === selectedDate &&
        record.id !== editingId
    );

    if (existingForEmployee) {
      alert("Cet employé possède déjà une affectation pour cette date.");
      return;
    }

    const employeeOnLeave = leaves.some(
      (leave) =>
        leave.employeeId === employeeId &&
        leave.status === "Accepté" &&
        selectedDate >= leave.dateDebut &&
        selectedDate <= leave.dateFin
    );

    if (employeeOnLeave && status === "Travail") {
      alert("Cet employé est en congé accepté durant cette période.");
      return;
    }

    if (status === "Travail" && !site) {
      alert("Veuillez sélectionner un site.");
      return;
    }

    const entry: PlanningEntry = {
      id: editingId ?? crypto.randomUUID(),
      employeeId,
      date: selectedDate,
      site: status === "Repos" ? "" : site,
      status,
      observation,
    };

    try {
      await onSaveEntry(entry, Boolean(editingId));
      resetForm();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Erreur lors de l'enregistrement.");
    }
  }

  function editEntry(entry: PlanningEntry) {
    setEditingId(entry.id);
    setEmployeeId(entry.employeeId);
    setSite(entry.site);
    setStatus(entry.status);
    setObservation(entry.observation);
    setShowForm(true);
  }

  async function deleteEntry(id: string) {
    if (!confirm("Voulez-vous supprimer cette affectation ?")) return;

    try {
      await onDeleteEntry(id);
      if (editingId === id) {
        resetForm();
      }
    } catch (err) {
      alert(err instanceof Error ? err.message : "Erreur lors de la suppression.");
    }
  }

  async function validatePlanning() {
    if (dayEntries.length === 0) {
      alert("Aucune affectation à valider pour cette journée.");
      return;
    }

    const alreadyPointed = dayEntries.filter((entry) =>
      attendance.some(
        (record) =>
          record.employeeId === entry.employeeId && record.date === selectedDate
      )
    );

    const message =
      alreadyPointed.length > 0
        ? `${alreadyPointed.length} employé(s) ont déjà un pointage. Les statuts seront mis à jour.\n\nConfirmer le transfert vers le Pointage ?`
        : `Confirmer le transfert du planning du ${formatDate(
            selectedDate
          )} vers le Pointage ?`;

    if (!confirm(message)) return;

    try {
      await onValidate(selectedDate);
      alert("Planning transmis au Pointage.");
    } catch (err) {
      alert(err instanceof Error ? err.message : "Erreur lors de la validation.");
    }
  }

  function exportPlanningPDF() {
    const entriesToPrint =
      mode === "jour"
        ? filteredDayEntries
        : records.filter((record) => {
            if (!weekDates.includes(record.date)) return false;
            const emp = employees.find((e) => e.id === record.employeeId);
            if (isEmployeeExitedForDate(emp, record.date)) return false;
            return matchesEntryFilters(record);
          });

    if (entriesToPrint.length === 0) {
      alert("Aucune affectation à exporter.");
      return;
    }

    const printWindow = window.open("", "_blank");

    if (!printWindow) {
      alert("Veuillez autoriser les fenêtres pop-up pour exporter le PDF.");
      return;
    }

    const rows = entriesToPrint
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((entry) => {
        const employee = employees.find((e) => e.id === entry.employeeId);

        return `
          <tr>
            <td>${escapeHtml(formatDate(entry.date))}</td>
            <td>${escapeHtml(employee?.name ?? "Employé inconnu")}</td>
            <td>${escapeHtml(entry.site || "—")}</td>
            <td>${escapeHtml(entry.status)}</td>
            <td>${escapeHtml(entry.observation || "—")}</td>
          </tr>
        `;
      })
      .join("");

    const title =
      mode === "jour"
        ? `Planning ${formatDate(selectedDate)}`
        : `Planning semaine ${formatDate(weekDates[0])} - ${formatDate(
            weekDates[6]
          )}`;

    printWindow.document.write(`
      <!DOCTYPE html>
      <html lang="fr">
      <head>
        <meta charset="UTF-8">
        <title>${escapeHtml(title)}</title>
        <style>
          body {
            font-family: Arial, sans-serif;
            padding: 25px;
            color: #222;
          }
          h1 {
            text-align: center;
            margin-bottom: 8px;
            color: #0f766e;
          }
          .date {
            text-align: center;
            margin-bottom: 25px;
            color: #555;
          }
          table {
            width: 100%;
            border-collapse: collapse;
          }
          th, td {
            border: 1px solid #ccc;
            padding: 10px;
            text-align: left;
          }
          th {
            background: #f0fdfa;
          }
          @media print {
            body { padding: 0; }
          }
        </style>
      </head>
      <body>
        <h1>Planning RH</h1>
        <div class="date">${escapeHtml(title)}</div>
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Employé</th>
              <th>Site</th>
              <th>Statut</th>
              <th>Observation</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
        <script>
          window.onload = function() {
            window.print();
          };
        </script>
      </body>
      </html>
    `);

    printWindow.document.close();
  }

  return (
    <section className="panel planning-panel">
      <div className="panel-header">
        <div>
          <h2>Planning du personnel</h2>
          <p>Organisation des affectations et des repos.</p>
        </div>

        <div className="planning-mode">
          <button
            type="button"
            className={mode === "jour" ? "active" : ""}
            onClick={() => setMode("jour")}
          >
            Journalier
          </button>

          <button
            type="button"
            className={mode === "semaine" ? "active" : ""}
            onClick={() => setMode("semaine")}
          >
            Hebdomadaire
          </button>
        </div>
      </div>

      <div className="planning-toolbar">
        <label>
          Date du planning
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => {
              setSelectedDate(e.target.value);
              resetForm();
            }}
          />
        </label>
      </div>

      <div className="planning-actions">
        <button type="button" onClick={openAdd}>
          + Nouvelle affectation
        </button>

        <button type="button" onClick={() => void validatePlanning()}>
          Valider le planning du {formatDate(selectedDate)}
        </button>

        <button type="button" onClick={exportPlanningPDF}>
          Exporter PDF
        </button>
      </div>

      {showForm && (
        <div
          className="password-modal-backdrop no-print"
          onClick={resetForm}
          role="dialog"
          aria-modal="true"
          aria-labelledby="planning-form-modal-title"
        >
          <section
            className="panel modal-dialog"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="password-modal-header">
              <h3 id="planning-form-modal-title">
                {editingId
                  ? `Modifier l'affectation — ${formatDate(selectedDate)}`
                  : `Nouvelle affectation — ${formatDate(selectedDate)}`}
              </h3>
              <button
                type="button"
                className="modal-close-button"
                onClick={resetForm}
                aria-label="Fermer"
              >
                ✕
              </button>
            </div>

            <div className="modal-form-grid">
              <label>
                Employé *
                <SearchableSelect
                  value={employeeId}
                  onChange={(selectedEmployeeId) => {
                    setEmployeeId(selectedEmployeeId);

                    const employee = employees.find(
                      (emp) => emp.id === selectedEmployeeId
                    );

                    if (employee?.site) {
                      setSite(employee.site);
                    }
                  }}
                  placeholder="Tapez un nom d'employé..."
                  options={activeEmployees.map((employee) => ({
                    value: employee.id,
                    label: employee.name,
                    sublabel: `${employee.poste}${employee.site ? ` · ${employee.site}` : ""}`,
                    keywords: `${employee.id} ${employee.cin} ${employee.poste} ${employee.site}`,
                  }))}
                />
              </label>

              <label>
                Statut
                <select
                  value={status}
                  onChange={(e) =>
                    setStatus(e.target.value as "Travail" | "Repos")
                  }
                >
                  <option value="Travail">Travail</option>
                  <option value="Repos">Repos</option>
                </select>
              </label>

              {status === "Travail" && (
                <label>
                  Site *
                  <SearchableSelect
                    value={site}
                    onChange={setSite}
                    placeholder="Tapez un nom de site..."
                    options={sites
                      .filter((s) => s.status === "Actif")
                      .map((s) => ({
                        value: s.name,
                        label: s.name,
                        sublabel: s.client || s.address || undefined,
                        keywords: `${s.client} ${s.address} ${s.manager}`,
                      }))}
                  />
                </label>
              )}

              <label className="full-width">
                Observation
                <input
                  type="text"
                  value={observation}
                  onChange={(e) => setObservation(e.target.value)}
                  placeholder="Observation facultative"
                />
              </label>
            </div>

            <div className="form-actions" style={{ marginTop: "18px" }}>
              <button
                type="button"
                className="secondary-button"
                onClick={resetForm}
              >
                Annuler
              </button>
              <button
                type="button"
                className="primary-button"
                onClick={() => void saveEntry()}
              >
                {editingId ? "Enregistrer les modifications" : "Ajouter"}
              </button>
            </div>
          </section>
        </div>
      )}

      {mode === "jour" && (
        <div className="table-wrap">
          <h3>Planning journalier — {formatDate(selectedDate)}</h3>

          <div className="filter-bar">
            <label className="filter-field filter-search">
              Recherche
              <input
                type="search"
                placeholder="Employé, poste, site, observation..."
                value={filterSearch}
                onChange={(e) => setFilterSearch(e.target.value)}
              />
            </label>

            <label className="filter-field">
              Employé
              <SearchableSelect
                value={filterEmployeeId}
                onChange={setFilterEmployeeId}
                placeholder="Tous les employés..."
                emptyOptionLabel="Tous les employés"
                options={employees.map((emp) => ({
                  value: emp.id,
                  label: emp.name,
                  sublabel: emp.poste || undefined,
                  keywords: `${emp.id} ${emp.cin} ${emp.poste} ${emp.site}`,
                }))}
              />
            </label>

            <label className="filter-field">
              Poste
              <select
                value={filterPoste}
                onChange={(e) => setFilterPoste(e.target.value)}
              >
                <option value="">Tous les postes</option>
                {planningPostes.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </label>

            <label className="filter-field">
              Site
              <SearchableSelect
                value={filterSite}
                onChange={setFilterSite}
                placeholder="Tous les sites..."
                emptyOptionLabel="Tous les sites"
                options={[
                  { value: "__none__", label: "Sans site (Repos)" },
                  ...planningSites.map((s) => ({ value: s, label: s })),
                ]}
              />
            </label>

            <label className="filter-field">
              Statut
              <select
                value={filterEntryStatus}
                onChange={(e) => setFilterEntryStatus(e.target.value)}
              >
                <option value="">Tous les statuts</option>
                <option value="Travail">Travail</option>
                <option value="Repos">Repos</option>
              </select>
            </label>

            <div className="filter-bar-actions">
              <span className="filter-count">
                {filteredDayEntries.length} / {dayEntries.length} affectation(s)
              </span>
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

          <table>
            <thead>
              <tr>
                <th>Employé</th>
                <th>Site</th>
                <th>Statut</th>
                <th>Observation</th>
                <th>Actions</th>
              </tr>
            </thead>

            <tbody>
              {filteredDayEntries.length === 0 ? (
                <tr>
                  <td colSpan={5} className="empty-table">
                    {dayEntries.length === 0
                      ? "Aucune affectation pour cette date."
                      : "Aucune affectation ne correspond aux filtres."}
                  </td>
                </tr>
              ) : (
                filteredDayEntries.map((entry) => {
                  const employee = employees.find(
                    (e) => e.id === entry.employeeId
                  );

                  return (
                    <tr key={entry.id}>
                      <td>{employee?.name ?? "Employé inconnu"}</td>
                      <td>{entry.site || "—"}</td>
                      <td>
                        <span
                          className={`status-badge ${
                            entry.status === "Travail"
                              ? "status-actif"
                              : "status-other"
                          }`}
                        >
                          {entry.status}
                        </span>
                      </td>
                      <td>{entry.observation || "—"}</td>
                      <td>
                        <div className="action-buttons">
                          <button
                            type="button"
                            className="edit-button"
                            onClick={() => editEntry(entry)}
                          >
                            Modifier
                          </button>
                          <button
                            type="button"
                            className="delete-button"
                            onClick={() => void deleteEntry(entry.id)}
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

      {mode === "semaine" && (
        <div className="table-wrap">
          <h3>Planning hebdomadaire</h3>

          <div className="filter-bar">
            <label className="filter-field filter-search">
              Recherche
              <input
                type="search"
                placeholder="Employé, poste, site, observation..."
                value={filterSearch}
                onChange={(e) => setFilterSearch(e.target.value)}
              />
            </label>

            <label className="filter-field">
              Employé
              <SearchableSelect
                value={filterEmployeeId}
                onChange={setFilterEmployeeId}
                placeholder="Tous les employés..."
                emptyOptionLabel="Tous les employés"
                options={activeEmployees.map((emp) => ({
                  value: emp.id,
                  label: emp.name,
                  sublabel: emp.poste || undefined,
                  keywords: `${emp.id} ${emp.cin} ${emp.poste} ${emp.site}`,
                }))}
              />
            </label>

            <label className="filter-field">
              Poste
              <select
                value={filterPoste}
                onChange={(e) => setFilterPoste(e.target.value)}
              >
                <option value="">Tous les postes</option>
                {planningPostes.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </label>

            <label className="filter-field">
              Site
              <SearchableSelect
                value={filterSite}
                onChange={setFilterSite}
                placeholder="Tous les sites..."
                emptyOptionLabel="Tous les sites"
                options={[
                  { value: "__none__", label: "Sans site (Repos)" },
                  ...planningSites.map((s) => ({ value: s, label: s })),
                ]}
              />
            </label>

            <label className="filter-field">
              Statut
              <select
                value={filterEntryStatus}
                onChange={(e) => setFilterEntryStatus(e.target.value)}
              >
                <option value="">Tous les statuts</option>
                <option value="Travail">Travail</option>
                <option value="Repos">Repos</option>
              </select>
            </label>

            <div className="filter-bar-actions">
              <span className="filter-count">
                {filteredWeekEmployees.length} / {activeEmployees.length} employé(s)
              </span>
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

          <table>
            <thead>
              <tr>
                <th>Employé</th>
                {weekDates.map((date) => (
                  <th key={date}>{formatDate(date)}</th>
                ))}
              </tr>
            </thead>

            <tbody>
              {filteredWeekEmployees.length === 0 ? (
                <tr>
                  <td colSpan={8} className="empty-table">
                    {activeEmployees.length === 0
                      ? "Aucun employé actif."
                      : "Aucun employé ne correspond aux filtres."}
                  </td>
                </tr>
              ) : (
                filteredWeekEmployees.map((employee) => (
                  <tr key={employee.id}>
                    <td>
                      <strong>{employee.name}</strong>
                    </td>

                    {weekDates.map((date) => {
                      const entry = records.find(
                        (record) =>
                          record.employeeId === employee.id &&
                          record.date === date
                      );

                      return (
                        <td key={date}>
                          {entry ? (
                            <>
                              <strong>{entry.status}</strong>
                              {entry.site && (
                                <>
                                  <br />
                                  <small>{entry.site}</small>
                                </>
                              )}
                              <br />
                              <button
                                type="button"
                                className="edit-button"
                                style={{ marginTop: "6px" }}
                                onClick={() => {
                                  setSelectedDate(date);
                                  editEntry(entry);
                                }}
                              >
                                Modifier
                              </button>
                            </>
                          ) : (
                            "—"
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
