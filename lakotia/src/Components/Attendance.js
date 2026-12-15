import React, { useState, useEffect } from "react";
import {
  Container,
  Row,
  Col,
  Card,
  Button,
  Table,
  Alert,
  Badge,
  Modal,
  Form,
} from "react-bootstrap";
import "bootstrap/dist/css/bootstrap.min.css";
import { API_BASE } from "../config";

const API_URL = `${API_BASE}/attendance`; // Flask backend base URL

const Attendance = () => {
  const loggedInUsername = localStorage.getItem("username") || "Employee";
  const loggedInEmail = localStorage.getItem("email") || "";
  const loggedInUserType = localStorage.getItem("usertype") || "";

  const [employees, setEmployees] = useState([]);
  const [selectedEmail, setSelectedEmail] = useState(loggedInEmail);
  const [attendanceRecords, setAttendanceRecords] = useState([]);
  const [currentStatus, setCurrentStatus] = useState("offline");
  const [activeRecordId, setActiveRecordId] = useState(null);
  const [currentTime, setCurrentTime] = useState(new Date());
  const [message, setMessage] = useState("");
  const [selectedRecordLocations, setSelectedRecordLocations] = useState(null);
  const [activeLocTab, setActiveLocTab] = useState("in");
  const [loading, setLoading] = useState(false);
  const [currentLocation, setCurrentLocation] = useState(null);
  const [detectingLocation, setDetectingLocation] = useState(false);
  const [editingRecordId, setEditingRecordId] = useState(null);
  const [editForm, setEditForm] = useState({ date: "", check_in: "", check_out: "" });

  const selectedEmployee = employees.find((emp) => emp.email === selectedEmail);
  const email = selectedEmployee?.email || selectedEmail || loggedInEmail;
  const username =
    selectedEmployee?.name ||
    (email === loggedInEmail ? loggedInUsername : email || "Employee");
  const userType =
    selectedEmployee?.userType ||
    (email === loggedInEmail ? loggedInUserType : "");

  // Fetch all added employees for selection
  useEffect(() => {
    const fetchEmployees = async () => {
      try {
        const res = await fetch(`${API_BASE}/employee/all`);
        if (!res.ok) return;
        const data = await res.json();
        const empList = Array.isArray(data) ? data : [];
        setEmployees(empList);
        if (!selectedEmail && empList.length > 0) {
          setSelectedEmail(empList[0].email || "");
        }
      } catch (err) {
        console.error("Error fetching employees:", err);
      }
    };
    fetchEmployees();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 🕒 Live clock
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // 🔄 Fetch attendance by email
  const fetchAttendance = async () => {
    if (!email) {
      setAttendanceRecords([]);
      setCurrentStatus("offline");
      setActiveRecordId(null);
      return;
    }
    try {
      const res = await fetch(`${API_URL}/email/${encodeURIComponent(email)}`);
      if (!res.ok) throw new Error("Failed to fetch attendance");
      const data = await res.json();
      setAttendanceRecords(data || []);

      const today = new Date().toISOString().split("T")[0];
      // Check if there is an active check-in today (status == 'checked-in' or missing check_out)
      const activeRecord = (data || []).find(
        (r) => r.date === today && (r.status === "checked-in" || !r.check_out)
      );
      if (activeRecord) {
        setCurrentStatus("online");
        setActiveRecordId(activeRecord.id);
      } else {
        setCurrentStatus("offline");
        setActiveRecordId(null);
      }
    } catch (err) {
      console.error("Error fetching records:", err);
    }
  };

  useEffect(() => {
    fetchAttendance();
  }, [email]);

  // 📱 Get device info
  const getDeviceInfo = () => {
    const userAgent = navigator.userAgent || "";
    const platform = navigator.platform || "";
    let deviceType = "Desktop";
    if (/Mobi|Android/i.test(userAgent)) deviceType = "Mobile";
    else if (/iPad|Tablet/i.test(userAgent)) deviceType = "Tablet";
    return { userAgent, platform, deviceType };
  };

  // 📍 Get high-accuracy user coordinates using watchPosition, with standard-accuracy fallback
  const getPosition = () => {
    return new Promise((resolve, reject) => {
      if (!("geolocation" in navigator)) {
        reject(new Error("Geolocation not supported"));
        return;
      }

      let bestPos = null;
      let settled = false;
      let watchId = null;

      const finish = (pos, err) => {
        if (settled) return;
        settled = true;
        if (watchId !== null) navigator.geolocation.clearWatch(watchId);
        clearTimeout(collectTimer);
        clearTimeout(hardTimer);
        if (pos) {
          resolve({
            lat: pos.coords.latitude,
            lon: pos.coords.longitude,
            accuracy: Math.round(pos.coords.accuracy || 0),
          });
        } else {
          // Fallback to standard network/Wi-Fi location if high-accuracy GPS failed
          navigator.geolocation.getCurrentPosition(
            (fallbackPos) => {
              resolve({
                lat: fallbackPos.coords.latitude,
                lon: fallbackPos.coords.longitude,
                accuracy: Math.round(fallbackPos.coords.accuracy || 0),
              });
            },
            (fallbackErr) => reject(fallbackErr || err || new Error("Unable to get location")),
            { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 }
          );
        }
      };

      // Wait up to 3s to refine GPS fix once we have at least one reading
      let collectTimer = null;
      const hardTimer = setTimeout(() => {
        finish(bestPos, new Error("Location request timed out"));
      }, 10000);

      watchId = navigator.geolocation.watchPosition(
        (pos) => {
          if (!bestPos || pos.coords.accuracy < bestPos.coords.accuracy) {
            bestPos = pos;
          }
          // Good enough GPS fix (<= 25m accuracy) -> resolve immediately
          if (pos.coords.accuracy <= 25) {
            finish(bestPos);
            return;
          }
          // Otherwise wait up to 3s from first fix for a better reading
          if (!collectTimer) {
            collectTimer = setTimeout(() => {
              finish(bestPos);
            }, 3000);
          }
        },
        (err) => {
          if (bestPos) {
            finish(bestPos);
          } else {
            finish(null, err);
          }
        },
        { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 }
      );
    });
  };

  // 🌍 Reverse geocode to address (Nominatim with BigDataCloud fallback)
  const getAddressFromCoords = async (lat, lon) => {
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&zoom=18&addressdetails=1`;
      const resp = await fetch(url);
      if (resp.ok) {
        const data = await resp.json();
        if (data?.display_name) return data.display_name;
      }
    } catch {
      // Fall through to secondary reverse geocoder
    }

    try {
      const fallbackUrl = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=en`;
      const resp = await fetch(fallbackUrl);
      if (resp.ok) {
        const data = await resp.json();
        const parts = [
          data.locality,
          data.city,
          data.principalSubdivision,
          data.countryName,
        ].filter(Boolean);
        if (parts.length > 0) return Array.from(new Set(parts)).join(", ");
      }
    } catch {
      // Fall through to coordinate string
    }

    return `Lat: ${Number(lat).toFixed(6)}, Lon: ${Number(lon).toFixed(6)}`;
  };

  // Detect & preview current location
  const detectCurrentLocation = async () => {
    setDetectingLocation(true);
    try {
      const pos = await getPosition();
      const address = await getAddressFromCoords(pos.lat, pos.lon);
      const locObj = {
        lat: pos.lat,
        lon: pos.lon,
        accuracy: pos.accuracy,
        address,
      };
      setCurrentLocation(locObj);
      return locObj;
    } catch (err) {
      console.warn("Location detection error:", err);
      setCurrentLocation({
        lat: null,
        lon: null,
        accuracy: null,
        address:
          err?.code === 1
            ? "Location permission denied (please allow location access in browser)"
            : "Location unavailable",
      });
      return null;
    } finally {
      setDetectingLocation(false);
    }
  };

  useEffect(() => {
    detectCurrentLocation();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ✅ Handle Check-In (Allows multiple check-ins per day)
  const handleCheckIn = async () => {
    const today = new Date().toISOString().split("T")[0];
    const time = new Date().toLocaleTimeString("en-US");

    setLoading(true);
    try {
      const detected = await detectCurrentLocation();
      const lat = detected?.lat ?? null;
      const lon = detected?.lon ?? null;
      const accuracy = detected?.accuracy ?? null;
      const address = detected?.address || "Location unavailable";

      const deviceInfo = getDeviceInfo();

      const payload = {
        email,
        username,
        date: today,
        checkIn: time,
        device: deviceInfo,
        location: { lat, lon, accuracy, address },
      };

      const res = await fetch(`${API_URL}/checkin`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (res.ok) {
        setAttendanceRecords((prev) => [data.record, ...prev]);
        setCurrentStatus("online");
        setActiveRecordId(data.record.id);
        const todaySessions = attendanceRecords.filter((r) => r.date === today).length + 1;
        setMessage(`✅ Checked in at ${time} (Session #${todaySessions})`);
      } else {
        setMessage(data.message || "Check-in failed");
      }
    } catch (err) {
      console.error("Check-in error:", err);
      setMessage(`Check-in error: ${err.message}`);
    } finally {
      setLoading(false);
    }
    setTimeout(() => setMessage(""), 5000);
  };

  // 🛑 Handle Check-Out (Closes the active check-in session)
  const handleCheckOut = async () => {
    const today = new Date().toISOString().split("T")[0];
    const time = new Date().toLocaleTimeString("en-US");

    setLoading(true);
    try {
      const detected = await detectCurrentLocation();
      const lat = detected?.lat ?? null;
      const lon = detected?.lon ?? null;
      const accuracy = detected?.accuracy ?? null;
      const address = detected?.address || "Location unavailable";

      const deviceInfo = getDeviceInfo();

      const payload = {
        id: activeRecordId,
        email,
        username,
        date: today,
        checkOut: time,
        deviceOut: deviceInfo,
        locationOut: { lat, lon, accuracy, address },
      };

      const res = await fetch(`${API_URL}/checkout`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (res.ok) {
        setAttendanceRecords((prev) =>
          prev.map((r) => (r.id === data.record.id ? { ...r, ...data.record } : r))
        );
        setCurrentStatus("offline");
        setActiveRecordId(null);
        setMessage(`✅ Checked out at ${time} (Duration: ${data.record.duration || "-"}h)`);
      } else {
        setMessage(data.message || "Check-out failed");
      }
    } catch (err) {
      console.error("Check-out error:", err);
      setMessage(`Check-out error: ${err.message}`);
    } finally {
      setLoading(false);
    }
    setTimeout(() => setMessage(""), 5000);
  };

  // ✏️ Start editing an attendance row
  const handleEditRecord = (record) => {
    setEditingRecordId(record.id);
    setEditForm({
      date: record.date || "",
      check_in: record.check_in || "",
      check_out: record.check_out || "",
    });
  };

  // 💾 Save edited attendance row
  const handleSaveRecord = async (recordId) => {
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/${recordId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editForm),
      });
      const data = await res.json();
      if (res.ok) {
        setEditingRecordId(null);
        await fetchAttendance();
        setMessage("✅ Attendance record updated successfully");
      } else {
        setMessage(data.message || "Failed to update attendance");
      }
    } catch (err) {
      console.error("Update attendance error:", err);
      setMessage(`Update error: ${err.message}`);
    } finally {
      setLoading(false);
    }
    setTimeout(() => setMessage(""), 5000);
  };

  // 🗑️ Delete attendance row
  const handleDeleteRecord = async (recordId) => {
    if (!window.confirm("Are you sure you want to delete this attendance record?")) {
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/${recordId}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (res.ok) {
        if (editingRecordId === recordId) {
          setEditingRecordId(null);
        }
        await fetchAttendance();
        setMessage("✅ Attendance record deleted successfully");
      } else {
        setMessage(data.message || "Failed to delete attendance");
      }
    } catch (err) {
      console.error("Delete attendance error:", err);
      setMessage(`Delete error: ${err.message}`);
    } finally {
      setLoading(false);
    }
    setTimeout(() => setMessage(""), 5000);
  };

  // 🖨️ Print attendance row
  const handlePrintRecord = (record) => {
    const printWindow = window.open("", "_blank", "width=800,height=600");
    if (!printWindow) {
      alert("Please allow popups to print the attendance record.");
      return;
    }
    const safe = (val) =>
      String(val ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
    const html = `
      <html>
        <head>
          <title>Attendance Record - ${safe(record.username || username)}</title>
          <style>
            body { font-family: Arial, sans-serif; padding: 24px; color: #222; }
            h2 { margin-bottom: 4px; }
            p.sub { color: #555; margin-top: 0; }
            table { width: 100%; border-collapse: collapse; margin-top: 16px; }
            th, td { border: 1px solid #ccc; padding: 10px; text-align: left; }
            th { background: #f4f4f4; width: 30%; }
          </style>
        </head>
        <body>
          <h2>Attendance Record</h2>
          <p class="sub">${safe(record.username || username)} (${safe(record.email || email)})${selectedEmployee?.aadhar ? ` | Aadhar: ${safe(selectedEmployee.aadhar)}` : ""}</p>
          <table>
            <tr><th>Date</th><td>${safe(record.date)}</td></tr>
            <tr><th>Session</th><td>Session #${getSessionNumber(record)}</td></tr>
            <tr><th>Check In</th><td>${safe(record.check_in || "-")}</td></tr>
            <tr><th>Check-In Device</th><td>${safe(renderDevice(record.device_in))}</td></tr>
            <tr><th>Check-In Location</th><td>${safe(renderLocation(record.location_in))}</td></tr>
            <tr><th>Check Out</th><td>${safe(record.check_out || "-")}</td></tr>
            <tr><th>Check-Out Device</th><td>${safe(record.check_out ? renderDevice(record.device_out) : "-")}</td></tr>
            <tr><th>Check-Out Location</th><td>${safe(record.check_out ? renderLocation(record.location_out) : "-")}</td></tr>
            <tr><th>Duration</th><td>${record.duration ? `${safe(record.duration)}h` : "-"}</td></tr>
            <tr><th>Status</th><td>${record.status === "checked-in" ? "In Progress" : "Completed"}</td></tr>
          </table>
          <script>window.onload = function() { window.print(); };</script>
        </body>
      </html>
    `;
    printWindow.document.open();
    printWindow.document.write(html);
    printWindow.document.close();
  };

  // 🕓 Total Hours Today across all sessions
  const todayDate = new Date().toISOString().split("T")[0];
  const todayRecords = attendanceRecords.filter((r) => r.date === todayDate);

  const getTotalHoursToday = () => {
    return todayRecords
      .filter((r) => r.check_out)
      .reduce((total, r) => total + (Number(r.duration) || 0), 0)
      .toFixed(2);
  };

  // 🔢 Calculate session number for a given record on its date
  const getSessionNumber = (record) => {
    const sameDateRecords = attendanceRecords
      .filter((r) => r.date === record.date)
      .slice()
      .reverse();
    const index = sameDateRecords.findIndex((r) => r.id === record.id);
    return index !== -1 ? index + 1 : 1;
  };

  const renderDevice = (device) =>
    device
      ? `${device.deviceType || "-"} (${device.platform || "-"})`
      : "N/A";

  const renderLocation = (loc) => {
    if (!loc) return "N/A";
    const baseText =
      loc.address && loc.address !== "Location unavailable"
        ? loc.address
        : loc.lat && loc.lon
        ? `Lat: ${Number(loc.lat).toFixed(6)}, Lon: ${Number(loc.lon).toFixed(6)}`
        : loc.address || "Location unavailable";
    return loc.accuracy ? `${baseText} (±${loc.accuracy}m)` : baseText;
  };

  return (
    <Container className="mt-4">
      <Row className="justify-content-center">
        <Col md={10}>
          <h1 className="text-center mb-4">Attendance System</h1>

          {/* Status Card */}
          <Card className="mb-4 shadow-sm">
            <Card.Body>
              {employees.length > 0 && (
                <Form.Group className="mb-3">
                  <Form.Label className="fw-bold">Select Employee</Form.Label>
                  <Form.Select
                    value={selectedEmail}
                    onChange={(e) => setSelectedEmail(e.target.value)}
                  >
                    {loggedInEmail &&
                      !employees.some((emp) => emp.email === loggedInEmail) && (
                        <option value={loggedInEmail}>
                          {loggedInUsername} ({loggedInEmail})
                        </option>
                      )}
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.email}>
                        {emp.name} ({emp.email})
                        {emp.aadhar ? ` | Aadhar: ${emp.aadhar}` : ""}
                      </option>
                    ))}
                  </Form.Select>
                </Form.Group>
              )}
              <Row className="align-items-center">
                <Col md={6}>
                  <h5>Current Time: {currentTime.toLocaleTimeString()}</h5>
                  <h6>Date: {currentTime.toLocaleDateString("en-IN")}</h6>
                  <h6>
                    User: <strong>{username}</strong>
                  </h6>
                  <h6 className="text-muted">
                    Email: <strong>{email}</strong>
                  </h6>
                  <h6>
                    Aadhar Card Number:{" "}
                    <strong>{selectedEmployee?.aadhar || "Not Provided"}</strong>
                  </h6>
                  {userType && (
                    <h6>
                      User Type: <Badge bg="info" text="dark">{userType}</Badge>
                    </h6>
                  )}
                  <div className="mt-2">
                    <small className="text-muted">
                      <strong>Current Location:</strong>{" "}
                      {detectingLocation
                        ? "Detecting location..."
                        : currentLocation
                        ? renderLocation(currentLocation)
                        : "Waiting for location..."}
                    </small>{" "}
                    <Button
                      variant="link"
                      size="sm"
                      className="p-0 ms-1 align-baseline"
                      onClick={detectCurrentLocation}
                      disabled={detectingLocation}
                    >
                      Refresh
                    </Button>
                  </div>
                </Col>
                <Col md={6} className="text-end">
                  <Badge
                    bg={currentStatus === "online" ? "success" : "danger"}
                    className="fs-6 p-2"
                  >
                    {currentStatus === "online" ? "🟢 Online (Checked In)" : "🔴 Offline (Checked Out)"}
                  </Badge>
                  <div className="mt-2">
                    <small className="text-muted d-block">
                      Today's Completed Sessions: <strong>{todayRecords.filter(r => r.status === "checked-out").length}</strong>
                    </small>
                    <small className="text-muted d-block">
                      Total Hours Today: <strong>{getTotalHoursToday()}h</strong>
                    </small>
                  </div>
                </Col>
              </Row>
            </Card.Body>
          </Card>

          {/* Alerts */}
          {message && (
            <Alert
              variant={message.includes("✅") ? "success" : "warning"}
              dismissible
              onClose={() => setMessage("")}
            >
              {message}
            </Alert>
          )}

          {/* Action Buttons */}
          <Card className="mb-4 shadow-sm text-center">
            <Card.Body>
              <Button
                variant="success"
                size="lg"
                onClick={handleCheckIn}
                disabled={currentStatus === "online" || loading}
                className="me-3"
              >
                {loading && currentStatus === "offline"
                  ? "Checking In..."
                  : todayRecords.length > 0
                  ? `Check In (Session #${todayRecords.length + 1})`
                  : "Check In"}
              </Button>
              <Button
                variant="danger"
                size="lg"
                onClick={handleCheckOut}
                disabled={currentStatus === "offline" || loading}
              >
                {loading && currentStatus === "online"
                  ? "Checking Out..."
                  : `Check Out (Session #${todayRecords.length || 1})`}
              </Button>
            </Card.Body>
          </Card>

          {/* Attendance Table */}
          <Card className="shadow-sm">
            <Card.Header>
              <h5 className="mb-0">Attendance History</h5>
            </Card.Header>
            <Card.Body>
              {attendanceRecords.length === 0 ? (
                <div className="text-center text-muted py-4">
                  <h6>No attendance records found</h6>
                  <p>Check in to start tracking your attendance</p>
                </div>
              ) : (
                <div className="table-responsive">
                  <Table striped bordered hover>
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Session</th>
                        <th>Check In</th>
                        <th>Check Out</th>
                        <th>Duration</th>
                        <th>Status</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {attendanceRecords.map((r) => {
                        const isEditing = editingRecordId === r.id;
                        return (
                        <tr key={r.id}>
                          <td>
                            {isEditing ? (
                              <Form.Control
                                type="date"
                                size="sm"
                                value={editForm.date}
                                onChange={(e) =>
                                  setEditForm((prev) => ({ ...prev, date: e.target.value }))
                                }
                              />
                            ) : (
                              r.date
                            )}
                          </td>
                          <td>
                            <Badge bg="secondary">
                              Session #{getSessionNumber(r)}
                            </Badge>
                          </td>
                          <td>
                            {isEditing ? (
                              <Form.Control
                                type="text"
                                size="sm"
                                value={editForm.check_in}
                                placeholder="e.g. 09:00:00 AM"
                                onChange={(e) =>
                                  setEditForm((prev) => ({ ...prev, check_in: e.target.value }))
                                }
                              />
                            ) : (
                              <>
                                {r.check_in || "-"}
                                <br />
                                <small>Device: {renderDevice(r.device_in)}</small>
                                <br />
                                <small>
                                  Location: {renderLocation(r.location_in)}
                                </small>
                              </>
                            )}
                          </td>
                          <td>
                            {isEditing ? (
                              <Form.Control
                                type="text"
                                size="sm"
                                value={editForm.check_out}
                                placeholder="e.g. 06:00:00 PM"
                                onChange={(e) =>
                                  setEditForm((prev) => ({ ...prev, check_out: e.target.value }))
                                }
                              />
                            ) : (
                              <>
                                {r.check_out || "-"}
                                {r.check_out && (
                                  <>
                                    <br />
                                    <small>
                                      Device: {renderDevice(r.device_out)}
                                    </small>
                                    <br />
                                    <small>
                                      Location: {renderLocation(r.location_out)}
                                    </small>
                                  </>
                                )}
                              </>
                            )}
                          </td>
                          <td>{r.duration ? `${r.duration}h` : "-"}</td>
                          <td>
                            <Badge
                              bg={
                                r.status === "checked-in"
                                  ? "warning"
                                  : "success"
                              }
                            >
                              {r.status === "checked-in"
                                ? "In Progress"
                                : "Completed"}
                            </Badge>
                          </td>
                          <td className="text-center">
                            <div className="d-flex gap-1 justify-content-center flex-wrap">
                              {!isEditing ? (
                                <Button
                                  variant="warning"
                                  size="sm"
                                  onClick={() => handleEditRecord(r)}
                                  disabled={loading}
                                >
                                  Edit
                                </Button>
                              ) : (
                                <Button
                                  variant="success"
                                  size="sm"
                                  onClick={() => handleSaveRecord(r.id)}
                                  disabled={loading}
                                >
                                  Save
                                </Button>
                              )}
                              <Button
                                variant="danger"
                                size="sm"
                                onClick={() => handleDeleteRecord(r.id)}
                                disabled={loading}
                              >
                                Delete
                              </Button>
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => handlePrintRecord(r)}
                              >
                                Print
                              </Button>
                              <Button
                                variant="info"
                                size="sm"
                                onClick={() => {
                                  const validIn =
                                    r.location_in && r.location_in.lat && r.location_in.lon
                                      ? r.location_in
                                      : null;
                                  const validOut =
                                    r.location_out && r.location_out.lat && r.location_out.lon
                                      ? r.location_out
                                      : null;
                                  if (validIn || validOut) {
                                    setSelectedRecordLocations({
                                      in: validIn,
                                      out: validOut,
                                      date: r.date,
                                    });
                                    setActiveLocTab(validOut ? "out" : "in");
                                  } else {
                                    alert("Location data not available for this record.");
                                  }
                                }}
                              >
                                View Map
                              </Button>
                            </div>
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </Table>
                </div>
              )}
            </Card.Body>
          </Card>

          {/* Location Map Modal */}
          <Modal
            show={!!selectedRecordLocations}
            onHide={() => setSelectedRecordLocations(null)}
            size="lg"
            centered
          >
            <Modal.Header closeButton>
              <Modal.Title>
                Attendance Location Map{" "}
                {selectedRecordLocations?.date ? `(${selectedRecordLocations.date})` : ""}
              </Modal.Title>
            </Modal.Header>
            <Modal.Body>
              {selectedRecordLocations && (() => {
                const activeLoc =
                  activeLocTab === "out" && selectedRecordLocations.out
                    ? selectedRecordLocations.out
                    : selectedRecordLocations.in || selectedRecordLocations.out;

                if (!activeLoc) return null;

                return (
                  <>
                    {selectedRecordLocations.in && selectedRecordLocations.out && (
                      <div className="mb-3 d-flex gap-2">
                        <Button
                          size="sm"
                          variant={activeLocTab === "in" ? "primary" : "outline-primary"}
                          onClick={() => setActiveLocTab("in")}
                        >
                          Check-In Location
                        </Button>
                        <Button
                          size="sm"
                          variant={activeLocTab === "out" ? "primary" : "outline-primary"}
                          onClick={() => setActiveLocTab("out")}
                        >
                          Check-Out Location
                        </Button>
                      </div>
                    )}
                    <p className="mb-1">
                      <strong>Address:</strong>{" "}
                      {activeLoc.address || `Lat: ${activeLoc.lat}, Lon: ${activeLoc.lon}`}
                    </p>
                    <p className="mb-3">
                      <strong>Coordinates:</strong> {activeLoc.lat}, {activeLoc.lon}
                      {activeLoc.accuracy ? ` (±${activeLoc.accuracy}m)` : ""}
                      <a
                        href={`https://www.google.com/maps?q=${activeLoc.lat},${activeLoc.lon}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ marginLeft: 10, color: "#0d6efd", fontWeight: 600 }}
                      >
                        Open in Google Maps ↗
                      </a>
                    </p>
                    <div style={{ height: "420px", width: "100%" }}>
                      <iframe
                        title="Location Map"
                        width="100%"
                        height="100%"
                        style={{ border: 0, borderRadius: "10px" }}
                        loading="lazy"
                        src={`https://www.openstreetmap.org/export/embed.html?bbox=${activeLoc.lon - 0.005},${activeLoc.lat - 0.005},${activeLoc.lon + 0.005},${activeLoc.lat + 0.005}&layer=mapnik&marker=${activeLoc.lat},${activeLoc.lon}`}
                      ></iframe>
                    </div>
                  </>
                );
              })()}
            </Modal.Body>
            <Modal.Footer>
              <Button variant="secondary" onClick={() => setSelectedRecordLocations(null)}>
                Close
              </Button>
            </Modal.Footer>
          </Modal>
        </Col>
      </Row>
    </Container>
  );
};

export default Attendance;
