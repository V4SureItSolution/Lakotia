import React, { useState, useEffect } from "react";
import { useLocation } from "react-router-dom";
import axios from "axios";
import { API_BASE } from "../config";
import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { FaFileExcel, FaFilePdf, FaSearch, FaTimes } from "react-icons/fa";

const TAB_MAP = {
  "/reports/attendance": "attendance",
  "/reports/visit": "visit",
  "/reports/admin-visit": "admin-visit",
};

export default function ReportsPage() {
  const location = useLocation();
  const [activeTab, setActiveTab] = useState(TAB_MAP[location.pathname] || "attendance");

  useEffect(() => {
    setActiveTab(TAB_MAP[location.pathname] || "attendance");
  }, [location.pathname]);

  return (
    <div style={s.container}>
      <h2 style={s.heading}>Reports</h2>
      <div style={s.tabBar}>
        {[
          { key: "attendance", label: "Attendance Report" },
          { key: "visit", label: "Visit Reports" },
          { key: "admin-visit", label: "Admin Visit Reports" },
        ].map((t) => (
          <button
            key={t.key}
            style={{ ...s.tab, ...(activeTab === t.key ? s.tabActive : {}) }}
            onClick={() => setActiveTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {activeTab === "attendance" && <AttendanceReport />}
      {activeTab === "visit" && <VisitReportTab adminMode={false} />}
      {activeTab === "admin-visit" && <VisitReportTab adminMode={true} />}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// ATTENDANCE REPORT TAB
// ─────────────────────────────────────────────────────────────
function AttendanceReport() {
  const [records, setRecords] = useState([]);
  const [filtered, setFiltered] = useState([]);
  const [search, setSearch] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => { fetchAll(); }, []);

  const fetchAll = async () => {
    setLoading(true);
    try {
      const res = await axios.get(`${API_BASE}/attendance`);
      const data = Array.isArray(res.data) ? res.data : [];
      setRecords(data);
      setFiltered(data);
    } catch { setRecords([]); setFiltered([]); }
    setLoading(false);
  };

  useEffect(() => {
    let data = [...records];
    if (fromDate) data = data.filter((r) => r.date >= fromDate);
    if (toDate) data = data.filter((r) => r.date <= toDate);
    if (search.trim()) {
      const q = search.toLowerCase();
      data = data.filter(
        (r) =>
          (r.username || "").toLowerCase().includes(q) ||
          (r.email || "").toLowerCase().includes(q) ||
          (r.date || "").includes(q) ||
          (r.status || "").toLowerCase().includes(q)
      );
    }
    setFiltered(data);
  }, [search, fromDate, toDate, records]);

  const exportExcel = () => {
    const rows = filtered.map((r, i) => ({
      "#": i + 1,
      Date: r.date,
      Username: r.username,
      Email: r.email,
      "Check In": r.check_in || "-",
      "Check Out": r.check_out || "-",
      Duration: r.duration || "-",
      Status: r.status,
      "Location In": r.location_in?.address || "-",
      "Location Out": r.location_out?.address || "-",
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Attendance");
    XLSX.writeFile(wb, `Attendance_Report_${new Date().toISOString().split("T")[0]}.xlsx`);
  };

  const exportPDF = () => {
    const doc = new jsPDF({ orientation: "landscape" });
    doc.setFontSize(14);
    doc.text("Attendance Report", 14, 15);
    autoTable(doc, {
      startY: 22,
      head: [["#", "Date", "Username", "Email", "Check In", "Check Out", "Duration", "Status"]],
      body: filtered.map((r, i) => [i + 1, r.date, r.username, r.email, r.check_in || "-", r.check_out || "-", r.duration || "-", r.status]),
      headStyles: { fillColor: [245, 197, 24], textColor: 0 },
    });
    doc.save(`Attendance_Report_${new Date().toISOString().split("T")[0]}.pdf`);
  };

  return (
    <div>
      <div style={s.filterRow}>
        <div style={s.searchBox}>
          <FaSearch style={s.searchIcon} />
          <input style={s.searchInput} placeholder="Search by name, email, status..." value={search} onChange={(e) => setSearch(e.target.value)} />
          {search && <FaTimes style={s.clearIcon} onClick={() => setSearch("")} />}
        </div>
        <input type="date" style={s.dateInput} value={fromDate} onChange={(e) => setFromDate(e.target.value)} title="From Date" />
        <input type="date" style={s.dateInput} value={toDate} onChange={(e) => setToDate(e.target.value)} title="To Date" />
        <button style={s.btnExcel} onClick={exportExcel}><FaFileExcel style={{ marginRight: 5 }} />Excel</button>
        <button style={s.btnPdf} onClick={exportPDF}><FaFilePdf style={{ marginRight: 5 }} />PDF</button>
      </div>
      <div style={s.countBadge}>{filtered.length} records</div>
      {loading ? <div style={s.loading}>Loading...</div> : (
        <div style={{ overflowX: "auto" }}>
          <table style={s.table}>
            <thead>
              <tr>
                {["#", "Date", "Username", "Email", "Check In", "Check Out", "Duration", "Status", "Location In", "Location Out"].map((h) => (
                  <th key={h} style={s.th}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr><td colSpan={10} style={s.empty}>No records found</td></tr>
              ) : filtered.map((r, i) => (
                <tr key={r.id} style={i % 2 === 0 ? {} : { backgroundColor: "#fafafa" }}>
                  <td style={s.td}>{i + 1}</td>
                  <td style={s.td}>{r.date}</td>
                  <td style={s.td}>{r.username}</td>
                  <td style={s.td}>{r.email}</td>
                  <td style={s.td}>{r.check_in || "-"}</td>
                  <td style={s.td}>{r.check_out || "-"}</td>
                  <td style={s.td}>{r.duration || "-"}</td>
                  <td style={s.td}>
                    <span style={{ ...s.badge, backgroundColor: r.status === "checked-in" ? "#fff3cd" : "#d4edda", color: r.status === "checked-in" ? "#856404" : "#155724" }}>
                      {r.status === "checked-in" ? "In Progress" : "Completed"}
                    </span>
                  </td>
                  <td style={{ ...s.td, fontSize: 12 }}>{r.location_in?.address || "-"}</td>
                  <td style={{ ...s.td, fontSize: 12 }}>{r.location_out?.address || "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// VISIT REPORT TAB (used for both Visit Reports & Admin Visit Reports)
// ─────────────────────────────────────────────────────────────
function VisitReportTab({ adminMode }) {
  const [records, setRecords] = useState([]);
  const [filtered, setFiltered] = useState([]);
  const [search, setSearch] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [loading, setLoading] = useState(false);
  const currentUser = localStorage.getItem("username") || "";

  useEffect(() => { fetchAll(); }, [adminMode]);

  const fetchAll = async () => {
    setLoading(true);
    try {
      const res = await axios.get(`${API_BASE}/visitreport`);
      const data = Array.isArray(res.data) ? res.data : [];
      const filtered = adminMode ? data : data.filter((r) => r.created_by === currentUser);
      setRecords(filtered);
      setFiltered(filtered);
    } catch { setRecords([]); setFiltered([]); }
    setLoading(false);
  };

  useEffect(() => {
    let data = [...records];
    if (fromDate) data = data.filter((r) => (r.created_at || "").slice(0, 10) >= fromDate);
    if (toDate) data = data.filter((r) => (r.created_at || "").slice(0, 10) <= toDate);
    if (search.trim()) {
      const q = search.toLowerCase();
      data = data.filter(
        (r) =>
          (r.company_name || "").toLowerCase().includes(q) ||
          (r.customer_name || "").toLowerCase().includes(q) ||
          (r.created_by || "").toLowerCase().includes(q) ||
          (r.customer_mobile || "").includes(q) ||
          (r.pin_code || "").includes(q)
      );
    }
    setFiltered(data);
  }, [search, fromDate, toDate, records]);

  const exportExcel = () => {
    const rows = filtered.map((r, i) => ({
      "#": i + 1,
      "Company Name": r.company_name,
      "Company Address": r.company_address,
      "Pin Code": r.pin_code,
      "Industry Segment": r.industry_segment,
      "Customer Name": r.customer_name,
      "Customer Mobile": r.customer_mobile,
      "Customer Email": r.customer_email,
      Department: r.department,
      Notes: r.notes,
      "Created By": r.created_by,
      "Created At": r.created_at,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Visit Reports");
    XLSX.writeFile(wb, `Visit_Report_${new Date().toISOString().split("T")[0]}.xlsx`);
  };

  const exportPDF = () => {
    const doc = new jsPDF({ orientation: "landscape" });
    doc.setFontSize(14);
    doc.text(adminMode ? "Admin Visit Reports" : "Visit Reports", 14, 15);
    autoTable(doc, {
      startY: 22,
      head: [["#", "Company", "Customer", "Mobile", "Department", "Industry", "Created By", "Date"]],
      body: filtered.map((r, i) => [i + 1, r.company_name, r.customer_name, r.customer_mobile, r.department, r.industry_segment, r.created_by, (r.created_at || "").slice(0, 10)]),
      headStyles: { fillColor: [245, 197, 24], textColor: 0 },
    });
    doc.save(`Visit_Report_${new Date().toISOString().split("T")[0]}.pdf`);
  };

  return (
    <div>
      <div style={s.filterRow}>
        <div style={s.searchBox}>
          <FaSearch style={s.searchIcon} />
          <input style={s.searchInput} placeholder="Search by company, customer, created by..." value={search} onChange={(e) => setSearch(e.target.value)} />
          {search && <FaTimes style={s.clearIcon} onClick={() => setSearch("")} />}
        </div>
        <input type="date" style={s.dateInput} value={fromDate} onChange={(e) => setFromDate(e.target.value)} title="From Date" />
        <input type="date" style={s.dateInput} value={toDate} onChange={(e) => setToDate(e.target.value)} title="To Date" />
        <button style={s.btnExcel} onClick={exportExcel}><FaFileExcel style={{ marginRight: 5 }} />Excel</button>
        <button style={s.btnPdf} onClick={exportPDF}><FaFilePdf style={{ marginRight: 5 }} />PDF</button>
      </div>
      <div style={s.countBadge}>{filtered.length} records</div>
      {loading ? <div style={s.loading}>Loading...</div> : (
        <div style={{ overflowX: "auto" }}>
          <table style={s.table}>
            <thead>
              <tr>
                {["#", "Company Name", "Address", "Pin Code", "Industry", "Customer Name", "Mobile", "Email", "Department", "Notes", "Created By", "Date"].map((h) => (
                  <th key={h} style={s.th}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr><td colSpan={12} style={s.empty}>No records found</td></tr>
              ) : filtered.map((r, i) => (
                <tr key={r.id} style={i % 2 === 0 ? {} : { backgroundColor: "#fafafa" }}>
                  <td style={s.td}>{i + 1}</td>
                  <td style={s.td}>{r.company_name}</td>
                  <td style={{ ...s.td, maxWidth: 150, fontSize: 12 }}>{r.company_address}</td>
                  <td style={s.td}>{r.pin_code}</td>
                  <td style={s.td}>{r.industry_segment}</td>
                  <td style={s.td}>{r.customer_name}</td>
                  <td style={s.td}>{r.customer_mobile}</td>
                  <td style={s.td}>{r.customer_email}</td>
                  <td style={s.td}>{r.department}</td>
                  <td style={{ ...s.td, maxWidth: 150, fontSize: 12 }}>{r.notes}</td>
                  <td style={s.td}>{r.created_by}</td>
                  <td style={s.td}>{(r.created_at || "").slice(0, 10)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// STYLES
// ─────────────────────────────────────────────────────────────
const s = {
  container: { padding: "24px", fontFamily: "Poppins, sans-serif", background: "#fff", minHeight: "100vh" },
  heading: { fontSize: "22px", fontWeight: "700", marginBottom: "16px", color: "#333" },
  tabBar: { display: "flex", gap: "8px", marginBottom: "24px", borderBottom: "2px solid #f5c518", paddingBottom: "0" },
  tab: { padding: "10px 24px", border: "none", background: "#f0f0f0", cursor: "pointer", borderRadius: "8px 8px 0 0", fontWeight: "600", fontSize: "14px", color: "#555" },
  tabActive: { background: "#f5c518", color: "#333" },
  filterRow: { display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center", marginBottom: "12px" },
  searchBox: { position: "relative", flex: 1, minWidth: "220px" },
  searchIcon: { position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "#888" },
  clearIcon: { position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", color: "#888", cursor: "pointer" },
  searchInput: { width: "100%", padding: "9px 32px 9px 32px", borderRadius: "6px", border: "1px solid #ddd", fontSize: "14px", boxSizing: "border-box" },
  dateInput: { padding: "9px 10px", borderRadius: "6px", border: "1px solid #ddd", fontSize: "14px" },
  btnExcel: { padding: "9px 16px", background: "#217346", color: "#fff", border: "none", borderRadius: "6px", cursor: "pointer", fontWeight: "600", display: "flex", alignItems: "center", fontSize: "13px" },
  btnPdf: { padding: "9px 16px", background: "#dc3545", color: "#fff", border: "none", borderRadius: "6px", cursor: "pointer", fontWeight: "600", display: "flex", alignItems: "center", fontSize: "13px" },
  countBadge: { marginBottom: "10px", fontSize: "13px", color: "#666", fontStyle: "italic" },
  loading: { textAlign: "center", padding: "40px", color: "#888" },
  table: { width: "100%", borderCollapse: "collapse", fontSize: "13px" },
  th: { background: "#fff8d6", padding: "10px 12px", borderBottom: "2px solid #f5c518", textAlign: "left", whiteSpace: "nowrap", fontWeight: "600" },
  td: { padding: "10px 12px", borderBottom: "1px solid #eee", verticalAlign: "middle" },
  empty: { textAlign: "center", padding: "30px", color: "#888" },
  badge: { padding: "3px 10px", borderRadius: "12px", fontSize: "12px", fontWeight: "600" },
};
