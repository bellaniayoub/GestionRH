import { useState } from "react";
import SearchableSelect from "./SearchableSelect";
import type { Employee, Leave } from "./types";

type Props = {
  employees: Employee[];
  leaves: Leave[];
  onAdd: (leave: Leave) => Promise<void> | void;
  onUpdate: (
    id: string,
    patch: Partial<Pick<Leave, "status" | "commentaire">>
  ) => Promise<void> | void;
  onDelete: (id: string) => Promise<void> | void;
};

export default function Conges({
  employees,
  leaves,
  onAdd,
  onUpdate,
  onDelete,
}: Props) {
  const [employeeId, setEmployeeId] = useState("");
  const [type, setType] = useState("Congé annuel");
  const [dateDebut, setDateDebut] = useState("");
  const [dateFin, setDateFin] = useState("");
  const [motif, setMotif] = useState("");
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>(
    {}
  );

  const [filterSearch, setFilterSearch] = useState("");
  const [filterEmployeeId, setFilterEmployeeId] = useState("");
  const [filterSite, setFilterSite] = useState("");
  const [filterType, setFilterType] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [filterDateFrom, setFilterDateFrom] = useState("");
  const [filterDateTo, setFilterDateTo] = useState("");

  async function addLeave() {
    if (!employeeId || !dateDebut || !dateFin) {
      alert("Veuillez remplir les champs obligatoires.");
      return;
    }

    if (dateFin < dateDebut) {
      alert("La date de fin doit être après la date de début.");
      return;
    }

    const leave: Leave = {
      id: crypto.randomUUID(),
      employeeId,
      type,
      dateDebut,
      dateFin,
      motif,
      status: "En attente",
      commentaire: "",
    };

    try {
      await onAdd(leave);
      setEmployeeId("");
      setType("Congé annuel");
      setDateDebut("");
      setDateFin("");
      setMotif("");
      alert("Demande de congé ajoutée.");
    } catch (err) {
      alert(err instanceof Error ? err.message : "Erreur lors de l'ajout.");
    }
  }

  async function updateStatus(leave: Leave, status: Leave["status"]) {
    const commentaire = commentDrafts[leave.id] ?? leave.commentaire;
    try {
      await onUpdate(leave.id, { status, commentaire });
    } catch (err) {
      alert(err instanceof Error ? err.message : "Erreur lors de la mise à jour.");
    }
  }

  async function saveComment(leave: Leave) {
    const draft = commentDrafts[leave.id] ?? "";
    if (draft === (leave.commentaire ?? "")) return;
    try {
      await onUpdate(leave.id, { commentaire: draft });
    } catch (err) {
      alert(
        err instanceof Error ? err.message : "Erreur lors de la sauvegarde."
      );
    }
  }

  async function deleteLeave(id: string) {
    if (!confirm("Supprimer cette demande ?")) return;

    try {
      await onDelete(id);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Erreur lors de la suppression.");
    }
  }

  function employeeName(id: string) {
    return (
      employees.find((employee) => employee.id === id)?.name ??
      "Employé inconnu"
    );
  }

  const leaveSites = Array.from(
    new Set(employees.map((e) => e.site.trim()).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));

  const leaveTypes = Array.from(
    new Set([
      "Congé annuel",
      "Congé exceptionnel",
      "Congé maladie",
      "Congé sans solde",
      "Autre",
      ...leaves.map((l) => l.type.trim()).filter(Boolean),
    ])
  );

  const filteredLeaves = leaves.filter((leave) => {
    const emp = employees.find((e) => e.id === leave.employeeId);
    const q = filterSearch.trim().toLowerCase();
    if (q) {
      const hay = `${emp?.name ?? ""} ${emp?.poste ?? ""} ${emp?.site ?? ""} ${leave.type} ${leave.motif} ${leave.commentaire} ${leave.status}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (filterEmployeeId && leave.employeeId !== filterEmployeeId) return false;
    if (filterSite && (emp?.site ?? "") !== filterSite) return false;
    if (filterType && leave.type !== filterType) return false;
    if (filterStatus && leave.status !== filterStatus) return false;
    if (filterDateFrom && leave.dateFin < filterDateFrom) return false;
    if (filterDateTo && leave.dateDebut > filterDateTo) return false;
    return true;
  });

  const hasFilters = Boolean(
    filterSearch ||
      filterEmployeeId ||
      filterSite ||
      filterType ||
      filterStatus ||
      filterDateFrom ||
      filterDateTo
  );

  function resetFilters() {
    setFilterSearch("");
    setFilterEmployeeId("");
    setFilterSite("");
    setFilterType("");
    setFilterStatus("");
    setFilterDateFrom("");
    setFilterDateTo("");
  }

  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <h2>Gestion des congés</h2>
          <p>Demandes et suivi des congés du personnel.</p>
        </div>
      </div>

      <div className="conges-form">
        <h3>Nouvelle demande</h3>

        <label>
          Employé *
          <SearchableSelect
            value={employeeId}
            onChange={setEmployeeId}
            placeholder="Tapez un nom d'employé..."
            options={employees
              .filter((employee) => employee.status === "Actif")
              .map((employee) => ({
                value: employee.id,
                label: employee.name,
                sublabel: `${employee.poste}${employee.site ? ` · ${employee.site}` : ""}`,
                keywords: `${employee.id} ${employee.cin} ${employee.poste} ${employee.site}`,
              }))}
          />
        </label>

        <label>
          Type de congé
          <select value={type} onChange={(e) => setType(e.target.value)}>
            <option>Congé annuel</option>
            <option>Congé exceptionnel</option>
            <option>Congé maladie</option>
            <option>Congé sans solde</option>
            <option>Autre</option>
          </select>
        </label>

        <label>
          Date début *
          <input
            type="date"
            value={dateDebut}
            onChange={(e) => setDateDebut(e.target.value)}
          />
        </label>

        <label>
          Date fin *
          <input
            type="date"
            value={dateFin}
            min={dateDebut}
            onChange={(e) => setDateFin(e.target.value)}
          />
        </label>

        <label>
          Motif
          <input
            type="text"
            value={motif}
            onChange={(e) => setMotif(e.target.value)}
            placeholder="Motif de la demande"
          />
        </label>

        <button type="button" onClick={() => void addLeave()}>
          Ajouter la demande
        </button>
      </div>

      <div className="table-wrap">
        <h3>Liste des demandes</h3>

        <div className="filter-bar">
          <label className="filter-field filter-search">
            Recherche
            <input
              type="search"
              placeholder="Employé, poste, site, motif, commentaire RH..."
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
              options={leaveSites.map((s) => ({ value: s, label: s }))}
            />
          </label>

          <label className="filter-field">
            Type de congé
            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
            >
              <option value="">Tous les types</option>
              {leaveTypes.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>

          <label className="filter-field">
            Statut
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
            >
              <option value="">Tous les statuts</option>
              <option value="En attente">En attente</option>
              <option value="Accepté">Accepté</option>
              <option value="Refusé">Refusé</option>
            </select>
          </label>

          <label className="filter-field">
            Période du
            <input
              type="date"
              value={filterDateFrom}
              onChange={(e) => setFilterDateFrom(e.target.value)}
            />
          </label>

          <label className="filter-field">
            Au
            <input
              type="date"
              value={filterDateTo}
              onChange={(e) => setFilterDateTo(e.target.value)}
            />
          </label>

          <div className="filter-bar-actions">
            <span className="filter-count">
              {filteredLeaves.length} / {leaves.length} demande(s)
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
                  {leaves.length === 0
                    ? "Aucune demande de congé."
                    : "Aucune demande ne correspond aux filtres."}
                </td>
              </tr>
            ) : (
              filteredLeaves.map((leave) => (
                <tr key={leave.id}>
                  <td>
                    <strong>{employeeName(leave.employeeId)}</strong>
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
                          : leave.status === "Refusé"
                          ? "status-sorti"
                          : "status-other"
                      }`}
                    >
                      {leave.status}
                    </span>
                  </td>
                  <td>
                    <input
                      type="text"
                      className="comment-input"
                      value={commentDrafts[leave.id] ?? leave.commentaire}
                      placeholder="Commentaire RH"
                      onChange={(e) =>
                        setCommentDrafts((prev) => ({
                          ...prev,
                          [leave.id]: e.target.value,
                        }))
                      }
                      onBlur={() => void saveComment(leave)}
                    />
                  </td>
                  <td>
                    <div className="action-buttons">
                      {leave.status === "En attente" && (
                        <>
                          <button
                            type="button"
                            className="accept-button"
                            onClick={() => void updateStatus(leave, "Accepté")}
                          >
                            Accepter
                          </button>

                          <button
                            type="button"
                            className="reject-button"
                            onClick={() => void updateStatus(leave, "Refusé")}
                          >
                            Refuser
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        className="delete-button"
                        onClick={() => void deleteLeave(leave.id)}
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
    </section>
  );
}
