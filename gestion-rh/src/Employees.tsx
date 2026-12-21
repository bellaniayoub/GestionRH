import { useState, type FormEvent } from "react";
import SearchableSelect from "./SearchableSelect";
import type { Contract, Employee, Leave, Site } from "./types";

type EmployeesProps = {
  employees: Employee[];
  sites: Site[];
  leaves: Leave[];
  contracts: Contract[];
  onAdd: (employee: Employee) => Promise<void> | void;
  onUpdate: (employee: Employee) => Promise<void> | void;
  onDelete: (id: string) => Promise<void> | void;
  onOpenImport?: () => void;
  onOpenArchive?: () => void;
};

const emptyEmployee: Employee = {
  id: "",
  name: "",
  poste: "",
  site: "",
  status: "Actif",
  cin: "",
  telephone: "",
  dateEmbauche: "",
  salaire: 0,
  contrat: "Sans contrat",
  dateFinContrat: "",
  adresse: "",
  observations: "",
};

export default function Employees({
  employees,
  sites,
  leaves,
  contracts,
  onAdd,
  onUpdate,
  onDelete,
  onOpenImport,
  onOpenArchive,
}: EmployeesProps) {
  const [todayStr] = useState(() => new Date().toLocaleDateString("en-CA"));
  const [search, setSearch] = useState("");
  const [filterPoste, setFilterPoste] = useState("");
  const [filterSite, setFilterSite] = useState("");
  const [filterContrat, setFilterContrat] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [filterContractState, setFilterContractState] = useState("");
  const [filterEmbaucheFrom, setFilterEmbaucheFrom] = useState("");
  const [filterEmbaucheTo, setFilterEmbaucheTo] = useState("");
  const [filterSalaireMin, setFilterSalaireMin] = useState("");
  const [filterSalaireMax, setFilterSalaireMax] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [selected, setSelected] = useState<Employee | null>(null);
  const [form, setForm] = useState<Employee>(emptyEmployee);

  // Sortie modal
  const [showSortie, setShowSortie] = useState<Employee | null>(null);
  const [dateSortie, setDateSortie] = useState("");
  const [motifSortie, setMotifSortie] = useState("");

  function getDisplayStatus(employee: Employee) {
    if (employee.status === "Sorti") return "Sorti";
    const onLeaveToday = leaves.some(
      (leave) =>
        leave.employeeId === employee.id &&
        leave.status === "Accepté" &&
        leave.dateDebut <= todayStr &&
        leave.dateFin >= todayStr
    );
    if (onLeaveToday) return "Congé";
    return employee.status;
  }

  function getContractBadge(employee: Employee): {
    label: string;
    className: string;
  } | null {
    const empContracts = contracts.filter((c) => c.employeeId === employee.id);
    const active = empContracts.find((c) => c.statut === "En cours");
    const fallbackEndDate =
      employee.contrat === "CDD" || employee.contrat === "ANAPEC"
        ? employee.dateFinContrat || ""
        : "";
    const activeEndDate = active?.dateFin || fallbackEndDate;

    if (activeEndDate) {
      const todayMs = new Date(`${todayStr}T00:00:00`).getTime();
      const endMs = new Date(`${activeEndDate}T00:00:00`).getTime();
      const daysLeft = Math.round((endMs - todayMs) / (1000 * 60 * 60 * 24));
      if (daysLeft < 0) {
        return { label: "Contrat expiré", className: "status-sorti" };
      }
      if (daysLeft <= 30) {
        return {
          label:
            daysLeft === 0
              ? "Expire aujourd'hui"
              : `Expire dans ${daysLeft} j`,
          className: "status-other",
        };
      }
      return null;
    }

    if (
      !active &&
      empContracts.some(
        (c) => c.statut === "Terminé" && Boolean(c.dateFin) && c.dateFin < todayStr
      )
    ) {
      return { label: "Contrat expiré", className: "status-sorti" };
    }

    return null;
  }

  const posteOptions = Array.from(
    new Set(employees.map((e) => e.poste.trim()).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));

  const siteOptions = Array.from(
    new Set([
      ...sites.map((s) => s.name.trim()).filter(Boolean),
      ...employees.map((e) => e.site.trim()).filter(Boolean),
    ])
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

  const archivedCount = employees.filter((e) => e.status === "Sorti").length;

  const filteredEmployees = employees.filter((employee) => {
    const value = search.trim().toLowerCase();
    if (value) {
      const hay = `${employee.id} ${employee.name} ${employee.cin} ${employee.telephone} ${employee.poste} ${employee.site} ${employee.contrat} ${employee.adresse} ${employee.observations} ${employee.motifSortie ?? ""}`.toLowerCase();
      if (!hay.includes(value)) return false;
    }

    if (filterPoste && employee.poste !== filterPoste) return false;

    if (filterSite === "__none__") {
      if (employee.site.trim() !== "") return false;
    } else if (filterSite && employee.site !== filterSite) {
      return false;
    }

    if (filterContrat && (employee.contrat || "Sans contrat") !== filterContrat) {
      return false;
    }

    if (filterStatus) {
      if (getDisplayStatus(employee) !== filterStatus) return false;
    } else if (employee.status === "Sorti") {
      return false;
    }

    if (filterContractState) {
      const badge = getContractBadge(employee);
      const isExpiringSoon =
        badge?.className === "status-other";
      const isExpired =
        badge?.label === "Contrat expiré";
      const hasValidContract =
        (employee.contrat || "Sans contrat") !== "Sans contrat" && !isExpired;

      if (filterContractState === "expiring" && !isExpiringSoon) return false;
      if (filterContractState === "expired" && !isExpired) return false;
      if (filterContractState === "valid" && !hasValidContract) return false;
    }

    if (filterEmbaucheFrom && (!employee.dateEmbauche || employee.dateEmbauche < filterEmbaucheFrom)) {
      return false;
    }
    if (filterEmbaucheTo && (!employee.dateEmbauche || employee.dateEmbauche > filterEmbaucheTo)) {
      return false;
    }

    if (filterSalaireMin !== "" && Number(employee.salaire) < Number(filterSalaireMin)) {
      return false;
    }
    if (filterSalaireMax !== "" && Number(employee.salaire) > Number(filterSalaireMax)) {
      return false;
    }

    return true;
  });

  const hasFilters = Boolean(
    search ||
      filterPoste ||
      filterSite ||
      filterContrat ||
      filterStatus ||
      filterContractState ||
      filterEmbaucheFrom ||
      filterEmbaucheTo ||
      filterSalaireMin !== "" ||
      filterSalaireMax !== ""
  );

  function resetFilters() {
    setSearch("");
    setFilterPoste("");
    setFilterSite("");
    setFilterContrat("");
    setFilterStatus("");
    setFilterContractState("");
    setFilterEmbaucheFrom("");
    setFilterEmbaucheTo("");
    setFilterSalaireMin("");
    setFilterSalaireMax("");
  }

  function changeField(field: keyof Employee, value: string | number) {
    setForm((previous) => {
      const updated = {
        ...previous,
        [field]: value,
      };
      if (
        field === "contrat" &&
        (value === "CDI" || value === "Sans contrat")
      ) {
        updated.dateFinContrat = "";
      }
      return updated;
    });
  }

  function startAdd() {
    setEditingId(null);
    setForm({
      ...emptyEmployee,
      id: crypto.randomUUID(),
    });
    setShowForm(true);
    setSelected(null);
  }

  function startEdit(employee: Employee) {
    setEditingId(employee.id);
    setForm({
      ...employee,
      dateFinContrat: employee.dateFinContrat ?? "",
    });
    setShowForm(true);
    setSelected(null);
  }

  function closeForm() {
    setShowForm(false);
    setEditingId(null);
    setForm(emptyEmployee);
  }

  async function submitEmployee(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (!form.name.trim()) {
      alert("Veuillez saisir le nom de l'employé.");
      return;
    }

    if (!form.dateEmbauche) {
      alert("Veuillez saisir la date d'embauche.");
      return;
    }

    if (Number(form.salaire) < 0) {
      alert("Le salaire ne peut pas être négatif.");
      return;
    }

    const needsEndDate = form.contrat === "CDD" || form.contrat === "ANAPEC";
    const normalizedEndDate = needsEndDate
      ? (form.dateFinContrat || "").trim()
      : "";

    if (needsEndDate && !normalizedEndDate) {
      alert("La date de fin est obligatoire pour un contrat CDD ou ANAPEC.");
      return;
    }

    if (
      needsEndDate &&
      normalizedEndDate &&
      form.dateEmbauche &&
      normalizedEndDate < form.dateEmbauche
    ) {
      alert("La date de fin de contrat ne peut pas précéder la date d'embauche.");
      return;
    }

    const employeeToSave: Employee = {
      ...form,
      name: form.name.trim(),
      salaire: Number(form.salaire),
      dateFinContrat: normalizedEndDate,
    };

    try {
      if (editingId) {
        await onUpdate(employeeToSave);
      } else {
        await onAdd(employeeToSave);
      }
      closeForm();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Erreur lors de l'enregistrement.");
    }
  }

  async function removeEmployee(employee: Employee) {
    const confirmed = window.confirm(
      `Voulez-vous supprimer définitivement ${employee.name} ?`
    );

    if (confirmed) {
      try {
        await onDelete(employee.id);
        setSelected(null);
      } catch (err) {
        alert(err instanceof Error ? err.message : "Erreur lors de la suppression.");
      }
    }
  }

  function openSortie(employee: Employee) {
    setShowSortie(employee);
    setDateSortie(new Date().toISOString().slice(0, 10));
    setMotifSortie("");
    setSelected(null);
  }

  function closeSortie() {
    setShowSortie(null);
    setDateSortie("");
    setMotifSortie("");
  }

  async function confirmSortie(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (!showSortie) return;

    if (!dateSortie) {
      alert("Veuillez choisir la date de sortie.");
      return;
    }

    if (!motifSortie.trim()) {
      alert("Veuillez saisir le motif de sortie.");
      return;
    }

    if (
      showSortie.dateEmbauche &&
      dateSortie < showSortie.dateEmbauche
    ) {
      alert("La date de sortie ne peut pas précéder la date d'embauche.");
      return;
    }

    const confirmed = window.confirm(
      `Confirmer la sortie de ${showSortie.name} ?`
    );

    if (!confirmed) return;

    try {
      await onUpdate({
        ...showSortie,
        status: "Sorti",
        dateSortie,
        motifSortie: motifSortie.trim(),
      });
      closeSortie();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Erreur lors de la mise à jour.");
    }
  }

  return (
    <div className="employees-page">
      {/* Header */}
      <div className="page-header">
        <div>
          <h1>Gestion des employés</h1>
          <p>Gestion des informations et du personnel</p>
        </div>

        <div className="header-actions-group">
          {onOpenArchive && archivedCount > 0 && (
            <button
              type="button"
              className="secondary-button"
              onClick={onOpenArchive}
            >
              Archive ({archivedCount})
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
          <button className="primary-button" onClick={startAdd}>
            + Ajouter un employé
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="filter-bar">
        <label className="filter-field filter-search">
          Recherche globale
          <input
            type="search"
            placeholder="Nom, matricule, CIN, téléphone, adresse, observations..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>

        <label className="filter-field">
          Poste
          <select
            value={filterPoste}
            onChange={(e) => setFilterPoste(e.target.value)}
          >
            <option value="">Tous les postes</option>
            {posteOptions.map((poste) => (
              <option key={poste} value={poste}>
                {poste}
              </option>
            ))}
          </select>
        </label>

        <label className="filter-field">
          Site
          <SearchableSelect
            value={filterSite}
            onChange={setFilterSite}
            placeholder="Tous les sites..."
            emptyOptionLabel="Tous les sites"
            options={[
              { value: "__none__", label: "Sans site" },
              ...siteOptions.map((siteName) => ({
                value: siteName,
                label: siteName,
              })),
            ]}
          />
        </label>

        <label className="filter-field">
          Type de contrat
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
          Statut
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
          >
            <option value="">Tous les statuts</option>
            <option value="Actif">Actif</option>
            <option value="Congé">Congé</option>
            <option value="Suspendu">Suspendu</option>
            <option value="Sorti">Sorti</option>
          </select>
        </label>

        <label className="filter-field">
          Alerte contrat
          <select
            value={filterContractState}
            onChange={(e) => setFilterContractState(e.target.value)}
          >
            <option value="">Tous</option>
            <option value="valid">Contrat valide</option>
            <option value="expiring">Expire dans ≤ 30 j</option>
            <option value="expired">Contrat expiré</option>
          </select>
        </label>

        <label className="filter-field">
          Embauche dès le
          <input
            type="date"
            value={filterEmbaucheFrom}
            onChange={(e) => setFilterEmbaucheFrom(e.target.value)}
          />
        </label>

        <label className="filter-field">
          Embauche jusqu'au
          <input
            type="date"
            value={filterEmbaucheTo}
            onChange={(e) => setFilterEmbaucheTo(e.target.value)}
          />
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

      {/* Employee form modal */}
      {showForm && (
        <div
          className="password-modal-backdrop no-print"
          onClick={closeForm}
          role="dialog"
          aria-modal="true"
          aria-labelledby="employee-form-modal-title"
        >
          <section
            className="panel employee-form-panel modal-dialog modal-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="password-modal-header">
              <h2 id="employee-form-modal-title" style={{ margin: 0 }}>
                {editingId ? "Modifier l'employé" : "Nouvel employé"}
              </h2>
              <button
                type="button"
                className="modal-close-button"
                onClick={closeForm}
                aria-label="Fermer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={submitEmployee}>
            <div className="form-grid">
              <label>
                Nom complet
                <input
                  value={form.name}
                  onChange={(e) => changeField("name", e.target.value)}
                  required
                />
              </label>

              <label>
                CIN
                <input
                  value={form.cin}
                  onChange={(e) => changeField("cin", e.target.value)}
                />
              </label>

              <label>
                Téléphone
                <input
                  value={form.telephone}
                  onChange={(e) => changeField("telephone", e.target.value)}
                />
              </label>

              <label>
                Poste
                <input
                  value={form.poste}
                  onChange={(e) => changeField("poste", e.target.value)}
                  required
                />
              </label>

              <label>
                Site
                <SearchableSelect
                  value={form.site}
                  onChange={(nextSite) => changeField("site", nextSite)}
                  placeholder="Tapez un site..."
                  emptyOptionLabel="Aucun site"
                  options={sites.map((site) => ({
                    value: site.name,
                    label: site.name,
                    sublabel: site.client || site.address || undefined,
                    keywords: `${site.client} ${site.address} ${site.manager}`,
                  }))}
                />
              </label>

              <label>
                Date d'embauche
                <input
                  type="date"
                  value={form.dateEmbauche}
                  onChange={(e) => changeField("dateEmbauche", e.target.value)}
                  required
                />
              </label>

              <label>
                Salaire
                <input
                  type="number"
                  min="0"
                  value={form.salaire}
                  onChange={(e) =>
                    changeField("salaire", Number(e.target.value))
                  }
                />
              </label>

              <label>
                Type de contrat
                <select
                  value={form.contrat}
                  onChange={(e) => changeField("contrat", e.target.value)}
                >
                  <option value="ANAPEC">ANAPEC</option>
                  <option value="CDD">CDD</option>
                  <option value="CDI">CDI</option>
                  <option value="Sans contrat">Sans contrat</option>
                </select>
              </label>

              {(form.contrat === "CDD" || form.contrat === "ANAPEC") && (
                <label>
                  Date de fin de contrat *
                  <input
                    type="date"
                    value={form.dateFinContrat || ""}
                    min={form.dateEmbauche || undefined}
                    onChange={(e) =>
                      changeField("dateFinContrat", e.target.value)
                    }
                    required
                  />
                </label>
              )}

              <label>
                Statut
                <select
                  value={form.status}
                  onChange={(e) => changeField("status", e.target.value)}
                >
                  <option>Actif</option>
                  <option>Congé</option>
                  <option>Suspendu</option>
                </select>
              </label>

              <label className="full-width">
                Adresse
                <input
                  value={form.adresse}
                  onChange={(e) => changeField("adresse", e.target.value)}
                />
              </label>

              <label className="full-width">
                Observations
                <textarea
                  value={form.observations}
                  onChange={(e) => changeField("observations", e.target.value)}
                />
              </label>
            </div>

            <div className="form-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={closeForm}
              >
                Annuler
              </button>

              <button type="submit" className="primary-button">
                {editingId ? "Enregistrer les modifications" : "Ajouter"}
              </button>
            </div>
          </form>
        </section>
        </div>
      )}

      {/* Sortie modal */}
      {showSortie && (
        <div
          className="password-modal-backdrop no-print"
          onClick={closeSortie}
          role="dialog"
          aria-modal="true"
          aria-labelledby="employee-sortie-modal-title"
        >
          <section
            className="panel sortie-panel modal-dialog modal-sm"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="password-modal-header">
              <h2 id="employee-sortie-modal-title" style={{ margin: 0 }}>
                Sortie de l'employé
              </h2>
              <button
                type="button"
                className="modal-close-button"
                onClick={closeSortie}
                aria-label="Fermer"
              >
                ✕
              </button>
            </div>

            <p>
              Employé : <strong>{showSortie.name}</strong>
            </p>

            <form onSubmit={confirmSortie}>
            <label>
              Date de sortie
              <input
                type="date"
                value={dateSortie}
                min={showSortie.dateEmbauche || undefined}
                onChange={(e) => setDateSortie(e.target.value)}
                required
              />
            </label>

            <label>
              Motif / Observation
              <textarea
                value={motifSortie}
                onChange={(e) => setMotifSortie(e.target.value)}
                placeholder="Ex : démission, fin de contrat, licenciement..."
                required
              />
            </label>

            <div className="form-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={closeSortie}
              >
                Annuler
              </button>

              <button type="submit" className="danger-button">
                Confirmer la sortie
              </button>
            </div>
          </form>
        </section>
        </div>
      )}

      {/* Employee details modal */}
      {selected && (
        <div
          className="password-modal-backdrop no-print"
          onClick={() => setSelected(null)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="employee-details-modal-title"
        >
          <section
            className="panel employee-details modal-dialog modal-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="details-header">
              <div>
                <h2 id="employee-details-modal-title">{selected.name}</h2>
                <p>{selected.poste}</p>
              </div>

              <div className="header-actions-group">
                <button
                  type="button"
                  className="edit-button"
                  onClick={() => startEdit(selected)}
                >
                  Modifier
                </button>
                <button
                  type="button"
                  className="modal-close-button"
                  onClick={() => setSelected(null)}
                  aria-label="Fermer"
                >
                  ✕
                </button>
              </div>
            </div>

          <div className="details-grid">
            <div>
              <strong>CIN</strong>
              <span>{selected.cin || "—"}</span>
            </div>

            <div>
              <strong>Téléphone</strong>
              <span>{selected.telephone || "—"}</span>
            </div>

            <div>
              <strong>Site</strong>
              <span>{selected.site || "—"}</span>
            </div>

            <div>
              <strong>Date d'embauche</strong>
              <span>{selected.dateEmbauche || "—"}</span>
            </div>

            <div>
              <strong>Salaire</strong>
              <span>{selected.salaire} DH</span>
            </div>

            <div>
              <strong>Contrat</strong>
              <span>{selected.contrat || "—"}</span>
            </div>

            <div>
              <strong>Fin de contrat</strong>
              <span>
                {selected.dateFinContrat ||
                  (selected.contrat === "CDI"
                    ? "Indéterminée (CDI)"
                    : "—")}
              </span>
            </div>

            <div>
              <strong>Statut</strong>
              <span>{getDisplayStatus(selected)}</span>
            </div>

            <div>
              <strong>Adresse</strong>
              <span>{selected.adresse || "—"}</span>
            </div>

            {selected.dateSortie && (
              <div>
                <strong>Date de sortie</strong>
                <span>{selected.dateSortie}</span>
              </div>
            )}

            {selected.motifSortie && (
              <div className="full-width">
                <strong>Motif de sortie</strong>
                <span>{selected.motifSortie}</span>
              </div>
            )}

            {selected.observations && (
              <div className="full-width">
                <strong>Observations</strong>
                <span>{selected.observations}</span>
              </div>
            )}
          </div>
        </section>
        </div>
      )}

      {/* Employees table */}
      <section className="panel">
        <div className="table-wrapper">
          <table className="employees-table">
            <thead>
              <tr>
                <th>Matricule</th>
                <th>Employé</th>
                <th>Poste</th>
                <th>Site</th>
                <th>Contrat</th>
                <th>Statut</th>
                <th>Actions</th>
              </tr>
            </thead>

            <tbody>
              {filteredEmployees.map((employee) => {
                const displayStatus = getDisplayStatus(employee);
                const contractBadge = getContractBadge(employee);
                return (
                  <tr key={employee.id}>
                    <td>{employee.id.slice(0, 8)}</td>

                    <td>
                      <strong>{employee.name}</strong>
                      <small>{employee.telephone}</small>
                    </td>

                    <td>{employee.poste}</td>

                    <td>{employee.site || "—"}</td>

                    <td>
                      <span>{employee.contrat || "Sans contrat"}</span>
                      {contractBadge && (
                        <span
                          className={`status-badge ${contractBadge.className}`}
                          style={{ marginLeft: "6px" }}
                        >
                          {contractBadge.label}
                        </span>
                      )}
                    </td>

                    <td>
                      <span
                        className={`status-badge ${
                          displayStatus === "Sorti"
                            ? "status-sorti"
                            : displayStatus === "Actif"
                            ? "status-actif"
                            : "status-other"
                        }`}
                      >
                        {displayStatus}
                      </span>
                    </td>

                  <td>
                    <div className="employee-actions">
                      <button
                        className="details-button"
                        onClick={() => setSelected(employee)}
                      >
                        Fiche
                      </button>

                      <button
                        className="edit-button"
                        onClick={() => startEdit(employee)}
                      >
                        Modifier
                      </button>

                      {employee.status !== "Sorti" && (
                        <button
                          className="danger-button"
                          onClick={() => openSortie(employee)}
                        >
                          Sortie
                        </button>
                      )}

                      <button
                        className="delete-button"
                        onClick={() => void removeEmployee(employee)}
                      >
                        Supprimer
                      </button>
                    </div>
                  </td>
                </tr>
                );
              })}

              {filteredEmployees.length === 0 && (
                <tr>
                  <td colSpan={7} className="empty-table">
                    Aucun employé trouvé.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
