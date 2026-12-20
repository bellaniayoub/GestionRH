import { useRef, useState } from "react";
import type { Report } from "./types";

type Props = {
  reports: Report[];
  onSaveReport: (report: Omit<Report, "id">) => Promise<void> | void;
  onDeleteReport: (id: string) => Promise<void> | void;
};

function getToday() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
    2,
    "0"
  )}-${String(now.getDate()).padStart(2, "0")}`;
}

export default function Rapports({
  reports,
  onSaveReport,
  onDeleteReport,
}: Props) {
  const [titre, setTitre] = useState("");
  const [date, setDate] = useState(getToday());
  const [auteur, setAuteur] = useState("");
  const editorRef = useRef<HTMLDivElement>(null);

  const [filterSearch, setFilterSearch] = useState("");
  const [filterAuthor, setFilterAuthor] = useState("");
  const [filterDateFrom, setFilterDateFrom] = useState("");
  const [filterDateTo, setFilterDateTo] = useState("");

  const authorOptions = Array.from(
    new Set(reports.map((r) => r.auteur.trim()).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));

  const filteredReports = reports.filter((report) => {
    const q = filterSearch.trim().toLowerCase();
    if (q) {
      const plainBody = report.contenu.replace(/<[^>]*>/g, " ");
      const hay = `${report.titre} ${report.auteur} ${report.date} ${plainBody}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (filterAuthor && report.auteur !== filterAuthor) return false;
    if (filterDateFrom && report.date < filterDateFrom) return false;
    if (filterDateTo && report.date > filterDateTo) return false;
    return true;
  });

  const hasFilters = Boolean(
    filterSearch || filterAuthor || filterDateFrom || filterDateTo
  );

  function resetFilters() {
    setFilterSearch("");
    setFilterAuthor("");
    setFilterDateFrom("");
    setFilterDateTo("");
  }

  const formatText = (command: string, value?: string) => {
    editorRef.current?.focus();
    document.execCommand(command, false, value);
  };

  const changeColor = (color: string) => {
    formatText("foreColor", color);
  };

  const exportPDF = () => {
    if (!titre.trim() || !auteur.trim()) {
      alert("Veuillez renseigner le titre et le nom du rédacteur.");
      return;
    }

    const previousTitle = document.title;
    const pdfName = `${date || getToday()} - ${auteur.trim()}`;
    document.title = pdfName;

    const restoreTitle = () => {
      document.title = previousTitle;
      window.removeEventListener("afterprint", restoreTitle);
    };
    window.addEventListener("afterprint", restoreTitle);
    window.print();
    setTimeout(restoreTitle, 30000);
  };

  const saveReport = async () => {
    if (!titre.trim() || !auteur.trim()) {
      alert("Veuillez renseigner le titre et le nom du rédacteur.");
      return;
    }

    const contenu = editorRef.current?.innerHTML ?? "";
    try {
      await onSaveReport({
        titre: titre.trim(),
        date,
        auteur: auteur.trim(),
        contenu,
      });
      alert("Rapport enregistré.");
    } catch (err) {
      alert(err instanceof Error ? err.message : "Erreur lors de l'enregistrement.");
    }
  };

  const loadReport = (report: Report) => {
    setTitre(report.titre);
    setDate(report.date);
    setAuteur(report.auteur);
    if (editorRef.current) {
      editorRef.current.innerHTML = report.contenu;
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm("Supprimer ce rapport ?")) return;
    try {
      await onDeleteReport(id);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Erreur lors de la suppression.");
    }
  };

  return (
    <section className="panel rapports-panel">
      <div className="rapports-header no-print">
        <div>
          <h2>Rédaction des rapports</h2>
          <p>Rédigez, enregistrez et exportez vos rapports RH en PDF.</p>
        </div>
      </div>

      <div className="rapport-settings no-print">
        <label>
          Titre du rapport
          <input
            type="text"
            value={titre}
            onChange={(e) => setTitre(e.target.value)}
            placeholder="Ex : Rapport mensuel de suivi"
          />
        </label>

        <label>
          Date
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>

        <label>
          Rédigé par
          <input
            type="text"
            value={auteur}
            onChange={(e) => setAuteur(e.target.value)}
            placeholder="Nom et prénom"
          />
        </label>
      </div>

      <div className="rapport-toolbar no-print">
        <button type="button" onClick={() => formatText("bold")}>
          <b>B</b>
        </button>

        <button type="button" onClick={() => formatText("italic")}>
          <i>I</i>
        </button>

        <button type="button" onClick={() => formatText("underline")}>
          <u>U</u>
        </button>

        <span className="rapport-toolbar-separator" />

        <button
          type="button"
          onClick={() => formatText("justifyLeft")}
          title="Aligner à gauche"
        >
          ⇤
        </button>

        <button
          type="button"
          onClick={() => formatText("justifyCenter")}
          title="Centrer"
        >
          ☰
        </button>

        <button
          type="button"
          onClick={() => formatText("justifyRight")}
          title="Aligner à droite"
        >
          ⇥
        </button>

        <span className="rapport-toolbar-separator" />

        <label className="rapport-color-picker" title="Couleur du texte">
          <span>A</span>
          <input
            type="color"
            defaultValue="#222222"
            onChange={(e) => changeColor(e.target.value)}
          />
        </label>

        <button
          type="button"
          onClick={() => changeColor("#0f766e")}
          title="Teal RH"
          className="rapport-color-btn blue"
        >
          A
        </button>

        <button
          type="button"
          onClick={() => changeColor("#dc2626")}
          title="Rouge"
          className="rapport-color-btn red"
        >
          A
        </button>

        <button
          type="button"
          onClick={() => changeColor("#15803d")}
          title="Vert"
          className="rapport-color-btn green"
        >
          A
        </button>

        <span className="rapport-toolbar-separator" />

        <button
          type="button"
          onClick={() => formatText("insertUnorderedList")}
        >
          • Liste
        </button>

        <button
          type="button"
          onClick={() => formatText("insertOrderedList")}
        >
          1. Liste
        </button>
      </div>

      <div className="rapport-document">
        <header className="rapport-document-header">
          <h1>{titre || "Titre du rapport"}</h1>
          <p>Date : {date}</p>
        </header>

        <div
          ref={editorRef}
          className="rapport-editor"
          contentEditable
          suppressContentEditableWarning
          data-placeholder="Commencez à rédiger votre rapport ici..."
        />

        <div className="rapport-signature">
          <p>Rédigé par :</p>
          <p className="rapport-signature-name">{auteur}</p>
        </div>
      </div>

      <div className="rapport-actions no-print">
        <button
          type="button"
          className="secondary-button"
          onClick={() => void saveReport()}
        >
          Enregistrer le rapport
        </button>

        <button
          type="button"
          className="rapport-pdf-button"
          onClick={exportPDF}
        >
          Télécharger en PDF
        </button>
      </div>

      {reports.length > 0 && (
        <div className="table-wrap no-print" style={{ marginTop: "28px" }}>
          <h3>Rapports enregistrés</h3>

          <div className="filter-bar">
            <label className="filter-field filter-search">
              Recherche
              <input
                type="search"
                placeholder="Titre, rédacteur, contenu..."
                value={filterSearch}
                onChange={(e) => setFilterSearch(e.target.value)}
              />
            </label>

            <label className="filter-field">
              Rédacteur
              <select
                value={filterAuthor}
                onChange={(e) => setFilterAuthor(e.target.value)}
              >
                <option value="">Tous les rédacteurs</option>
                {authorOptions.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </label>

            <label className="filter-field">
              Date du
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
                {filteredReports.length} / {reports.length} rapport(s)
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
                <th>Titre</th>
                <th>Date</th>
                <th>Rédacteur</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredReports.length === 0 ? (
                <tr>
                  <td colSpan={4} className="empty-table">
                    Aucun rapport ne correspond aux filtres.
                  </td>
                </tr>
              ) : (
                filteredReports.map((report) => (
                  <tr key={report.id}>
                    <td>
                      <strong>{report.titre}</strong>
                    </td>
                    <td>{report.date}</td>
                    <td>{report.auteur}</td>
                    <td>
                      <div className="action-buttons">
                        <button
                          type="button"
                          className="edit-button"
                          onClick={() => loadReport(report)}
                        >
                          Ouvrir
                        </button>
                        <button
                          type="button"
                          className="delete-button"
                          onClick={() => void handleDelete(report.id)}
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
      )}
    </section>
  );
}
