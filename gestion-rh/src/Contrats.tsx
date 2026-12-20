import { useState, type FormEvent } from "react";
import { getWorkedDayValue } from "./Pointage";
import SearchableSelect from "./SearchableSelect";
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
  onOpenImport?: () => void;
};

export default function Contrats({
  employees,
  attendance,
  contracts,
  onSaveContract,
  onDeleteContract,
  onOpenImport,
}: Props) {
  const [todayStr] = useState(() => new Date().toLocaleDateString("en-CA"));
  const [employeeId, setEmployeeId] = useState("");
  const [salaire, setSalaire] = useState("");
  const [type, setType] = useState<ContractType>("CDI");
  const [dateDebut, setDateDebut] = useState("");
  const [dateFin, setDateFin] = useState("");
  const [statut, setStatut] = useState<ContractStatus>("En cours");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);

  const [filterSearch, setFilterSearch] = useState("");
  const [filterEmployeeId, setFilterEmployeeId] = useState("");
  const [filterSite, setFilterSite] = useState("");
  const [filterType, setFilterType] = useState("");
  const [filterStatut, setFilterStatut] = useState("");
  const [filterSalaireMin, setFilterSalaireMin] = useState("");
  const [filterSalaireMax, setFilterSalaireMax] = useState("");
  const [filterDebutFrom, setFilterDebutFrom] = useState("");
  const [filterFinTo, setFilterFinTo] = useState("");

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
    setShowForm(false);
  };

  const openAdd = () => {
    setEmployeeId("");
    setSalaire("");
    setType("CDI");
    setDateDebut("");
    setDateFin("");
    setStatut("En cours");
    setEditingId(null);
    setShowForm(true);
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
    setShowForm(true);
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
    const rows = filteredContracts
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

  const contractSites = Array.from(
    new Set(employees.map((e) => e.site.trim()).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));

  const filteredContracts = contracts.filter((contract) => {
    const emp = employees.find((e) => e.id === contract.employeeId);
    const q = filterSearch.trim().toLowerCase();
    if (q) {
      const hay = `${emp?.name ?? ""} ${emp?.poste ?? ""} ${emp?.site ?? ""} ${emp?.cin ?? ""} ${contract.type} ${contract.statut}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (filterEmployeeId && contract.employeeId !== filterEmployeeId) {
      return false;
    }
    if (filterSite && (emp?.site ?? "") !== filterSite) return false;
    if (filterType && contract.type !== filterType) return false;

    if (filterStatut) {
      const daysLeft =
        contract.statut === "En cours" && contract.dateFin
          ? getDaysRemaining(contract.dateFin)
          : null;
      const isExpired = Boolean(contract.dateFin) && contract.dateFin < todayStr;
      const isExpiringSoon =
        daysLeft !== null && daysLeft >= 0 && daysLeft <= 30;

      if (filterStatut === "expiring") {
        if (!isExpiringSoon) return false;
      } else if (filterStatut === "expired") {
        if (!(contract.statut === "Terminé" && isExpired)) return false;
      } else if (contract.statut !== filterStatut) {
        return false;
      }
    }

    if (filterSalaireMin !== "" && contract.salaire < Number(filterSalaireMin)) {
      return false;
    }
    if (filterSalaireMax !== "" && contract.salaire > Number(filterSalaireMax)) {
      return false;
    }
    if (filterDebutFrom && contract.dateDebut < filterDebutFrom) {
      return false;
    }
    if (filterFinTo && (!contract.dateFin || contract.dateFin > filterFinTo)) {
      return false;
    }

    return true;
  });

  const hasFilters = Boolean(
    filterSearch ||
      filterEmployeeId ||
      filterSite ||
      filterType ||
      filterStatut ||
      filterSalaireMin !== "" ||
      filterSalaireMax !== "" ||
      filterDebutFrom ||
      filterFinTo
  );

  function resetFilters() {
    setFilterSearch("");
    setFilterEmployeeId("");
    setFilterSite("");
    setFilterType("");
    setFilterStatut("");
    setFilterSalaireMin("");
    setFilterSalaireMax("");
    setFilterDebutFrom("");
    setFilterFinTo("");
  }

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
        <div className="header-actions-group">
          {onOpenImport && (
            <button
              type="button"
              className="secondary-button"
              onClick={onOpenImport}
            >
              Importer Excel
            </button>
          )}
          <button
            type="button"
            className="primary-button"
            onClick={openAdd}
          >
            + Nouveau contrat
          </button>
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

      {showForm && (
        <div
          className="password-modal-backdrop no-print"
          onClick={resetForm}
          role="dialog"
          aria-modal="true"
          aria-labelledby="contrat-form-modal-title"
        >
          <section
            className="panel modal-dialog"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="password-modal-header">
              <h3 id="contrat-form-modal-title">
                {editingId ? "Modifier le contrat" : "Nouveau contrat"}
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

            <form onSubmit={(e) => void handleSubmit(e)}>
              <div className="modal-form-grid">
                <label>
                  Employé *
                  <SearchableSelect
                    value={employeeId}
                    onChange={setEmployeeId}
                    placeholder="Tapez un nom d'employé..."
                    required
                    options={employees.map((employee) => ({
                      value: employee.id,
                      label: employee.name,
                      sublabel: `${employee.poste}${employee.site ? ` · ${employee.site}` : ""}`,
                      keywords: `${employee.id} ${employee.cin} ${employee.poste} ${employee.site}`,
                    }))}
                  />
                </label>

                <label>
                  Salaire (DH) *
                  <input
                    type="number"
                    placeholder="Salaire (DH)"
                    value={salaire}
                    onChange={(e) => setSalaire(e.target.value)}
                    min="0"
                    required
                  />
                </label>

                <label>
                  Type de contrat *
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
                </label>

                <label>
                  Date de début *
                  <input
                    type="date"
                    value={dateDebut}
                    onChange={(e) => setDateDebut(e.target.value)}
                    required
                  />
                </label>

                {type !== "CDI" && (
                  <label>
                    {type === "CDD" || type === "ANAPEC"
                      ? "Date de fin *"
                      : "Date de fin"}
                    <input
                      type="date"
                      value={dateFin}
                      min={dateDebut || undefined}
                      onChange={(e) => setDateFin(e.target.value)}
                      required={type === "CDD" || type === "ANAPEC"}
                    />
                  </label>
                )}

                <label>
                  Statut
                  <select
                    value={statut}
                    onChange={(e) => setStatut(e.target.value as ContractStatus)}
                  >
                    <option value="En cours">En cours</option>
                    <option value="Résilié">Résilié</option>
                    <option value="Terminé">Terminé</option>
                  </select>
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
                <button type="submit" className="btn-contrat-primary">
                  {editingId ? "Enregistrer les modifications" : "Ajouter le contrat"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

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

      <div className="filter-bar no-print">
        <label className="filter-field filter-search">
          Recherche
          <input
            type="search"
            placeholder="Employé, CIN, poste, site, type..."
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
          Site
          <SearchableSelect
            value={filterSite}
            onChange={setFilterSite}
            placeholder="Tous les sites..."
            emptyOptionLabel="Tous les sites"
            options={contractSites.map((s) => ({ value: s, label: s }))}
          />
        </label>

        <label className="filter-field">
          Type de contrat
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
          >
            <option value="">Tous les types</option>
            <option value="CDI">CDI</option>
            <option value="CDD">CDD</option>
            <option value="ANAPEC">ANAPEC</option>
            <option value="Autre">Autre</option>
          </select>
        </label>

        <label className="filter-field">
          Statut / Échéance
          <select
            value={filterStatut}
            onChange={(e) => setFilterStatut(e.target.value)}
          >
            <option value="">Tous les statuts</option>
            <option value="En cours">En cours</option>
            <option value="expiring">Expire bientôt (≤ 30 j)</option>
            <option value="expired">Expiré</option>
            <option value="Terminé">Terminé</option>
            <option value="Résilié">Résilié</option>
          </select>
        </label>

        <label className="filter-field">
          Salaire min (DH)
          <input
            type="number"
            min="0"
            placeholder="0"
            value={filterSalaireMin}
            onChange={(e) => setFilterSalaireMin(e.target.value)}
          />
        </label>

        <label className="filter-field">
          Salaire max (DH)
          <input
            type="number"
            min="0"
            placeholder="Max"
            value={filterSalaireMax}
            onChange={(e) => setFilterSalaireMax(e.target.value)}
          />
        </label>

        <label className="filter-field">
          Début dès le
          <input
            type="date"
            value={filterDebutFrom}
            onChange={(e) => setFilterDebutFrom(e.target.value)}
          />
        </label>

        <label className="filter-field">
          Fin jusqu'au
          <input
            type="date"
            value={filterFinTo}
            onChange={(e) => setFilterFinTo(e.target.value)}
          />
        </label>

        <div className="filter-bar-actions">
          <span className="filter-count">
            {filteredContracts.length} / {contracts.length} contrat(s)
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
            {filteredContracts.map((contract) => {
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

            {filteredContracts.length === 0 && (
              <tr>
                <td colSpan={7} className="empty-table">
                  {contracts.length === 0
                    ? "Aucun contrat enregistré."
                    : "Aucun contrat ne correspond aux filtres."}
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
        Nombre de contrats affichés : <strong>{filteredContracts.length}</strong>{" "}
        / {contracts.length}
      </div>
    </section>
  );
}
