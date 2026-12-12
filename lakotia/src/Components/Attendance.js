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
} from "react-bootstrap";
import "bootstrap/dist/css/bootstrap.min.css";
import { API_BASE } from "../config";

const API_URL = `${API_BASE}/attendance`; // Flask backend base URL

const OFFICE_LAT = 22.5726; // ✅ Change to your office latitude
const OFFICE_LON = 88.3639; // ✅ Change to your office longitude
const MAX_DISTANCE_METERS = 500;

function getDistanceMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const Attendance = () => {
  const username = localStorage.getItem("username") || "Employee";
  const email = localStorage.getItem("email") || "";
  const userType = localStorage.getItem("usertype") || "";

  const [attendanceRecords, setAttendanceRecords] = useState([]);
  const [currentStatus, setCurrentStatus] = useState("offline");
  const [activeRecordId, setActiveRecordId] = useState(null);
  const [currentTime, setCurrentTime] = useState(new Date());
  const [message, setMessage] = useState("");
  const [selectedRecordLocations, setSelectedRecordLocations] = useState(null);
  const [activeLocTab, setActiveLocTab] = useState("in");
  const [loading, setLoading] = useState(false);

  // 🕒 Live clock
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // 🔄 Fetch attendance by email
  const fetchAttendance = async () => {
    if (!email) return;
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

  // 📍 Get high-accuracy user coordinates using watchPosition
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
          reject(err || new Error("Unable to get accurate location"));
        }
      };

      // Wait up to 4s to refine GPS fix once we have at least one reading
      let collectTimer = null;
      const hardTimer = setTimeout(() => {
        finish(bestPos, new Error("Location request timed out"));
      }, 15000);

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
          // Otherwise wait up to 4s from first fix for a better reading
          if (!collectTimer) {
            collectTimer = setTimeout(() => {
              finish(bestPos);
            }, 4000);
          }
        },
        (err) => {
          if (bestPos) {
            finish(bestPos);
          } else {
            finish(null, err);
          }
        },
        { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
      );
    });
  };

  // 🌍 Reverse geocode to address
  const getAddressFromCoords = async (lat, lon) => {
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&zoom=18&addressdetails=1`;
      const resp = await fetch(url);
      const data = await resp.json();
      return data.display_name || `Lat: ${lat}, Lon: ${lon}`;
    } catch {
      return `Lat: ${lat}, Lon: ${lon}`;
    }
  };

  // ✅ Handle Check-In (Allows multiple check-ins per day)
  const handleCheckIn = async () => {
    const today = new Date().toISOString().split("T")[0];
    const time = new Date().toLocaleTimeString("en-US");

    setLoading(true);
    try {
      let lat = null, lon = null, accuracy = null, address = "Location unavailable";
      try {
        const pos = await getPosition();
        lat = pos.lat;
        lon = pos.lon;
        accuracy = pos.accuracy;
        const dist = getDistanceMeters(lat, lon, OFFICE_LAT, OFFICE_LON);
        if (dist > MAX_DISTANCE_METERS) {
          setMessage(`⚠️ You are ${Math.round(dist)}m away from office. Must be within 500m to check in.`);
          setLoading(false);
          setTimeout(() => setMessage(""), 6000);
          return;
        }
        address = await getAddressFromCoords(lat, lon);
      } catch (locErr) {
        console.warn("Could not retrieve precise location:", locErr);
      }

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
      let lat = null, lon = null, accuracy = null, address = "Location unavailable";
      try {
        const pos = await getPosition();
        lat = pos.lat;
        lon = pos.lon;
        accuracy = pos.accuracy;
        address = await getAddressFromCoords(lat, lon);
      } catch (locErr) {
        console.warn("Could not retrieve precise location:", locErr);
      }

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

  const renderLocation = (loc) =>
    loc ? loc.address || `Lat: ${loc.lat}, Lon: ${loc.lon}` : "N/A";

  return (
    <Container className="mt-4">
      <Row className="justify-content-center">
        <Col md={10}>
          <h1 className="text-center mb-4">Attendance System</h1>

          {/* Status Card */}
          <Card className="mb-4 shadow-sm">
            <Card.Body>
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
                  {userType && (
                    <h6>
                      User Type: <Badge bg="info" text="dark">{userType}</Badge>
                    </h6>
                  )}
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
                        <th>View</th>
                      </tr>
                    </thead>
                    <tbody>
                      {attendanceRecords.map((r) => (
                        <tr key={r.id}>
                          <td>{r.date}</td>
                          <td>
                            <Badge bg="secondary">
                              Session #{getSessionNumber(r)}
                            </Badge>
                          </td>
                          <td>
                            {r.check_in || "-"}
                            <br />
                            <small>Device: {renderDevice(r.device_in)}</small>
                            <br />
                            <small>
                              Location: {renderLocation(r.location_in)}
                            </small>
                          </td>
                          <td>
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
                          </td>
                        </tr>
                      ))}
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
