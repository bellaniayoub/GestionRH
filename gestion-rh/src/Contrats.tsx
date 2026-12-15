import { useState, type FormEvent } from "react";
import { getWorkedDayValue } from "./Pointage";
import type {
  Attendance,
  Contract,
  ContractStatus,
  ContractType,
  Employee,
} from "./types";

type Props = {
  employees: Employee[];
  attendance: Attendance[];
  contracts: Contract[];
  onSaveContract: (contract: Contract, isEdit: boolean) => Promise<void> | void;
  onDeleteContract: (id: string) => Promise<void> | void;
};

export default function Contrats({
  employees,
  attendance,
  contracts,
  onSaveContract,
  onDeleteContract,
}: Props) {
  const [todayStr] = useState(() => new Date().toLocaleDateString("en-CA"));
  const [employeeId, setEmployeeId] = useState("");
  const [salaire, setSalaire] = useState("");
  const [type, setType] = useState<ContractType>("CDI");
  const [dateDebut, setDateDebut] = useState("");
  const [dateFin, setDateFin] = useState("");
  const [statut, setStatut] = useState<ContractStatus>("En cours");
  const [editingId, setEditingId] = useState<string | null>(null);

  const [selectedMonth, setSelectedMonth] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
      2,
      "0"
    )}`;
  });

  const [monthlyRows, setMonthlyRows] = useState<
    {
      nom: string;
      jours: number;
      type: ContractType;
      salaire: number;
    }[]
  >([]);

  const getEmployeeName = (id: string) =>
    employees.find((e) => e.id === id)?.name || "Employé supprimé";

  const getWorkedDays = (id: string) => {
    const totalDays = attendance
      .filter(
        (record) =>
          record.employeeId === id && record.date?.startsWith(selectedMonth)
      )
      .reduce((sum, record) => sum + getWorkedDayValue(record), 0);

    return Number(totalDays.toFixed(2));
  };

  const resetForm = () => {
    setEmployeeId("");
    setSalaire("");
    setType("CDI");
    setDateDebut("");
    setDateFin("");
    setStatut("En cours");
    setEditingId(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    if (!employeeId || !salaire || !dateDebut) {
      alert("Veuillez remplir les champs obligatoires.");
      return;
    }

    const requiresEndDate = type === "CDD" || type === "ANAPEC";
    const effectiveEndDate = type === "CDI" ? "" : dateFin;

    if (requiresEndDate && !effectiveEndDate) {
      alert("La date de fin est obligatoire pour un contrat CDD ou ANAPEC.");
      return;
    }

    if (effectiveEndDate && effectiveEndDate < dateDebut) {
      alert("La date de fin doit être après la date de début.");
      return;
    }

    const contract: Contract = {
      id: editingId || Date.now().toString(),
      employeeId,
      salaire: Number(salaire),
      type,
      dateDebut,
      dateFin: effectiveEndDate,
      statut,
    };

    try {
      await onSaveContract(contract, Boolean(editingId));
      resetForm();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Erreur lors de l'enregistrement.");
    }
  };

  const handleEdit = (contract: Contract) => {
    setEditingId(contract.id);
    setEmployeeId(contract.employeeId);
    setSalaire(String(contract.salaire));
    setType(contract.type);
    setDateDebut(contract.dateDebut);
    setDateFin(contract.dateFin);
    setStatut(contract.statut);
  };

  const handleDelete = async (id: string) => {
    if (window.confirm("Voulez-vous vraiment supprimer ce contrat ?")) {
      try {
        await onDeleteContract(id);
        if (editingId === id) {
          resetForm();
        }
      } catch (err) {
        alert(err instanceof Error ? err.message : "Erreur lors de la suppression.");
      }
    }
  };

  const preparePDF = () => {
    const rows = contracts
      .filter((contract) => contract.statut === "En cours")
      .map((contract) => ({
        nom: getEmployeeName(contract.employeeId),
        jours: getWorkedDays(contract.employeeId),
        type: contract.type,
        salaire: contract.salaire,
      }));

    if (rows.length === 0) {
      alert("Aucun contrat en cours pour l'export.");
      return;
    }

    setMonthlyRows(rows);

    setTimeout(() => {
      window.print();
    }, 200);
  };

  const getDaysRemaining = (dateFin: string): number | null => {
    if (!dateFin) return null;
    const todayMs = new Date(`${todayStr}T00:00:00`).getTime();
    const endMs = new Date(`${dateFin}T00:00:00`).getTime();
    return Math.round((endMs - todayMs) / (1000 * 60 * 60 * 24));
  };

  const expiringSoonCount = contracts.filter((c) => {
    if (c.statut !== "En cours" || !c.dateFin) return false;
    const days = getDaysRemaining(c.dateFin);
    return days !== null && days >= 0 && days <= 30;
  }).length;

  const expiredCount = contracts.filter(
    (c) => c.statut === "Terminé" && Boolean(c.dateFin) && c.dateFin < todayStr
  ).length;

  const totalSalary = monthlyRows.reduce((sum, row) => sum + row.salaire, 0);
  const totalDays = monthlyRows.reduce((sum, row) => sum + row.jours, 0);

  return (
    <section className="panel contrats-panel">
      <div className="contrats-header no-print">
        <div>
          <h2>Gestion des contrats</h2>
          <p>Gestion et suivi des contrats des agents.</p>
        </div>
      </div>

      {(expiringSoonCount > 0 || expiredCount > 0) && (
        <div className="api-banner warning no-print">
          <span>
            {expiringSoonCount > 0 &&
              `${expiringSoonCount} contrat(s) expirent dans les 30 prochains jours. `}
            {expiredCount > 0 &&
              `${expiredCount} contrat(s) expiré(s) sont marqués comme Terminé.`}
          </span>
        </div>
      )}

      <form
        className="contrat-form no-print"
        onSubmit={(e) => void handleSubmit(e)}
      >
        <select
          value={employeeId}
          onChange={(e) => setEmployeeId(e.target.value)}
          required
        >
          <option value="">Choisir un employé</option>

          {employees.map((employee) => (
            <option key={employee.id} value={employee.id}>
              {employee.name}
            </option>
          ))}
        </select>

        <input
          type="number"
          placeholder="Salaire (DH)"
          value={salaire}
          onChange={(e) => setSalaire(e.target.value)}
          min="0"
          required
        />

        <select
          value={type}
          onChange={(e) => {
            const nextType = e.target.value as ContractType;
            setType(nextType);
            if (nextType === "CDI") {
              setDateFin("");
            }
          }}
        >
          <option value="CDI">CDI</option>
          <option value="CDD">CDD</option>
          <option value="ANAPEC">ANAPEC</option>
          <option value="Autre">Autre</option>
        </select>

        <input
          type="date"
          value={dateDebut}
          onChange={(e) => setDateDebut(e.target.value)}
          required
          title="Date de début"
        />

        {type !== "CDI" && (
          <input
            type="date"
            value={dateFin}
            min={dateDebut || undefined}
            onChange={(e) => setDateFin(e.target.value)}
            required={type === "CDD" || type === "ANAPEC"}
            title={
              type === "CDD" || type === "ANAPEC"
                ? "Date de fin *"
                : "Date de fin"
            }
          />
        )}

        <select
          value={statut}
          onChange={(e) => setStatut(e.target.value as ContractStatus)}
        >
          <option value="En cours">En cours</option>
          <option value="Résilié">Résilié</option>
          <option value="Terminé">Terminé</option>
        </select>

        <div className="contrat-form-actions">
          <button type="submit" className="btn-contrat-primary">
            {editingId ? "Modifier le contrat" : "Ajouter le contrat"}
          </button>

          {editingId && (
            <button
              type="button"
              className="btn-contrat-cancel"
              onClick={resetForm}
            >
              Annuler
            </button>
          )}
        </div>
      </form>

      <div className="contrats-export no-print">
        <label>
          Mois à exporter
          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
          />
        </label>

        <button
          type="button"
          className="btn-contrat-export"
          onClick={preparePDF}
        >
          Exporter PDF
        </button>
      </div>

      {/* Tableau normal écran */}
      <div className="table-container contrats-screen-table no-print">
        <table>
          <thead>
            <tr>
              <th>Employé</th>
              <th>Salaire</th>
              <th>Type</th>
              <th>Date début</th>
              <th>Date fin</th>
              <th>Statut</th>
              <th>Actions</th>
            </tr>
          </thead>

          <tbody>
            {contracts.map((contract) => {
              const daysLeft =
                contract.statut === "En cours" && contract.dateFin
                  ? getDaysRemaining(contract.dateFin)
                  : null;
              const isExpired =
                Boolean(contract.dateFin) && contract.dateFin < todayStr;
              const isExpiringSoon =
                daysLeft !== null && daysLeft >= 0 && daysLeft <= 30;

              return (
                <tr key={contract.id}>
                  <td>
                    <strong>{getEmployeeName(contract.employeeId)}</strong>
                  </td>
                  <td>{contract.salaire.toLocaleString("fr-FR")} DH</td>
                  <td>{contract.type}</td>
                  <td>{contract.dateDebut}</td>
                  <td>{contract.dateFin || "—"}</td>
                  <td>
                    <span
                      className={`contrat-status ${
                        contract.statut === "En cours" && !isExpired
                          ? "status-active"
                          : contract.statut === "Résilié" ||
                            (contract.statut === "Terminé" && isExpired)
                          ? "status-cancelled"
                          : "status-finished"
                      }`}
                    >
                      {contract.statut === "Terminé" && isExpired
                        ? "Expiré"
                        : contract.statut}
                    </span>
                    {isExpiringSoon && (
                      <span
                        className="status-badge status-other"
                        style={{ marginLeft: "6px" }}
                      >
                        {daysLeft === 0
                          ? "Expire aujourd'hui"
                          : `Expire dans ${daysLeft} j`}
                      </span>
                    )}
                  </td>
                  <td className="contrat-actions">
                    <button
                      type="button"
                      className="btn-modifier"
                      onClick={() => handleEdit(contract)}
                    >
                      Modifier
                    </button>

                    <button
                      type="button"
                      className="btn-supprimer"
                      onClick={() => void handleDelete(contract.id)}
                    >
                      Supprimer
                    </button>
                  </td>
                </tr>
              );
            })}

            {contracts.length === 0 && (
              <tr>
                <td colSpan={7} className="empty-table">
                  Aucun contrat enregistré.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Tableau dédié au PDF */}
      <div className="contrats-print-table">
        <h2>ÉTAT MENSUEL DES AGENTS</h2>
        <h3>Période : {selectedMonth}</h3>

        <table>
          <thead>
            <tr>
              <th>N°</th>
              <th>Nom & Prenom</th>
              <th>Jours travaillés</th>
              <th>Type de contrat</th>
              <th>Salaire (DH)</th>
            </tr>
          </thead>

          <tbody>
            {monthlyRows.map((row, index) => (
              <tr key={`${row.nom}-${index}`}>
                <td>{index + 1}</td>
                <td>{row.nom}</td>
                <td>{row.jours} </td>
                <td>{row.type}</td>
                <td>{row.salaire.toLocaleString("fr-FR")}</td>
              </tr>
            ))}
          </tbody>

          <tfoot>
            <tr>
              <th colSpan={2}>TOTAL</th>
              <th>{totalDays} jours</th>
              <th></th>
              <th>{totalSalary.toLocaleString("fr-FR")} DH</th>
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="contrats-footer no-print">
        Nombre de contrats : <strong>{contracts.length}</strong>
      </div>
    </section>
  );
}
