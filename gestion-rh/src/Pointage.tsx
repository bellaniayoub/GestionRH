import { useState } from "react";
import SearchableSelect from "./SearchableSelect";
import type { Attendance, Employee, Leave } from "./types";

export type { Attendance };

export function getWorkedDayValue(
  record: Pick<Attendance, "status" | "overtime">
): number {
  const base =
    record.status === "Présent"
      ? 1
      : record.status === "Demi-shift"
      ? 0.5
      : 0;
  const extra =
    record.status === "Présent" || record.status === "Demi-shift"
      ? Number(record.overtime) || 0
      : 0;
  return base + extra;
}

type Props = {
  employees: Employee[];
  records: Attendance[];
  leaves: Leave[];
  onSave: (record: Attendance) => Promise<void> | void;
  onDelete: (id: string) => Promise<void> | void;
};

const statuses: Attendance["status"][] = [
  "Présent",
  "Demi-shift",
  "Absent",
  "Repos",
  "Congé",
];

function getToday() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
    2,
    "0"
  )}-${String(now.getDate()).padStart(2, "0")}`;
}

function getCode(status?: Attendance["status"], overtime = 0) {
  if (status === "Présent") {
    if (overtime >= 1) return "P+S";
    if (overtime >= 0.5) return "P+½";
    return "P";
  }
  if (status === "Demi-shift") {
    if (overtime >= 1) return "½+S";
    if (overtime >= 0.5) return "½+½";
    return "½";
  }
  if (status === "Absent") return "A";
  if (status === "Repos") return "R";
  if (status === "Congé") return "C";
  return "—";
}

function getEmployeeDateError(
  employee: Employee,
  date: string,
  status: Attendance["status"],
  onLeave: boolean
) {
  if (employee.dateEmbauche && date < employee.dateEmbauche) {
    return `Impossible : ${employee.name} n'a pas encore commencé son travail. Date d'embauche : ${employee.dateEmbauche}`;
  }

  if (employee.dateSortie && date > employee.dateSortie) {
    return `Impossible : ${employee.name} a quitté l'entreprise le ${employee.dateSortie}.`;
  }

  if (employee.status === "Sorti" && !employee.dateSortie) {
    return `Impossible : ${employee.name} est marqué comme sorti, mais sa date de sortie n'est pas renseignée.`;
  }

  if (
    (status === "Présent" || status === "Demi-shift") &&
    employee.status === "Sorti" &&
    employee.dateSortie &&
    date > employee.dateSortie
  ) {
    return "Un employé sorti ne peut pas être déclaré présent après sa date de sortie.";
  }

  if (onLeave && status !== "Congé") {
    return `Impossible : ${employee.name} est en congé accepté le ${date}.`;
  }

  return "";
}

export default function Pointage({
  employees,
  records,
  leaves,
  onSave,
  onDelete,
}: Props) {
  const [month, setMonth] = useState(() => getToday().slice(0, 7));
  const [selectedDate, setSelectedDate] = useState(() => getToday());
  const [search, setSearch] = useState("");
  const [filterSite, setFilterSite] = useState("");
  const [filterPoste, setFilterPoste] = useState("");
  const [filterContrat, setFilterContrat] = useState("");
  const [filterEmpStatus, setFilterEmpStatus] = useState("");
  const [filterDayStatus, setFilterDayStatus] = useState("");
  const [editEmployee, setEditEmployee] = useState<string | null>(null);

  const activeEmployees = employees.filter(
    (employee) => employee.status !== "Sorti"
  );

  const monthRecords = records.filter((record) =>
    record.date.startsWith(month)
  );

  const daysInMonth = new Date(
    Number(month.slice(0, 4)),
    Number(month.slice(5, 7)),
    0
  ).getDate();

  const days = Array.from({ length: daysInMonth }, (_, index) => index + 1);

  const siteOptions = Array.from(
    new Set(employees.map((e) => e.site.trim()).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));

  const posteOptions = Array.from(
    new Set(employees.map((e) => e.poste.trim()).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));

  const contratOptions = Array.from(
    new Set([
      "ANAPEC",
      "CDD",
      "CDI",
      "Sans contrat",
      ...employees.map((e) => (e.contrat || "Sans contrat").trim()),
    ])
  );

  function getDisplayEmpStatus(employee: Employee) {
    if (employee.status === "Sorti") return "Sorti";
    if (isOnAcceptedLeave(employee.id, selectedDate)) return "Congé";
    return employee.status;
  }

  const filteredEmployees = employees.filter((employee) => {
    if (employee.status === "Sorti") {
      if (!employee.dateSortie || employee.dateSortie.slice(0, 7) < month) {
        return false;
      }
    }

    const q = search.trim().toLowerCase();
    if (q) {
      const notes = monthRecords
        .filter((r) => r.employeeId === employee.id && r.note)
        .map((r) => r.note)
        .join(" ");
      const hay = `${employee.id} ${employee.name} ${employee.cin} ${employee.poste} ${employee.site} ${employee.contrat} ${notes}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }

    if (filterSite === "__none__") {
      if (employee.site.trim() !== "") return false;
    } else if (filterSite && employee.site !== filterSite) {
      return false;
    }

    if (filterPoste && employee.poste !== filterPoste) return false;

    if (filterContrat && (employee.contrat || "Sans contrat") !== filterContrat) {
      return false;
    }

    if (filterEmpStatus && getDisplayEmpStatus(employee) !== filterEmpStatus) {
      return false;
    }

    if (filterDayStatus) {
      const rec = findRecord(employee.id, selectedDate);
      const eff = getEffectiveStatus(employee, selectedDate);
      if (filterDayStatus === "__empty__") {
        if (eff !== undefined) return false;
      } else if (filterDayStatus === "__overtime__") {
        if (!rec || Number(rec.overtime) <= 0) return false;
      } else if (eff !== filterDayStatus) {
        return false;
      }
    }

    return true;
  });

  const hasFilters = Boolean(
    search ||
      filterSite ||
      filterPoste ||
      filterContrat ||
      filterEmpStatus ||
      filterDayStatus
  );

  function resetFilters() {
    setSearch("");
    setFilterSite("");
    setFilterPoste("");
    setFilterContrat("");
    setFilterEmpStatus("");
    setFilterDayStatus("");
  }

  function getDate(day: number) {
    return `${month}-${String(day).padStart(2, "0")}`;
  }

  function findRecord(employeeId: string, date: string) {
    return records.find(
      (record) => record.employeeId === employeeId && record.date === date
    );
  }

  function isOnAcceptedLeave(employeeId: string, date: string) {
    return leaves.some(
      (leave) =>
        leave.employeeId === employeeId &&
        leave.status === "Accepté" &&
        leave.dateDebut <= date &&
        leave.dateFin >= date
    );
  }

  function getEffectiveStatus(
    employee: Employee,
    date: string
  ): Attendance["status"] | undefined {
    const record = findRecord(employee.id, date);
    if (record) return record.status;
    if (isOnAcceptedLeave(employee.id, date)) {
      return "Congé";
    }
    return undefined;
  }

  async function saveStatus(
    employee: Employee,
    date: string,
    status: Attendance["status"],
    overtimeOverride?: number
  ) {
    const onLeave = isOnAcceptedLeave(employee.id, date);
    const error = getEmployeeDateError(employee, date, status, onLeave);

    if (error) {
      alert(error);
      return;
    }

    const oldRecord = findRecord(employee.id, date);
    const supportsShift = status === "Présent" || status === "Demi-shift";
    const nextOvertime = supportsShift
      ? overtimeOverride ?? oldRecord?.overtime ?? 0
      : 0;

    try {
      await onSave({
        id: oldRecord?.id ?? `PTR-${employee.id}-${date}-${Date.now()}`,
        employeeId: employee.id,
        date,
        status,
        entryTime: oldRecord?.entryTime ?? "",
        exitTime: oldRecord?.exitTime ?? "",
        overtime: nextOvertime,
        note: oldRecord?.note ?? "",
      });
    } catch (err) {
      alert(err instanceof Error ? err.message : "Erreur lors du pointage.");
    }
  }

  async function removeStatus(employee: Employee, date: string) {
    if (isOnAcceptedLeave(employee.id, date)) {
      alert(
        `${employee.name} a un congé accepté le ${date}. Gérez-le depuis le module Congés.`
      );
      return;
    }

    const oldRecord = findRecord(employee.id, date);

    if (oldRecord) {
      try {
        await onDelete(oldRecord.id);
      } catch (err) {
        alert(
          err instanceof Error ? err.message : "Erreur lors de la suppression."
        );
      }
    }
  }

  async function markAllPresent() {
    if (!selectedDate.startsWith(month)) {
      alert("La date doit appartenir au mois sélectionné.");
      return;
    }

    if (
      !window.confirm(
        `Pointer les employés actifs comme présents (et ceux en congé avec C) le ${selectedDate} ?`
      )
    ) {
      return;
    }

    try {
      const tasks: Promise<void>[] = [];

      activeEmployees.forEach((employee) => {
        const onLeave = isOnAcceptedLeave(employee.id, selectedDate);
        const targetStatus: Attendance["status"] = onLeave
          ? "Congé"
          : "Présent";
        const error = getEmployeeDateError(
          employee,
          selectedDate,
          targetStatus,
          onLeave
        );

        if (!error) {
          const oldRecord = findRecord(employee.id, selectedDate);
          tasks.push(
            Promise.resolve(
              onSave({
                id:
                  oldRecord?.id ??
                  `PTR-${employee.id}-${selectedDate}-${Date.now()}`,
                employeeId: employee.id,
                date: selectedDate,
                status: targetStatus,
                entryTime: oldRecord?.entryTime ?? "",
                exitTime: oldRecord?.exitTime ?? "",
                overtime:
                  targetStatus === "Présent" ? oldRecord?.overtime ?? 0 : 0,
                note:
                  targetStatus === "Congé"
                    ? oldRecord?.note || "Congé"
                    : oldRecord?.note ?? "",
              })
            )
          );
        }
      });

      await Promise.all(tasks);
      alert("Pointage collectif terminé.");
    } catch (err) {
      alert(
        err instanceof Error
          ? err.message
          : "Erreur lors du pointage collectif."
      );
    }
  }

  function printPDF() {
    window.print();
  }

  const totalWorkedDays = Number(
    monthRecords
      .reduce((sum, record) => sum + getWorkedDayValue(record), 0)
      .toFixed(1)
  );

  const totalAbsent = monthRecords.filter(
    (record) => record.status === "Absent"
  ).length;

  const totalRest = monthRecords.filter(
    (record) => record.status === "Repos"
  ).length;

  const totalLeave = monthRecords.filter(
    (record) => record.status === "Congé"
  ).length;

  return (
    <section className="panel pointage-page">
      <div className="panel-header no-print">
        <div>
          <h2>Pointage mensuel</h2>
          <p>
            {monthRecords.length} enregistrements pour {month}
          </p>
        </div>

        <button className="add-button" onClick={printPDF}>
          Exporter PDF
        </button>
      </div>

      <section className="stats attendance-stats no-print">
        <div className="stat-card">
          <span>Jours travaillés</span>
          <h2>{totalWorkedDays}</h2>
        </div>

        <div className="stat-card">
          <span>Absences</span>
          <h2>{totalAbsent}</h2>
        </div>

        <div className="stat-card">
          <span>Repos</span>
          <h2>{totalRest}</h2>
        </div>

        <div className="stat-card">
          <span>Congés</span>
          <h2>{totalLeave}</h2>
        </div>
      </section>

      <div className="pointage-toolbar no-print">
        <label>
          Mois
          <input
            type="month"
            value={month}
            onChange={(event) => {
              const value = event.target.value;
              setMonth(value);
              setSelectedDate(`${value}-01`);
            }}
          />
        </label>

        <label>
          Date à pointer
          <input
            type="date"
            value={selectedDate}
            min={`${month}-01`}
            max={`${month}-${String(daysInMonth).padStart(2, "0")}`}
            onChange={(event) => setSelectedDate(event.target.value)}
          />
        </label>

        <input
          type="search"
          placeholder="Rechercher employé ou site..."
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />

        <button className="add-button" onClick={() => void markAllPresent()}>
          Tous présents
        </button>
      </div>

      <div className="filter-bar no-print">
        <label className="filter-field">
          Site
          <SearchableSelect
            value={filterSite}
            onChange={setFilterSite}
            placeholder="Tous les sites..."
            emptyOptionLabel="Tous les sites"
            options={[
              { value: "__none__", label: "Sans site" },
              ...siteOptions.map((s) => ({ value: s, label: s })),
            ]}
          />
        </label>

        <label className="filter-field">
          Poste
          <select
            value={filterPoste}
            onChange={(e) => setFilterPoste(e.target.value)}
          >
            <option value="">Tous les postes</option>
            {posteOptions.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </label>

        <label className="filter-field">
          Contrat
          <select
            value={filterContrat}
            onChange={(e) => setFilterContrat(e.target.value)}
          >
            <option value="">Tous les contrats</option>
            {contratOptions.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>

        <label className="filter-field">
          Statut employé ({selectedDate})
          <select
            value={filterEmpStatus}
            onChange={(e) => setFilterEmpStatus(e.target.value)}
          >
            <option value="">Tous les statuts</option>
            <option value="Actif">Actif</option>
            <option value="Congé">Congé</option>
            <option value="Suspendu">Suspendu</option>
            <option value="Sorti">Sorti</option>
          </select>
        </label>

        <label className="filter-field">
          Pointage du {selectedDate}
          <select
            value={filterDayStatus}
            onChange={(e) => setFilterDayStatus(e.target.value)}
          >
            <option value="">Tous</option>
            <option value="Présent">Présent (P)</option>
            <option value="Demi-shift">Demi-shift (½)</option>
            <option value="__overtime__">Avec shift suppl.</option>
            <option value="Absent">Absent (A)</option>
            <option value="Repos">Repos (R)</option>
            <option value="Congé">Congé (C)</option>
            <option value="__empty__">Non renseigné (—)</option>
          </select>
        </label>

        <div className="filter-bar-actions">
          <span className="filter-count">
            {filteredEmployees.length} / {employees.length} employé(s)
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

      <div className="pointage-legend">
        <span>
          <b className="p-code">P</b> Présent (1j)
        </span>
        <span>
          <b className="d-code">½</b> Demi-shift (0.5j)
        </span>
        <span>
          <b className="s-code">P+½ / P+S</b> Shift suppl. (+0.5 / +1j)
        </span>
        <span>
          <b className="a-code">A</b> Absent
        </span>
        <span>
          <b className="r-code">R</b> Repos
        </span>
        <span>
          <b className="c-code">C</b> Congé
        </span>
        <span>— Non renseigné</span>
      </div>

      <h3 className="print-title">État de pointage — {month}</h3>

      <div className="table-wrap pointage-matrix">
        <table>
          <thead>
            <tr>
              <th className="sticky-name">Employé</th>
              <th>Site</th>

              {days.map((day) => (
                <th key={day}>{day}</th>
              ))}

              <th className="no-print">Modifier</th>
            </tr>
          </thead>

          <tbody>
            {filteredEmployees.map((employee) => {
              return (
                <tr key={employee.id}>
                  <td className="sticky-name employee-name">{employee.name}</td>

                  <td>{employee.site || "—"}</td>

                  {days.map((day) => {
                    const date = getDate(day);
                    const record = findRecord(employee.id, date);
                    const effectiveStatus = getEffectiveStatus(employee, date);
                    const overtime = record?.overtime ?? 0;

                    return (
                      <td
                        key={day}
                        className={`matrix-cell ${
                          (effectiveStatus === "Présent" ||
                            effectiveStatus === "Demi-shift") &&
                          overtime > 0
                            ? "cell-shift"
                            : effectiveStatus === "Présent"
                            ? "cell-present"
                            : effectiveStatus === "Demi-shift"
                            ? "cell-half"
                            : effectiveStatus === "Absent"
                            ? "cell-absent"
                            : effectiveStatus === "Repos"
                            ? "cell-rest"
                            : effectiveStatus === "Congé"
                            ? "cell-leave"
                            : ""
                        }`}
                      >
                        {getCode(effectiveStatus, overtime)}
                      </td>
                    );
                  })}

                  <td className="no-print">
                    <button
                      type="button"
                      className="cancel-button"
                      onClick={() => setEditEmployee(employee.id)}
                    >
                      Modifier
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {filteredEmployees.length === 0 && (
          <p className="empty-state">Aucun employé trouvé.</p>
        )}
      </div>

      {(() => {
        const editedEmployeeObj = editEmployee
          ? employees.find((e) => e.id === editEmployee) ?? null
          : null;
        if (!editedEmployeeObj) return null;

        const modalRecord = findRecord(editedEmployeeObj.id, selectedDate);
        const modalStatus = getEffectiveStatus(editedEmployeeObj, selectedDate);
        const modalCanEditShift =
          modalStatus === "Présent" || modalStatus === "Demi-shift";

        return (
          <div
            className="password-modal-backdrop no-print"
            onClick={() => setEditEmployee(null)}
            role="dialog"
            aria-modal="true"
            aria-labelledby="pointage-edit-modal-title"
          >
            <section
              className="panel modal-dialog modal-sm"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="password-modal-header">
                <div>
                  <h3 id="pointage-edit-modal-title">
                    Pointage — {editedEmployeeObj.name}
                  </h3>
                  <p className="import-subtitle">
                    {editedEmployeeObj.poste}
                    {editedEmployeeObj.site ? ` · ${editedEmployeeObj.site}` : ""}
                  </p>
                </div>
                <button
                  type="button"
                  className="modal-close-button"
                  onClick={() => setEditEmployee(null)}
                  aria-label="Fermer"
                >
                  ✕
                </button>
              </div>

              <div className="pointage-modal-fields">
                <label>
                  Jour
                  <select
                    value={selectedDate}
                    onChange={(event) => setSelectedDate(event.target.value)}
                  >
                    {days.map((day) => {
                      const date = getDate(day);
                      return (
                        <option key={date} value={date}>
                          {date}
                        </option>
                      );
                    })}
                  </select>
                </label>

                <label>
                  Statut
                  <select
                    value={modalStatus ?? ""}
                    disabled={isOnAcceptedLeave(
                      editedEmployeeObj.id,
                      selectedDate
                    )}
                    onChange={(event) => {
                      const value = event.target.value;
                      if (!value) {
                        void removeStatus(editedEmployeeObj, selectedDate);
                      } else {
                        void saveStatus(
                          editedEmployeeObj,
                          selectedDate,
                          value as Attendance["status"]
                        );
                      }
                    }}
                  >
                    <option value="">Non renseigné</option>
                    {statuses.map((status) => (
                      <option key={status} value={status}>
                        {status === "Présent"
                          ? "Présent (1j)"
                          : status === "Demi-shift"
                          ? "Demi-shift (0.5j)"
                          : status}
                      </option>
                    ))}
                  </select>
                </label>

                {modalCanEditShift && (
                  <label>
                    Shift suppl.
                    <select
                      value={String(modalRecord?.overtime ?? 0)}
                      onChange={(event) => {
                        const extra = Number(event.target.value);
                        void saveStatus(
                          editedEmployeeObj,
                          selectedDate,
                          modalStatus,
                          extra
                        );
                      }}
                    >
                      <option value="0">Aucun (+0)</option>
                      <option value="0.5">Demi-shift (+0.5j)</option>
                      <option value="1">Shift (+1j)</option>
                    </select>
                  </label>
                )}
              </div>

              <div className="form-actions" style={{ marginTop: "18px" }}>
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => setEditEmployee(null)}
                >
                  Fermer
                </button>
              </div>
            </section>
          </div>
        );
      })()}

      <p className="pointage-footer">
        P = Présent (1j) | ½ = Demi-shift (0.5j) | P+½ / P+S = Shift suppl. | A
        = Absent | R = Repos | C = Congé | — = Non renseigné
      </p>

      <div className="no-print">
        <button className="add-button" onClick={printPDF}>
          Imprimer / Enregistrer en PDF
        </button>
      </div>
    </section>
  );
}
