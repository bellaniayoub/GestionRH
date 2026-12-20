import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api } from "./api";
import type { AdminUser } from "./types";

type Props = {
  currentUserId: string;
};

export default function UsersAdmin({ currentUserId }: Props) {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);

  const [companyName, setCompanyName] = useState("");
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("Responsable RH");
  const [saving, setSaving] = useState(false);

  const [editingUser, setEditingUser] = useState<AdminUser | null>(null);
  const [editCompanyName, setEditCompanyName] = useState("");
  const [editFullName, setEditFullName] = useState("");
  const [editRole, setEditRole] = useState("");
  const [editPassword, setEditPassword] = useState("");

  const [filterSearch, setFilterSearch] = useState("");
  const [filterRole, setFilterRole] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [filterAccountType, setFilterAccountType] = useState("");

  const roleOptions = Array.from(
    new Set(users.map((u) => u.role.trim()).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));

  const filteredUsers = users.filter((u) => {
    const q = filterSearch.trim().toLowerCase();
    if (q) {
      const hay = `${u.companyName} ${u.username} ${u.fullName} ${u.role}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (filterRole && u.role !== filterRole) return false;
    if (filterStatus === "active" && !u.isActive) return false;
    if (filterStatus === "inactive" && u.isActive) return false;
    if (filterAccountType === "admin" && !u.isAdmin) return false;
    if (filterAccountType === "standard" && u.isAdmin) return false;
    return true;
  });

  const hasFilters = Boolean(
    filterSearch || filterRole || filterStatus || filterAccountType
  );

  function resetFilters() {
    setFilterSearch("");
    setFilterRole("");
    setFilterStatus("");
    setFilterAccountType("");
  }

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await api.getAdminUsers();
      setUsers(list);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Impossible de charger les comptes."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  function resetCreateForm() {
    setCompanyName("");
    setFullName("");
    setUsername("");
    setPassword("");
    setRole("Responsable RH");
    setShowForm(false);
  }

  async function handleCreate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (
      !companyName.trim() ||
      !fullName.trim() ||
      !username.trim() ||
      password.length < 6
    ) {
      alert(
        "Veuillez remplir tous les champs (mot de passe de 6 caractères minimum)."
      );
      return;
    }

    setSaving(true);
    try {
      const created = await api.createAdminUser({
        companyName: companyName.trim(),
        fullName: fullName.trim(),
        username: username.trim().toLowerCase(),
        password,
        role,
        isAdmin: false,
      });
      setUsers((prev) => [...prev, created]);
      resetCreateForm();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Erreur lors de la création.");
    } finally {
      setSaving(false);
    }
  }

  function startEdit(user: AdminUser) {
    setEditingUser(user);
    setEditCompanyName(user.companyName);
    setEditFullName(user.fullName);
    setEditRole(user.role);
    setEditPassword("");
    setShowForm(false);
  }

  async function handleSaveEdit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingUser) return;

    if (editPassword && editPassword.length < 6) {
      alert("Le nouveau mot de passe doit contenir au moins 6 caractères.");
      return;
    }

    setSaving(true);
    try {
      const updated = await api.updateAdminUser(editingUser.id, {
        companyName: editCompanyName.trim(),
        fullName: editFullName.trim(),
        role: editRole.trim(),
        ...(editPassword ? { password: editPassword } : {}),
      });
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      setEditingUser(null);
    } catch (err) {
      alert(
        err instanceof Error ? err.message : "Erreur lors de la modification."
      );
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(user: AdminUser) {
    try {
      const updated = await api.updateAdminUser(user.id, {
        isActive: !user.isActive,
      });
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
    } catch (err) {
      alert(
        err instanceof Error ? err.message : "Erreur lors de la mise à jour."
      );
    }
  }

  async function handleDelete(user: AdminUser) {
    if (
      !window.confirm(
        `Supprimer le compte "${user.username}" (${user.companyName}) et toutes ses données RH ?`
      )
    ) {
      return;
    }

    try {
      await api.deleteAdminUser(user.id);
      setUsers((prev) => prev.filter((u) => u.id !== user.id));
    } catch (err) {
      alert(
        err instanceof Error ? err.message : "Erreur lors de la suppression."
      );
    }
  }

  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <h2>Comptes &amp; Sociétés</h2>
          <p>
            Chaque compte créé dispose de son propre espace entreprise isolé
            (employés, sites, pointage, paie et contrats).
          </p>
        </div>

        <button
          type="button"
          className="add-button"
          onClick={() => {
            setEditingUser(null);
            setShowForm((prev) => !prev);
          }}
        >
          {showForm ? "Fermer le formulaire" : "+ Nouveau compte société"}
        </button>
      </div>

      {error && (
        <div className="api-banner error" style={{ marginTop: "16px" }}>
          <span>{error}</span>
          <button
            type="button"
            className="secondary-button"
            onClick={() => void loadUsers()}
          >
            Réessayer
          </button>
        </div>
      )}

      {showForm && (
        <div
          className="password-modal-backdrop no-print"
          onClick={resetCreateForm}
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-create-modal-title"
        >
          <section
            className="panel modal-dialog"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="password-modal-header">
              <h3 id="admin-create-modal-title">
                Créer un compte client / société
              </h3>
              <button
                type="button"
                className="modal-close-button"
                onClick={resetCreateForm}
                aria-label="Fermer"
              >
                ✕
              </button>
            </div>

            <form
              className="employee-form"
              onSubmit={(e) => void handleCreate(e)}
            >
              <label>
                Nom de l'entreprise *
                <input
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="Ex : Atlas Sécurité SARL"
                  required
                />
              </label>

              <label>
                Nom du responsable *
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Ex : Karim Mansouri"
                  required
                />
              </label>

              <label>
                Identifiant de connexion *
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Ex : atlas_rh"
                  minLength={3}
                  required
                />
              </label>

              <label>
                Mot de passe initial (min. 6 caractères) *
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••"
                  minLength={6}
                  required
                />
              </label>

              <label>
                Rôle
                <select value={role} onChange={(e) => setRole(e.target.value)}>
                  <option value="Responsable RH">Responsable RH</option>
                  <option value="Gérant">Gérant</option>
                  <option value="Gestionnaire Paie">Gestionnaire Paie</option>
                </select>
              </label>

              <div className="form-actions">
                <button
                  type="button"
                  className="cancel-button"
                  onClick={resetCreateForm}
                >
                  Annuler
                </button>
                <button type="submit" className="add-button" disabled={saving}>
                  {saving ? "Création..." : "Créer le compte"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {editingUser && (
        <div
          className="password-modal-backdrop no-print"
          onClick={() => setEditingUser(null)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-edit-modal-title"
        >
          <section
            className="panel modal-dialog"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="password-modal-header">
              <h3 id="admin-edit-modal-title">
                Modifier le compte : @{editingUser.username}
              </h3>
              <button
                type="button"
                className="modal-close-button"
                onClick={() => setEditingUser(null)}
                aria-label="Fermer"
              >
                ✕
              </button>
            </div>

            <form
              className="employee-form"
              onSubmit={(e) => void handleSaveEdit(e)}
            >
              <label>
                Nom de l'entreprise *
                <input
                  type="text"
                  value={editCompanyName}
                  onChange={(e) => setEditCompanyName(e.target.value)}
                  required
                />
              </label>

              <label>
                Nom complet *
                <input
                  type="text"
                  value={editFullName}
                  onChange={(e) => setEditFullName(e.target.value)}
                  required
                />
              </label>

              <label>
                Rôle
                <input
                  type="text"
                  value={editRole}
                  onChange={(e) => setEditRole(e.target.value)}
                  required
                />
              </label>

              <label>
                Nouveau mot de passe (laisser vide pour conserver)
                <input
                  type="password"
                  value={editPassword}
                  onChange={(e) => setEditPassword(e.target.value)}
                  placeholder="Minimum 6 caractères"
                  minLength={6}
                />
              </label>

              <div className="form-actions">
                <button
                  type="button"
                  className="cancel-button"
                  onClick={() => setEditingUser(null)}
                >
                  Annuler
                </button>
                <button type="submit" className="add-button" disabled={saving}>
                  {saving ? "Enregistrement..." : "Enregistrer"}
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
            placeholder="Entreprise, identifiant, responsable, rôle..."
            value={filterSearch}
            onChange={(e) => setFilterSearch(e.target.value)}
          />
        </label>

        <label className="filter-field">
          Rôle
          <select
            value={filterRole}
            onChange={(e) => setFilterRole(e.target.value)}
          >
            <option value="">Tous les rôles</option>
            {roleOptions.map((r) => (
              <option key={r} value={r}>
                {r}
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
            <option value="active">Actif</option>
            <option value="inactive">Désactivé</option>
          </select>
        </label>

        <label className="filter-field">
          Type de compte
          <select
            value={filterAccountType}
            onChange={(e) => setFilterAccountType(e.target.value)}
          >
            <option value="">Tous</option>
            <option value="admin">Admin</option>
            <option value="standard">Société / Standard</option>
          </select>
        </label>

        <div className="filter-bar-actions">
          <span className="filter-count">
            {filteredUsers.length} / {users.length} compte(s)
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
              <th>Entreprise</th>
              <th>Identifiant</th>
              <th>Responsable</th>
              <th>Rôle</th>
              <th>Données RH</th>
              <th>Statut</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={7} className="empty-table">
                  Chargement des comptes...
                </td>
              </tr>
            ) : filteredUsers.length === 0 ? (
              <tr>
                <td colSpan={7} className="empty-table">
                  {users.length === 0
                    ? "Aucun compte trouvé."
                    : "Aucun compte ne correspond aux filtres."}
                </td>
              </tr>
            ) : (
              filteredUsers.map((u) => (
                <tr key={u.id}>
                  <td>
                    <strong>{u.companyName}</strong>
                  </td>
                  <td>@{u.username}</td>
                  <td>{u.fullName}</td>
                  <td>
                    {u.role}
                    {u.isAdmin ? " (Admin)" : ""}
                  </td>
                  <td>
                    {u.employeeCount} employé(s) · {u.siteCount} site(s)
                  </td>
                  <td>
                    <span
                      className={`status-badge ${
                        u.isActive ? "status-actif" : "status-sorti"
                      }`}
                    >
                      {u.isActive ? "Actif" : "Désactivé"}
                    </span>
                  </td>
                  <td>
                    <div className="action-buttons">
                      <button
                        type="button"
                        className="edit-button"
                        onClick={() => startEdit(u)}
                      >
                        Modifier
                      </button>

                      {u.id !== currentUserId && (
                        <>
                          <button
                            type="button"
                            className="secondary-button"
                            onClick={() => void toggleActive(u)}
                          >
                            {u.isActive ? "Désactiver" : "Activer"}
                          </button>

                          <button
                            type="button"
                            className="delete-button"
                            onClick={() => void handleDelete(u)}
                          >
                            Supprimer
                          </button>
                        </>
                      )}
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
