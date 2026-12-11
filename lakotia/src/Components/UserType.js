import React, { useState, useEffect, useCallback } from "react";
import axios from "axios";
import {
  FaEdit,
  FaTrash,
  FaPlus,
  FaFilePdf,
  FaFileExcel,
  FaUserCog,
  FaCogs,
  FaShieldAlt,
  FaTable,
  FaListAlt,
  FaSave,
  FaSyncAlt,
} from "react-icons/fa";
import { toast } from "react-toastify";
import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import "react-toastify/dist/ReactToastify.css";
import { API_BASE } from "../config";
import { menuItems } from "./Sidebar";

const DEFAULT_USER_TYPE = "Customer";
const USER_TYPE_API = `${API_BASE}/usertype`;
const PERMISSION_API = `${API_BASE}/permissions`;
const ACCESS_CONTROL_API = `${API_BASE}/access-control`;

const getAllModules = () => {
  const allModules = [];
  menuItems.forEach((category) => {
    category.items.forEach((item) => {
      allModules.push({
        name: item.name,
        category: category.category,
        path: item.path,
      });
    });
  });
  return allModules;
};

const UserTypePage = ({ initialTab = "types" }) => {
  const [activeTab, setActiveTab] = useState(initialTab);

  // --- User Types CRUD state ---
  const [userTypes, setUserTypes] = useState([]);
  const [filteredUserTypes, setFilteredUserTypes] = useState([]);
  const [paginatedUserTypes, setPaginatedUserTypes] = useState([]);
  const [search, setSearch] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage] = useState(10);
  const [totalPages, setTotalPages] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [formData, setFormData] = useState({ name: "" });
  const [editId, setEditId] = useState(null);
  const [loading, setLoading] = useState(false);

  // --- Access Control state ---
  const [accessMap, setAccessMap] = useState({});
  const [selectedUserTypes, setSelectedUserTypes] = useState([]);
  const [accessAllowed, setAccessAllowed] = useState(false);
  const [savingAccess, setSavingAccess] = useState(false);

  // --- User Settings (Permissions) state ---
  const [settingsView, setSettingsView] = useState("byUserType"); // "byUserType" | "matrix"
  const [selectedSettingUTId, setSelectedSettingUTId] = useState("");
  const [modulePermissions, setModulePermissions] = useState({});
  const [accessMatrix, setAccessMatrix] = useState({});
  const [savingSettings, setSavingSettings] = useState(false);

  const allModules = getAllModules();
  const modulesByCategory = allModules.reduce((acc, mod) => {
    if (!acc[mod.category]) acc[mod.category] = [];
    acc[mod.category].push(mod);
    return acc;
  }, {});

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const fetchAccessControl = useCallback(async () => {
    try {
      const res = await axios.get(ACCESS_CONTROL_API);
      if (res.data.success && Array.isArray(res.data.data)) {
        const saved = res.data.data;
        const map = {};
        saved.forEach((x) => {
          map[x.user_type_id] = !!x.allow_access;
        });
        setAccessMap(map);
        const allowedIds = saved
          .filter((x) => x.allow_access === true || x.allow_access === 1)
          .map((x) => x.user_type_id);
        setSelectedUserTypes(allowedIds);
        setAccessAllowed(allowedIds.length > 0);
      }
    } catch (error) {
      console.error("AccessControl Fetch Error:", error);
      toast.error("Failed to load access control settings!");
    }
  }, []);

  const fetchPermissionsMatrix = useCallback(async (userTypesList) => {
    try {
      const res = await axios.get(PERMISSION_API);
      if (res.data.success && Array.isArray(res.data.data)) {
        const modules = getAllModules();
        const updatedMatrix = {};
        userTypesList.forEach((ut) => {
          updatedMatrix[ut.id] = {};
          modules.forEach((mod) => {
            const permission = res.data.data.find(
              (p) =>
                p.user_type_id === ut.id &&
                p.module_name?.toLowerCase().trim() === mod.name.toLowerCase().trim()
            );
            updatedMatrix[ut.id][mod.name] = permission
              ? permission.can_view === true || permission.can_view === 1
              : false;
          });
        });
        setAccessMatrix(updatedMatrix);
      }
    } catch (error) {
      console.error("Permission Fetch Error:", error);
      toast.error("Error loading permissions!");
    }
  }, []);

  const fetchUserTypes = useCallback(async () => {
    setLoading(true);
    try {
      const res = await axios.get(USER_TYPE_API);
      const data = Array.isArray(res.data.data) ? res.data.data : [];
      setUserTypes(data);
      fetchPermissionsMatrix(data);
    } catch (error) {
      console.error(error);
      toast.error("Failed to load user types!");
    }
    setLoading(false);
  }, [fetchPermissionsMatrix]);

  useEffect(() => {
    fetchUserTypes();
    fetchAccessControl();
  }, [fetchUserTypes, fetchAccessControl]);

  useEffect(() => {
    const value = search.toLowerCase();
    const filtered = userTypes.filter(
      (ut) =>
        ut.name?.toLowerCase().includes(value) ||
        ut.id?.toString().includes(value)
    );
    setFilteredUserTypes(filtered);
    setCurrentPage(1);
  }, [search, userTypes]);

  useEffect(() => {
    const total = filteredUserTypes.length;
    const pages = Math.ceil(total / itemsPerPage);
    setTotalPages(pages || 1);

    const startIndex = (currentPage - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    setPaginatedUserTypes(filteredUserTypes.slice(startIndex, endIndex));
  }, [filteredUserTypes, currentPage, itemsPerPage]);

  // Sync per-user-type permissions from matrix or backend when user type is selected
  const loadPermissionsForUserType = async (utId) => {
    setSelectedSettingUTId(utId ? String(utId) : "");
    if (!utId) {
      setModulePermissions({});
      return;
    }

    try {
      const res = await axios.get(`${PERMISSION_API}/${utId}`);
      if (res.data.success && Array.isArray(res.data.data)) {
        const perms = {};
        res.data.data.forEach((p) => {
          if (p.module_name && (p.can_view === true || p.can_view === 1)) {
            perms[p.module_name.toLowerCase().trim()] = true;
          }
        });
        setModulePermissions(perms);
        return;
      }
    } catch (error) {
      console.error("Failed to load user type permissions:", error);
    }

    // Fallback to matrix if available
    const row = accessMatrix[utId] || {};
    const perms = {};
    Object.entries(row).forEach(([modName, allowed]) => {
      if (allowed) perms[modName.toLowerCase().trim()] = true;
    });
    setModulePermissions(perms);
  };

  // ---------------------- USER TYPE CRUD ----------------------

  const handleChange = (e) => {
    setFormData({ name: e.target.value });
  };

  const resetForm = () => {
    setFormData({ name: "" });
    setEditId(null);
    setFormOpen(false);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      toast.error("Please enter user type name");
      return;
    }

    try {
      let res;
      if (editId !== null) {
        res = await axios.put(`${USER_TYPE_API}/${editId}`, formData);
      } else {
        res = await axios.post(USER_TYPE_API, formData);
      }

      if (res.data.success) {
        toast.success(res.data.message);
        fetchUserTypes();
        fetchAccessControl();
        resetForm();
      } else {
        toast.error(res.data.message);
      }
    } catch (error) {
      toast.error(error.response?.data?.message || "Error submitting data!");
    }
  };

  const handleDelete = async (ut) => {
    if (ut.name === DEFAULT_USER_TYPE) {
      toast.warning("Default user type cannot be deleted");
      return;
    }

    if (!window.confirm("Are you sure you want to delete this user type?")) return;

    try {
      const res = await axios.delete(`${USER_TYPE_API}/${ut.id}`);
      if (res.data.success) {
        toast.success("User type deleted!");
        if (String(ut.id) === String(selectedSettingUTId)) {
          setSelectedSettingUTId("");
          setModulePermissions({});
        }
        fetchUserTypes();
        fetchAccessControl();
      } else {
        toast.error(res.data.message);
      }
    } catch (error) {
      toast.error(error.response?.data?.message || "Error deleting user type!");
    }
  };

  const handleEdit = (ut) => {
    if (ut.name === DEFAULT_USER_TYPE) {
      toast.info("Default user type cannot be edited");
      return;
    }
    setFormData({ name: ut.name });
    setEditId(ut.id);
    setFormOpen(true);
  };

  const openUserTypeSettings = (ut) => {
    setActiveTab("settings");
    setSettingsView("byUserType");
    loadPermissionsForUserType(ut.id);
  };

  // ---------------------- EXPORTS ----------------------

  const exportExcel = () => {
    const ws = XLSX.utils.json_to_sheet(filteredUserTypes);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "User Types");
    XLSX.writeFile(wb, "user_types.xlsx");
  };

  const exportPDF = () => {
    const doc = new jsPDF();
    doc.text("User Types List", 14, 15);

    autoTable(doc, {
      head: [["ID", "User Type Name", "Access"]],
      body: filteredUserTypes.map((ut) => [
        ut.id,
        ut.name,
        accessMap[ut.id] ? "Allowed" : "Restricted",
      ]),
      startY: 25,
    });

    doc.save("user_types.pdf");
  };

  // ---------------------- USER SETTINGS (PERMISSIONS) ----------------------

  const toggleModule = (moduleName) => {
    const key = moduleName.toLowerCase().trim();
    setModulePermissions((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const selectAllModules = () => {
    const all = {};
    allModules.forEach((m) => {
      all[m.name.toLowerCase().trim()] = true;
    });
    setModulePermissions(all);
  };

  const clearAllModules = () => setModulePermissions({});

  const saveUserSettings = async () => {
    if (!selectedSettingUTId) {
      toast.error("Select a user type first!");
      return;
    }
    const utId = parseInt(selectedSettingUTId, 10);
    const selectedUT = userTypes.find((u) => u.id === utId);
    const updates = allModules.map((m) => ({
      user_type_id: utId,
      module_name: m.name,
      can_view: modulePermissions[m.name.toLowerCase().trim()] ? 1 : 0,
    }));

    setSavingSettings(true);
    try {
      const res = await axios.post(`${PERMISSION_API}/upsert`, { updates });
      if (res.data.success) {
        toast.success(`Permissions saved for "${selectedUT?.name || "User Type"}"!`);
        fetchPermissionsMatrix(userTypes);
      } else {
        toast.error(res.data.message || "Failed to save user settings!");
      }
    } catch (error) {
      console.error("Save User Settings Error:", error);
      toast.error("Failed to save user settings!");
    }
    setSavingSettings(false);
  };

  const handleMatrixCheckboxChange = (userTypeId, moduleName) => {
    setAccessMatrix((prev) => ({
      ...prev,
      [userTypeId]: {
        ...prev[userTypeId],
        [moduleName]: !prev[userTypeId]?.[moduleName],
      },
    }));
  };

  const handleSaveMatrix = async () => {
    const updates = [];
    Object.entries(accessMatrix).forEach(([userTypeId, modulesAccess]) => {
      Object.entries(modulesAccess).forEach(([moduleName, hasAccess]) => {
        if (allModules.find((m) => m.name === moduleName)) {
          updates.push({
            user_type_id: parseInt(userTypeId, 10),
            module_name: moduleName,
            can_view: hasAccess ? 1 : 0,
          });
        }
      });
    });

    setSavingSettings(true);
    try {
      const res = await axios.post(`${PERMISSION_API}/upsert`, { updates });
      if (res.data.success) {
        toast.success("Settings updated successfully!");
        if (selectedSettingUTId) {
          loadPermissionsForUserType(selectedSettingUTId);
        }
      } else {
        toast.error("Failed to update settings!");
      }
    } catch (error) {
      console.error("Save Matrix Error:", error);
      toast.error("Error saving settings!");
    }
    setSavingSettings(false);
  };

  // ---------------------- ACCESS CONTROL ----------------------

  const handleAccessCheckboxChange = (id) => {
    setSelectedUserTypes((prev) =>
      prev.includes(id) ? prev.filter((u) => u !== id) : [...prev, id]
    );
  };

  const selectAllAccessUT = () => {
    setSelectedUserTypes(userTypes.map((u) => u.id));
  };

  const clearAllAccessUT = () => {
    setSelectedUserTypes([]);
  };

  const saveAccess = async () => {
    if (selectedUserTypes.length === 0) {
      toast.error("Select at least one user type!");
      return;
    }

    setSavingAccess(true);
    try {
      await axios.post(ACCESS_CONTROL_API, {
        user_type_ids: selectedUserTypes,
        allow_access: accessAllowed ? 1 : 0,
      });

      // Ensure unselected user types are marked false when accessAllowed is enabled
      if (accessAllowed) {
        const unselectedIds = userTypes
          .map((u) => u.id)
          .filter((id) => !selectedUserTypes.includes(id));
        if (unselectedIds.length > 0) {
          await axios.post(ACCESS_CONTROL_API, {
            user_type_ids: unselectedIds,
            allow_access: 0,
          });
        }
      }

      toast.success("Access control saved!");
      fetchAccessControl();
    } catch (error) {
      console.error("Save Access Error:", error);
      toast.error("Failed to save access control!");
    }
    setSavingAccess(false);
  };

  const selectedSettingUTObj = userTypes.find(
    (u) => String(u.id) === String(selectedSettingUTId)
  );

  // ---------------------- STYLES ----------------------

  const styles = {
    container: {
      maxWidth: "1200px",
      margin: "2rem auto",
      padding: "0 1rem",
      fontFamily:
        "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
    },
    headerSection: {
      display: "flex",
      justifyContent: "space-between",
      alignItems: "center",
      marginBottom: "1.25rem",
      flexWrap: "wrap",
      gap: "1rem",
    },
    pageTitle: {
      fontWeight: "bold",
      fontSize: "1.5rem",
      margin: 0,
      color: "#333",
    },
    tabBar: {
      display: "flex",
      gap: "8px",
      marginBottom: "1.5rem",
      borderBottom: "2px solid #ffc107",
      flexWrap: "wrap",
    },
    tab: {
      display: "inline-flex",
      alignItems: "center",
      gap: "8px",
      padding: "10px 22px",
      border: "none",
      background: "#f1f3f5",
      cursor: "pointer",
      borderRadius: "8px 8px 0 0",
      fontWeight: 600,
      fontSize: "0.9rem",
      color: "#555",
      transition: "all 0.2s ease",
    },
    tabActive: {
      background: "#ffc107",
      color: "#000",
    },
    btn: {
      display: "inline-flex",
      alignItems: "center",
      padding: "0.5rem 1rem",
      border: "none",
      borderRadius: "0.375rem",
      fontSize: "0.875rem",
      fontWeight: 500,
      cursor: "pointer",
      transition: "all 0.2s ease",
    },
    btnPrimary: {
      backgroundColor: "#ffc107",
      color: "#000",
    },
    btnSuccess: {
      backgroundColor: "#28a745",
      color: "#fff",
    },
    btnDanger: {
      backgroundColor: "#dc3545",
      color: "#fff",
    },
    btnSecondary: {
      backgroundColor: "#6c757d",
      color: "#fff",
    },
    btnOutline: {
      display: "inline-flex",
      alignItems: "center",
      gap: "6px",
      padding: "0.45rem 0.9rem",
      borderRadius: "0.375rem",
      border: "1px solid #ffc107",
      background: "#fff",
      color: "#333",
      fontWeight: 600,
      cursor: "pointer",
      fontSize: "0.85rem",
    },
    btnIcon: {
      marginRight: "0.5rem",
    },
    btnIconOnly: {
      background: "none",
      border: "none",
      padding: "0.45rem",
      cursor: "pointer",
      borderRadius: "0.25rem",
      transition: "all 0.2s ease",
      fontSize: "1rem",
    },
    btnWarningIcon: {
      color: "#ffc107",
      backgroundColor: "transparent",
    },
    btnDangerIcon: {
      color: "#dc3545",
      backgroundColor: "transparent",
    },
    btnInfoIcon: {
      color: "#0d6efd",
      backgroundColor: "transparent",
    },
    searchSection: {
      display: "flex",
      justifyContent: "space-between",
      alignItems: "center",
      marginBottom: "1.5rem",
      gap: "1rem",
      flexWrap: "wrap",
    },
    searchWrapper: {
      flex: 1,
      maxWidth: "400px",
    },
    searchInput: {
      width: "100%",
      padding: "0.5rem 0.75rem",
      border: "1px solid #ddd",
      borderRadius: "0.375rem",
      fontSize: "0.875rem",
      transition: "border-color 0.2s ease",
    },
    exportButtons: {
      display: "flex",
      gap: "0.5rem",
    },
    tableResponsive: {
      overflowX: "auto",
      marginBottom: "1.5rem",
    },
    dataTable: {
      width: "100%",
      borderCollapse: "collapse",
      backgroundColor: "#fff",
      boxShadow: "0 1px 3px rgba(0, 0, 0, 0.1)",
    },
    tableHead: {
      backgroundColor: "#fff3cd",
    },
    tableHeader: {
      padding: "0.75rem",
      textAlign: "center",
      fontWeight: 600,
      color: "#333",
      borderBottom: "2px solid #dee2e6",
    },
    tableCell: {
      padding: "0.75rem",
      borderBottom: "1px solid #dee2e6",
    },
    textCenter: {
      textAlign: "center",
    },
    emptyState: {
      textAlign: "center",
      color: "#6c757d",
      padding: "2rem",
    },
    badge: {
      display: "inline-block",
      padding: "0.25rem 0.55rem",
      fontSize: "0.75rem",
      fontWeight: 600,
      borderRadius: "0.25rem",
      marginLeft: "0.5rem",
    },
    badgeDefault: {
      backgroundColor: "#6c757d",
      color: "#fff",
    },
    badgeAllowed: {
      backgroundColor: "#d1e7dd",
      color: "#0f5132",
    },
    badgeRestricted: {
      backgroundColor: "#f8d7da",
      color: "#842029",
    },
    actionButtons: {
      display: "flex",
      gap: "0.4rem",
      justifyContent: "center",
    },
    paginationSection: {
      display: "flex",
      justifyContent: "space-between",
      alignItems: "center",
      marginTop: "1rem",
      flexWrap: "wrap",
      gap: "1rem",
    },
    paginationInfo: {
      color: "#6c757d",
      fontSize: "0.875rem",
    },
    paginationControls: {
      display: "flex",
      gap: "0.5rem",
      flexWrap: "wrap",
    },
    paginationPage: {
      padding: "0.5rem 0.75rem",
      border: "1px solid #dee2e6",
      backgroundColor: "#fff",
      cursor: "pointer",
      borderRadius: "0.25rem",
      transition: "all 0.2s ease",
    },
    card: {
      backgroundColor: "#fff",
      padding: "1.25rem",
      borderRadius: "8px",
      boxShadow: "0 2px 8px rgba(0,0,0,0.08)",
      marginBottom: "1.25rem",
    },
    cardLabel: {
      fontWeight: 600,
      marginBottom: "0.65rem",
      display: "block",
      color: "#333",
      fontSize: "0.95rem",
    },
    select: {
      width: "100%",
      padding: "0.6rem 0.75rem",
      borderRadius: "6px",
      border: "1px solid #ddd",
      fontSize: "0.9rem",
      backgroundColor: "#fff",
    },
    checkboxGrid: {
      display: "grid",
      gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))",
      gap: "0.75rem",
    },
    checkboxRow: {
      display: "flex",
      alignItems: "center",
      fontWeight: 500,
      fontSize: "0.875rem",
      cursor: "pointer",
      padding: "0.35rem 0.5rem",
      borderRadius: "4px",
      backgroundColor: "#f8f9fa",
    },
    checkbox: {
      marginRight: "8px",
      transform: "scale(1.15)",
      cursor: "pointer",
    },
    catHeader: {
      fontWeight: 700,
      fontSize: "0.85rem",
      color: "#495057",
      marginBottom: "0.85rem",
      textTransform: "uppercase",
      letterSpacing: "0.5px",
      borderBottom: "1px solid #eee",
      paddingBottom: "0.45rem",
    },
    bulkActions: {
      display: "flex",
      alignItems: "center",
      gap: "0.75rem",
      marginBottom: "1rem",
      flexWrap: "wrap",
    },
    permCount: {
      marginLeft: "auto",
      color: "#666",
      fontSize: "0.875rem",
      fontWeight: 500,
    },
    viewToggleBar: {
      display: "flex",
      justifyContent: "space-between",
      alignItems: "center",
      marginBottom: "1rem",
      flexWrap: "wrap",
      gap: "0.75rem",
    },
    matrixWrapper: {
      width: "100%",
      overflowX: "auto",
      boxShadow: "0 2px 8px rgba(0,0,0,0.08)",
      borderRadius: "8px",
      backgroundColor: "#fff",
      marginBottom: "1.25rem",
    },
    matrixTable: {
      width: "100%",
      borderCollapse: "collapse",
      minWidth: "1100px",
    },
    matrixTh: {
      padding: "10px 12px",
      backgroundColor: "#f8f9fa",
      color: "#495057",
      fontWeight: 600,
      textAlign: "center",
      fontSize: "13px",
      border: "1px solid #dee2e6",
    },
    matrixCategoryHeader: {
      padding: "10px 6px",
      backgroundColor: "#fff3cd",
      color: "#333",
      fontWeight: 600,
      textAlign: "center",
      fontSize: "13px",
      border: "1px solid #ffe69c",
    },
    matrixModuleHeader: {
      padding: "8px 6px",
      backgroundColor: "#f8f9fa",
      color: "#495057",
      fontWeight: 500,
      textAlign: "center",
      fontSize: "12px",
      border: "1px solid #dee2e6",
      minWidth: "95px",
      whiteSpace: "nowrap",
    },
    matrixTd: {
      padding: "8px",
      textAlign: "center",
      border: "1px solid #dee2e6",
      fontSize: "13px",
      backgroundColor: "#fff",
    },
    modalOverlay: {
      position: "fixed",
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: "rgba(0, 0, 0, 0.5)",
      display: "flex",
      justifyContent: "center",
      alignItems: "center",
      zIndex: 1000,
    },
    modalContent: {
      backgroundColor: "#fff",
      borderRadius: "0.5rem",
      width: "90%",
      maxWidth: "500px",
      maxHeight: "90vh",
      overflowY: "auto",
    },
    modalHeader: {
      display: "flex",
      justifyContent: "space-between",
      alignItems: "center",
      padding: "1rem 1.5rem",
      borderBottom: "1px solid #dee2e6",
    },
    modalTitle: {
      margin: 0,
      fontSize: "1.25rem",
      fontWeight: 600,
      color: "#333",
    },
    modalClose: {
      background: "none",
      border: "none",
      fontSize: "1.5rem",
      cursor: "pointer",
      color: "#999",
      transition: "color 0.2s ease",
    },
    modalBody: {
      padding: "1.5rem",
    },
    formGroup: {
      marginBottom: "1rem",
    },
    formLabel: {
      display: "block",
      marginBottom: "0.5rem",
      fontWeight: 500,
      color: "#333",
    },
    formInput: {
      width: "100%",
      padding: "0.5rem 0.75rem",
      border: "1px solid #ddd",
      borderRadius: "0.375rem",
      fontSize: "0.875rem",
      transition: "border-color 0.2s ease",
    },
    modalActions: {
      display: "flex",
      justifyContent: "flex-end",
      gap: "0.5rem",
      marginTop: "1.5rem",
    },
  };

  return (
    <div style={styles.container}>
      <div style={styles.headerSection}>
        <h3 style={styles.pageTitle}>User Types, Settings & Access Control</h3>
        {activeTab === "types" && (
          <button
            style={{ ...styles.btn, ...styles.btnPrimary }}
            onClick={() => setFormOpen(true)}
            onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "#e0a800")}
            onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "#ffc107")}
          >
            <FaPlus style={styles.btnIcon} /> Add User Type
          </button>
        )}
      </div>

      {/* Navigation Tabs */}
      <div style={styles.tabBar}>
        <button
          style={{
            ...styles.tab,
            ...(activeTab === "types" ? styles.tabActive : {}),
          }}
          onClick={() => setActiveTab("types")}
        >
          <FaUserCog /> User Types
        </button>
        <button
          style={{
            ...styles.tab,
            ...(activeTab === "settings" ? styles.tabActive : {}),
          }}
          onClick={() => setActiveTab("settings")}
        >
          <FaCogs /> User Settings
        </button>
        <button
          style={{
            ...styles.tab,
            ...(activeTab === "access" ? styles.tabActive : {}),
          }}
          onClick={() => setActiveTab("access")}
        >
          <FaShieldAlt /> Access Control
        </button>
      </div>

      {/* ==================== TAB 1: USER TYPES ==================== */}
      {activeTab === "types" && (
        <>
          <div style={styles.searchSection}>
            <div style={styles.searchWrapper}>
              <input
                type="text"
                style={styles.searchInput}
                placeholder="Search user types..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onFocus={(e) => (e.target.style.outline = "none")}
              />
            </div>

            <div style={styles.exportButtons}>
              <button
                style={{ ...styles.btn, ...styles.btnSuccess }}
                onClick={exportExcel}
                onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "#218838")}
                onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "#28a745")}
              >
                <FaFileExcel style={styles.btnIcon} /> Excel
              </button>
              <button
                style={{ ...styles.btn, ...styles.btnDanger }}
                onClick={exportPDF}
                onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "#c82333")}
                onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "#dc3545")}
              >
                <FaFilePdf style={styles.btnIcon} /> PDF
              </button>
            </div>
          </div>

          <div style={styles.tableResponsive}>
            <table style={styles.dataTable}>
              <thead style={styles.tableHead}>
                <tr>
                  <th style={styles.tableHeader}>ID</th>
                  <th style={styles.tableHeader}>User Type Name</th>
                  <th style={styles.tableHeader}>Access Status</th>
                  <th style={styles.tableHeader}>Action</th>
                </tr>
              </thead>
              <tbody>
                {loading && (
                  <tr>
                    <td colSpan="4" style={styles.emptyState}>
                      Loading user types...
                    </td>
                  </tr>
                )}

                {!loading && paginatedUserTypes.length === 0 && (
                  <tr>
                    <td colSpan="4" style={styles.emptyState}>
                      No user types found
                    </td>
                  </tr>
                )}

                {!loading &&
                  paginatedUserTypes.map((ut) => (
                    <tr key={ut.id}>
                      <td style={{ ...styles.tableCell, ...styles.textCenter }}>
                        {ut.id}
                      </td>
                      <td style={styles.tableCell}>
                        {ut.name}
                        {ut.name === DEFAULT_USER_TYPE && (
                          <span style={{ ...styles.badge, ...styles.badgeDefault }}>
                            Default
                          </span>
                        )}
                      </td>
                      <td style={{ ...styles.tableCell, ...styles.textCenter }}>
                        <span
                          style={{
                            ...styles.badge,
                            marginLeft: 0,
                            ...(accessMap[ut.id]
                              ? styles.badgeAllowed
                              : styles.badgeRestricted),
                          }}
                        >
                          {accessMap[ut.id] ? "Allowed" : "Restricted"}
                        </span>
                      </td>
                      <td style={styles.tableCell}>
                        <div style={styles.actionButtons}>
                          <button
                            style={{ ...styles.btnIconOnly, ...styles.btnInfoIcon }}
                            onClick={() => openUserTypeSettings(ut)}
                            title="Configure User Settings (Permissions)"
                          >
                            <FaCogs />
                          </button>
                          <button
                            style={{ ...styles.btnIconOnly, ...styles.btnWarningIcon }}
                            disabled={ut.name === DEFAULT_USER_TYPE}
                            onClick={() => handleEdit(ut)}
                            title="Edit"
                          >
                            <FaEdit />
                          </button>
                          <button
                            style={{ ...styles.btnIconOnly, ...styles.btnDangerIcon }}
                            disabled={ut.name === DEFAULT_USER_TYPE}
                            onClick={() => handleDelete(ut)}
                            title="Delete"
                          >
                            <FaTrash />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {filteredUserTypes.length > 0 && (
            <div style={styles.paginationSection}>
              <div style={styles.paginationInfo}>
                Showing {(currentPage - 1) * itemsPerPage + 1} to{" "}
                {Math.min(currentPage * itemsPerPage, filteredUserTypes.length)} of{" "}
                {filteredUserTypes.length} entries
              </div>
              <div style={styles.paginationControls}>
                {[...Array(totalPages)].map((_, i) => (
                  <button
                    key={i}
                    style={{
                      ...styles.paginationPage,
                      ...(i + 1 === currentPage && {
                        backgroundColor: "#ffc107",
                        borderColor: "#ffc107",
                        color: "#000",
                      }),
                    }}
                    onClick={() => setCurrentPage(i + 1)}
                  >
                    {i + 1}
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {/* ==================== TAB 2: USER SETTINGS ==================== */}
      {activeTab === "settings" && (
        <div>
          <div style={styles.viewToggleBar}>
            <div style={{ display: "flex", gap: "8px" }}>
              <button
                style={{
                  ...styles.btnOutline,
                  ...(settingsView === "byUserType"
                    ? { backgroundColor: "#ffc107", color: "#000" }
                    : {}),
                }}
                onClick={() => setSettingsView("byUserType")}
              >
                <FaListAlt /> By User Type
              </button>
              <button
                style={{
                  ...styles.btnOutline,
                  ...(settingsView === "matrix"
                    ? { backgroundColor: "#ffc107", color: "#000" }
                    : {}),
                }}
                onClick={() => setSettingsView("matrix")}
              >
                <FaTable /> Matrix View
              </button>
            </div>
            <button
              style={{ ...styles.btn, ...styles.btnSecondary }}
              onClick={fetchUserTypes}
              title="Refresh data from server"
            >
              <FaSyncAlt style={styles.btnIcon} /> Refresh
            </button>
          </div>

          {settingsView === "byUserType" && (
            <>
              <div style={styles.card}>
                <label style={styles.cardLabel}>Select User Type</label>
                <select
                  value={selectedSettingUTId}
                  onChange={(e) => loadPermissionsForUserType(e.target.value)}
                  style={styles.select}
                >
                  <option value="">-- Select User Type --</option>
                  {userTypes.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </div>

              {selectedSettingUTId && (
                <>
                  <div style={styles.bulkActions}>
                    <button style={styles.btnOutline} onClick={selectAllModules}>
                      Select All
                    </button>
                    <button
                      style={{
                        ...styles.btnOutline,
                        borderColor: "#dc3545",
                        color: "#dc3545",
                      }}
                      onClick={clearAllModules}
                    >
                      Clear All
                    </button>
                    <span style={styles.permCount}>
                      {Object.values(modulePermissions).filter(Boolean).length} /{" "}
                      {allModules.length} modules selected
                    </span>
                  </div>

                  {menuItems.map((cat) => (
                    <div key={cat.category} style={styles.card}>
                      <div style={styles.catHeader}>{cat.category}</div>
                      <div style={styles.checkboxGrid}>
                        {cat.items.map((item) => (
                          <label key={item.name} style={styles.checkboxRow}>
                            <input
                              type="checkbox"
                              checked={
                                !!modulePermissions[item.name.toLowerCase().trim()]
                              }
                              onChange={() => toggleModule(item.name)}
                              style={styles.checkbox}
                            />
                            {item.name}
                          </label>
                        ))}
                      </div>
                    </div>
                  ))}

                  <button
                    style={{ ...styles.btn, ...styles.btnPrimary, padding: "0.7rem 1.5rem", fontWeight: 600 }}
                    onClick={saveUserSettings}
                    disabled={savingSettings}
                  >
                    <FaSave style={styles.btnIcon} />
                    {savingSettings
                      ? "Saving..."
                      : `Save Permissions for "${selectedSettingUTObj?.name || ""}"`}
                  </button>
                </>
              )}
            </>
          )}

          {settingsView === "matrix" && (
            <>
              <div style={styles.matrixWrapper}>
                <table style={styles.matrixTable}>
                  <thead>
                    <tr>
                      <th style={styles.matrixTh}>User Type</th>
                      {Object.entries(modulesByCategory).map(
                        ([category, catModules]) => (
                          <th
                            key={category}
                            colSpan={catModules.length}
                            style={styles.matrixCategoryHeader}
                          >
                            {category}
                          </th>
                        )
                      )}
                    </tr>
                    <tr>
                      <th style={styles.matrixTh}></th>
                      {allModules.map((mod, index) => (
                        <th
                          key={index}
                          style={styles.matrixModuleHeader}
                          title={mod.path}
                        >
                          {mod.name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {userTypes.map((ut) => (
                      <tr key={ut.id}>
                        <td style={{ ...styles.matrixTd, fontWeight: "bold", textAlign: "left" }}>
                          {ut.name}
                        </td>
                        {allModules.map((mod, index) => (
                          <td key={index} style={styles.matrixTd}>
                            <input
                              type="checkbox"
                              checked={accessMatrix[ut.id]?.[mod.name] || false}
                              onChange={() =>
                                handleMatrixCheckboxChange(ut.id, mod.name)
                              }
                              style={styles.checkbox}
                            />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <button
                style={{ ...styles.btn, ...styles.btnSuccess, padding: "0.7rem 1.5rem", fontWeight: 600 }}
                onClick={handleSaveMatrix}
                disabled={savingSettings}
              >
                <FaSave style={styles.btnIcon} />
                {savingSettings ? "Saving..." : "Save Matrix Settings"}
              </button>
            </>
          )}
        </div>
      )}

      {/* ==================== TAB 3: ACCESS CONTROL ==================== */}
      {activeTab === "access" && (
        <div>
          <div style={styles.card}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "0.85rem",
                flexWrap: "wrap",
                gap: "0.5rem",
              }}
            >
              <label style={{ ...styles.cardLabel, marginBottom: 0 }}>
                Select User Types
              </label>
              <div style={{ display: "flex", gap: "8px" }}>
                <button style={styles.btnOutline} onClick={selectAllAccessUT}>
                  Select All
                </button>
                <button
                  style={{
                    ...styles.btnOutline,
                    borderColor: "#dc3545",
                    color: "#dc3545",
                  }}
                  onClick={clearAllAccessUT}
                >
                  Clear All
                </button>
              </div>
            </div>

            <div style={styles.checkboxGrid}>
              {userTypes.map((u) => (
                <label key={u.id} style={styles.checkboxRow}>
                  <input
                    type="checkbox"
                    checked={selectedUserTypes.includes(u.id)}
                    onChange={() => handleAccessCheckboxChange(u.id)}
                    style={styles.checkbox}
                  />
                  {u.name}
                </label>
              ))}
            </div>
          </div>

          <div style={styles.card}>
            <label
              style={{
                display: "flex",
                alignItems: "center",
                fontWeight: 600,
                marginBottom: "1rem",
                cursor: "pointer",
              }}
            >
              <input
                type="checkbox"
                checked={accessAllowed}
                onChange={(e) => setAccessAllowed(e.target.checked)}
                style={styles.checkbox}
              />
              Allow Access for Selected User Types
            </label>
            <button
              style={{
                ...styles.btn,
                ...styles.btnPrimary,
                padding: "0.65rem 1.5rem",
                fontWeight: 600,
              }}
              onClick={saveAccess}
              disabled={savingAccess}
            >
              <FaSave style={styles.btnIcon} />
              {savingAccess ? "Saving..." : "Save Access"}
            </button>
          </div>
        </div>
      )}

      {/* FORM MODAL */}
      {formOpen && (
        <div style={styles.modalOverlay} onClick={resetForm}>
          <div style={styles.modalContent} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <h4 style={styles.modalTitle}>
                {editId ? "Edit User Type" : "Add User Type"}
              </h4>
              <button
                style={styles.modalClose}
                onClick={resetForm}
                onMouseEnter={(e) => (e.target.style.color = "#333")}
                onMouseLeave={(e) => (e.target.style.color = "#999")}
              >
                ×
              </button>
            </div>
            <div style={styles.modalBody}>
              <div style={styles.formGroup}>
                <label style={styles.formLabel}>User Type Name</label>
                <input
                  type="text"
                  style={styles.formInput}
                  name="name"
                  value={formData.name}
                  onChange={handleChange}
                  placeholder="Enter user type name"
                  required
                  onFocus={(e) => (e.target.style.outline = "none")}
                />
              </div>
              <div style={styles.modalActions}>
                <button
                  style={{ ...styles.btn, ...styles.btnSecondary }}
                  onClick={resetForm}
                  onMouseEnter={(e) =>
                    (e.currentTarget.style.backgroundColor = "#5a6268")
                  }
                  onMouseLeave={(e) =>
                    (e.currentTarget.style.backgroundColor = "#6c757d")
                  }
                >
                  Cancel
                </button>
                <button
                  style={{ ...styles.btn, ...styles.btnPrimary }}
                  onClick={handleSubmit}
                  onMouseEnter={(e) =>
                    (e.currentTarget.style.backgroundColor = "#e0a800")
                  }
                  onMouseLeave={(e) =>
                    (e.currentTarget.style.backgroundColor = "#ffc107")
                  }
                >
                  {editId ? "Update" : "Add"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default UserTypePage;
