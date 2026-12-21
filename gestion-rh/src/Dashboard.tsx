import { useMemo, useState, type ReactNode } from "react";
import { getWorkedDayValue } from "./Pointage";
import SearchableSelect from "./SearchableSelect";
import type {
  Attendance,
  Contract,
  Employee,
  ImportTarget,
  Leave,
  PlanningEntry,
  Remise,
  Report,
  Site,
} from "./types";

type Props = {
  companyName: string;
  todayStr: string;
  employees: Employee[];
  sites: Site[];
  attendance: Attendance[];
  planning: PlanningEntry[];
  leaves: Leave[];
  contracts: Contract[];
  remises: Remise[];
  reports: Report[];
  onNavigate: (tab: string) => void;
  onOpenImport: (target: ImportTarget) => void;
};

type DonutSlice = {
  label: string;
  value: number;
  color: string;
};

const MONTH_SHORT_FR = [
  "Janv.",
  "Fév.",
  "Mars",
  "Avr.",
  "Mai",
  "Juin",
  "Juil.",
  "Août",
  "Sept.",
  "Oct.",
  "Nov.",
  "Déc.",
];

const MONTH_FULL_FR = [
  "Janvier",
  "Février",
  "Mars",
  "Avril",
  "Mai",
  "Juin",
  "Juillet",
  "Août",
  "Septembre",
  "Octobre",
  "Novembre",
  "Décembre",
];

function formatMonthLabel(ym: string, short = true): string {
  const [y, m] = ym.split("-").map(Number);
  if (!y || !m || m < 1 || m > 12) return ym;
  return `${short ? MONTH_SHORT_FR[m - 1] : MONTH_FULL_FR[m - 1]} ${y}`;
}

function shiftMonth(ym: string, delta: number): string {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function formatCompactDH(value: number): string {
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(2)}M`;
  }
  if (value >= 10_000) {
    return `${(value / 1_000).toFixed(1)}k`;
  }
  if (value >= 1_000) {
    return `${(value / 1_000).toFixed(2)}k`;
  }
  return `${Math.round(value)}`;
}

function formatDH(value: number): string {
  return (
    value.toLocaleString("fr-MA", {
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }) + " DH"
  );
}

function countLeaveDaysInMonth(
  employeeId: string,
  ym: string,
  monthAttendance: Attendance[],
  leaves: Leave[]
): number {
  const [y, m] = ym.split("-").map(Number);
  const daysInMonth = new Date(y, m, 0).getDate();
  const monthStart = `${ym}-01`;
  const monthEnd = `${ym}-${String(daysInMonth).padStart(2, "0")}`;

  const congeDates = new Set(
    monthAttendance
      .filter((r) => r.employeeId === employeeId && r.status === "Congé")
      .map((r) => r.date)
  );
  const recordedDates = new Set(
    monthAttendance
      .filter((r) => r.employeeId === employeeId)
      .map((r) => r.date)
  );

  for (const lv of leaves) {
    if (lv.employeeId !== employeeId || lv.status !== "Accepté") continue;
    const startStr = lv.dateDebut > monthStart ? lv.dateDebut : monthStart;
    const endStr = lv.dateFin < monthEnd ? lv.dateFin : monthEnd;
    if (startStr > endStr) continue;

    const cur = new Date(`${startStr}T12:00:00`);
    const end = new Date(`${endStr}T12:00:00`);
    while (cur <= end) {
      const dayStr = `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(
        2,
        "0"
      )}-${String(cur.getDate()).padStart(2, "0")}`;
      if (!recordedDates.has(dayStr)) {
        congeDates.add(dayStr);
      }
      cur.setDate(cur.getDate() + 1);
    }
  }

  return congeDates.size;
}

function DonutChart({
  slices,
  centerValue,
  centerLabel,
}: {
  slices: DonutSlice[];
  centerValue: string | number;
  centerLabel: string;
}) {
  const total = slices.reduce((sum, s) => sum + s.value, 0);
  const radius = 50;
  const circumference = 2 * Math.PI * radius;

  const segments = slices.reduce<
    Array<DonutSlice & { dash: number; offset: number }>
  >((acc, slice) => {
    const prevSum = acc.reduce((s, item) => s + item.dash, 0);
    const dash = total > 0 ? (slice.value / total) * circumference : 0;
    acc.push({
      ...slice,
      dash,
      offset: -prevSum,
    });
    return acc;
  }, []);

  return (
    <div className="exec-donut-wrap">
      <svg viewBox="0 0 132 132" className="exec-donut-svg" aria-hidden="true">
        <circle
          cx="66"
          cy="66"
          r={radius}
          fill="none"
          stroke="#e2e8f0"
          strokeWidth="16"
        />
        {total > 0 &&
          segments.map((seg) =>
            seg.dash > 0 ? (
              <circle
                key={seg.label}
                cx="66"
                cy="66"
                r={radius}
                fill="none"
                stroke={seg.color}
                strokeWidth="16"
                strokeDasharray={`${seg.dash} ${circumference}`}
                strokeDashoffset={seg.offset}
                transform="rotate(-90 66 66)"
              />
            ) : null
          )}
      </svg>
      <div className="exec-donut-center">
        <strong>{centerValue}</strong>
        <span>{centerLabel}</span>
      </div>
    </div>
  );
}

export default function Dashboard({
  companyName,
  todayStr,
  employees,
  sites,
  attendance,
  planning,
  leaves,
  contracts,
  remises,
  reports,
  onNavigate,
  onOpenImport,
}: Props) {
  const [selectedMonth, setSelectedMonth] = useState(() =>
    todayStr.slice(0, 7)
  );
  const [trendMode, setTrendMode] = useState<"stability" | "headcount">(
    "stability"
  );

  // Filters for the bottom employee overview table
  const [dashSearch, setDashSearch] = useState("");
  const [dashPoste, setDashPoste] = useState("");
  const [dashSite, setDashSite] = useState("");
  const [dashContrat, setDashContrat] = useState("");
  const [dashStatus, setDashStatus] = useState("");

  const prevMonth = useMemo(
    () => shiftMonth(selectedMonth, -1),
    [selectedMonth]
  );

  const leaveEmployeeIds = useMemo(
    () =>
      new Set<string>([
        ...employees.filter((e) => e.status === "Congé").map((e) => e.id),
        ...leaves
          .filter(
            (l) =>
              l.status === "Accepté" &&
              l.dateDebut <= todayStr &&
              l.dateFin >= todayStr
          )
          .map((l) => l.employeeId),
      ]),
    [employees, leaves, todayStr]
  );

  const getDisplayStatus = (employee: Employee) => {
    if (employee.status === "Sorti") return "Sorti";
    if (leaveEmployeeIds.has(employee.id)) return "Congé";
    return employee.status;
  };

  // Compute monthly metrics over the 6 months ending at selectedMonth
  const sixMonthSeries = useMemo(() => {
    const months = Array.from({ length: 6 }, (_, idx) =>
      shiftMonth(selectedMonth, idx - 5)
    );

    const totalRemisesAll = remises.reduce((s, r) => s + r.montant, 0);

    return months.map((ym) => {
      const [y, m] = ym.split("-").map(Number);
      const monthEnd = `${ym}-${String(new Date(y, m, 0).getDate()).padStart(
        2,
        "0"
      )}`;
      const monthAtt = attendance.filter((a) => a.date.startsWith(ym));

      // Workforce present/registered during that month
      const activeInMonth = employees.filter((e) => {
        if (e.dateEmbauche && e.dateEmbauche > monthEnd) return false;
        if (e.status === "Sorti") {
          if (!e.dateSortie) return false;
          return e.dateSortie.slice(0, 7) >= ym;
        }
        return true;
      });

      const exitsInMonth = employees.filter(
        (e) => e.status === "Sorti" && e.dateSortie?.startsWith(ym)
      ).length;

      const absentInMonth = monthAtt.filter((a) => a.status === "Absent").length;
      const presentOrLeaveInMonth = monthAtt.filter(
        (a) =>
          a.status === "Présent" ||
          a.status === "Demi-shift" ||
          a.status === "Congé"
      ).length;

      // Stability index combines retention and attendance reliability
      const totalAttSignals = presentOrLeaveInMonth + absentInMonth;
      const attendanceRate =
        totalAttSignals > 0 ? (presentOrLeaveInMonth / totalAttSignals) * 100 : 100;
      const retentionBase = Math.max(activeInMonth.length, 1);
      const retentionRate = Math.max(
        0,
        ((retentionBase - exitsInMonth) / retentionBase) * 100
      );
      const stabilityRate =
        activeInMonth.length === 0
          ? 0
          : Number(
              (totalAttSignals > 0
                ? retentionRate * 0.6 + attendanceRate * 0.4
                : retentionRate
              ).toFixed(1)
            );

      // Payroll breakdown: base/worked+conge vs overtime bonus vs remises
      let baseWorkedPay = 0;
      let overtimeBonusPay = 0;
      let expectedMonthlyMass = 0;

      for (const emp of activeInMonth) {
        const base = Number(emp.salaire) || 0;
        const daily = base / 26;
        expectedMonthlyMass += base;

        const empAtt = monthAtt.filter((a) => a.employeeId === emp.id);
        const baseDays = empAtt.reduce((sum, r) => {
          if (r.status === "Présent") return sum + 1;
          if (r.status === "Demi-shift") return sum + 0.5;
          return sum;
        }, 0);
        const overtimeDays = empAtt.reduce((sum, r) => {
          if (r.status === "Présent" || r.status === "Demi-shift") {
            return sum + (Number(r.overtime) || 0);
          }
          return sum;
        }, 0);
        const congeDays = countLeaveDaysInMonth(emp.id, ym, monthAtt, leaves);

        baseWorkedPay += (baseDays + congeDays) * daily;
        overtimeBonusPay += overtimeDays * daily;
      }

      const calculatedPayroll = baseWorkedPay + overtimeBonusPay;
      const hasAttendanceInMonth = monthAtt.length > 0;
      const effectiveBasePay = hasAttendanceInMonth
        ? baseWorkedPay
        : expectedMonthlyMass;
      const effectiveOvertimePay = hasAttendanceInMonth ? overtimeBonusPay : 0;
      const effectiveTotalPay = effectiveBasePay + effectiveOvertimePay;

      return {
        ym,
        label: formatMonthLabel(ym, true),
        headcount: activeInMonth.length,
        exits: exitsInMonth,
        stabilityRate,
        basePay: effectiveBasePay,
        overtimePay: effectiveOvertimePay,
        totalPay: effectiveTotalPay,
        calculatedPayroll,
        remisesTotal: totalRemisesAll,
        hasAttendanceInMonth,
      };
    });
  }, [attendance, employees, leaves, remises, selectedMonth]);

  const currentMonthPoint = sixMonthSeries[sixMonthSeries.length - 1];
  const prevMonthPoint = sixMonthSeries[sixMonthSeries.length - 2];

  const headcountDelta =
    currentMonthPoint.headcount - prevMonthPoint.headcount;
  const stabilityDelta = Number(
    (currentMonthPoint.stabilityRate - prevMonthPoint.stabilityRate).toFixed(1)
  );
  const payrollDeltaPct =
    prevMonthPoint.totalPay > 0
      ? Number(
          (
            ((currentMonthPoint.totalPay - prevMonthPoint.totalPay) /
              prevMonthPoint.totalPay) *
            100
          ).toFixed(1)
        )
      : 0;

  // Active & expiring contracts
  const activeContracts = useMemo(
    () => contracts.filter((c) => c.statut === "En cours"),
    [contracts]
  );

  const contractCounts = useMemo(() => {
    const counts = {
      CDI: 0,
      CDD: 0,
      ANAPEC: 0,
      Autre: 0,
    };
    for (const c of activeContracts) {
      if (c.type === "CDI") counts.CDI += 1;
      else if (c.type === "CDD") counts.CDD += 1;
      else if (c.type === "ANAPEC") counts.ANAPEC += 1;
      else counts.Autre += 1;
    }
    return counts;
  }, [activeContracts]);

  const expiringSoonContracts = useMemo(() => {
    const todayMs = new Date(`${todayStr}T00:00:00`).getTime();
    return activeContracts
      .filter((c) => {
        if (!c.dateFin) return false;
        const diff = Math.round(
          (new Date(`${c.dateFin}T00:00:00`).getTime() - todayMs) /
            (1000 * 60 * 60 * 24)
        );
        return diff >= 0 && diff <= 30;
      })
      .sort((a, b) => a.dateFin.localeCompare(b.dateFin));
  }, [activeContracts, todayStr]);

  const expiredContracts = useMemo(
    () =>
      contracts.filter(
        (c) =>
          c.statut === "Terminé" && Boolean(c.dateFin) && c.dateFin < todayStr
      ),
    [contracts, todayStr]
  );

  const employeesWithoutContract = useMemo(
    () =>
      employees.filter(
        (e) =>
          e.status !== "Sorti" &&
          (!e.contrat || e.contrat === "Sans contrat")
      ),
    [employees]
  );

  // Leaves analytics
  const leaveStats = useMemo(() => {
    const in30Days = (() => {
      const d = new Date(`${todayStr}T12:00:00`);
      d.setDate(d.getDate() + 30);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
        2,
        "0"
      )}-${String(d.getDate()).padStart(2, "0")}`;
    })();

    let accepted = 0;
    let pending = 0;
    let refused = 0;
    let upcomingNext30 = 0;
    let prevMonthLeaves = 0;

    for (const lv of leaves) {
      if (lv.status === "Accepté") accepted += 1;
      else if (lv.status === "En attente") pending += 1;
      else refused += 1;

      if (
        lv.status !== "Refusé" &&
        lv.dateFin >= todayStr &&
        lv.dateDebut <= in30Days
      ) {
        upcomingNext30 += 1;
      }

      if (lv.dateDebut.startsWith(prevMonth)) {
        prevMonthLeaves += 1;
      }
    }

    return {
      accepted,
      pending,
      refused,
      upcomingNext30,
      upcomingDelta: upcomingNext30 - prevMonthLeaves,
      total: leaves.length,
    };
  }, [leaves, prevMonth, todayStr]);

  // Monthly Attendance breakdown
  const attendanceStats = useMemo(() => {
    const monthAtt = attendance.filter((a) => a.date.startsWith(selectedMonth));
    let present = 0;
    let half = 0;
    let conge = 0;
    let repos = 0;
    let absent = 0;
    let overtimeDays = 0;

    for (const rec of monthAtt) {
      if (rec.status === "Présent") present += 1;
      else if (rec.status === "Demi-shift") half += 1;
      else if (rec.status === "Congé") conge += 1;
      else if (rec.status === "Repos") repos += 1;
      else if (rec.status === "Absent") absent += 1;

      if (rec.status === "Présent" || rec.status === "Demi-shift") {
        overtimeDays += Number(rec.overtime) || 0;
      }
    }

    const totalRecords = monthAtt.length;
    const totalWorkedDays = Number(
      monthAtt.reduce((s, r) => s + getWorkedDayValue(r), 0).toFixed(1)
    );

    return {
      present,
      half,
      conge,
      repos,
      absent,
      overtimeDays: Number(overtimeDays.toFixed(1)),
      totalRecords,
      totalWorkedDays,
    };
  }, [attendance, selectedMonth]);

  // Site Distribution & Payroll Concentration (for direction)
  const siteAnalytics = useMemo(() => {
    const map = new Map<
      string,
      { name: string; count: number; active: number; payroll: number }
    >();

    for (const s of sites) {
      map.set(s.name, { name: s.name, count: 0, active: 0, payroll: 0 });
    }

    for (const emp of employees) {
      if (emp.status === "Sorti") continue;
      const siteKey = emp.site.trim() || "Sans site";
      const existing = map.get(siteKey) ?? {
        name: siteKey,
        count: 0,
        active: 0,
        payroll: 0,
      };
      existing.count += 1;
      if (!leaveEmployeeIds.has(emp.id) && emp.status === "Actif") {
        existing.active += 1;
      }
      existing.payroll += Number(emp.salaire) || 0;
      map.set(siteKey, existing);
    }

    const list = Array.from(map.values())
      .filter((item) => item.count > 0 || sites.some((s) => s.name === item.name))
      .sort((a, b) => b.count - a.count || b.payroll - a.payroll);

    const maxCount = Math.max(...list.map((i) => i.count), 1);
    const maxPayroll = Math.max(...list.map((i) => i.payroll), 1);
    return { list: list.slice(0, 7), totalSitesWithStaff: list.length, maxCount, maxPayroll };
  }, [employees, sites, leaveEmployeeIds]);

  // Poste / Role Analytics
  const posteAnalytics = useMemo(() => {
    const map = new Map<string, { poste: string; count: number; sumSalary: number }>();
    for (const emp of employees) {
      if (emp.status === "Sorti") continue;
      const key = emp.poste.trim() || "Non défini";
      const cur = map.get(key) ?? { poste: key, count: 0, sumSalary: 0 };
      cur.count += 1;
      cur.sumSalary += Number(emp.salaire) || 0;
      map.set(key, cur);
    }
    const list = Array.from(map.values())
      .map((item) => ({
        ...item,
        avgSalary: item.count > 0 ? item.sumSalary / item.count : 0,
      }))
      .sort((a, b) => b.count - a.count || b.sumSalary - a.sumSalary);
    const maxCount = Math.max(...list.map((i) => i.count), 1);
    return { list: list.slice(0, 6), maxCount };
  }, [employees]);

  // Recent Activity Feed
  const recentActivity = useMemo(() => {
    type FeedItem = {
      id: string;
      kind: "contract" | "leave" | "hire" | "report";
      label: string;
      date: string;
    };
    const items: FeedItem[] = [];

    for (const c of contracts.slice(0, 8)) {
      const emp = employees.find((e) => e.id === c.employeeId);
      items.push({
        id: `ctr-${c.id}`,
        kind: "contract",
        label: `Contrat ${c.type} (${c.statut}) – ${emp?.name ?? "Employé"}`,
        date: c.dateDebut,
      });
    }

    for (const lv of leaves.slice(0, 8)) {
      const emp = employees.find((e) => e.id === lv.employeeId);
      items.push({
        id: `lv-${lv.id}`,
        kind: "leave",
        label: `Congé ${lv.status.toLowerCase()} – ${emp?.name ?? "Employé"}`,
        date: lv.dateDebut,
      });
    }

    for (const emp of employees) {
      if (emp.dateEmbauche) {
        items.push({
          id: `emp-${emp.id}`,
          kind: "hire",
          label: `Employé – ${emp.name} (${emp.poste || "Poste N/A"})`,
          date: emp.dateEmbauche,
        });
      }
    }

    for (const rep of reports) {
      items.push({
        id: `rep-${rep.id}`,
        kind: "report",
        label: `Rapport "${rep.titre}" – ${rep.auteur}`,
        date: rep.date,
      });
    }

    return items
      .filter((i) => Boolean(i.date))
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 6);
  }, [contracts, employees, leaves, reports]);

  // Bottom table filters
  const activeCount = employees.filter(
    (e) => getDisplayStatus(e) === "Actif"
  ).length;
  const sortiCount = employees.filter((e) => e.status === "Sorti").length;

  const dashPostes = Array.from(
    new Set(employees.map((e) => e.poste.trim()).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));

  const dashSites = Array.from(
    new Set([
      ...sites.map((s) => s.name.trim()).filter(Boolean),
      ...employees.map((e) => e.site.trim()).filter(Boolean),
    ])
  ).sort((a, b) => a.localeCompare(b));

  const dashContrats = Array.from(
    new Set([
      "CDI",
      "CDD",
      "ANAPEC",
      "Sans contrat",
      ...employees.map((e) => (e.contrat || "Sans contrat").trim()),
    ])
  );

  const filteredDashboardEmployees = employees.filter((e) => {
    const q = dashSearch.trim().toLowerCase();
    if (q) {
      const hay = `${e.id} ${e.name} ${e.poste} ${e.site} ${e.cin} ${e.telephone} ${e.contrat}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (dashPoste && e.poste !== dashPoste) return false;
    if (dashSite === "__none__") {
      if (e.site.trim() !== "") return false;
    } else if (dashSite && e.site !== dashSite) {
      return false;
    }
    if (dashContrat && (e.contrat || "Sans contrat") !== dashContrat) {
      return false;
    }
    if (dashStatus && getDisplayStatus(e) !== dashStatus) return false;
    return true;
  });

  const hasDashFilters = Boolean(
    dashSearch || dashPoste || dashSite || dashContrat || dashStatus
  );

  function resetDashFilters() {
    setDashSearch("");
    setDashPoste("");
    setDashSite("");
    setDashContrat("");
    setDashStatus("");
  }

  // SVG Geometry for 6-month Trend Line Chart
  const lineChartGeometry = useMemo(() => {
    const width = 520;
    const height = 185;
    const padLeft = 44;
    const padRight = 26;
    const padTop = 32;
    const padBottom = 30;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    const values = sixMonthSeries.map((pt) =>
      trendMode === "stability" ? pt.stabilityRate : pt.headcount
    );

    let minY =
      trendMode === "stability"
        ? Math.max(0, Math.floor((Math.min(...values) - 5) / 5) * 5)
        : 0;
    let maxY =
      trendMode === "stability"
        ? 100
        : Math.max(...values, 5);

    if (trendMode === "stability" && minY >= maxY) {
      minY = 80;
      maxY = 100;
    }
    if (trendMode === "headcount") {
      maxY = Math.ceil(maxY * 1.2);
    }

    const stepX =
      sixMonthSeries.length > 1 ? plotW / (sixMonthSeries.length - 1) : 0;

    const points = sixMonthSeries.map((pt, idx) => {
      const val = trendMode === "stability" ? pt.stabilityRate : pt.headcount;
      const ratio = maxY > minY ? (val - minY) / (maxY - minY) : 0;
      const x = padLeft + idx * stepX;
      const y = padTop + plotH - ratio * plotH;
      return {
        ...pt,
        val,
        x,
        y,
        displayVal:
          trendMode === "stability" ? `${val.toFixed(1)}%` : `${val}`,
      };
    });

    const linePath = points
      .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(" ");
    const areaPath =
      points.length > 0
        ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(
            padTop + plotH
          ).toFixed(1)} L ${points[0].x.toFixed(1)} ${(
            padTop + plotH
          ).toFixed(1)} Z`
        : "";

    const ticks = Array.from({ length: 5 }, (_, i) => {
      const ratio = i / 4;
      const tickVal = minY + (maxY - minY) * ratio;
      const y = padTop + plotH - ratio * plotH;
      return {
        y,
        label:
          trendMode === "stability"
            ? `${Math.round(tickVal)}%`
            : `${Math.round(tickVal)}`,
      };
    });

    return { width, height, padLeft, padRight, plotW, plotH, points, linePath, areaPath, ticks };
  }, [sixMonthSeries, trendMode]);

  // SVG Geometry for 6-month Payroll Stacked Bar Chart
  const maxPayrollBar = Math.max(
    ...sixMonthSeries.map((pt) => pt.totalPay),
    1
  );

  const contractSlices: DonutSlice[] = [
    { label: "CDI", value: contractCounts.CDI, color: "#0f766e" },
    { label: "CDD", value: contractCounts.CDD, color: "#2563eb" },
    { label: "ANAPEC", value: contractCounts.ANAPEC, color: "#14b8a6" },
    {
      label: "Autre / N/A",
      value: contractCounts.Autre,
      color: "#cbd5e1",
    },
  ];

  const leaveSlices: DonutSlice[] = [
    { label: "Acceptés", value: leaveStats.accepted, color: "#0f766e" },
    { label: "En attente", value: leaveStats.pending, color: "#f59e0b" },
    { label: "Refusés", value: leaveStats.refused, color: "#94a3b8" },
  ];

  const attendanceSlices: DonutSlice[] = [
    { label: "Présent (P)", value: attendanceStats.present, color: "#0f766e" },
    { label: "Demi-shift (½)", value: attendanceStats.half, color: "#14b8a6" },
    { label: "Congé (C)", value: attendanceStats.conge, color: "#2563eb" },
    { label: "Repos (R)", value: attendanceStats.repos, color: "#94a3b8" },
    { label: "Absent (A)", value: attendanceStats.absent, color: "#dc2626" },
  ];

  const activeSitesCount = sites.filter((s) => s.status === "Actif").length;
  const scheduledTodayCount = planning.filter((p) => p.date === todayStr).length;

  function renderDeltaBadge(
    delta: number,
    suffix: string,
    positiveIsGood = true
  ): ReactNode {
    if (delta === 0) {
      return <small className="exec-delta neutral">→ Aucun changement</small>;
    }
    const isUp = delta > 0;
    const isPositive = positiveIsGood ? isUp : !isUp;
    return (
      <small className={`exec-delta ${isPositive ? "up" : "down"}`}>
        {isUp ? "▲ +" : "▼ "}
        {delta} {suffix}
      </small>
    );
  }

  return (
    <div className="exec-dashboard">
      {/* Executive Header */}
      <div className="exec-header">
        <div className="exec-header-title">
          <div className="exec-header-badge" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none">
              <rect x="3" y="12" width="4" height="9" rx="1.5" fill="#0f766e" />
              <rect x="10" y="7" width="4" height="14" rx="1.5" fill="#14b8a6" />
              <rect x="17" y="3" width="4" height="18" rx="1.5" fill="#134e4a" />
            </svg>
          </div>
          <div>
            <h2>Dashboard RH</h2>
            <p>
              Vue d&apos;ensemble &amp; pilotage décisionnel — {companyName}
            </p>
          </div>
        </div>

        <div className="exec-period-picker">
          <label>
            <span>Période :</span>
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => {
                if (e.target.value) setSelectedMonth(e.target.value);
              }}
            />
          </label>
          <span className="exec-period-label">
            {formatMonthLabel(selectedMonth, false)}
          </span>
        </div>
      </div>

      {/* Cold Start Banner when empty */}
      {(employees.length === 0 || sites.length === 0) && (
        <section className="panel cold-start-card">
          <div>
            <h2>Démarrage rapide — Importer vos fichiers Excel</h2>
            <p>
              Votre espace est encore vide. Importez rapidement vos{" "}
              <strong>Sites</strong>, <strong>Employés</strong> et{" "}
              <strong>Contrats</strong> depuis Excel (.xlsx, .xls, .csv) avec
              modèles téléchargeables et guide des colonnes.
            </p>
          </div>
          <div className="cold-start-actions">
            <button
              type="button"
              className="secondary-button"
              onClick={() => onOpenImport("sites")}
            >
              1. Importer Sites
            </button>
            <button
              type="button"
              className="primary-button"
              onClick={() => onOpenImport("employees")}
            >
              2. Importer Employés
            </button>
            <button
              type="button"
              className="secondary-button"
              onClick={() => onOpenImport("contracts")}
            >
              3. Importer Contrats
            </button>
          </div>
        </section>
      )}

      {/* Top 4 Executive KPI Cards */}
      <section className="exec-kpi-grid">
        <div
          className="exec-kpi-card"
          onClick={() => onNavigate("Employés")}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter") onNavigate("Employés");
          }}
        >
          <div className="exec-kpi-icon teal">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none">
              <path
                d="M16 11c1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3 1.34 3 3 3zm-8 0c1.66 0 3-1.34 3-3S9.66 5 8 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z"
                fill="currentColor"
              />
            </svg>
          </div>
          <div className="exec-kpi-body">
            <span className="exec-kpi-label">Total Employés</span>
            <strong className="exec-kpi-value">{employees.length}</strong>
            <div className="exec-kpi-sub">
              {renderDeltaBadge(headcountDelta, "vs mois dernier")}
              <span className="exec-kpi-pill">
                {activeCount} actif(s) · {sortiCount} sorti(s)
              </span>
            </div>
          </div>
          <svg
            className="exec-kpi-watermark"
            viewBox="0 0 64 48"
            fill="none"
            aria-hidden="true"
          >
            <circle cx="24" cy="18" r="8" fill="currentColor" />
            <circle cx="44" cy="20" r="6" fill="currentColor" opacity="0.6" />
            <path d="M10 42c0-8 6-13 14-13s14 5 14 13H10z" fill="currentColor" />
            <path
              d="M36 42c0-6 4-10 10-10s10 4 10 10H36z"
              fill="currentColor"
              opacity="0.6"
            />
          </svg>
        </div>

        <div
          className="exec-kpi-card"
          onClick={() => onNavigate("Pointage")}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter") onNavigate("Pointage");
          }}
        >
          <div className="exec-kpi-icon green">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none">
              <path
                d="M12 2L4 5v6.09c0 5.05 3.41 9.76 8 10.91 4.59-1.15 8-5.86 8-10.91V5l-8-3zm-1.06 13.54L7.4 12l1.41-1.41 2.12 2.12 4.24-4.24 1.41 1.41-5.64 5.66z"
                fill="currentColor"
              />
            </svg>
          </div>
          <div className="exec-kpi-body">
            <span className="exec-kpi-label">Stabilité de l&apos;équipe</span>
            <strong className="exec-kpi-value">
              {currentMonthPoint.stabilityRate.toFixed(1)}%
            </strong>
            <div className="exec-kpi-sub">
              {renderDeltaBadge(stabilityDelta, "% vs mois dernier")}
              <span className="exec-kpi-pill">
                {activeSitesCount}/{sites.length} site(s) actifs
              </span>
            </div>
          </div>
          <svg
            className="exec-kpi-spark"
            viewBox="0 0 80 42"
            fill="none"
            aria-hidden="true"
          >
            <polyline
              points="4,34 22,26 40,29 58,15 76,8"
              stroke="#0f766e"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="22" cy="26" r="3" fill="#14b8a6" />
            <circle cx="58" cy="15" r="3" fill="#14b8a6" />
            <circle cx="76" cy="8" r="3.5" fill="#0f766e" />
          </svg>
        </div>

        <div
          className="exec-kpi-card"
          onClick={() => onNavigate("Contrats")}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter") onNavigate("Contrats");
          }}
        >
          <div className="exec-kpi-icon blue">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none">
              <path
                d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6zm2 16H8v-2h8v2zm0-4H8v-2h8v2zm-3-5V3.5L18.5 9H13z"
                fill="currentColor"
              />
            </svg>
          </div>
          <div className="exec-kpi-body">
            <span className="exec-kpi-label">Contrats Actifs</span>
            <strong className="exec-kpi-value">{activeContracts.length}</strong>
            <div className="exec-kpi-sub">
              {expiringSoonContracts.length > 0 ? (
                <small className="exec-delta down">
                  ⚠ {expiringSoonContracts.length} expire(nt) ≤ 30 j
                </small>
              ) : (
                <small className="exec-delta neutral">
                  ✓ Aucune échéance proche
                </small>
              )}
              <span className="exec-kpi-pill">
                {employeesWithoutContract.length} sans contrat
              </span>
            </div>
          </div>
          <svg
            className="exec-kpi-watermark"
            viewBox="0 0 64 48"
            fill="none"
            aria-hidden="true"
          >
            <rect x="14" y="6" width="28" height="36" rx="4" fill="currentColor" />
            <rect x="20" y="14" width="16" height="3" rx="1.5" fill="#fff" />
            <rect x="20" y="21" width="16" height="3" rx="1.5" fill="#fff" />
            <rect x="20" y="28" width="10" height="3" rx="1.5" fill="#fff" />
          </svg>
        </div>

        <div
          className="exec-kpi-card"
          onClick={() => onNavigate("Congés")}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter") onNavigate("Congés");
          }}
        >
          <div className="exec-kpi-icon amber">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none">
              <path
                d="M19 4h-1V2h-2v2H8V2H6v2H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 16H5V10h14v10zm0-12H5V6h14v2z"
                fill="currentColor"
              />
            </svg>
          </div>
          <div className="exec-kpi-body">
            <span className="exec-kpi-label">Congés &amp; Absences</span>
            <strong className="exec-kpi-value">
              {leaveStats.upcomingNext30}
            </strong>
            <div className="exec-kpi-sub">
              {renderDeltaBadge(
                leaveStats.upcomingDelta,
                "à venir vs mois préc.",
                false
              )}
              <span className="exec-kpi-pill">
                {leaveEmployeeIds.size} en congé auj. · {leaveStats.pending} en
                attente
              </span>
            </div>
          </div>
          <svg
            className="exec-kpi-watermark"
            viewBox="0 0 64 48"
            fill="none"
            aria-hidden="true"
          >
            <rect x="12" y="10" width="38" height="30" rx="5" fill="currentColor" />
            <rect x="18" y="18" width="8" height="6" rx="1.5" fill="#fff" />
            <rect x="29" y="18" width="8" height="6" rx="1.5" fill="#fff" />
            <rect x="18" y="27" width="8" height="6" rx="1.5" fill="#fff" />
          </svg>
        </div>
      </section>

      {/* Main Middle Row: 2 Wide Charts */}
      <section className="exec-charts-2col">
        {/* Chart 1: 6-Month Stability / Headcount Trend */}
        <article className="panel exec-chart-card">
          <div className="exec-card-header">
            <div>
              <h3>
                {trendMode === "stability"
                  ? "Stabilité de l'équipe"
                  : "Évolution de l'effectif"}
              </h3>
              <p>Évolution sur les 6 derniers mois</p>
            </div>
            <div className="exec-segmented">
              <button
                type="button"
                className={trendMode === "stability" ? "active" : ""}
                onClick={() => setTrendMode("stability")}
              >
                Stabilité %
              </button>
              <button
                type="button"
                className={trendMode === "headcount" ? "active" : ""}
                onClick={() => setTrendMode("headcount")}
              >
                Effectif
              </button>
            </div>
          </div>

          <div className="exec-trend-layout">
            <div className="exec-svg-container">
              <svg
                viewBox={`0 0 ${lineChartGeometry.width} ${lineChartGeometry.height}`}
                className="exec-line-svg"
                role="img"
                aria-label="Graphique d'évolution sur 6 mois"
              >
                <defs>
                  <linearGradient
                    id="execAreaGrad"
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="1"
                  >
                    <stop offset="0%" stopColor="#14b8a6" stopOpacity="0.28" />
                    <stop offset="100%" stopColor="#14b8a6" stopOpacity="0.02" />
                  </linearGradient>
                </defs>

                {lineChartGeometry.ticks.map((t, idx) => (
                  <g key={idx}>
                    <line
                      x1={lineChartGeometry.padLeft}
                      y1={t.y}
                      x2={
                        lineChartGeometry.width - lineChartGeometry.padRight
                      }
                      y2={t.y}
                      stroke="#e2e8f0"
                      strokeDasharray={idx === 0 ? undefined : "3 3"}
                    />
                    <text
                      x={lineChartGeometry.padLeft - 8}
                      y={t.y + 4}
                      textAnchor="end"
                      fontSize="10.5"
                      fill="#64748b"
                    >
                      {t.label}
                    </text>
                  </g>
                ))}

                {lineChartGeometry.areaPath && (
                  <path
                    d={lineChartGeometry.areaPath}
                    fill="url(#execAreaGrad)"
                  />
                )}

                {lineChartGeometry.linePath && (
                  <path
                    d={lineChartGeometry.linePath}
                    fill="none"
                    stroke="#0f766e"
                    strokeWidth="2.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}

                {lineChartGeometry.points.map((pt, idx) => {
                  const isLast = idx === lineChartGeometry.points.length - 1;
                  return (
                    <g key={pt.ym}>
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={isLast ? 5.5 : 4}
                        fill={isLast ? "#0f766e" : "#14b8a6"}
                        stroke="#ffffff"
                        strokeWidth="2"
                      />
                      {isLast ? (
                        <g>
                          <rect
                            x={pt.x - 24}
                            y={pt.y - 28}
                            width="48"
                            height="20"
                            rx="6"
                            fill="#134e4a"
                          />
                          <text
                            x={pt.x}
                            y={pt.y - 14}
                            textAnchor="middle"
                            fontSize="10.5"
                            fontWeight="700"
                            fill="#ffffff"
                          >
                            {pt.displayVal}
                          </text>
                        </g>
                      ) : (
                        <text
                          x={pt.x}
                          y={pt.y - 11}
                          textAnchor="middle"
                          fontSize="10.5"
                          fontWeight="600"
                          fill="#0f172a"
                        >
                          {pt.displayVal}
                        </text>
                      )}
                      <text
                        x={pt.x}
                        y={lineChartGeometry.height - 8}
                        textAnchor="middle"
                        fontSize="10.5"
                        fontWeight={isLast ? "700" : "500"}
                        fill={isLast ? "#0f172a" : "#64748b"}
                      >
                        {pt.label}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            <aside className="exec-insight-box teal-box">
              <div className="exec-insight-shield">
                {currentMonthPoint.stabilityRate >= 90 ? "✓" : "!"}
              </div>
              <h4>
                {currentMonthPoint.stabilityRate >= 90
                  ? "Une équipe stable et engagée"
                  : currentMonthPoint.stabilityRate >= 75
                  ? "Stabilité modérée à surveiller"
                  : "Attention : turnover / absences"}
              </h4>
              <p>
                {trendMode === "stability"
                  ? `Le taux de stabilité atteint ${currentMonthPoint.stabilityRate.toFixed(
                      1
                    )}% sur ${formatMonthLabel(selectedMonth, false)}.`
                  : `L'effectif actif suivi est de ${currentMonthPoint.headcount} employé(s) (${currentMonthPoint.exits} sortie(s) ce mois).`}
              </p>
            </aside>
          </div>
        </article>

        {/* Chart 2: 6-Month Payroll Stacked Bar Chart */}
        <article className="panel exec-chart-card">
          <div className="exec-card-header">
            <div>
              <h3>Analyse de la Paie</h3>
              <p>
                Masse calculée (6 derniers mois) · Base travaillée + congés &amp;
                shifts suppl.
              </p>
            </div>
            <button
              type="button"
              className="exec-link-btn"
              onClick={() => onNavigate("Paie")}
            >
              Ouvrir la Paie →
            </button>
          </div>

          <div className="exec-bar-legend">
            <span>
              <i style={{ background: "#0f766e" }} /> Base (Présence + Congés)
            </span>
            <span>
              <i style={{ background: "#5eead4" }} /> Shifts suppl.
            </span>
          </div>

          <div className="exec-trend-layout">
            <div className="exec-bars-wrap">
              {sixMonthSeries.map((pt, idx) => {
                const baseH = Math.round((pt.basePay / maxPayrollBar) * 125);
                const extraH = Math.round(
                  (pt.overtimePay / maxPayrollBar) * 125
                );
                const isLast = idx === sixMonthSeries.length - 1;
                return (
                  <div
                    key={pt.ym}
                    className={`exec-bar-col ${isLast ? "is-current" : ""}`}
                    title={`${pt.label} : ${formatDH(pt.totalPay)}`}
                  >
                    <span className="exec-bar-top">
                      {formatCompactDH(pt.totalPay)}
                    </span>
                    <div className="exec-bar-stack">
                      {extraH > 0 && (
                        <div
                          className="exec-bar-seg extra"
                          style={{ height: `${Math.max(extraH, 4)}px` }}
                        />
                      )}
                      <div
                        className="exec-bar-seg base"
                        style={{
                          height: `${pt.basePay > 0 ? Math.max(baseH, 6) : 3}px`,
                        }}
                      />
                    </div>
                    <span className="exec-bar-label">{pt.label}</span>
                  </div>
                );
              })}
            </div>

            <aside className="exec-insight-box mint-box">
              <div className="exec-insight-money">DH</div>
              <strong className="exec-insight-big">
                {formatDH(currentMonthPoint.totalPay)}
              </strong>
              <span
                className={`exec-delta ${
                  payrollDeltaPct >= 0 ? "up" : "down"
                }`}
              >
                {payrollDeltaPct >= 0 ? "+" : ""}
                {payrollDeltaPct}% vs mois précédent
              </span>
              <p>
                {currentMonthPoint.hasAttendanceInMonth
                  ? `Calculé sur les pointages (${attendanceStats.totalWorkedDays}j travaillés).`
                  : "Estimation sur les salaires de base (aucun pointage ce mois)."}
              </p>
            </aside>
          </div>
        </article>
      </section>

      {/* Middle 3-Column Donut & Breakdown Row */}
      <section className="exec-charts-3col">
        {/* Contrats Donut */}
        <article className="panel exec-chart-card">
          <div className="exec-card-header">
            <h3>Contrats</h3>
            <button
              type="button"
              className="exec-link-btn"
              onClick={() => onNavigate("Contrats")}
            >
              Voir tous →
            </button>
          </div>

          <div className="exec-donut-row">
            <DonutChart
              slices={contractSlices}
              centerValue={activeContracts.length}
              centerLabel="Contrats Actifs"
            />
            <ul className="exec-donut-legend">
              {contractSlices.map((s) => {
                const pct =
                  activeContracts.length > 0
                    ? ((s.value / activeContracts.length) * 100).toFixed(1)
                    : "0.0";
                return (
                  <li key={s.label}>
                    <span className="exec-legend-left">
                      <i style={{ background: s.color }} />
                      {s.label}
                    </span>
                    <strong>
                      {s.value} <small>({pct}%)</small>
                    </strong>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="exec-mini-footer">
            <span>
              Expirent ≤ 30j : <strong>{expiringSoonContracts.length}</strong>
            </span>
            <span>
              Expirés : <strong>{expiredContracts.length}</strong>
            </span>
          </div>
        </article>

        {/* Gestion des Congés Donut */}
        <article className="panel exec-chart-card">
          <div className="exec-card-header">
            <h3>Gestion des Congés</h3>
            <button
              type="button"
              className="exec-link-btn"
              onClick={() => onNavigate("Congés")}
            >
              Voir demandes →
            </button>
          </div>

          <div className="exec-donut-row">
            <DonutChart
              slices={leaveSlices}
              centerValue={leaveStats.total}
              centerLabel="Demandes"
            />
            <ul className="exec-donut-legend">
              {leaveSlices.map((s) => {
                const pct =
                  leaveStats.total > 0
                    ? ((s.value / leaveStats.total) * 100).toFixed(1)
                    : "0.0";
                return (
                  <li key={s.label}>
                    <span className="exec-legend-left">
                      <i style={{ background: s.color }} />
                      {s.label}
                    </span>
                    <strong>
                      {s.value} <small>({pct}%)</small>
                    </strong>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="exec-mini-highlight">
            <strong>{leaveStats.upcomingNext30}</strong> congé(s) prévu(s) dans
            les 30 prochains jours · <strong>{leaveStats.pending}</strong> à
            valider
          </div>
        </article>

        {/* Pointage & Assiduité Donut */}
        <article className="panel exec-chart-card">
          <div className="exec-card-header">
            <h3>Pointage du mois</h3>
            <button
              type="button"
              className="exec-link-btn"
              onClick={() => onNavigate("Pointage")}
            >
              Ouvrir →
            </button>
          </div>

          <div className="exec-donut-row">
            <DonutChart
              slices={attendanceSlices}
              centerValue={attendanceStats.totalWorkedDays}
              centerLabel="Jours trav."
            />
            <ul className="exec-donut-legend">
              {attendanceSlices.map((s) => {
                const pct =
                  attendanceStats.totalRecords > 0
                    ? ((s.value / attendanceStats.totalRecords) * 100).toFixed(
                        0
                      )
                    : "0";
                return (
                  <li key={s.label}>
                    <span className="exec-legend-left">
                      <i style={{ background: s.color }} />
                      {s.label}
                    </span>
                    <strong>
                      {s.value} <small>({pct}%)</small>
                    </strong>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="exec-mini-footer">
            <span>
              Shifts suppl. : <strong>+{attendanceStats.overtimeDays}j</strong>
            </span>
            <span>
              Planning auj. : <strong>{scheduledTodayCount}</strong> aff.
            </span>
          </div>
        </article>
      </section>

      {/* Strategic Decision Row: By Site, By Role, Alerts & Activity */}
      <section className="exec-charts-3col">
        {/* Site Headcount & Payroll Distribution */}
        <article className="panel exec-chart-card">
          <div className="exec-card-header">
            <div>
              <h3>Effectif &amp; Budget par Site</h3>
              <p>
                Top {siteAnalytics.list.length} sur{" "}
                {siteAnalytics.totalSitesWithStaff} site(s)
              </p>
            </div>
            <button
              type="button"
              className="exec-link-btn"
              onClick={() => onNavigate("Sites")}
            >
              Gérer Sites →
            </button>
          </div>

          {siteAnalytics.list.length === 0 ? (
            <p className="empty-state">Aucun site avec employés assignés.</p>
          ) : (
            <div className="exec-hbar-list">
              {siteAnalytics.list.map((item) => {
                const pct = Math.round(
                  (item.count / siteAnalytics.maxCount) * 100
                );
                return (
                  <div key={item.name} className="exec-hbar-item">
                    <div className="exec-hbar-meta">
                      <strong>{item.name}</strong>
                      <span>
                        {item.count} emp. · {formatCompactDH(item.payroll)} DH
                      </span>
                    </div>
                    <div className="exec-hbar-track">
                      <div
                        className="exec-hbar-fill teal"
                        style={{ width: `${Math.max(pct, 6)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </article>

        {/* Postes & Average Salary */}
        <article className="panel exec-chart-card">
          <div className="exec-card-header">
            <div>
              <h3>Répartition par Poste</h3>
              <p>Effectif &amp; salaire moyen par fonction</p>
            </div>
            <button
              type="button"
              className="exec-link-btn"
              onClick={() => onNavigate("Employés")}
            >
              Effectifs →
            </button>
          </div>

          {posteAnalytics.list.length === 0 ? (
            <p className="empty-state">Aucune donnée de poste disponible.</p>
          ) : (
            <div className="exec-hbar-list">
              {posteAnalytics.list.map((item) => {
                const pct = Math.round(
                  (item.count / posteAnalytics.maxCount) * 100
                );
                return (
                  <div key={item.poste} className="exec-hbar-item">
                    <div className="exec-hbar-meta">
                      <strong>{item.poste}</strong>
                      <span>
                        {item.count} emp. · moy.{" "}
                        {formatCompactDH(item.avgSalary)} DH
                      </span>
                    </div>
                    <div className="exec-hbar-track">
                      <div
                        className="exec-hbar-fill blue"
                        style={{ width: `${Math.max(pct, 6)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </article>

        {/* Decision Alerts & Recent Activity */}
        <article className="panel exec-chart-card">
          <div className="exec-card-header">
            <div>
              <h3>Alertes &amp; Activité récente</h3>
              <p>Points d&apos;attention pour la direction</p>
            </div>
            <button
              type="button"
              className="exec-link-btn"
              onClick={() => onNavigate("Rapports")}
            >
              Rapports →
            </button>
          </div>

          <div className="exec-alerts-stack">
            {expiringSoonContracts.length > 0 && (
              <button
                type="button"
                className="exec-alert-chip warn"
                onClick={() => onNavigate("Contrats")}
              >
                <span>
                  ⚠ {expiringSoonContracts.length} contrat(s) expire(nt) dans ≤
                  30 jours
                </span>
                <strong>Traiter →</strong>
              </button>
            )}
            {leaveStats.pending > 0 && (
              <button
                type="button"
                className="exec-alert-chip info"
                onClick={() => onNavigate("Congés")}
              >
                <span>
                  ⏳ {leaveStats.pending} demande(s) de congé en attente
                </span>
                <strong>Valider →</strong>
              </button>
            )}
            {employeesWithoutContract.length > 0 && (
              <button
                type="button"
                className="exec-alert-chip danger"
                onClick={() => onNavigate("Employés")}
              >
                <span>
                  📄 {employeesWithoutContract.length} employé(s) actif(s) sans
                  contrat
                </span>
                <strong>Voir →</strong>
              </button>
            )}
          </div>

          {recentActivity.length === 0 ? (
            <p className="empty-state">Aucune activité récente enregistrée.</p>
          ) : (
            <ul className="exec-activity-list">
              {recentActivity.map((act) => (
                <li key={act.id}>
                  <span className={`exec-act-dot ${act.kind}`} />
                  <span className="exec-act-text">{act.label}</span>
                  <small>{act.date}</small>
                </li>
              ))}
            </ul>
          )}
        </article>
      </section>

      {/* Full Filterable Employee Table */}
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2>Liste des employés</h2>
            <p>Suivi détaillé et filtrage multicritère de votre personnel</p>
          </div>
          <div className="header-actions-group">
            <button
              type="button"
              className="secondary-button"
              onClick={() => onOpenImport("employees")}
            >
              Importer Excel
            </button>
            <button
              type="button"
              className="add-button"
              onClick={() => onNavigate("Employés")}
            >
              Gérer les employés →
            </button>
          </div>
        </div>

        <div className="filter-bar">
          <label className="filter-field filter-search">
            Recherche
            <input
              type="search"
              placeholder="Matricule, nom, CIN, tél., poste, site..."
              value={dashSearch}
              onChange={(e) => setDashSearch(e.target.value)}
            />
          </label>

          <label className="filter-field">
            Poste
            <select
              value={dashPoste}
              onChange={(e) => setDashPoste(e.target.value)}
            >
              <option value="">Tous les postes</option>
              {dashPostes.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </label>

          <label className="filter-field">
            Site
            <SearchableSelect
              value={dashSite}
              onChange={setDashSite}
              placeholder="Tous les sites..."
              emptyOptionLabel="Tous les sites"
              options={[
                { value: "__none__", label: "Sans site" },
                ...dashSites.map((s) => ({ value: s, label: s })),
              ]}
            />
          </label>

          <label className="filter-field">
            Contrat
            <select
              value={dashContrat}
              onChange={(e) => setDashContrat(e.target.value)}
            >
              <option value="">Tous les contrats</option>
              {dashContrats.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>

          <label className="filter-field">
            Statut
            <select
              value={dashStatus}
              onChange={(e) => setDashStatus(e.target.value)}
            >
              <option value="">Tous les statuts</option>
              <option value="Actif">Actif</option>
              <option value="Congé">Congé</option>
              <option value="Suspendu">Suspendu</option>
              <option value="Sorti">Sorti</option>
            </select>
          </label>

          <div className="filter-bar-actions">
            <span className="filter-count">
              {filteredDashboardEmployees.length} / {employees.length}{" "}
              employé(s)
            </span>
            {hasDashFilters && (
              <button
                type="button"
                className="filter-reset-btn"
                onClick={resetDashFilters}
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
                <th>Matricule</th>
                <th>Employé</th>
                <th>Poste</th>
                <th>Site</th>
                <th>Contrat</th>
                <th>Statut</th>
              </tr>
            </thead>
            <tbody>
              {filteredDashboardEmployees.length === 0 ? (
                <tr>
                  <td colSpan={6} className="empty-table">
                    Aucun employé ne correspond aux filtres sélectionnés.
                  </td>
                </tr>
              ) : (
                filteredDashboardEmployees.map((e) => {
                  const displayStatus = getDisplayStatus(e);
                  return (
                    <tr key={e.id}>
                      <td>{e.id.slice(0, 8)}</td>
                      <td>
                        <strong>{e.name}</strong>
                      </td>
                      <td>{e.poste}</td>
                      <td>{e.site || "—"}</td>
                      <td>{e.contrat || "Sans contrat"}</td>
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
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
