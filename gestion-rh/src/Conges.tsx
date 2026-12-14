import { useState } from "react";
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
          <select
            value={employeeId}
            onChange={(e) => setEmployeeId(e.target.value)}
          >
            <option value="">Choisir un employé</option>
            {employees
              .filter((employee) => employee.status === "Actif")
              .map((employee) => (
                <option key={employee.id} value={employee.id}>
                  {employee.name} — {employee.id.slice(0, 8)}
                </option>
              ))}
          </select>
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
            {leaves.length === 0 ? (
              <tr>
                <td colSpan={8} className="empty-table">
                  Aucune demande de congé.
                </td>
              </tr>
            ) : (
              leaves.map((leave) => (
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
