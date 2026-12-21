import { useState } from "react";
import * as XLSX from "xlsx";
import { getWorkedDayValue } from "./Pointage";
import SearchableSelect from "./SearchableSelect";
import type { Attendance, Employee, Leave, Remise } from "./types";

type Props = {
  employees: Employee[];
  attendance: Attendance[];
  leaves: Leave[];
  remises: Remise[];
  onAddRemise: (remise: Remise) => Promise<void> | void;
  onDeleteRemise: (id: string) => Promise<void> | void;
};

export default function Paie({
  employees,
  attendance,
  leaves,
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

  const [remiseSearch, setRemiseSearch] = useState("");
  const [remiseFilterEmployeeId, setRemiseFilterEmployeeId] = useState("");
  const [remiseFilterType, setRemiseFilterType] = useState("");

  const [paieSearch, setPaieSearch] = useState("");
  const [paieSite, setPaieSite] = useState("");
  const [paiePoste, setPaiePoste] = useState("");
  const [paieContrat, setPaieContrat] = useState("");
  const [paieStatus, setPaieStatus] = useState("");
  const [paieRemiseState, setPaieRemiseState] = useState("");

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

    const congeDates = new Set(
      monthAttendance
        .filter((record) => record.status === "Congé")
        .map((record) => record.date)
    );
    const recordedDates = new Set(monthAttendance.map((record) => record.date));

    const monthStart = `${month}-01`;
    const [mYear, mNum] = month.split("-").map(Number);
    const daysInMonth = new Date(mYear, mNum, 0).getDate();
    const monthEnd = `${month}-${String(daysInMonth).padStart(2, "0")}`;

    for (const leave of leaves) {
      if (leave.employeeId !== employee.id || leave.status !== "Accepté") {
        continue;
      }
      const startStr =
        leave.dateDebut > monthStart ? leave.dateDebut : monthStart;
      const endStr = leave.dateFin < monthEnd ? leave.dateFin : monthEnd;
      if (startStr > endStr) continue;

      const cur = new Date(`${startStr}T12:00:00`);
      const end = new Date(`${endStr}T12:00:00`);
      while (cur <= end) {
        const y = cur.getFullYear();
        const m = String(cur.getMonth() + 1).padStart(2, "0");
        const d = String(cur.getDate()).padStart(2, "0");
        const dayStr = `${y}-${m}-${d}`;
        if (!recordedDates.has(dayStr)) {
          congeDates.add(dayStr);
        }
        cur.setDate(cur.getDate() + 1);
      }
    }

    const congeDays = congeDates.size;
    const payableDays = Number((workedDays + congeDays).toFixed(2));

    const reposDays = new Set(
      monthAttendance
        .filter((record) => record.status === "Repos")
        .map((record) => record.date)
    ).size;

    const calculatedSalary = payableDays * dailySalary;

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
      congeDays,
      payableDays,
      reposDays,
      calculatedSalary,
      employeeRemises,
      totalRemises,
      netSalary,
    };
  });

  const paieSites = Array.from(
    new Set(employeesForMonth.map((e) => e.site.trim()).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));

  const paiePostes = Array.from(
    new Set(employeesForMonth.map((e) => e.poste.trim()).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));

  const filteredPayroll = payroll.filter((row) => {
    const q = paieSearch.trim().toLowerCase();
    if (q) {
      const hay = `${row.id} ${row.name} ${row.cin} ${row.poste} ${row.site} ${row.contractType} ${row.status}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (paieSite === "__none__") {
      if (row.site.trim() !== "") return false;
    } else if (paieSite && row.site !== paieSite) {
      return false;
    }
    if (paiePoste && row.poste !== paiePoste) return false;
    if (paieContrat === "__contracted__") {
      if (!row.hasContract) return false;
    } else if (paieContrat === "__non_contracted__") {
      if (row.hasContract) return false;
    } else if (paieContrat && row.contractType !== paieContrat) {
      return false;
    }
    if (paieStatus && row.status !== paieStatus) return false;
    if (paieRemiseState === "with" && row.employeeRemises <= 0) return false;
    if (paieRemiseState === "without" && row.employeeRemises > 0) return false;
    return true;
  });

  const hasPaieFilters = Boolean(
    paieSearch ||
      paieSite ||
      paiePoste ||
      paieContrat ||
      paieStatus ||
      paieRemiseState
  );

  function resetPaieFilters() {
    setPaieSearch("");
    setPaieSite("");
    setPaiePoste("");
    setPaieContrat("");
    setPaieStatus("");
    setPaieRemiseState("");
  }

  const filteredRemises = remises.filter((remise) => {
    const emp = employees.find((item) => item.id === remise.employeeId);
    const q = remiseSearch.trim().toLowerCase();
    if (q) {
      const hay = `${emp?.name ?? ""} ${remise.type} ${remise.motif}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (remiseFilterEmployeeId && remise.employeeId !== remiseFilterEmployeeId) {
      return false;
    }
    if (remiseFilterType && remise.type !== remiseFilterType) return false;
    return true;
  });

  const hasRemiseFilters = Boolean(
    remiseSearch || remiseFilterEmployeeId || remiseFilterType
  );

  function resetRemiseFilters() {
    setRemiseSearch("");
    setRemiseFilterEmployeeId("");
    setRemiseFilterType("");
  }

  const contractedEmployees = filteredPayroll.filter(
    (employee) => employee.hasContract
  );

  const nonContractedEmployees = filteredPayroll.filter(
    (employee) => !employee.hasContract
  );

  const totalBrut = filteredPayroll.reduce(
    (sum, employee) => sum + employee.calculatedSalary,
    0
  );

  const totalRemises = filteredPayroll.reduce(
    (sum, employee) => sum + employee.totalRemises,
    0
  );

  const totalNet = filteredPayroll.reduce(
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

  function exportExcel() {
    if (filteredPayroll.length === 0) {
      alert("Aucune donnée de paie à exporter.");
      return;
    }

    const round2 = (n: number) => Number(n.toFixed(2));
    const wb = XLSX.utils.book_new();

    const makeSheet = (rows: (string | number)[][]) => {
      const ws = XLSX.utils.aoa_to_sheet(rows);
      const colCount = Math.max(...rows.map((r) => r.length));
      ws["!cols"] = Array.from({ length: colCount }, (_, colIdx) => {
        const maxLen = rows.reduce((max, r) => {
          const val = r[colIdx];
          return Math.max(max, val !== undefined && val !== null ? String(val).length : 0);
        }, 10);
        return { wch: Math.min(maxLen + 4, 38) };
      });
      return ws;
    };

    // Sheet 1: Récapitulatif général
    const summaryRows: (string | number)[][] = [
      [`ÉTAT DE PAIE — ${monthLabel.toUpperCase()}`],
      [useRemises ? "Remises appliquées sur le net à payer" : "Remises non appliquées au net à payer"],
      [],
      [
        "Nom et prénom",
        "Site",
        "Salaire de base (DH)",
        "Prix / jour (DH)",
        "Jours travaillés",
        "Jours congé (payés)",
        "Jours payés",
        "Jours repos (non payés)",
        "Salaire calculé (DH)",
        "Remises (DH)",
        "Net à payer (DH)",
      ],
      ...filteredPayroll.map((emp) => [
        emp.name,
        emp.site || "Sans site",
        round2(emp.baseSalary),
        round2(emp.dailySalary),
        round2(emp.workedDays),
        emp.congeDays,
        round2(emp.payableDays),
        emp.reposDays,
        round2(emp.calculatedSalary),
        round2(emp.totalRemises),
        round2(emp.netSalary),
      ]),
      [
        "TOTAL",
        "",
        round2(filteredPayroll.reduce((s, e) => s + e.baseSalary, 0)),
        "",
        round2(filteredPayroll.reduce((s, e) => s + e.workedDays, 0)),
        filteredPayroll.reduce((s, e) => s + e.congeDays, 0),
        round2(filteredPayroll.reduce((s, e) => s + e.payableDays, 0)),
        filteredPayroll.reduce((s, e) => s + e.reposDays, 0),
        round2(totalBrut),
        round2(totalRemises),
        round2(totalNet),
      ],
    ];
    XLSX.utils.book_append_sheet(wb, makeSheet(summaryRows), "Récapitulatif");

    // Sheet 2: Employés avec contrat
    const contractedRows: (string | number)[][] = [
      [`EMPLOYÉS AVEC CONTRAT — ${monthLabel.toUpperCase()}`],
      [],
      [
        "Nom et prénom",
        "Site",
        "Salaire de base (DH)",
        "Prix / jour (DH)",
        "Jours travaillés",
        "Jours congé",
        "Jours payés",
        "Salaire calculé (DH)",
        "Remises (DH)",
        "Net à payer (DH)",
      ],
      ...contractedEmployees.map((emp) => [
        emp.name,
        emp.site || "Sans site",
        round2(emp.baseSalary),
        round2(emp.dailySalary),
        round2(emp.workedDays),
        emp.congeDays,
        round2(emp.payableDays),
        round2(emp.calculatedSalary),
        round2(emp.totalRemises),
        round2(emp.netSalary),
      ]),
      [
        "TOTAL",
        "",
        round2(contractedEmployees.reduce((s, e) => s + e.baseSalary, 0)),
        "",
        round2(contractedEmployees.reduce((s, e) => s + e.workedDays, 0)),
        contractedEmployees.reduce((s, e) => s + e.congeDays, 0),
        round2(contractedEmployees.reduce((s, e) => s + e.payableDays, 0)),
        round2(contractedEmployees.reduce((s, e) => s + e.calculatedSalary, 0)),
        round2(contractedEmployees.reduce((s, e) => s + e.totalRemises, 0)),
        round2(contractedEmployees.reduce((s, e) => s + e.netSalary, 0)),
      ],
    ];
    XLSX.utils.book_append_sheet(wb, makeSheet(contractedRows), "Avec contrat");

    // Sheet 3: Employés sans contrat
    const nonContractedRows: (string | number)[][] = [
      [`EMPLOYÉS SANS CONTRAT — ${monthLabel.toUpperCase()}`],
      [],
      [
        "Nom et prénom",
        "Site",
        "Salaire de base (DH)",
        "Prix / jour (DH)",
        "Jours travaillés",
        "Jours congé",
        "Jours payés",
        "Jours repos",
        "Salaire calculé (DH)",
        "Remises (DH)",
        "Net à payer (DH)",
        "Signature",
      ],
      ...nonContractedEmployees.map((emp) => [
        emp.name,
        emp.site || "Sans site",
        round2(emp.baseSalary),
        round2(emp.dailySalary),
        round2(emp.workedDays),
        emp.congeDays,
        round2(emp.payableDays),
        emp.reposDays,
        round2(emp.calculatedSalary),
        round2(emp.totalRemises),
        round2(emp.netSalary),
        "",
      ]),
      [
        "TOTAL",
        "",
        round2(nonContractedEmployees.reduce((s, e) => s + e.baseSalary, 0)),
        "",
        round2(nonContractedEmployees.reduce((s, e) => s + e.workedDays, 0)),
        nonContractedEmployees.reduce((s, e) => s + e.congeDays, 0),
        round2(nonContractedEmployees.reduce((s, e) => s + e.payableDays, 0)),
        nonContractedEmployees.reduce((s, e) => s + e.reposDays, 0),
        round2(nonContractedEmployees.reduce((s, e) => s + e.calculatedSalary, 0)),
        round2(nonContractedEmployees.reduce((s, e) => s + e.totalRemises, 0)),
        round2(nonContractedEmployees.reduce((s, e) => s + e.netSalary, 0)),
        "",
      ],
    ];
    XLSX.utils.book_append_sheet(wb, makeSheet(nonContractedRows), "Sans contrat");

    // Sheet 4: Remises
    const remiseRows: (string | number)[][] = [
      [`REMISES ET RETENUES — ${monthLabel.toUpperCase()}`],
      [],
      ["Employé", "Type", "Motif", "Montant (DH)"],
      ...filteredRemises.map((r) => {
        const emp = employees.find((item) => item.id === r.employeeId);
        return [
          emp?.name ?? "Employé inconnu",
          r.type,
          r.motif,
          round2(r.montant),
        ];
      }),
      [
        "TOTAL",
        "",
        "",
        round2(filteredRemises.reduce((s, r) => s + r.montant, 0)),
      ],
    ];
    XLSX.utils.book_append_sheet(wb, makeSheet(remiseRows), "Remises");

    XLSX.writeFile(wb, `etat_paie_${month}.xlsx`);
  }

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
          <SearchableSelect
            value={employeeId}
            onChange={setEmployeeId}
            placeholder="Tapez un nom d'employé..."
            options={employeesForMonth.map((employee) => ({
              value: employee.id,
              label: employee.name,
              sublabel: `${employee.poste}${employee.site ? ` · ${employee.site}` : ""}`,
              keywords: `${employee.id} ${employee.cin} ${employee.poste} ${employee.site}`,
            }))}
          />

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

        <div className="filter-bar">
          <label className="filter-field filter-search">
            Recherche remise
            <input
              type="search"
              placeholder="Employé ou motif..."
              value={remiseSearch}
              onChange={(e) => setRemiseSearch(e.target.value)}
            />
          </label>

          <label className="filter-field">
            Employé
            <SearchableSelect
              value={remiseFilterEmployeeId}
              onChange={setRemiseFilterEmployeeId}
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
            Type de remise
            <select
              value={remiseFilterType}
              onChange={(e) => setRemiseFilterType(e.target.value)}
            >
              <option value="">Tous les types</option>
              <option value="Avance">Avance</option>
              <option value="Perte de tenue">Perte de tenue</option>
              <option value="Retenue financière">Retenue financière</option>
              <option value="Autre">Autre</option>
            </select>
          </label>

          <div className="filter-bar-actions">
            <span className="filter-count">
              {filteredRemises.length} / {remises.length} remise(s)
            </span>
            {hasRemiseFilters && (
              <button
                type="button"
                className="filter-reset-btn"
                onClick={resetRemiseFilters}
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
                <th>Employé</th>
                <th>Type</th>
                <th>Motif</th>
                <th>Montant</th>
                <th>Action</th>
              </tr>
            </thead>

            <tbody>
              {filteredRemises.map((remise) => {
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

              {filteredRemises.length === 0 && (
                <tr>
                  <td colSpan={5} className="empty-table">
                    {remises.length === 0
                      ? "Aucune remise enregistrée"
                      : "Aucune remise ne correspond aux filtres."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <hr />

        <h3>Récapitulatif des salaires</h3>

        <div className="filter-bar">
          <label className="filter-field filter-search">
            Recherche employé
            <input
              type="search"
              placeholder="Nom, CIN, poste, site, contrat..."
              value={paieSearch}
              onChange={(e) => setPaieSearch(e.target.value)}
            />
          </label>

          <label className="filter-field">
            Site
            <SearchableSelect
              value={paieSite}
              onChange={setPaieSite}
              placeholder="Tous les sites..."
              emptyOptionLabel="Tous les sites"
              options={[
                { value: "__none__", label: "Sans site" },
                ...paieSites.map((s) => ({ value: s, label: s })),
              ]}
            />
          </label>

          <label className="filter-field">
            Poste
            <select
              value={paiePoste}
              onChange={(e) => setPaiePoste(e.target.value)}
            >
              <option value="">Tous les postes</option>
              {paiePostes.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </label>

          <label className="filter-field">
            Contrat
            <select
              value={paieContrat}
              onChange={(e) => setPaieContrat(e.target.value)}
            >
              <option value="">Tous</option>
              <option value="__contracted__">Avec contrat</option>
              <option value="__non_contracted__">Sans contrat</option>
              <option value="CDI">CDI</option>
              <option value="CDD">CDD</option>
              <option value="ANAPEC">ANAPEC</option>
              <option value="Autre">Autre</option>
            </select>
          </label>

          <label className="filter-field">
            Statut employé
            <select
              value={paieStatus}
              onChange={(e) => setPaieStatus(e.target.value)}
            >
              <option value="">Tous</option>
              <option value="Actif">Actif</option>
              <option value="Congé">Congé</option>
              <option value="Suspendu">Suspendu</option>
              <option value="Sorti">Sorti</option>
            </select>
          </label>

          <label className="filter-field">
            Remises
            <select
              value={paieRemiseState}
              onChange={(e) => setPaieRemiseState(e.target.value)}
            >
              <option value="">Tous</option>
              <option value="with">Avec remise</option>
              <option value="without">Sans remise</option>
            </select>
          </label>

          <div className="filter-bar-actions">
            <span className="filter-count">
              {filteredPayroll.length} / {payroll.length} employé(s)
            </span>
            {hasPaieFilters && (
              <button
                type="button"
                className="filter-reset-btn"
                onClick={resetPaieFilters}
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
                <th>Employé</th>
                <th>Salaire base</th>
                <th>Jours payés</th>
                <th>Salaire calculé</th>
                <th>Remises</th>
                <th>Net à payer</th>
              </tr>
            </thead>

            <tbody>
              {filteredPayroll.length === 0 ? (
                <tr>
                  <td colSpan={6} className="empty-table">
                    Aucun employé ne correspond aux filtres.
                  </td>
                </tr>
              ) : (
                filteredPayroll.map((employee) => (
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
                      <br />
                      <small>
                        {employee.site || "Sans site"} · {employee.contractType}
                      </small>
                    </td>
                    <td>{formatDH(employee.baseSalary)}</td>
                    <td>
                      <strong>{employee.payableDays}</strong>
                      {employee.congeDays > 0 && (
                        <>
                          <br />
                          <small>
                            {employee.workedDays} trav. + {employee.congeDays} congé
                          </small>
                        </>
                      )}
                    </td>
                    <td>{formatDH(employee.calculatedSalary)}</td>
                    <td>{formatDH(employee.totalRemises)}</td>
                    <td>
                      <strong>{formatDH(employee.netSalary)}</strong>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="paie-export-actions">
          <button
            type="button"
            className="paie-pdf-button"
            onClick={() => window.print()}
          >
            Exporter le récapitulatif PDF
          </button>

          <button
            type="button"
            className="paie-excel-button"
            onClick={exportExcel}
          >
            Exporter en Excel (.xlsx)
          </button>
        </div>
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
              <th>Jours payés</th>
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
                <td>
                  {employee.payableDays}
                  {employee.congeDays > 0 ? ` (${employee.workedDays}+${employee.congeDays}C)` : ""}
                </td>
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
