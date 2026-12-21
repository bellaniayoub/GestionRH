import { useState, type FormEvent } from "react";
import type { Employee, Site } from "./types";

type Props = {
  sites: Site[];
  employees: Employee[];
  onAdd: (site: Site) => Promise<void> | void;
  onUpdate: (site: Site) => Promise<void> | void;
  onDelete: (id: string) => Promise<void> | void;
  onOpenImport?: () => void;
  onOpenArchive?: () => void;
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
  onOpenImport,
  onOpenArchive,
}: Props) {
  const [search, setSearch] = useState("");
  const [filterClient, setFilterClient] = useState("");
  const [filterManager, setFilterManager] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [filterEffectif, setFilterEffectif] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<Site>(emptySite);

  const clientOptions = Array.from(
    new Set(sites.map((s) => s.client.trim()).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));

  const managerOptions = Array.from(
    new Set(sites.map((s) => s.manager.trim()).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));

  const archivedSiteCount = sites.filter((s) => s.status === "Inactif").length;

  const filtered = sites.filter((site) => {
    const q = search.trim().toLowerCase();
    if (q) {
      const hay = `${site.id} ${site.name} ${site.client} ${site.address} ${site.manager}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (filterClient && site.client !== filterClient) return false;
    if (filterManager && site.manager !== filterManager) return false;
    if (filterStatus) {
      if (site.status !== filterStatus) return false;
    } else if (site.status === "Inactif") {
      return false;
    }

    if (filterEffectif) {
      const count = employees.filter((e) => e.site === site.name).length;
      if (filterEffectif === "with" && count === 0) return false;
      if (filterEffectif === "empty" && count > 0) return false;
    }

    return true;
  });

  const hasFilters = Boolean(
    search || filterClient || filterManager || filterStatus || filterEffectif
  );

  function resetFilters() {
    setSearch("");
    setFilterClient("");
    setFilterManager("");
    setFilterStatus("");
    setFilterEffectif("");
  }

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
        <div className="header-actions-group">
          {onOpenArchive && archivedSiteCount > 0 && (
            <button
              type="button"
              className="secondary-button"
              onClick={onOpenArchive}
            >
              Archive ({archivedSiteCount})
            </button>
          )}
          {onOpenImport && (
            <button
              type="button"
              className="secondary-button"
              onClick={onOpenImport}
            >
              Importer Excel
            </button>
          )}
          <button className="add-button" onClick={startAdd}>
            + Nouveau site
          </button>
        </div>
      </div>

      {showForm && (
        <div
          className="password-modal-backdrop no-print"
          onClick={closeForm}
          role="dialog"
          aria-modal="true"
          aria-labelledby="site-form-modal-title"
        >
          <section
            className="panel modal-dialog"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="password-modal-header">
              <h3 id="site-form-modal-title">
                {editingId ? "Modifier le site" : "Ajouter un site"}
              </h3>
              <button
                type="button"
                className="modal-close-button"
                onClick={closeForm}
                aria-label="Fermer"
              >
                ✕
              </button>
            </div>

            <form className="employee-form" onSubmit={submit}>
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
          </section>
        </div>
      )}

      <div className="filter-bar">
        <label className="filter-field filter-search">
          Recherche
          <input
            type="search"
            placeholder="Nom du site, client, adresse, responsable..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>

        <label className="filter-field">
          Client
          <select
            value={filterClient}
            onChange={(e) => setFilterClient(e.target.value)}
          >
            <option value="">Tous les clients</option>
            {clientOptions.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>

        <label className="filter-field">
          Responsable
          <select
            value={filterManager}
            onChange={(e) => setFilterManager(e.target.value)}
          >
            <option value="">Tous les responsables</option>
            {managerOptions.map((m) => (
              <option key={m} value={m}>
                {m}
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
            <option value="Actif">Actif</option>
            <option value="Inactif">Inactif</option>
          </select>
        </label>

        <label className="filter-field">
          Effectif
          <select
            value={filterEffectif}
            onChange={(e) => setFilterEffectif(e.target.value)}
          >
            <option value="">Tous</option>
            <option value="with">Avec employés (&gt; 0)</option>
            <option value="empty">Sans employés (0)</option>
          </select>
        </label>

        <div className="filter-bar-actions">
          <span className="filter-count">
            {filtered.length} / {sites.length} site(s)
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
              const count = employees.filter(
                (e) => e.site === site.name && e.status !== "Sorti"
              ).length;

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
