import { useState } from "react";
import type { Attendance, Employee, Leave } from "./types";

export type { Attendance };

type Props = {
  employees: Employee[];
  records: Attendance[];
  leaves: Leave[];
  onSave: (record: Attendance) => Promise<void> | void;
  onDelete: (id: string) => Promise<void> | void;
};

const statuses: Attendance["status"][] = [
  "Présent",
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

function getCode(status?: Attendance["status"]) {
  if (status === "Présent") return "P";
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
    status === "Présent" &&
    employee.status === "Sorti" &&
    employee.dateSortie &&
    date > employee.dateSortie
  ) {
    return "Un employé sorti ne peut pas être déclaré présent après sa date de sortie.";
  }

  if (onLeave && status !== "Congé") {
    return `Impossible : ${employee.name} est en congé accepté le ${date}.`;
  }

  if (
    employee.status === "Congé" &&
    (status === "Présent" || status === "Absent")
  ) {
    return `Impossible : ${employee.name} a le statut Congé.`;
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

  const filteredEmployees = employees.filter((employee) =>
    `${employee.name} ${employee.site}`
      .toLowerCase()
      .includes(search.toLowerCase())
  );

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
    if (isOnAcceptedLeave(employee.id, date) || employee.status === "Congé") {
      return "Congé";
    }
    return undefined;
  }

  async function saveStatus(
    employee: Employee,
    date: string,
    status: Attendance["status"]
  ) {
    const onLeave = isOnAcceptedLeave(employee.id, date);
    const error = getEmployeeDateError(employee, date, status, onLeave);

    if (error) {
      alert(error);
      return;
    }

    const oldRecord = findRecord(employee.id, date);

    try {
      await onSave({
        id: oldRecord?.id ?? `PTR-${employee.id}-${date}-${Date.now()}`,
        employeeId: employee.id,
        date,
        status,
        entryTime: oldRecord?.entryTime ?? "",
        exitTime: oldRecord?.exitTime ?? "",
        overtime: oldRecord?.overtime ?? 0,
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
        const onLeave =
          isOnAcceptedLeave(employee.id, selectedDate) ||
          employee.status === "Congé";
        const targetStatus: Attendance["status"] = onLeave
          ? "Congé"
          : "Présent";
        const error = getEmployeeDateError(
          employee,
          selectedDate,
          targetStatus,
          isOnAcceptedLeave(employee.id, selectedDate)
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
                overtime: oldRecord?.overtime ?? 0,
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

  const totalPresent = monthRecords.filter(
    (record) => record.status === "Présent"
  ).length;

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
          <span>Présences</span>
          <h2>{totalPresent}</h2>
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

      <div className="pointage-legend">
        <span>
          <b className="p-code">P</b> Présent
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
            {filteredEmployees.map((employee) => (
              <tr key={employee.id}>
                <td className="sticky-name employee-name">{employee.name}</td>

                <td>{employee.site || "—"}</td>

                {days.map((day) => {
                  const date = getDate(day);
                  const effectiveStatus = getEffectiveStatus(employee, date);

                  return (
                    <td
                      key={day}
                      className={`matrix-cell ${
                        effectiveStatus === "Présent"
                          ? "cell-present"
                          : effectiveStatus === "Absent"
                          ? "cell-absent"
                          : effectiveStatus === "Repos"
                          ? "cell-rest"
                          : effectiveStatus === "Congé"
                          ? "cell-leave"
                          : ""
                      }`}
                    >
                      {getCode(effectiveStatus)}
                    </td>
                  );
                })}

                <td className="no-print">
                  <button
                    className="cancel-button"
                    onClick={() =>
                      setEditEmployee(
                        editEmployee === employee.id ? null : employee.id
                      )
                    }
                  >
                    {editEmployee === employee.id ? "Fermer" : "Modifier"}
                  </button>

                  {editEmployee === employee.id && (
                    <div className="employee-day-edit">
                      <label>
                        Jour
                        <select
                          value={selectedDate}
                          onChange={(event) =>
                            setSelectedDate(event.target.value)
                          }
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
                          value={
                            getEffectiveStatus(employee, selectedDate) ?? ""
                          }
                          disabled={isOnAcceptedLeave(
                            employee.id,
                            selectedDate
                          )}
                          onChange={(event) => {
                            const value = event.target.value;

                            if (!value) {
                              void removeStatus(employee, selectedDate);
                            } else {
                              void saveStatus(
                                employee,
                                selectedDate,
                                value as Attendance["status"]
                              );
                            }
                          }}
                        >
                          <option value="">Non renseigné</option>

                          {statuses.map((status) => (
                            <option key={status} value={status}>
                              {status}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {filteredEmployees.length === 0 && (
          <p className="empty-state">Aucun employé trouvé.</p>
        )}
      </div>

      <p className="pointage-footer">
        P = Présent | A = Absent | R = Repos | C = Congé | — = Non renseigné
      </p>

      <div className="no-print">
        <button className="add-button" onClick={printPDF}>
          Imprimer / Enregistrer en PDF
        </button>
      </div>
    </section>
  );
}
