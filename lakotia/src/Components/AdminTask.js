import React, { useState, useEffect, useMemo } from "react";
import { Table, Button, Form, Spinner, Alert, Badge, Pagination, Card, Row, Col, Modal } from "react-bootstrap";
import "bootstrap/dist/css/bootstrap.min.css";
import axios from "axios";
import { API_BASE } from "../config";
import { subscribeToDataSync } from "../utils/syncUtils";
import { printRecord } from "../utils/printUtils";

const API_URL = `${API_BASE}/tasks`;

const AdminTaskPage = () => {
  const [tasks, setTasks] = useState([]);
  const [filteredTasks, setFilteredTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  
  // Pagination states
  const [currentPage, setCurrentPage] = useState(1);
  const [tasksPerPage] = useState(10);
  
  // Search and filter states
  const [searchTerm, setSearchTerm] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("All");
  
  // View modal state
  const [showViewModal, setShowViewModal] = useState(false);
  const [selectedViewTask, setSelectedViewTask] = useState(null);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editTask, setEditTask] = useState(null);
  const [editForm, setEditForm] = useState({ po_number: "", description: "", specification: "", priority: "Medium", assignedTo: "", note: "" });

  const handleEditTask = (task) => {
    setEditTask(task);
    setEditForm({
      po_number: task.po_number || "",
      description: task.description || "",
      specification: task.specification || "",
      priority: task.priority || "Medium",
      assignedTo: task.assignedTo || "",
      note: task.note || "",
    });
    setShowEditModal(true);
  };

  const handleSaveTask = async () => {
    if (!editTask) return;
    try {
      await axios.put(`${API_URL}/${editTask.id}`, editForm);
      setShowEditModal(false);
      await fetchCompletedTasks();
    } catch (err) {
      alert(err.response?.data?.message || "Failed to update task");
    }
  };

  const handleDeleteTask = async (taskId) => {
    if (!window.confirm("Are you sure you want to delete this task?")) return;
    try {
      await axios.delete(`${API_URL}/${taskId}`);
      setTasks((prev) => prev.filter((t) => t.id !== taskId));
    } catch (err) {
      alert(err.response?.data?.message || "Failed to delete task");
    }
  };

  const handlePrintTask = (task) => {
    printRecord(
      `Admin Task - ${task.po_number || task.id}`,
      [
        { label: "PO Number", value: task.po_number },
        { label: "Item Name", value: task.item_name },
        { label: "Company", value: task.company_name },
        { label: "Priority", value: task.priority },
        { label: "Status", value: task.status },
        { label: "Invoice No", value: task.invoice_number || "-" },
        { label: "Assigned To", value: task.assignedTo || "-" },
        { label: "Assigned By", value: task.assignedBy || "-" },
        { label: "Description", value: task.description || "-" },
        { label: "Note", value: task.note || "-" },
      ],
      task.company_name || ""
    );
  };

  // Fetch all finally completed tasks for Admin Task Report
  const fetchCompletedTasks = async () => {
    try {
      setLoading(true);
      setError(null);
      // Try dedicated admin-report API
      let completedList = [];
      try {
        const res = await axios.get(`${API_BASE}/tasks/admin-report`);
        if (res.data && res.data.success && Array.isArray(res.data.data)) {
          completedList = res.data.data;
        }
      } catch (e) {
        console.warn("admin-report endpoint failed, using fallback query:", e);
      }

      if (completedList.length === 0) {
        const res = await axios.get(API_URL);
        completedList = (res.data || []).filter(t => t.is_finally_completed || (t.status === "Completed" && t.invoice_number && t.invoice_number.trim() !== ""));
      }

      setTasks(completedList);
      setFilteredTasks(completedList);
      console.log("✅ Admin Task Report loaded:", completedList.length);
    } catch (err) {
      console.error("Error fetching admin task report:", err);
      setError("Failed to load admin task report");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCompletedTasks();

    const unsubscribe = subscribeToDataSync(() => {
      fetchCompletedTasks();
    }, 5000);

    return () => unsubscribe();
  }, []);

  // Apply filters and search
  useEffect(() => {
    let filtered = [...tasks];
    
    // Apply priority filter
    if (priorityFilter !== "All") {
      filtered = filtered.filter(task => task.priority === priorityFilter);
    }
    
    // Apply search term
    if (searchTerm.trim() !== "") {
      const searchLower = searchTerm.toLowerCase();
      filtered = filtered.filter(task =>
        task.po_number?.toLowerCase().includes(searchLower) ||
        task.title?.toLowerCase().includes(searchLower) ||
        task.item_name?.toLowerCase().includes(searchLower) ||
        task.supplier_part_no?.toLowerCase().includes(searchLower) ||
        task.brand_code?.toLowerCase().includes(searchLower) ||
        task.batch_no?.toLowerCase().includes(searchLower) ||
        task.company_name?.toLowerCase().includes(searchLower) ||
        task.company_address?.toLowerCase().includes(searchLower) ||
        task.assignedTo?.toLowerCase().includes(searchLower) ||
        task.assignedBy?.toLowerCase().includes(searchLower) ||
        task.assignedByEmail?.toLowerCase().includes(searchLower) ||
        task.invoice_number?.toLowerCase().includes(searchLower) ||
        task.note?.toLowerCase().includes(searchLower)
      );
    }
    
    setFilteredTasks(filtered);
    setCurrentPage(1);
  }, [tasks, searchTerm, priorityFilter]);

  // Calculate statistics
  const taskStats = useMemo(() => {
    const stats = {
      total: tasks.length,
      highPriority: tasks.filter(t => t.priority === "High").length,
      mediumPriority: tasks.filter(t => t.priority === "Medium").length,
      lowPriority: tasks.filter(t => t.priority === "Low").length,
    };
    return stats;
  }, [tasks]);

  // Pagination calculations
  const indexOfLastTask = currentPage * tasksPerPage;
  const indexOfFirstTask = indexOfLastTask - tasksPerPage;
  const currentTasks = useMemo(() => {
    return filteredTasks.slice(indexOfFirstTask, indexOfLastTask);
  }, [filteredTasks, indexOfFirstTask, indexOfLastTask]);
  
  const totalPages = Math.ceil(filteredTasks.length / tasksPerPage);

  const handleViewTask = (task) => {
    setSelectedViewTask(task);
    setShowViewModal(true);
  };

  const formatDateTime = (timestamp) => {
    if (!timestamp) return "-";
    const date = new Date(timestamp);
    return date.toLocaleString("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
    });
  };

  const handlePageChange = (pageNumber) => {
    setCurrentPage(pageNumber);
  };

  const resetFilters = () => {
    setPriorityFilter("All");
    setSearchTerm("");
  };

  const getTaskNumber = (index) => {
    return (currentPage - 1) * tasksPerPage + index + 1;
  };

  return (
    <div className="p-4">
      <div className="d-flex justify-content-between align-items-center mb-3">
        <h2>📊 Admin Task Report - Final Completed Tasks</h2>
        <Badge bg="success" className="p-2 fs-6">
          {tasks.length} Completed Tasks Archived
        </Badge>
      </div>

      {/* Status Cards */}
      <Row className="mb-4">
        <Col md={3} sm={6} className="mb-3">
          <Card className="text-center h-100 shadow-sm border-success">
            <Card.Body className="p-3">
              <Card.Title className="text-success fs-4">{taskStats.total}</Card.Title>
              <Card.Text className="text-muted mb-0">Total Final Completed</Card.Text>
            </Card.Body>
          </Card>
        </Col>
        <Col md={3} sm={6} className="mb-3">
          <Card className="text-center h-100 shadow-sm">
            <Card.Body className="p-3">
              <Card.Title className="text-danger fs-4">{taskStats.highPriority}</Card.Title>
              <Card.Text className="text-muted mb-0">High Priority Completed</Card.Text>
            </Card.Body>
          </Card>
        </Col>
        <Col md={3} sm={6} className="mb-3">
          <Card className="text-center h-100 shadow-sm">
            <Card.Body className="p-3">
              <Card.Title className="text-warning fs-4">{taskStats.mediumPriority}</Card.Title>
              <Card.Text className="text-muted mb-0">Medium Priority Completed</Card.Text>
            </Card.Body>
          </Card>
        </Col>
        <Col md={3} sm={6} className="mb-3">
          <Card className="text-center h-100 shadow-sm">
            <Card.Body className="p-3">
              <Card.Title className="text-secondary fs-4">{taskStats.lowPriority}</Card.Title>
              <Card.Text className="text-muted mb-0">Low Priority Completed</Card.Text>
            </Card.Body>
          </Card>
        </Col>
      </Row>

      {/* Filter and Search Section */}
      <Card className="mb-4 shadow-sm">
        <Card.Body>
          <Row>
            <Col md={5} className="mb-3">
              <Form.Group controlId="searchTasks">
                <Form.Label className="small fw-bold">Search Completed Report</Form.Label>
                <Form.Control
                  type="text"
                  placeholder="Search by PO number, item, batch, invoice, company, user..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </Form.Group>
            </Col>
            
            <Col md={4} className="mb-3">
              <Form.Group controlId="priorityFilter">
                <Form.Label className="small fw-bold">Priority</Form.Label>
                <Form.Select
                  value={priorityFilter}
                  onChange={(e) => setPriorityFilter(e.target.value)}
                >
                  <option value="All">All Priority</option>
                  <option value="High">High</option>
                  <option value="Medium">Medium</option>
                  <option value="Low">Low</option>
                </Form.Select>
              </Form.Group>
            </Col>
            
            <Col md={3} className="mb-3 d-flex align-items-end">
              <Button
                variant="outline-secondary"
                onClick={resetFilters}
                className="w-100"
              >
                Reset Filters
              </Button>
            </Col>
          </Row>
          
          <div className="d-flex justify-content-between align-items-center mt-2">
            <Badge bg="info" className="p-2">
              Page {currentPage} of {totalPages || 1} | Showing {currentTasks.length} of {filteredTasks.length} completed tasks
            </Badge>
          </div>
        </Card.Body>
      </Card>

      {error && (
        <Alert variant="danger" onClose={() => setError(null)} dismissible>
          {error}
        </Alert>
      )}

      {loading ? (
        <div className="text-center my-4">
          <Spinner animation="border" variant="primary" />
          <p>Loading Admin Task Report...</p>
        </div>
      ) : tasks.length === 0 ? (
        <Card className="text-center shadow-sm">
          <Card.Body className="py-5">
            <i className="bi bi-inbox fs-1 text-muted mb-3"></i>
            <h5 className="text-muted">No completed tasks in report yet</h5>
            <p className="text-muted">Tasks will automatically move here once they reach final completion (Status = Completed + Invoice No entered).</p>
          </Card.Body>
        </Card>
      ) : (
        <>
          <Table striped bordered hover responsive className="shadow-sm">
            <thead style={{ backgroundColor: "#ffeb99" }}>
              <tr>
                <th>#</th>
                <th>PO Number</th>
                <th>Item Name</th>
                <th>Specification</th>
                <th>Batch No</th>
                <th>Company</th>
                <th>Priority</th>
                <th>Final Status</th>
                <th>Invoice No</th>
                <th>Assigned To</th>
                <th>Created By</th>
                <th>Created At</th>
                <th>Completed At</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {currentTasks.length > 0 ? (
                currentTasks.map((task, index) => {
                  return (
                    <tr key={task.id} style={{ backgroundColor: "#fff6b3" }}>
                      <td>{getTaskNumber(index)}</td>
                      <td>
                        <strong>{task.po_number || task.title || "-"}</strong>
                      </td>
                      <td>{task.item_name || "-"}</td>
                      <td style={{ maxWidth: 150, fontSize: 13 }}>{task.specification || "-"}</td>
                      <td>
                        {task.batch_no ? (
                          <Badge bg="secondary">{task.batch_no}</Badge>
                        ) : (
                          "-"
                        )}
                      </td>
                      <td>{task.company_name || "N/A"}</td>
                      <td>
                        <Badge bg={
                          task.priority === "High" ? "danger" :
                          task.priority === "Medium" ? "warning" : "secondary"
                        }>
                          {task.priority || "Medium"}
                        </Badge>
                      </td>
                      <td>
                        <Badge bg="success">Completed (Final)</Badge>
                      </td>
                      <td>
                        {task.invoice_number ? (
                          <Badge bg="success">{task.invoice_number}</Badge>
                        ) : (
                          "-"
                        )}
                      </td>
                      <td>{task.assignedTo || "-"}</td>
                      <td>{task.assignedBy || "-"}</td>
                      <td>{formatDateTime(task.createdAt)}</td>
                      <td>{formatDateTime(task.completedAt || task.updatedAt)}</td>
                      <td>
                        <div className="d-flex gap-1 flex-wrap">
                          <Button
                            variant="info"
                            size="sm"
                            onClick={() => handleViewTask(task)}
                          >
                            👁️ View
                          </Button>
                          <Button
                            variant="warning"
                            size="sm"
                            onClick={() => handleEditTask(task)}
                          >
                            ✏️ Edit
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => handlePrintTask(task)}
                          >
                            🖨️ Print
                          </Button>
                          <Button
                            variant="danger"
                            size="sm"
                            onClick={() => handleDeleteTask(task.id)}
                          >
                            🗑️ Delete
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan="14" className="text-center py-4">
                    <div className="text-muted">
                      <p className="mt-2">No completed tasks found matching your filters.</p>
                      <Button variant="outline-primary" size="sm" onClick={resetFilters}>
                        Clear Filters
                      </Button>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </Table>

          {totalPages > 1 && (
            <div className="d-flex justify-content-center mt-4">
              <Pagination>
                <Pagination.First onClick={() => handlePageChange(1)} disabled={currentPage === 1} />
                <Pagination.Prev onClick={() => handlePageChange(currentPage - 1)} disabled={currentPage === 1} />
                <Pagination.Next onClick={() => handlePageChange(currentPage + 1)} disabled={currentPage === totalPages} />
                <Pagination.Last onClick={() => handlePageChange(totalPages)} disabled={currentPage === totalPages} />
              </Pagination>
            </div>
          )}
        </>
      )}

      {/* View Task Details Modal with Status History */}
      <Modal show={showViewModal} onHide={() => setShowViewModal(false)} size="lg" centered>
        <Modal.Header closeButton className="bg-success text-white">
          <Modal.Title className="fs-5">Completed Task Report - {selectedViewTask?.po_number}</Modal.Title>
        </Modal.Header>
        <Modal.Body style={{ maxHeight: "75vh", overflowY: "auto" }}>
          {selectedViewTask && (
            <Row>
              <Col md={6} className="mb-3">
                <Card className="h-100 shadow-sm">
                  <Card.Header className="bg-primary text-white">
                    <h6 className="mb-0">Basic Information</h6>
                  </Card.Header>
                  <Card.Body>
                    <table className="table table-sm table-borderless mb-0">
                      <tbody>
                        <tr>
                          <th width="40%" className="text-muted">PO Number:</th>
                          <td><strong className="text-primary">{selectedViewTask.po_number || selectedViewTask.title}</strong></td>
                        </tr>
                        <tr>
                          <th className="text-muted">Description:</th>
                          <td>{selectedViewTask.description || "-"}</td>
                        </tr>
                        <tr>
                          <th className="text-muted">Specification:</th>
                          <td>{selectedViewTask.specification || "-"}</td>
                        </tr>
                        <tr>
                          <th className="text-muted">Final Status:</th>
                          <td><Badge bg="success">Completed (Final)</Badge></td>
                        </tr>
                        <tr>
                          <th className="text-muted">Priority:</th>
                          <td>
                            <Badge bg={
                              selectedViewTask.priority === "High" ? "danger" :
                              selectedViewTask.priority === "Medium" ? "warning" : "secondary"
                            }>
                              {selectedViewTask.priority}
                            </Badge>
                          </td>
                        </tr>
                        <tr>
                          <th className="text-muted">Assigned To:</th>
                          <td>{selectedViewTask.assignedTo}</td>
                        </tr>
                        <tr>
                          <th className="text-muted">Created By:</th>
                          <td>{selectedViewTask.assignedBy} ({selectedViewTask.assignedByEmail})</td>
                        </tr>
                        <tr>
                          <th className="text-muted">Created At:</th>
                          <td>{formatDateTime(selectedViewTask.createdAt)}</td>
                        </tr>
                        <tr>
                          <th className="text-muted">Completed At:</th>
                          <td>{formatDateTime(selectedViewTask.completedAt || selectedViewTask.updatedAt)}</td>
                        </tr>
                      </tbody>
                    </table>
                  </Card.Body>
                </Card>
              </Col>

              <Col md={6} className="mb-3">
                <Card className="h-100 shadow-sm">
                  <Card.Header className="bg-warning text-dark">
                    <h6 className="mb-0">Item & Invoice Details</h6>
                  </Card.Header>
                  <Card.Body>
                    <table className="table table-sm table-borderless mb-0">
                      <tbody>
                        <tr>
                          <th width="40%" className="text-muted">Item Name:</th>
                          <td>{selectedViewTask.item_name}</td>
                        </tr>
                        <tr>
                          <th className="text-muted">Batch No:</th>
                          <td>
                            {selectedViewTask.batch_no ? (
                              <Badge bg="secondary">{selectedViewTask.batch_no}</Badge>
                            ) : "-"}
                          </td>
                        </tr>
                        <tr>
                          <th className="text-muted">Company:</th>
                          <td>{selectedViewTask.company_name || "-"}</td>
                        </tr>
                        <tr>
                          <th className="text-muted">Invoice No:</th>
                          <td><Badge bg="success">{selectedViewTask.invoice_number || "-"}</Badge></td>
                        </tr>
                        <tr>
                          <th className="text-muted">Quantity:</th>
                          <td>{selectedViewTask.quantity || "-"} {selectedViewTask.unit || ""}</td>
                        </tr>
                      </tbody>
                    </table>
                  </Card.Body>
                </Card>
              </Col>

              {/* Complete Status History Audit Trail */}
              <Col md={12} className="mb-3">
                <Card className="shadow-sm">
                  <Card.Header className="bg-secondary text-white">
                    <h6 className="mb-0">📋 Complete Status History Audit Trail</h6>
                  </Card.Header>
                  <Card.Body className="p-0">
                    {selectedViewTask.status_history && selectedViewTask.status_history.length > 0 ? (
                      <Table striped bordered hover size="sm" className="mb-0">
                        <thead className="table-light">
                          <tr>
                            <th>#</th>
                            <th>Date / Time</th>
                            <th>Previous Status</th>
                            <th>New Status</th>
                            <th>Remarks</th>
                            <th>Updated By</th>
                          </tr>
                        </thead>
                        <tbody>
                          {selectedViewTask.status_history.map((h, idx) => (
                            <tr key={h.id || idx}>
                              <td>{idx + 1}</td>
                              <td>{formatDateTime(h.created_at)}</td>
                              <td><Badge bg="secondary">{h.previous_status || "None"}</Badge></td>
                              <td>
                                <Badge bg={
                                  h.new_status === "Completed" ? "success" :
                                  h.new_status === "Rejected" || h.new_status === "No Stock" ? "danger" :
                                  h.new_status === "No Task" ? "secondary" :
                                  h.new_status === "In Progress" ? "info" : "warning"
                                }>
                                  {h.new_status}
                                </Badge>
                              </td>
                              <td>{h.remarks || "-"}</td>
                              <td>{h.updated_by || "-"}</td>
                            </tr>
                          ))}
                        </tbody>
                      </Table>
                    ) : (
                      <div className="p-3 text-muted text-center">No status history recorded yet.</div>
                    )}
                  </Card.Body>
                </Card>
              </Col>
            </Row>
          )}
        </Modal.Body>
        <Modal.Footer>
          <Button variant="secondary" onClick={() => setShowViewModal(false)}>
            Close
          </Button>
        </Modal.Footer>
      </Modal>
      <Modal show={showEditModal} onHide={() => setShowEditModal(false)} centered>
        <Modal.Header closeButton>
          <Modal.Title>Edit Task</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <Form.Group className="mb-2">
            <Form.Label>PO Number</Form.Label>
            <Form.Control value={editForm.po_number} onChange={(e) => setEditForm((p) => ({ ...p, po_number: e.target.value }))} />
          </Form.Group>
          <Form.Group className="mb-2">
            <Form.Label>Priority</Form.Label>
            <Form.Select value={editForm.priority} onChange={(e) => setEditForm((p) => ({ ...p, priority: e.target.value }))}>
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Low">Low</option>
            </Form.Select>
          </Form.Group>
          <Form.Group className="mb-2">
            <Form.Label>Assigned To</Form.Label>
            <Form.Control value={editForm.assignedTo} onChange={(e) => setEditForm((p) => ({ ...p, assignedTo: e.target.value }))} />
          </Form.Group>
          <Form.Group className="mb-2">
            <Form.Label>Description</Form.Label>
            <Form.Control as="textarea" rows={2} value={editForm.description} onChange={(e) => setEditForm((p) => ({ ...p, description: e.target.value }))} />
          </Form.Group>
          <Form.Group className="mb-2">
            <Form.Label>Note</Form.Label>
            <Form.Control as="textarea" rows={2} value={editForm.note} onChange={(e) => setEditForm((p) => ({ ...p, note: e.target.value }))} />
          </Form.Group>
        </Modal.Body>
        <Modal.Footer>
          <Button variant="secondary" onClick={() => setShowEditModal(false)}>Cancel</Button>
          <Button variant="success" onClick={handleSaveTask}>Save</Button>
        </Modal.Footer>
      </Modal>
    </div>
  );
};

export default AdminTaskPage;