import { useRef, useState, type ChangeEvent } from "react";
import * as XLSX from "xlsx";
import { api } from "./api";
import type {
  ContractImportPayloadRow,
  EmployeeImportPayloadRow,
  ImportResult,
  ImportTarget,
  SiteImportPayloadRow,
} from "./types";

type Props = {
  initialTarget?: ImportTarget;
  onClose: () => void;
  onImported: () => Promise<void> | void;
};

type ColumnSpec = {
  field: string;
  header: string;
  aliases: string[];
  required: boolean;
  description: string;
  example: string;
};

const SITE_COLUMNS: ColumnSpec[] = [
  {
    field: "name",
    header: "nom",
    aliases: ["nom", "name", "site", "nom du site", "nom site", "libelle"],
    required: true,
    description: "Nom unique du site",
    example: "Marrakech Centre",
  },
  {
    field: "client",
    header: "client",
    aliases: ["client", "societe", "entreprise", "nom client"],
    required: false,
    description: "Nom du client rattaché",
    example: "Banque Atlas",
  },
  {
    field: "address",
    header: "adresse",
    aliases: ["adresse", "address", "lieu", "localisation"],
    required: false,
    description: "Adresse complète du site",
    example: "Av. Mohammed V, Marrakech",
  },
  {
    field: "manager",
    header: "responsable",
    aliases: ["responsable", "manager", "chef de site", "superviseur"],
    required: false,
    description: "Nom du responsable du site",
    example: "Karim Mansouri",
  },
  {
    field: "status",
    header: "statut",
    aliases: ["statut", "status", "etat"],
    required: false,
    description: "Valeurs : Actif | Inactif (défaut : Actif)",
    example: "Actif",
  },
];

const EMPLOYEE_COLUMNS: ColumnSpec[] = [
  {
    field: "name",
    header: "nom",
    aliases: ["nom", "name", "nom complet", "employe", "fullname", "nom et prenom"],
    required: true,
    description: "Nom et prénom complet de l'employé",
    example: "Ahmed Benali",
  },
  {
    field: "cin",
    header: "cin",
    aliases: ["cin", "cni", "carte nationale", "matricule"],
    required: false,
    description: "Numéro CIN (sert aussi d'identifiant unique)",
    example: "EE123456",
  },
  {
    field: "poste",
    header: "poste",
    aliases: ["poste", "fonction", "role", "metier", "job"],
    required: false,
    description: "Poste occupé",
    example: "Agent de sécurité",
  },
  {
    field: "site",
    header: "site",
    aliases: ["site", "affectation", "lieu", "nom site"],
    required: false,
    description: "Nom du site d'affectation",
    example: "Marrakech Centre",
  },
  {
    field: "telephone",
    header: "telephone",
    aliases: ["telephone", "tel", "phone", "gsm", "mobile"],
    required: false,
    description: "Numéro de téléphone",
    example: "0612345678",
  },
  {
    field: "dateEmbauche",
    header: "dateEmbauche",
    aliases: [
      "dateembauche",
      "date embauche",
      "date d'embauche",
      "embauche",
      "date entree",
      "date debut",
    ],
    required: true,
    description: "Format AAAA-MM-JJ ou JJ/MM/AAAA (ou cellule Date Excel)",
    example: "2026-01-15",
  },
  {
    field: "salaire",
    header: "salaire",
    aliases: ["salaire", "salaire de base", "salaire base", "salary", "remuneration"],
    required: false,
    description: "Montant mensuel en DH (nombre >= 0)",
    example: "4500",
  },
  {
    field: "contrat",
    header: "contrat",
    aliases: ["contrat", "type contrat", "type de contrat", "contract"],
    required: false,
    description: "Valeurs : CDI | CDD | ANAPEC | Sans contrat | Autre",
    example: "CDD",
  },
  {
    field: "dateFinContrat",
    header: "dateFinContrat",
    aliases: [
      "datefincontrat",
      "date fin contrat",
      "date de fin de contrat",
      "date fin",
      "fin contrat",
    ],
    required: false,
    description: "Obligatoire pour CDD / ANAPEC (>= dateEmbauche). Vide pour CDI",
    example: "2027-01-14",
  },
  {
    field: "status",
    header: "statut",
    aliases: ["statut", "status", "etat"],
    required: false,
    description: "Valeurs : Actif | Congé | Suspendu | Sorti (défaut : Actif)",
    example: "Actif",
  },
  {
    field: "adresse",
    header: "adresse",
    aliases: ["adresse", "address", "domicile"],
    required: false,
    description: "Adresse personnelle de l'employé",
    example: "Quartier Guéliz, Marrakech",
  },
  {
    field: "observations",
    header: "observations",
    aliases: ["observations", "observation", "note", "notes", "remarque"],
    required: false,
    description: "Remarques RH éventuelles",
    example: "Permis B",
  },
];

const CONTRACT_COLUMNS: ColumnSpec[] = [
  {
    field: "cin",
    header: "cin",
    aliases: ["cin", "cni", "carte nationale"],
    required: false,
    description: "CIN de l'employé (prioritaire si 2 employés ont le même nom)",
    example: "EE123456",
  },
  {
    field: "employeeName",
    header: "employe",
    aliases: ["employe", "nom", "name", "nom complet", "employeename", "nom employe"],
    required: true,
    description: "Nom complet de l'employé (ou renseigner cin / employeeId)",
    example: "Ahmed Benali",
  },
  {
    field: "employeeId",
    header: "employeeId",
    aliases: ["employeeid", "matricule", "id employe"],
    required: false,
    description: "Identifiant interne (optionnel si cin ou employe renseigné)",
    example: "",
  },
  {
    field: "type",
    header: "type",
    aliases: ["type", "type contrat", "type de contrat", "contrat"],
    required: true,
    description: "Valeurs : CDI | CDD | ANAPEC | Autre",
    example: "CDD",
  },
  {
    field: "salaire",
    header: "salaire",
    aliases: ["salaire", "salary", "montant"],
    required: true,
    description: "Salaire mensuel en DH (nombre >= 0)",
    example: "4500",
  },
  {
    field: "dateDebut",
    header: "dateDebut",
    aliases: ["datedebut", "date debut", "date de debut", "debut"],
    required: true,
    description: "Date de début (AAAA-MM-JJ ou JJ/MM/AAAA)",
    example: "2026-01-15",
  },
  {
    field: "dateFin",
    header: "dateFin",
    aliases: ["datefin", "date fin", "date de fin", "fin"],
    required: false,
    description: "Obligatoire pour CDD / ANAPEC (>= dateDebut). Vide pour CDI",
    example: "2027-01-14",
  },
  {
    field: "statut",
    header: "statut",
    aliases: ["statut", "status", "etat"],
    required: false,
    description: "Valeurs : En cours | Terminé | Résilié (défaut : En cours)",
    example: "En cours",
  },
];

const TARGET_META: Record<
  ImportTarget,
  { label: string; filename: string; columns: ColumnSpec[] }
> = {
  sites: {
    label: "Sites",
    filename: "modele_sites_rhmanager.xlsx",
    columns: SITE_COLUMNS,
  },
  employees: {
    label: "Employés",
    filename: "modele_employes_rhmanager.xlsx",
    columns: EMPLOYEE_COLUMNS,
  },
  contracts: {
    label: "Contrats",
    filename: "modele_contrats_rhmanager.xlsx",
    columns: CONTRACT_COLUMNS,
  },
};

function normalizeHeader(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function normalizeCellDate(value: unknown): string {
  if (value === null || value === undefined || value === "") return "";

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, "0");
    const d = String(value.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    const parsed = XLSX.SSF.parse_date_code(value);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${parsed.y}-${String(parsed.m).padStart(2, "0")}-${String(
        parsed.d
      ).padStart(2, "0")}`;
    }
  }

  const str = String(value).trim();
  if (!str) return "";

  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return str;
  }

  const dmy = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  }

  return str;
}

function normalizeSalary(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const cleaned = String(value ?? "")
    .replace(/dh|mad/gi, "")
    .replace(/\s+/g, "")
    .replace(",", ".")
    .trim();
  if (!cleaned) return 0;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : -1;
}

function normalizeText(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

export default function ExcelImportModal({
  initialTarget = "employees",
  onClose,
  onImported,
}: Props) {
  const [target, setTarget] = useState<ImportTarget>(initialTarget);
  const [fileName, setFileName] = useState("");
  const [showGuide, setShowGuide] = useState(true);
  const [updateExisting, setUpdateExisting] = useState(false);
  const [autoCreateSites, setAutoCreateSites] = useState(true);
  const [importing, setImporting] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);

  const [siteRows, setSiteRows] = useState<SiteImportPayloadRow[]>([]);
  const [employeeRows, setEmployeeRows] = useState<EmployeeImportPayloadRow[]>(
    []
  );
  const [contractRows, setContractRows] = useState<ContractImportPayloadRow[]>(
    []
  );
  const [matchedHeaders, setMatchedHeaders] = useState<string[]>([]);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeMeta = TARGET_META[target];
  const currentRowCount =
    target === "sites"
      ? siteRows.length
      : target === "employees"
      ? employeeRows.length
      : contractRows.length;

  function resetParsedData() {
    setFileName("");
    setParseError(null);
    setResult(null);
    setSiteRows([]);
    setEmployeeRows([]);
    setContractRows([]);
    setMatchedHeaders([]);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  function switchTarget(nextTarget: ImportTarget) {
    setTarget(nextTarget);
    resetParsedData();
  }

  function downloadTemplate(forTarget: ImportTarget) {
    const meta = TARGET_META[forTarget];
    const headers = meta.columns.map((c) => c.header);

    let sampleRows: unknown[][] = [];
    if (forTarget === "sites") {
      sampleRows = [
        [
          "Marrakech Centre",
          "Banque Atlas",
          "Av. Mohammed V, Marrakech",
          "Karim Mansouri",
          "Actif",
        ],
        [
          "Guéliz",
          "Résidence Les Oliviers",
          "Rue de la Liberté, Marrakech",
          "Salma Idrissi",
          "Actif",
        ],
      ];
    } else if (forTarget === "employees") {
      sampleRows = [
        [
          "Ahmed Benali",
          "EE123456",
          "Agent de sécurité",
          "Marrakech Centre",
          "0612345678",
          "2026-01-15",
          "4500",
          "CDD",
          "2027-01-14",
          "Actif",
          "Quartier Guéliz, Marrakech",
          "Poste de jour",
        ],
        [
          "Youssef Amrani",
          "EE654321",
          "Superviseur",
          "Guéliz",
          "0698765432",
          "2025-06-01",
          "6500",
          "CDI",
          "",
          "Actif",
          "Av. Allal El Fassi",
          "",
        ],
      ];
    } else {
      sampleRows = [
        [
          "EE123456",
          "Ahmed Benali",
          "",
          "CDD",
          "4500",
          "2026-01-15",
          "2027-01-14",
          "En cours",
        ],
        [
          "EE654321",
          "Youssef Amrani",
          "",
          "CDI",
          "6500",
          "2025-06-01",
          "",
          "En cours",
        ],
      ];
    }

    const ws = XLSX.utils.aoa_to_sheet([headers, ...sampleRows]);
    ws["!cols"] = headers.map((h) => ({ wch: Math.max(h.length + 6, 18) }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, meta.label);
    XLSX.writeFile(wb, meta.filename);
  }

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setParseError(null);
    setResult(null);
    setFileName(file.name);

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: "array", cellDates: true });
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) {
        setParseError("Le fichier Excel ne contient aucune feuille.");
        return;
      }

      const sheet = workbook.Sheets[firstSheetName];
      const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
        header: 1,
        defval: "",
        blankrows: false,
      });

      if (matrix.length < 2) {
        setParseError(
          "Le fichier doit contenir au moins une ligne d'en-têtes et une ligne de données."
        );
        return;
      }

      const rawHeaders = matrix[0].map((cell) => normalizeText(cell));
      const aliasLookup = new Map<string, string>();
      for (const spec of activeMeta.columns) {
        aliasLookup.set(normalizeHeader(spec.header), spec.field);
        aliasLookup.set(normalizeHeader(spec.field), spec.field);
        for (const alias of spec.aliases) {
          aliasLookup.set(normalizeHeader(alias), spec.field);
        }
      }

      const colIndexToField = new Map<number, string>();
      const recognized: string[] = [];
      rawHeaders.forEach((headerText, idx) => {
        const mapped = aliasLookup.get(normalizeHeader(headerText));
        if (mapped && !Array.from(colIndexToField.values()).includes(mapped)) {
          colIndexToField.set(idx, mapped);
          recognized.push(`${headerText} → ${mapped}`);
        }
      });

      if (colIndexToField.size === 0) {
        setParseError(
          `Aucune colonne reconnue pour "${activeMeta.label}". Vérifiez les noms dans le guide ci-dessus ou téléchargez le modèle.`
        );
        return;
      }

      const dataRows = matrix.slice(1);
      const getField = (rowArr: unknown[], field: string): unknown => {
        for (const [colIdx, mappedField] of colIndexToField.entries()) {
          if (mappedField === field) {
            return rowArr[colIdx];
          }
        }
        return "";
      };

      const isNonEmptyRow = (rowArr: unknown[]) =>
        rowArr.some((cell) => normalizeText(cell) !== "");

      if (target === "sites") {
        const parsed: SiteImportPayloadRow[] = [];
        dataRows.forEach((rowArr, idx) => {
          if (!isNonEmptyRow(rowArr)) return;
          parsed.push({
            rowNumber: idx + 2,
            name: normalizeText(getField(rowArr, "name")),
            client: normalizeText(getField(rowArr, "client")),
            address: normalizeText(getField(rowArr, "address")),
            manager: normalizeText(getField(rowArr, "manager")),
            status: normalizeText(getField(rowArr, "status")) || "Actif",
          });
        });
        setSiteRows(parsed);
      } else if (target === "employees") {
        const parsed: EmployeeImportPayloadRow[] = [];
        dataRows.forEach((rowArr, idx) => {
          if (!isNonEmptyRow(rowArr)) return;
          const salaire = normalizeSalary(getField(rowArr, "salaire"));
          parsed.push({
            rowNumber: idx + 2,
            name: normalizeText(getField(rowArr, "name")),
            poste: normalizeText(getField(rowArr, "poste")),
            site: normalizeText(getField(rowArr, "site")),
            status: normalizeText(getField(rowArr, "status")) || "Actif",
            cin: normalizeText(getField(rowArr, "cin")),
            telephone: normalizeText(getField(rowArr, "telephone")),
            dateEmbauche: normalizeCellDate(getField(rowArr, "dateEmbauche")),
            salaire,
            contrat: normalizeText(getField(rowArr, "contrat")) || "Sans contrat",
            dateFinContrat: normalizeCellDate(
              getField(rowArr, "dateFinContrat")
            ),
            adresse: normalizeText(getField(rowArr, "adresse")),
            observations: normalizeText(getField(rowArr, "observations")),
          });
        });
        setEmployeeRows(parsed);
      } else {
        const parsed: ContractImportPayloadRow[] = [];
        dataRows.forEach((rowArr, idx) => {
          if (!isNonEmptyRow(rowArr)) return;
          const salaire = normalizeSalary(getField(rowArr, "salaire"));
          parsed.push({
            rowNumber: idx + 2,
            employeeId: normalizeText(getField(rowArr, "employeeId")),
            cin: normalizeText(getField(rowArr, "cin")),
            employeeName: normalizeText(getField(rowArr, "employeeName")),
            salaire,
            type: normalizeText(getField(rowArr, "type")) || "CDI",
            dateDebut: normalizeCellDate(getField(rowArr, "dateDebut")),
            dateFin: normalizeCellDate(getField(rowArr, "dateFin")),
            statut: normalizeText(getField(rowArr, "statut")) || "En cours",
          });
        });
        setContractRows(parsed);
      }

      setMatchedHeaders(recognized);
    } catch (err) {
      setParseError(
        err instanceof Error
          ? err.message
          : "Impossible de lire ce fichier Excel."
      );
    }
  }

  async function runImport() {
    if (currentRowCount === 0) return;
    setImporting(true);
    setParseError(null);
    setResult(null);

    try {
      let res: ImportResult;
      if (target === "sites") {
        res = await api.importSites(siteRows, updateExisting);
      } else if (target === "employees") {
        res = await api.importEmployees(
          employeeRows,
          updateExisting,
          autoCreateSites
        );
      } else {
        res = await api.importContracts(contractRows, updateExisting);
      }
      setResult(res);
      await onImported();
    } catch (err) {
      setParseError(
        err instanceof Error ? err.message : "Erreur lors de l'import."
      );
    } finally {
      setImporting(false);
    }
  }

  return (
    <div
      className="password-modal-backdrop no-print"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="excel-import-title"
    >
      <section
        className="panel import-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="password-modal-header">
          <div>
            <h3 id="excel-import-title">Importation Excel (Démarrage rapide)</h3>
            <p className="import-subtitle">
              Importez vos données depuis Excel (.xlsx, .xls, .csv). Ordre
              conseillé : <strong>1. Sites → 2. Employés → 3. Contrats</strong>.
            </p>
          </div>
          <button
            type="button"
            className="modal-close-button"
            onClick={onClose}
            aria-label="Fermer"
          >
            ✕
          </button>
        </div>

        <div className="import-tabs">
          {(["sites", "employees", "contracts"] as ImportTarget[]).map((t) => (
            <button
              key={t}
              type="button"
              className={`import-tab ${target === t ? "active" : ""}`}
              onClick={() => switchTarget(t)}
            >
              {t === "sites"
                ? "1. Sites"
                : t === "employees"
                ? "2. Employés"
                : "3. Contrats"}
            </button>
          ))}
        </div>

        <div className="import-toolbar">
          <div className="import-toolbar-left">
            <label className="primary-button import-file-btn">
              Choisir un fichier Excel
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={(e) => void handleFileChange(e)}
                hidden
              />
            </label>

            <button
              type="button"
              className="secondary-button"
              onClick={() => downloadTemplate(target)}
            >
              Télécharger modèle {activeMeta.label} (.xlsx)
            </button>
          </div>

          <button
            type="button"
            className="filter-reset-btn"
            onClick={() => setShowGuide((prev) => !prev)}
          >
            {showGuide ? "Masquer le guide des colonnes" : "Voir le guide des colonnes"}
          </button>
        </div>

        {showGuide && (
          <div className="import-guide">
            <h4>
              Guide des colonnes &amp; variables — {activeMeta.label}
            </h4>
            <p>
              La 1ʳᵉ ligne du fichier Excel doit contenir les noms de colonnes.
              Les majuscules et accents sont ignorés automatiquement.
            </p>
            <div className="table-wrap import-guide-table">
              <table>
                <thead>
                  <tr>
                    <th>Colonne recommandée</th>
                    <th>Alias acceptés</th>
                    <th>Statut</th>
                    <th>Format &amp; valeurs acceptées</th>
                    <th>Exemple</th>
                  </tr>
                </thead>
                <tbody>
                  {activeMeta.columns.map((col) => (
                    <tr key={col.field}>
                      <td>
                        <code>{col.header}</code>
                      </td>
                      <td>
                        <small>{col.aliases.slice(0, 4).join(", ")}</small>
                      </td>
                      <td>
                        <span
                          className={`status-badge ${
                            col.required ? "status-actif" : "status-other"
                          }`}
                        >
                          {col.required ? "Obligatoire" : "Optionnel"}
                        </span>
                      </td>
                      <td>{col.description}</td>
                      <td>
                        <small>{col.example || "—"}</small>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div className="import-options">
          <label className="remise-toggle" style={{ margin: 0 }}>
            <input
              type="checkbox"
              checked={updateExisting}
              onChange={(e) => setUpdateExisting(e.target.checked)}
            />
            Mettre à jour les enregistrements déjà existants (sinon ils sont
            ignorés)
          </label>

          {target === "employees" && (
            <label className="remise-toggle" style={{ margin: 0 }}>
              <input
                type="checkbox"
                checked={autoCreateSites}
                onChange={(e) => setAutoCreateSites(e.target.checked)}
              />
              Créer automatiquement les sites manquants référencés dans le
              fichier
            </label>
          )}
        </div>

        {parseError && (
          <div className="auth-error" style={{ marginTop: "12px" }}>
            {parseError}
          </div>
        )}

        {fileName && currentRowCount > 0 && (
          <div className="import-preview">
            <div className="import-preview-header">
              <strong>
                Fichier : {fileName} — {currentRowCount} ligne(s) prête(s)
              </strong>
              <small>
                Colonnes détectées : {matchedHeaders.join(" · ")}
              </small>
            </div>

            <div className="table-wrap import-preview-table">
              {target === "sites" && (
                <table>
                  <thead>
                    <tr>
                      <th>Ligne</th>
                      <th>Nom</th>
                      <th>Client</th>
                      <th>Adresse</th>
                      <th>Responsable</th>
                      <th>Statut</th>
                    </tr>
                  </thead>
                  <tbody>
                    {siteRows.slice(0, 8).map((row) => (
                      <tr key={row.rowNumber}>
                        <td>{row.rowNumber}</td>
                        <td>{row.name || "—"}</td>
                        <td>{row.client || "—"}</td>
                        <td>{row.address || "—"}</td>
                        <td>{row.manager || "—"}</td>
                        <td>{row.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {target === "employees" && (
                <table>
                  <thead>
                    <tr>
                      <th>Ligne</th>
                      <th>Nom</th>
                      <th>CIN</th>
                      <th>Poste</th>
                      <th>Site</th>
                      <th>Embauche</th>
                      <th>Contrat</th>
                      <th>Fin contrat</th>
                      <th>Salaire</th>
                    </tr>
                  </thead>
                  <tbody>
                    {employeeRows.slice(0, 8).map((row) => (
                      <tr key={row.rowNumber}>
                        <td>{row.rowNumber}</td>
                        <td>{row.name || "—"}</td>
                        <td>{row.cin || "—"}</td>
                        <td>{row.poste || "—"}</td>
                        <td>{row.site || "—"}</td>
                        <td>{row.dateEmbauche || "—"}</td>
                        <td>{row.contrat}</td>
                        <td>{row.dateFinContrat || "—"}</td>
                        <td>{row.salaire} DH</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {target === "contracts" && (
                <table>
                  <thead>
                    <tr>
                      <th>Ligne</th>
                      <th>CIN</th>
                      <th>Employé</th>
                      <th>Type</th>
                      <th>Salaire</th>
                      <th>Début</th>
                      <th>Fin</th>
                      <th>Statut</th>
                    </tr>
                  </thead>
                  <tbody>
                    {contractRows.slice(0, 8).map((row) => (
                      <tr key={row.rowNumber}>
                        <td>{row.rowNumber}</td>
                        <td>{row.cin || "—"}</td>
                        <td>{row.employeeName || row.employeeId || "—"}</td>
                        <td>{row.type}</td>
                        <td>{row.salaire} DH</td>
                        <td>{row.dateDebut || "—"}</td>
                        <td>{row.dateFin || "—"}</td>
                        <td>{row.statut}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {currentRowCount > 8 && (
                <p className="import-more-rows">
                  … et {currentRowCount - 8} autre(s) ligne(s).
                </p>
              )}
            </div>
          </div>
        )}

        {result && (
          <div className="import-result">
            <div className="import-result-summary">
              <span className="status-badge status-actif">
                {result.created} créé(s)
              </span>
              <span className="status-badge status-other">
                {result.updated} mis à jour
              </span>
              <span className="status-badge status-finished">
                {result.skipped} ignoré(s)
              </span>
              {result.errors.length > 0 && (
                <span className="status-badge status-sorti">
                  {result.errors.length} erreur(s)
                </span>
              )}
            </div>

            {result.errors.length > 0 && (
              <ul className="import-error-list">
                {result.errors.map((err, i) => (
                  <li key={`${err.row}-${i}`}>
                    <strong>Ligne {err.row} :</strong> {err.message}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div className="form-actions" style={{ marginTop: "18px" }}>
          <button type="button" className="secondary-button" onClick={onClose}>
            Fermer
          </button>
          <button
            type="button"
            className="primary-button"
            disabled={importing || currentRowCount === 0}
            onClick={() => void runImport()}
          >
            {importing
              ? "Importation en cours..."
              : `Importer ${currentRowCount} ${activeMeta.label.toLowerCase()}`}
          </button>
        </div>
      </section>
    </div>
  );
}
