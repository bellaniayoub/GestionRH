import { useState } from "react";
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

  const weekDates = getWeekDates(selectedDate);

  const dayEntries = records.filter((record) => record.date === selectedDate);

  const activeEmployees = employees.filter(
    (employee) => employee.status === "Actif"
  );

  function resetForm() {
    setEmployeeId("");
    setSite("");
    setStatus("Travail");
    setObservation("");
    setEditingId(null);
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
        ? dayEntries
        : records.filter((record) => weekDates.includes(record.date));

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
        <button type="button" onClick={() => void validatePlanning()}>
          Valider le planning du {formatDate(selectedDate)}
        </button>

        <button type="button" onClick={exportPlanningPDF}>
          Exporter PDF
        </button>
      </div>

      <div className="planning-form">
        <h3>{editingId ? "Modifier l'affectation" : "Nouvelle affectation"}</h3>

        <label>
          Employé
          <select
            value={employeeId}
            onChange={(e) => {
              const selectedEmployeeId = e.target.value;
              setEmployeeId(selectedEmployeeId);

              const employee = employees.find(
                (emp) => emp.id === selectedEmployeeId
              );

              if (employee?.site) {
                setSite(employee.site);
              }
            }}
          >
            <option value="">Choisir un employé</option>
            {activeEmployees.map((employee) => (
              <option key={employee.id} value={employee.id}>
                {employee.name} — {employee.id.slice(0, 8)}
              </option>
            ))}
          </select>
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
            Site
            <select value={site} onChange={(e) => setSite(e.target.value)}>
              <option value="">Choisir un site</option>
              {sites
                .filter((s) => s.status === "Actif")
                .map((s) => (
                  <option key={s.id} value={s.name}>
                    {s.name}
                  </option>
                ))}
            </select>
          </label>
        )}

        <label>
          Observation
          <input
            type="text"
            value={observation}
            onChange={(e) => setObservation(e.target.value)}
            placeholder="Observation facultative"
          />
        </label>

        <div className="planning-form-actions">
          <button type="button" onClick={() => void saveEntry()}>
            {editingId ? "Enregistrer les modifications" : "Ajouter"}
          </button>

          {editingId && (
            <button type="button" onClick={resetForm}>
              Annuler
            </button>
          )}
        </div>
      </div>

      {mode === "jour" && (
        <div className="table-wrap">
          <h3>Planning journalier — {formatDate(selectedDate)}</h3>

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
              {dayEntries.length === 0 ? (
                <tr>
                  <td colSpan={5} className="empty-table">
                    Aucune affectation pour cette date.
                  </td>
                </tr>
              ) : (
                dayEntries.map((entry) => {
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
              {activeEmployees.length === 0 ? (
                <tr>
                  <td colSpan={8} className="empty-table">
                    Aucun employé actif.
                  </td>
                </tr>
              ) : (
                activeEmployees.map((employee) => (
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
