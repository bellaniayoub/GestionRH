import { useState } from "react";
import { getWorkedDayValue } from "./Pointage";
import type { Attendance, Employee, Remise } from "./types";

type Props = {
  employees: Employee[];
  attendance: Attendance[];
  remises: Remise[];
  onAddRemise: (remise: Remise) => Promise<void> | void;
  onDeleteRemise: (id: string) => Promise<void> | void;
};

export default function Paie({
  employees,
  attendance,
  remises,
  onAddRemise,
  onDeleteRemise,
}: Props) {
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [useRemises, setUseRemises] = useState(false);

  const [employeeId, setEmployeeId] = useState("");
  const [type, setType] = useState("Avance");
  const [motif, setMotif] = useState("");
  const [montant, setMontant] = useState("");

  const employeesForMonth = employees.filter((employee) => {
    if (employee.status !== "Sorti") return true;
    const hasMonthAttendance = attendance.some(
      (record) =>
        record.employeeId === employee.id && record.date.startsWith(month)
    );
    if (hasMonthAttendance) return true;
    if (!employee.dateSortie) return true;
    return employee.dateSortie.slice(0, 7) >= month;
  });

  const payroll = employeesForMonth.map((employee) => {
    const baseSalary = Number(employee.salaire) || 0;
    const dailySalary = baseSalary / 26;

    const monthAttendance = attendance.filter(
      (record) =>
        record.employeeId === employee.id && record.date.startsWith(month)
    );

    const workedDays = Number(
      monthAttendance
        .reduce((sum, record) => sum + getWorkedDayValue(record), 0)
        .toFixed(2)
    );

    const reposDays = new Set(
      monthAttendance
        .filter((record) => record.status === "Repos")
        .map((record) => record.date)
    ).size;

    const calculatedSalary = workedDays * dailySalary;

    const employeeRemises = remises
      .filter((remise) => remise.employeeId === employee.id)
      .reduce((sum, remise) => sum + remise.montant, 0);

    const totalRemises = useRemises ? employeeRemises : 0;

    const netSalary = Math.max(0, calculatedSalary - totalRemises);

    const contractType = (employee.contrat || "").trim();

    const hasContract =
      contractType !== "" &&
      !contractType.toLowerCase().includes("sans contrat");

    return {
      ...employee,
      contractType: contractType || "Sans contrat",
      hasContract,
      baseSalary,
      dailySalary,
      workedDays,
      reposDays,
      calculatedSalary,
      totalRemises,
      netSalary,
    };
  });

  const contractedEmployees = payroll.filter(
    (employee) => employee.hasContract
  );

  const nonContractedEmployees = payroll.filter(
    (employee) => !employee.hasContract
  );

  const totalBrut = payroll.reduce(
    (sum, employee) => sum + employee.calculatedSalary,
    0
  );

  const totalRemises = payroll.reduce(
    (sum, employee) => sum + employee.totalRemises,
    0
  );

  const totalNet = payroll.reduce(
    (sum, employee) => sum + employee.netSalary,
    0
  );

  async function ajouterRemise() {
    if (!employeeId || !motif.trim() || Number(montant) <= 0) {
      alert("Veuillez remplir tous les champs correctement.");
      return;
    }

    const nouvelleRemise: Remise = {
      id: crypto.randomUUID(),
      employeeId,
      type,
      motif,
      montant: Number(montant),
    };

    try {
      await onAddRemise(nouvelleRemise);
      setMotif("");
      setMontant("");
    } catch (err) {
      alert(err instanceof Error ? err.message : "Erreur lors de l'ajout.");
    }
  }

  async function supprimerRemise(id: string) {
    try {
      await onDeleteRemise(id);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Erreur lors de la suppression.");
    }
  }

  const formatDH = (value: number) =>
    value.toLocaleString("fr-MA", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }) + " DH";

  const monthLabel = new Date(month + "-01").toLocaleDateString("fr-FR", {
    month: "long",
    year: "numeric",
  });

  return (
    <section className="panel paie-panel">
      <div className="paie-screen no-print">
        <h2>Gestion de la Paie</h2>

        <label>
          Mois de paie :
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
          />
        </label>

        <div className="paie-summary">
          <div>
            <span>Total salaires calculés</span>
            <strong>{formatDH(totalBrut)}</strong>
          </div>

          <div>
            <span>Total remises</span>
            <strong>{formatDH(totalRemises)}</strong>
          </div>

          <div>
            <span>Total net à payer</span>
            <strong>{formatDH(totalNet)}</strong>
          </div>
        </div>

        <hr />

        <h3>Remises et retenues</h3>

        <label className="remise-toggle">
          <input
            type="checkbox"
            checked={useRemises}
            onChange={(e) => setUseRemises(e.target.checked)}
          />
          Appliquer les remises sur les salaires
        </label>

        <p>
          Vous pouvez enregistrer les remises et choisir de les appliquer ou non
          au calcul du salaire net.
        </p>

        <div className="remise-form">
          <select
            value={employeeId}
            onChange={(e) => setEmployeeId(e.target.value)}
          >
            <option value="">Choisir un employé</option>
            {employeesForMonth.map((employee) => (
              <option key={employee.id} value={employee.id}>
                {employee.name}
              </option>
            ))}
          </select>

          <select value={type} onChange={(e) => setType(e.target.value)}>
            <option>Avance</option>
            <option>Perte de tenue</option>
            <option>Retenue financière</option>
            <option>Autre</option>
          </select>

          <input
            placeholder="Motif"
            value={motif}
            onChange={(e) => setMotif(e.target.value)}
          />

          <input
            type="number"
            min="0"
            placeholder="Montant DH"
            value={montant}
            onChange={(e) => setMontant(e.target.value)}
          />

          <button type="button" onClick={() => void ajouterRemise()}>
            Ajouter remise
          </button>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Employé</th>
                <th>Type</th>
                <th>Motif</th>
                <th>Montant</th>
                <th>Action</th>
              </tr>
            </thead>

            <tbody>
              {remises.map((remise) => {
                const employee = employees.find(
                  (item) => item.id === remise.employeeId
                );

                return (
                  <tr key={remise.id}>
                    <td>
                      <strong>{employee?.name ?? "Employé inconnu"}</strong>
                    </td>
                    <td>{remise.type}</td>
                    <td>{remise.motif}</td>
                    <td>{formatDH(remise.montant)}</td>
                    <td>
                      <button
                        type="button"
                        className="delete-button"
                        onClick={() => void supprimerRemise(remise.id)}
                      >
                        Supprimer
                      </button>
                    </td>
                  </tr>
                );
              })}

              {remises.length === 0 && (
                <tr>
                  <td colSpan={5} className="empty-table">
                    Aucune remise enregistrée
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <hr />

        <h3>Récapitulatif des salaires</h3>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Employé</th>
                <th>Salaire base</th>
                <th>Jours travaillés</th>
                <th>Salaire calculé</th>
                <th>Remises</th>
                <th>Net à payer</th>
              </tr>
            </thead>

            <tbody>
              {payroll.map((employee) => (
                <tr key={employee.id}>
                  <td>
                    <strong>{employee.name}</strong>
                    {employee.status === "Sorti" && (
                      <span
                        className="status-badge status-sorti"
                        style={{ marginLeft: "8px" }}
                      >
                        Sorti
                      </span>
                    )}
                  </td>
                  <td>{formatDH(employee.baseSalary)}</td>
                  <td>{employee.workedDays}</td>
                  <td>{formatDH(employee.calculatedSalary)}</td>
                  <td>{formatDH(employee.totalRemises)}</td>
                  <td>
                    <strong>{formatDH(employee.netSalary)}</strong>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <button
          type="button"
          className="paie-pdf-button"
          onClick={() => window.print()}
        >
          Exporter le récapitulatif PDF
        </button>
      </div>

      {/* Document destiné à l'impression PDF */}
      <div className="paie-print-area">
        <h1>ÉTAT DE PAIE</h1>
        <h2>{monthLabel}</h2>

        <p className="print-company">
          Récapitulatif mensuel des salaires et remises
        </p>

        <h3>1. Employés avec contrat</h3>

        <table className="print-table">
          <thead>
            <tr>
              <th>Nom et prénom</th>
              <th>Type contrat</th>
              <th>Salaire calculé</th>
              <th>Remise</th>
              <th>Total à payer</th>
            </tr>
          </thead>
          <tbody>
            {contractedEmployees.map((employee) => (
              <tr key={employee.id}>
                <td>{employee.name}</td>
                <td>{employee.contractType}</td>
                <td>{formatDH(employee.calculatedSalary)}</td>
                <td>{formatDH(employee.totalRemises)}</td>
                <td>{formatDH(employee.netSalary)}</td>
              </tr>
            ))}

            {contractedEmployees.length === 0 && (
              <tr>
                <td colSpan={5}>Aucun employé avec contrat</td>
              </tr>
            )}
          </tbody>
          <tfoot>
            <tr>
              <th colSpan={2}>TOTAL</th>
              <th>
                {formatDH(
                  contractedEmployees.reduce(
                    (sum, e) => sum + e.calculatedSalary,
                    0
                  )
                )}
              </th>
              <th>
                {formatDH(
                  contractedEmployees.reduce(
                    (sum, e) => sum + e.totalRemises,
                    0
                  )
                )}
              </th>
              <th>
                {formatDH(
                  contractedEmployees.reduce((sum, e) => sum + e.netSalary, 0)
                )}
              </th>
            </tr>
          </tfoot>
        </table>

        <h3>2. Employés sans contrat</h3>

        <table className="print-table">
          <thead>
            <tr>
              <th>Nom et prénom</th>
              <th>Salaire de base</th>
              <th>Jours travaillés</th>
              <th>Jours repos</th>
              <th>Salaire calculé</th>
              <th>Remise</th>
              <th>Total à payer</th>
              <th>Signature</th>
            </tr>
          </thead>
          <tbody>
            {nonContractedEmployees.map((employee) => (
              <tr key={employee.id}>
                <td>{employee.name}</td>
                <td>{formatDH(employee.baseSalary)}</td>
                <td>{employee.workedDays}</td>
                <td>{employee.reposDays}</td>
                <td>{formatDH(employee.calculatedSalary)}</td>
                <td>{formatDH(employee.totalRemises)}</td>
                <td>{formatDH(employee.netSalary)}</td>
                <td className="signature-cell"></td>
              </tr>
            ))}

            {nonContractedEmployees.length === 0 && (
              <tr>
                <td colSpan={8}>Aucun employé sans contrat</td>
              </tr>
            )}
          </tbody>
          <tfoot>
            <tr>
              <th colSpan={4}>TOTAL</th>
              <th>
                {formatDH(
                  nonContractedEmployees.reduce(
                    (sum, e) => sum + e.calculatedSalary,
                    0
                  )
                )}
              </th>
              <th>
                {formatDH(
                  nonContractedEmployees.reduce(
                    (sum, e) => sum + e.totalRemises,
                    0
                  )
                )}
              </th>
              <th>
                {formatDH(
                  nonContractedEmployees.reduce(
                    (sum, e) => sum + e.netSalary,
                    0
                  )
                )}
              </th>
              <th></th>
            </tr>
          </tfoot>
        </table>

        <div className="print-footer">
          <div>
            <strong>Total général à payer :</strong>
            <span>{formatDH(totalNet)}</span>
          </div>

          <div className="print-signature">
            Signature responsable : ______________________
          </div>
        </div>
      </div>
    </section>
  );
}
