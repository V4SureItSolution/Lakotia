import os
from flask import Blueprint, request, jsonify, send_from_directory
from werkzeug.utils import secure_filename
from app import db
from app.models.employee import Employee

employee_bp = Blueprint("employee_bp", __name__)

# 📁 Folder where files are stored
UPLOAD_FOLDER = os.path.join(os.getcwd(), "uploads")
if not os.path.exists(UPLOAD_FOLDER):
    os.makedirs(UPLOAD_FOLDER)

ALLOWED_EXTENSIONS = {"png", "jpg", "jpeg", "gif", "pdf"}

def allowed_file(filename):
    return "." in filename and filename.rsplit(".", 1)[1].lower() in ALLOWED_EXTENSIONS


# ✅ EMPLOYEE LOGIN ROUTE
@employee_bp.route("/login", methods=["POST"])
def employee_login():
    try:
        data = request.get_json()
        email = data.get("email")
        password = data.get("password")

        if not email or not password:
            return jsonify({"success": False, "message": "Email and password are required"}), 400

        employee = Employee.query.filter_by(email=email).first()

        if not employee or employee.password != password:
            return jsonify({"success": False, "message": "Invalid email or password"}), 401

        return jsonify({
            "success": True,
            "message": "Login successful",
            "user": employee.to_dict()
        }), 200

    except Exception as e:
        return jsonify({"success": False, "message": f"Error: {str(e)}"}), 500


# ✅ CHECK FOR DUPLICATE EMAIL
@employee_bp.route("/check-email", methods=["POST"])
def check_duplicate_email():
    try:
        data = request.get_json()
        email = data.get("email")
        exclude_id = data.get("excludeId")
        
        if not email:
            return jsonify({"exists": False}), 200
        
        query = Employee.query.filter_by(email=email)
        if exclude_id:
            query = query.filter(Employee.id != exclude_id)
        
        employee = query.first()
        
        return jsonify({
            "exists": employee is not None,
            "employee": employee.to_dict() if employee else None
        }), 200
        
    except Exception as e:
        return jsonify({"exists": False, "error": str(e)}), 500


# ✅ ADD EMPLOYEE
@employee_bp.route("/add", methods=["POST"])
def add_employee():
    try:
        # 📋 Basic info
        name = (request.form.get("name") or "").strip()
        dob = (request.form.get("dob") or "").strip()
        gender = (request.form.get("gender") or "").strip()
        email = (request.form.get("email") or "").strip()
        address = (request.form.get("address") or "").strip()
        department = request.form.get("department") or None
        designation = request.form.get("designation") or None
        doj = request.form.get("doj") or None
        empType = request.form.get("empType") or None
        userType = request.form.get("userType") or None
        mobile = (request.form.get("mobile") or "").strip()
        altContact = (request.form.get("altContact") or "").strip() or None
        pan = (request.form.get("pan") or "").strip().upper() or None
        aadhar = (request.form.get("aadhar") or "").strip() or None
        password = request.form.get("password") or ""
        createdBy = request.form.get("createdBy") or None

        missing_fields = [
            field_name
            for field_name, val in [
                ("name", name),
                ("dob", dob),
                ("gender", gender),
                ("email", email),
                ("address", address),
                ("mobile", mobile),
                ("password", password),
            ]
            if not val
        ]
        if missing_fields:
            return jsonify({
                "success": False,
                "message": f"Missing required fields: {', '.join(missing_fields)}"
            }), 400

        # Check for existing employee by email (case-insensitive)
        existing = Employee.query.filter(Employee.email.ilike(email)).first()

        esiPfStatus = request.form.get("esiPfStatus") or None
        raw_salary = request.form.get("salary")
        try:
            salary = float(raw_salary) if raw_salary not in (None, "", "null") else 0.0
        except (TypeError, ValueError):
            salary = 0.0

        # 📂 File uploads
        photo = request.files.get("photo")
        pan_attachment = request.files.get("panAttachment")
        aadhar_attachment = request.files.get("aadharAttachment")

        photo_filename = None
        pan_filename = None
        aadhar_filename = None
        safe_email = secure_filename(email) or "employee"

        os.makedirs(UPLOAD_FOLDER, exist_ok=True)

        if photo and photo.filename and allowed_file(photo.filename):
            filename = secure_filename(photo.filename)
            photo_filename = f"photo_{safe_email}_{filename}"
            photo.save(os.path.join(UPLOAD_FOLDER, photo_filename))

        if pan_attachment and pan_attachment.filename and allowed_file(pan_attachment.filename):
            filename = secure_filename(pan_attachment.filename)
            pan_filename = f"pan_{safe_email}_{filename}"
            pan_attachment.save(os.path.join(UPLOAD_FOLDER, pan_filename))

        if aadhar_attachment and aadhar_attachment.filename and allowed_file(aadhar_attachment.filename):
            filename = secure_filename(aadhar_attachment.filename)
            aadhar_filename = f"aadhar_{safe_email}_{filename}"
            aadhar_attachment.save(os.path.join(UPLOAD_FOLDER, aadhar_filename))

        if existing:
            existing.name = name
            existing.dob = dob
            existing.gender = gender
            existing.address = address
            existing.department = department
            existing.designation = designation
            existing.doj = doj
            existing.empType = empType
            existing.userType = userType
            existing.mobile = mobile
            existing.altContact = altContact
            existing.pan = pan
            existing.aadhar = aadhar
            existing.password = password
            existing.esiPfStatus = esiPfStatus
            existing.salary = salary
            existing.createdBy = createdBy
            if photo_filename:
                existing.photo = photo_filename
            if pan_filename:
                existing.panAttachment = pan_filename
            if aadhar_filename:
                existing.aadharAttachment = aadhar_filename
            db.session.commit()
            return jsonify({
                "success": True,
                "message": "Employee saved successfully",
                "employee": existing.to_dict()
            }), 200

        # 🧠 Create new employee record
        new_employee = Employee(
            name=name,
            dob=dob,
            gender=gender,
            email=email,
            address=address,
            department=department,
            designation=designation,
            doj=doj,
            empType=empType,
            userType=userType,
            mobile=mobile,
            altContact=altContact,
            pan=pan,
            aadhar=aadhar,
            password=password,
            photo=photo_filename,
            panAttachment=pan_filename,
            aadharAttachment=aadhar_filename,
            esiPfStatus=esiPfStatus,
            salary=salary,
            createdBy=createdBy,
        )

        db.session.add(new_employee)
        db.session.commit()

        return jsonify({
            "success": True,
            "message": "Employee added successfully",
            "employee": new_employee.to_dict()
        }), 201

    except Exception as e:
        db.session.rollback()
        return jsonify({"success": False, "message": f"Error: {str(e)}"}), 500


# ✅ GET ALL EMPLOYEES
@employee_bp.route("/all", methods=["GET"])
def get_all_employees():
    employees = Employee.query.all()
    return jsonify([emp.to_dict() for emp in employees]), 200


# ✅ GET SINGLE EMPLOYEE
@employee_bp.route("/<int:id>", methods=["GET"])
def get_employee(id):
    emp = Employee.query.get(id)
    if not emp:
        return jsonify({"success": False, "message": "Employee not found"}), 404
    
    # Get employee data
    employee_data = emp.to_dict()
    
    # Ensure password is included (backward compatibility)
    if 'password' not in employee_data:
        employee_data['password'] = emp.password
    
    return jsonify(employee_data), 200


# ✅ UPDATE EMPLOYEE
@employee_bp.route("/update/<int:id>", methods=["PUT"])
def update_employee(id):
    try:
        emp = Employee.query.get(id)
        if not emp:
            return jsonify({"success": False, "message": "Employee not found"}), 404
        
        # Check for duplicate email (excluding current employee)
        new_email = request.form.get("email")
        if new_email and new_email != emp.email:
            existing = Employee.query.filter_by(email=new_email).first()
            if existing and existing.id != id:
                return jsonify({
                    "success": False, 
                    "message": f"Email '{new_email}' already exists for employee: {existing.name}"
                }), 409

        # 📋 Update basic fields
        emp.name = request.form.get("name", emp.name)
        emp.dob = request.form.get("dob", emp.dob)
        emp.gender = request.form.get("gender", emp.gender)
        emp.email = request.form.get("email", emp.email)
        emp.address = request.form.get("address", emp.address)
        emp.department = request.form.get("department", emp.department)
        emp.designation = request.form.get("designation", emp.designation)
        emp.doj = request.form.get("doj", emp.doj)
        emp.empType = request.form.get("empType", emp.empType)
        emp.userType = request.form.get("userType", emp.userType)
        emp.mobile = request.form.get("mobile", emp.mobile)
        emp.altContact = request.form.get("altContact", emp.altContact)
        emp.pan = request.form.get("pan", emp.pan)
        emp.aadhar = request.form.get("aadhar", emp.aadhar)
        if "salary" in request.form:
            raw_salary = request.form.get("salary")
            try:
                emp.salary = float(raw_salary) if raw_salary not in (None, "", "null") else 0.0
            except (TypeError, ValueError):
                pass
        
        # Only update password if provided
        new_password = request.form.get("password")
        if new_password:
            emp.password = new_password
        
        emp.createdBy = request.form.get("createdBy", emp.createdBy)
        emp.esiPfStatus = request.form.get("esiPfStatus", emp.esiPfStatus)

        # 📂 Handle new file uploads
        photo = request.files.get("photo")
        pan_attachment = request.files.get("panAttachment")
        aadhar_attachment = request.files.get("aadharAttachment")

        if photo and allowed_file(photo.filename):
            if emp.photo:
                old_path = os.path.join(UPLOAD_FOLDER, emp.photo)
                if os.path.exists(old_path):
                    os.remove(old_path)
            filename = secure_filename(photo.filename)
            new_photo_name = f"photo_{emp.email}_{filename}"
            photo.save(os.path.join(UPLOAD_FOLDER, new_photo_name))
            emp.photo = new_photo_name

        if pan_attachment and allowed_file(pan_attachment.filename):
            if emp.panAttachment:
                old_path = os.path.join(UPLOAD_FOLDER, emp.panAttachment)
                if os.path.exists(old_path):
                    os.remove(old_path)
            filename = secure_filename(pan_attachment.filename)
            new_pan_name = f"pan_{emp.email}_{filename}"
            pan_attachment.save(os.path.join(UPLOAD_FOLDER, new_pan_name))
            emp.panAttachment = new_pan_name

        if aadhar_attachment and allowed_file(aadhar_attachment.filename):
            if emp.aadharAttachment:
                old_path = os.path.join(UPLOAD_FOLDER, emp.aadharAttachment)
                if os.path.exists(old_path):
                    os.remove(old_path)
            filename = secure_filename(aadhar_attachment.filename)
            new_aadhar_name = f"aadhar_{emp.email}_{filename}"
            aadhar_attachment.save(os.path.join(UPLOAD_FOLDER, new_aadhar_name))
            emp.aadharAttachment = new_aadhar_name

        db.session.commit()
        return jsonify({
            "success": True,
            "message": "Employee updated successfully",
            "employee": emp.to_dict()
        }), 200

    except Exception as e:
        db.session.rollback()
        return jsonify({"success": False, "message": f"Error: {str(e)}"}), 500


# ✅ DELETE EMPLOYEE
@employee_bp.route("/<int:id>", methods=["DELETE"])
def delete_employee(id):
    emp = Employee.query.get(id)
    if not emp:
        return jsonify({"success": False, "message": "Employee not found"}), 404

    files_to_remove = [emp.photo, emp.panAttachment, emp.aadharAttachment]
    for filename in files_to_remove:
        if filename:
            file_path = os.path.join(UPLOAD_FOLDER, filename)
            if os.path.exists(file_path):
                os.remove(file_path)

    db.session.delete(emp)
    db.session.commit()
    return jsonify({"success": True, "message": "Employee deleted successfully"}), 200


# ✅ SERVE UPLOADED FILES
@employee_bp.route("/uploads/<filename>")
def serve_file(filename):
    return send_from_directory(UPLOAD_FOLDER, filename)


# ✅ FILTER BY ESI/PF STATUS
@employee_bp.route("/status/<string:status>", methods=["GET"])
def get_employees_by_esipf_status(status):
    """
    Get employees filtered by esiPfStatus (e.g., 'ESI', 'PF', 'Both', 'None')
    """
    try:
        employees = Employee.query.filter_by(esiPfStatus=status).all()
        data = [emp.to_dict() for emp in employees]
        return jsonify(data), 200
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ✅ DEBUG: Check if password is in to_dict() - ADD THIS NEW ENDPOINT
@employee_bp.route("/debug/<int:id>", methods=["GET"])
def debug_employee(id):
    emp = Employee.query.get(id)
    if not emp:
        return jsonify({"error": "Not found"}), 404
    
    dict_data = emp.to_dict()
    
    return jsonify({
        "has_password_field": "password" in dict_data,
        "password_value": dict_data.get("password"),
        "password_length": len(dict_data.get("password", "")) if dict_data.get("password") else 0,
        "all_keys": list(dict_data.keys())
    }), 200