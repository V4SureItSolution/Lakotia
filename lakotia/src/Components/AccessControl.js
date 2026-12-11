import React, { useEffect, useState } from "react";
import axios from "axios";
import { API_BASE } from "../config";
import { toast } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import { menuItems } from "./Sidebar";

const USER_TYPES_API = `${API_BASE}/usertype`;
const ACCESS_SAVE_API = `${API_BASE}/access-control`;
const ACCESS_GET_API = `${API_BASE}/access-control`;
const USER_TYPE_PERMISSION_API = `${API_BASE}/user-type`;

export default function AccessControlPage() {
  const [activeTab, setActiveTab] = useState("access");

  // --- Access Control tab state ---
  const [userTypes, setUserTypes] = useState([]);
  const [selectedUserTypes, setSelectedUserTypes] = useState([]);
  const [accessAllowed, setAccessAllowed] = useState(false);

  // --- User Setting tab state ---
  const [settingUserTypes, setSettingUserTypes] = useState([]);
  const [selectedSettingUT, setSelectedSettingUT] = useState("");
  const [modulePermissions, setModulePermissions] = useState({});
  const [savingSettings, setSavingSettings] = useState(false);

  const allModules = menuItems.flatMap((cat) =>
    cat.items.map((item) => ({ name: item.name, category: cat.category }))
  );

  useEffect(() => {
    loadUserTypes();
    loadSavedAccessControl();
  }, []);

  const loadUserTypes = async () => {
    try {
      const res = await axios.get(USER_TYPES_API);
      if (res.data.success) {
        setUserTypes(res.data.data);
        setSettingUserTypes(res.data.data);
      }
    } catch {
      toast.error("Failed to load user types!");
    }
  };

  const loadSavedAccessControl = async () => {
    try {
      const res = await axios.get(ACCESS_GET_API);
      if (res.data.success) {
        const saved = res.data.data;
        const allowedUserTypes = saved.filter((x) => x.allow_access === true).map((x) => x.user_type_id);
        setSelectedUserTypes(allowedUserTypes);
        setAccessAllowed(allowedUserTypes.length > 0);
      }
    } catch {
      toast.error("Failed to load saved access permissions!");
    }
  };

  const handleCheckboxChange = (id) => {
    setSelectedUserTypes((prev) =>
      prev.includes(id) ? prev.filter((u) => u !== id) : [...prev, id]
    );
  };

  const saveAccess = async () => {
    if (selectedUserTypes.length === 0) { toast.error("Select at least one user type!"); return; }
    try {
      await axios.post(ACCESS_SAVE_API, { user_type_ids: selectedUserTypes, allow_access: accessAllowed ? 1 : 0 });
      toast.success("Access control saved!");
    } catch {
      toast.error("Failed to save access control!");
    }
  };

  // Load permissions when user type selected
  const handleSelectSettingUT = async (utName) => {
    setSelectedSettingUT(utName);
    if (!utName) { setModulePermissions({}); return; }
    try {
      const res = await axios.get(`${USER_TYPE_PERMISSION_API}/${utName}`);
      if (res.data.success && Array.isArray(res.data.permissions)) {
        const perms = {};
        res.data.permissions.forEach((m) => { perms[m.toLowerCase().trim()] = true; });
        setModulePermissions(perms);
      } else {
        setModulePermissions({});
      }
    } catch {
      setModulePermissions({});
    }
  };

  const toggleModule = (moduleName) => {
    const key = moduleName.toLowerCase().trim();
    setModulePermissions((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const selectAllModules = () => {
    const all = {};
    allModules.forEach((m) => { all[m.name.toLowerCase().trim()] = true; });
    setModulePermissions(all);
  };

  const clearAllModules = () => setModulePermissions({});

  const saveUserSettings = async () => {
    if (!selectedSettingUT) { toast.error("Select a user type first!"); return; }
    const allowed = allModules.filter((m) => modulePermissions[m.name.toLowerCase().trim()]).map((m) => m.name);
    setSavingSettings(true);
    try {
      await axios.post(`${USER_TYPE_PERMISSION_API}/permissions`, { user_type_name: selectedSettingUT, permissions: allowed });
      toast.success(`Permissions saved for "${selectedSettingUT}"!`);
    } catch {
      toast.error("Failed to save user settings!");
    }
    setSavingSettings(false);
  };

  const grouped = menuItems.map((cat) => ({
    category: cat.category,
    items: cat.items,
  }));

  return (
    <div style={styles.container}>
      <h2 style={styles.heading}>Access Control</h2>

      {/* Tabs */}
      <div style={styles.tabBar}>
        <button style={{ ...styles.tab, ...(activeTab === "access" ? styles.tabActive : {}) }} onClick={() => setActiveTab("access")}>
          User Type Access
        </button>
        <button style={{ ...styles.tab, ...(activeTab === "settings" ? styles.tabActive : {}) }} onClick={() => setActiveTab("settings")}>
          User Setting
        </button>
      </div>

      {/* ── Tab 1: Access Control ── */}
      {activeTab === "access" && (
        <div style={styles.tabContent}>
          <div style={styles.card}>
            <label style={styles.label}>Select User Types</label>
            <div style={styles.checkboxGrid}>
              {userTypes.map((u) => (
                <label key={u.id} style={styles.checkboxRow}>
                  <input type="checkbox" checked={selectedUserTypes.includes(u.id)} onChange={() => handleCheckboxChange(u.id)} style={styles.checkbox} />
                  {u.name}
                </label>
              ))}
            </div>
          </div>
          <div style={styles.card}>
            <label style={styles.checkboxContainer}>
              <input type="checkbox" checked={accessAllowed} onChange={(e) => setAccessAllowed(e.target.checked)} style={styles.checkbox} />
              Allow Access for Selected User Types
            </label>
            <button style={styles.saveButton} onClick={saveAccess}>Save Access</button>
          </div>
        </div>
      )}

      {/* ── Tab 2: User Setting ── */}
      {activeTab === "settings" && (
        <div style={styles.tabContent}>
          <div style={styles.card}>
            <label style={styles.label}>Select User Type</label>
            <select
              value={selectedSettingUT}
              onChange={(e) => handleSelectSettingUT(e.target.value)}
              style={styles.select}
            >
              <option value="">-- Select User Type --</option>
              {settingUserTypes.map((u) => (
                <option key={u.id} value={u.name}>{u.name}</option>
              ))}
            </select>
          </div>

          {selectedSettingUT && (
            <>
              <div style={styles.bulkActions}>
                <button style={styles.btnOutline} onClick={selectAllModules}>Select All</button>
                <button style={{ ...styles.btnOutline, borderColor: "#dc3545", color: "#dc3545" }} onClick={clearAllModules}>Clear All</button>
                <span style={styles.permCount}>
                  {Object.values(modulePermissions).filter(Boolean).length} / {allModules.length} modules selected
                </span>
              </div>

              {grouped.map((cat) => (
                <div key={cat.category} style={styles.card}>
                  <div style={styles.catHeader}>{cat.category}</div>
                  <div style={styles.checkboxGrid}>
                    {cat.items.map((item) => (
                      <label key={item.name} style={styles.checkboxRow}>
                        <input
                          type="checkbox"
                          checked={!!modulePermissions[item.name.toLowerCase().trim()]}
                          onChange={() => toggleModule(item.name)}
                          style={styles.checkbox}
                        />
                        {item.name}
                      </label>
                    ))}
                  </div>
                </div>
              ))}

              <button style={{ ...styles.saveButton, marginTop: 0 }} onClick={saveUserSettings} disabled={savingSettings}>
                {savingSettings ? "Saving..." : `Save Permissions for "${selectedSettingUT}"`}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

const styles = {
  container: { padding: "30px", minHeight: "100vh", backgroundColor: "#fdfdfd", fontFamily: "Poppins, sans-serif" },
  heading: { marginBottom: "16px", color: "#333", fontSize: "22px", fontWeight: "700", textAlign: "center" },
  tabBar: { display: "flex", gap: "8px", marginBottom: "24px", borderBottom: "2px solid #f5c518", paddingBottom: "0" },
  tab: { padding: "10px 28px", border: "none", background: "#f0f0f0", cursor: "pointer", borderRadius: "8px 8px 0 0", fontWeight: "600", fontSize: "14px", color: "#555" },
  tabActive: { background: "#f5c518", color: "#333" },
  tabContent: { maxWidth: "900px", margin: "0 auto" },
  card: { backgroundColor: "#fff", padding: "20px", borderRadius: "8px", boxShadow: "0 4px 10px rgba(0,0,0,0.08)", marginBottom: "20px" },
  label: { fontWeight: "600", marginBottom: "10px", display: "block", color: "#333" },
  select: { width: "100%", padding: "10px", borderRadius: "6px", border: "1px solid #ddd", fontSize: "14px" },
  checkboxGrid: { display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "10px" },
  checkboxRow: { display: "flex", alignItems: "center", fontWeight: "500", fontSize: "13px", cursor: "pointer" },
  checkbox: { marginRight: "8px", transform: "scale(1.2)", cursor: "pointer" },
  checkboxContainer: { display: "flex", alignItems: "center", fontWeight: "600", marginBottom: "15px" },
  saveButton: { padding: "10px 24px", borderRadius: "6px", backgroundColor: "#f5c518", color: "#333", fontWeight: "600", border: "none", cursor: "pointer", fontSize: "14px" },
  catHeader: { fontWeight: "700", fontSize: "13px", color: "#555", marginBottom: "12px", textTransform: "uppercase", letterSpacing: "0.5px", borderBottom: "1px solid #eee", paddingBottom: "6px" },
  bulkActions: { display: "flex", alignItems: "center", gap: "12px", marginBottom: "16px" },
  btnOutline: { padding: "7px 18px", borderRadius: "6px", border: "1px solid #f5c518", background: "transparent", color: "#333", fontWeight: "600", cursor: "pointer", fontSize: "13px" },
  permCount: { marginLeft: "auto", color: "#666", fontSize: "13px" },
};
