import { useState, type FormEvent } from "react";
import type { Employee, Site } from "./types";

type Props = {
  sites: Site[];
  employees: Employee[];
  onAdd: (site: Site) => Promise<void> | void;
  onUpdate: (site: Site) => Promise<void> | void;
  onDelete: (id: string) => Promise<void> | void;
};

const emptySite: Site = {
  id: "",
  name: "",
  client: "",
  address: "",
  manager: "",
  status: "Actif",
};

export default function Sites({
  sites,
  employees,
  onAdd,
  onUpdate,
  onDelete,
}: Props) {
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<Site>(emptySite);

  const filtered = sites.filter((site) =>
    `${site.name} ${site.client} ${site.address} ${site.manager}`
      .toLowerCase()
      .includes(search.toLowerCase())
  );

  function changeField(field: keyof Site, value: string) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  function startAdd() {
    setEditingId(null);
    setForm({ ...emptySite });
    setShowForm(true);
  }

  function startEdit(site: Site) {
    setEditingId(site.id);
    setForm({ ...site });
    setShowForm(true);
  }

  function closeForm() {
    setShowForm(false);
    setEditingId(null);
    setForm({ ...emptySite });
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (!form.name.trim()) {
      alert("Veuillez saisir le nom du site.");
      return;
    }

    const duplicate = sites.some(
      (site) =>
        site.name.toLowerCase() === form.name.trim().toLowerCase() &&
        site.id !== editingId
    );

    if (duplicate) {
      alert("Ce site existe déjà.");
      return;
    }

    const saved: Site = {
      ...form,
      id: editingId ?? `SITE${Date.now().toString().slice(-6)}`,
      name: form.name.trim(),
    };

    try {
      if (editingId) {
        await onUpdate(saved);
      } else {
        await onAdd(saved);
      }
      closeForm();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Erreur lors de l'enregistrement.");
    }
  }

  async function removeSite(site: Site) {
    const assigned = employees.filter((e) => e.site === site.name);

    if (assigned.length > 0) {
      alert(
        `Ce site contient ${assigned.length} employé(s). Réaffectez-les avant de supprimer le site.`
      );
      return;
    }

    if (window.confirm(`Supprimer le site ${site.name} ?`)) {
      try {
        await onDelete(site.id);
      } catch (err) {
        alert(err instanceof Error ? err.message : "Erreur lors de la suppression.");
      }
    }
  }

  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <h2>Gestion des sites</h2>
          <p>{sites.length} sites enregistrés</p>
        </div>
        <button className="add-button" onClick={startAdd}>
          + Nouveau site
        </button>
      </div>

      {showForm && (
        <form className="employee-form" onSubmit={submit}>
          <h3 className="form-title">
            {editingId ? "Modifier le site" : "Ajouter un site"}
          </h3>

          <label>
            Nom du site *
            <input
              required
              value={form.name}
              onChange={(e) => changeField("name", e.target.value)}
              placeholder="Nom du site"
            />
          </label>

          <label>
            Client
            <input
              value={form.client}
              onChange={(e) => changeField("client", e.target.value)}
              placeholder="Nom du client"
            />
          </label>

          <label>
            Adresse
            <input
              value={form.address}
              onChange={(e) => changeField("address", e.target.value)}
              placeholder="Adresse du site"
            />
          </label>

          <label>
            Responsable
            <input
              value={form.manager}
              onChange={(e) => changeField("manager", e.target.value)}
              placeholder="Nom du responsable"
            />
          </label>

          <label>
            Statut
            <select
              value={form.status}
              onChange={(e) => changeField("status", e.target.value)}
            >
              <option>Actif</option>
              <option>Inactif</option>
            </select>
          </label>

          <div className="form-actions">
            <button className="cancel-button" type="button" onClick={closeForm}>
              Annuler
            </button>
            <button className="add-button" type="submit">
              Enregistrer
            </button>
          </div>
        </form>
      )}

      <input
        className="search-input"
        type="search"
        placeholder="Rechercher un site..."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Site</th>
              <th>Client</th>
              <th>Responsable</th>
              <th>Effectif</th>
              <th>Statut</th>
              <th>Actions</th>
            </tr>
          </thead>

          <tbody>
            {filtered.map((site) => {
              const count = employees.filter((e) => e.site === site.name).length;

              return (
                <tr key={site.id}>
                  <td>
                    <strong>{site.name}</strong>
                    <br />
                    <small>{site.address || "Adresse non renseignée"}</small>
                  </td>
                  <td>{site.client || "—"}</td>
                  <td>{site.manager || "—"}</td>
                  <td>{count}</td>
                  <td>
                    <span
                      className={`status ${
                        site.status === "Actif" ? "status-active" : "status-leave"
                      }`}
                    >
                      {site.status}
                    </span>
                  </td>
                  <td>
                    <div className="action-buttons">
                      <button
                        className="edit-button"
                        onClick={() => startEdit(site)}
                      >
                        Modifier
                      </button>
                      <button
                        className="delete-button"
                        onClick={() => void removeSite(site)}
                      >
                        Supprimer
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {filtered.length === 0 && (
          <p className="empty-state">Aucun site trouvé.</p>
        )}
      </div>
    </section>
  );
}
