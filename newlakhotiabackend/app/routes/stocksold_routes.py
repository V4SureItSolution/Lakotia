import re
from flask import Blueprint, request, jsonify
from app import db
from app.models.stocksold import StockSold
from app.models.stock import Stock
from app.models.quotation import Quotation, QuotationItem
from sqlalchemy import func, or_, and_
from datetime import datetime

stock_sold_bp = Blueprint("stock_sold_bp", __name__, url_prefix="/api/stock_sold")


def _find_matching_stock(data):
    """Resolve the best matching Stock row from payload metadata."""
    stock_db_id = data.get("stock_db_id")
    if stock_db_id:
        try:
            stock = Stock.query.get(int(stock_db_id))
            if stock:
                return stock
        except (TypeError, ValueError):
            pass

    stock_id = str(data.get("stock_id") or data.get("ID") or "").strip()
    if stock_id:
        stock = Stock.query.filter_by(stock_id=stock_id).first()
        if stock:
            return stock

    item_name = str(data.get("item_name") or "").strip()
    batch_code = str(data.get("batch_code") or "").strip()
    brand_code = str(data.get("brand_code") or "").strip()
    brand = str(data.get("brand") or data.get("company_name") or "").strip()

    item_name_lower = item_name.lower()
    batch_code_lower = batch_code.lower()
    brand_code_lower = brand_code.lower()
    brand_lower = brand.lower()

    if item_name_lower and batch_code_lower:
        stock = Stock.query.filter(
            and_(
                func.lower(func.trim(Stock.item_name)) == item_name_lower,
                func.lower(func.trim(Stock.batch_code)) == batch_code_lower
            )
        ).first()
        if stock:
            return stock

    if brand_code_lower and batch_code_lower:
        stock = Stock.query.filter(
            and_(
                func.lower(func.trim(Stock.brand_code)) == brand_code_lower,
                func.lower(func.trim(Stock.batch_code)) == batch_code_lower
            )
        ).first()
        if stock:
            return stock

    if item_name_lower and brand_lower:
        stock = Stock.query.filter(
            and_(
                func.lower(func.trim(Stock.item_name)) == item_name_lower,
                func.lower(func.trim(Stock.brand)) == brand_lower
            )
        ).order_by(Stock.quantity.desc(), Stock.id.desc()).first()
        if stock:
            return stock

    if item_name_lower:
        stock = Stock.query.filter(
            func.lower(func.trim(Stock.item_name)) == item_name_lower
        ).order_by(Stock.quantity.desc(), Stock.id.desc()).first()
        if stock:
            return stock

    if brand_code_lower:
        stock = Stock.query.filter(
            func.lower(func.trim(Stock.brand_code)) == brand_code_lower
        ).order_by(Stock.quantity.desc(), Stock.id.desc()).first()
        if stock:
            return stock

    return None


def _deduct_stock_quantity(stock, sold_qty):
    """Subtract sold_qty from Stock.quantity and update auto_calculate_count."""
    prev_qty = float(stock.quantity or 0)
    new_qty = max(0.0, prev_qty - float(sold_qty or 0))
    stock.quantity = new_qty
    stock.auto_calculate_count = float(stock.length or 0) * float(stock.width or 0) * new_qty
    return {
        "id": stock.id,
        "ID": stock.stock_id,
        "item_name": stock.item_name,
        "batch_code": stock.batch_code or "",
        "brand_code": stock.brand_code or "",
        "brand": stock.brand or "",
        "unit": stock.unit or "PCS",
        "previous_quantity": prev_qty,
        "deducted_quantity": float(sold_qty or 0),
        "new_quantity": new_qty,
    }


def _parse_item_tags(description):
    """Extract metadata tags from quotation item description cleanly."""
    desc = description or ""
    brand_code = ""
    customer_description = ""
    if desc:
        brand_match = re.search(r'\[BRAND_CODE:(.*?)\]', desc)
        cust_match = re.search(r'\[CUSTOMER_DESC:(.*?)\]', desc)
        if brand_match:
            brand_code = brand_match.group(1)
        if cust_match:
            customer_description = cust_match.group(1)
        desc = re.sub(r'\[BRAND_CODE:.*?\]', '', desc)
        desc = re.sub(r'\[CUSTOMER_DESC:.*?\]', '', desc)
        desc = re.sub(r'\[USE_LENGTH:.*?\]', '', desc).strip()
    return brand_code, customer_description, desc


@stock_sold_bp.route("/save", methods=["POST"])
def save_stock_sold():
    try:
        data = request.get_json() or {}
        try:
            task_id_val = int(data.get("task_id") or 0)
        except (TypeError, ValueError):
            task_id_val = 0

        sold_qty = float(data.get("quantity", 0) or 0)
        matched_stock = _find_matching_stock(data)

        # Create new stock sold record
        sold_record = StockSold(
            task_id=task_id_val,
            item_name=data.get("item_name") or (matched_stock.item_name if matched_stock else ""),
            company_name=data.get("company_name") or (matched_stock.brand if matched_stock else ""),
            quantity=sold_qty,
            unit=data.get("unit") or (matched_stock.unit if matched_stock else "PCS") or "PCS",
            sold_date=data.get("sold_date") or datetime.now().strftime("%Y-%m-%d"),
            customer_name=data.get("customer_name", ""),
            sold_remarks=data.get("sold_remarks", ""),
            
            # ✅ Stock deducted status (default is "No")
            stock_deducted=data.get("stock_deducted", "No"),
            
            # Additional fields
            hsn_sac=data.get("hsn_sac") or (matched_stock.hsn if matched_stock else ""),
            invoice_remarks=data.get("invoice_remarks", ""),
            invoice_amount=float(data.get("invoice_amount", 0) or 0),
            mrp=float(data.get("mrp") or (matched_stock.mrp if matched_stock else 0) or 0),
            material_type=data.get("material_type", ""),
            production_end_date=data.get("production_end_date", ""),
            production_start_date=data.get("production_start_date", ""),
            production_status=data.get("production_status", ""),
            quality_check=data.get("quality_check", ""),
            thickness=data.get("thickness", ""),
            due_date=data.get("due_date", ""),
            
            # New fields via properties
            length=data.get("length") or (matched_stock.length if matched_stock else 0.0),
            width=data.get("width") or (matched_stock.width if matched_stock else 0.0),
            batch_code=data.get("batch_code") or (matched_stock.batch_code if matched_stock else ""),
            brand_code=data.get("brand_code") or (matched_stock.brand_code if matched_stock else ""),
            brand=data.get("brand") or (matched_stock.brand if matched_stock else "")
        )

        updated_stock_info = None
        should_deduct = data.get("deduct_stock", True)
        if should_deduct and matched_stock and sold_qty > 0 and sold_record.stock_deducted != "Yes":
            updated_stock_info = _deduct_stock_quantity(matched_stock, sold_qty)
            sold_record.mark_stock_deducted()

        db.session.add(sold_record)
        db.session.commit()

        record_dict = sold_record.to_dict()
        return jsonify({
            "success": True,
            "message": "Stock sold record saved successfully" + (
                f" and stock reduced ({updated_stock_info['previous_quantity']} -> {updated_stock_info['new_quantity']})"
                if updated_stock_info else ""
            ),
            "id": sold_record.id,
            "stock_deducted": sold_record.stock_deducted,
            "data": record_dict,
            "updated_stock": updated_stock_info
        }), 201
        
    except Exception as e:
        print("ERROR save_stock_sold:", e)
        db.session.rollback()
        return jsonify({"success": False, "message": "Server error: " + str(e)}), 500

@stock_sold_bp.route("/all", methods=["GET"])
def get_all_sold():
    try:
        rows = StockSold.query.order_by(StockSold.id.desc()).all()
        out = []
        for r in rows:
            out.append(r.to_dict())
        return jsonify({"success": True, "data": out})
    except Exception as e:
        print("ERROR get_all_sold:", e)
        return jsonify({"success": False, "message": "Server error: " + str(e)}), 500

@stock_sold_bp.route("/<int:id>", methods=["GET"])
def get_sold_by_id(id):
    try:
        record = StockSold.query.get(id)
        if not record:
            return jsonify({"success": False, "message": "Record not found"}), 404
            
        return jsonify({
            "success": True,
            "data": record.to_dict()
        })
    except Exception as e:
        print("ERROR get_sold_by_id:", e)
        return jsonify({"success": False, "message": "Server error: " + str(e)}), 500

@stock_sold_bp.route("/update/<int:id>", methods=["PUT"])
def update_sold_record(id):
    try:
        data = request.get_json()
        record = StockSold.query.get(id)
        
        if not record:
            return jsonify({"success": False, "message": "Record not found"}), 404
        
        # Update basic fields
        record.item_name = data.get("item_name", record.item_name)
        record.company_name = data.get("company_name", record.company_name)
        record.quantity = float(data.get("quantity", record.quantity) or 0)
        record.unit = data.get("unit", record.unit)
        record.sold_date = data.get("sold_date", record.sold_date)
        record.customer_name = data.get("customer_name", record.customer_name)
        record.sold_remarks = data.get("sold_remarks", record.sold_remarks)
        
        # ✅ Update stock deducted status
        record.stock_deducted = data.get("stock_deducted", record.stock_deducted)
        if data.get("stock_deducted") == "Yes" and record.stock_deducted != "Yes":
            record.deducted_on = datetime.utcnow()
        elif data.get("stock_deducted") == "No":
            record.deducted_on = None
        
        # Update additional fields
        record.hsn_sac = data.get("hsn_sac", record.hsn_sac)
        record.invoice_remarks = data.get("invoice_remarks", record.invoice_remarks)
        record.invoice_amount = float(data.get("invoice_amount", record.invoice_amount) or 0)
        record.mrp = float(data.get("mrp", record.mrp) or 0)
        record.material_type = data.get("material_type", record.material_type)
        record.production_end_date = data.get("production_end_date", record.production_end_date)
        record.production_start_date = data.get("production_start_date", record.production_start_date)
        record.production_status = data.get("production_status", record.production_status)
        record.quality_check = data.get("quality_check", record.quality_check)
        record.thickness = data.get("thickness", record.thickness)
        record.due_date = data.get("due_date", record.due_date)
        
        # Update property fields
        if 'length' in data:
            record.length = data.get('length')
        if 'width' in data:
            record.width = data.get('width')
        if 'batch_code' in data:
            record.batch_code = data.get('batch_code')
        if 'brand_code' in data:
            record.brand_code = data.get('brand_code')
        if 'brand' in data:
            record.brand = data.get('brand')
        
        db.session.commit()
        
        return jsonify({"success": True, "message": "Record updated successfully"})
        
    except Exception as e:
        print("ERROR update_sold_record:", e)
        db.session.rollback()
        return jsonify({"success": False, "message": "Server error: " + str(e)}), 500

@stock_sold_bp.route("/delete/<int:id>", methods=["DELETE"])
def delete_sold_record(id):
    try:
        record = StockSold.query.get(id)
        if not record:
            return jsonify({"success": False, "message": "Record not found"}), 404
            
        db.session.delete(record)
        db.session.commit()
        
        return jsonify({"success": True, "message": "Record deleted successfully"})
        
    except Exception as e:
        print("ERROR delete_sold_record:", e)
        db.session.rollback()
        return jsonify({"success": False, "message": "Server error: " + str(e)}), 500

@stock_sold_bp.route("/search", methods=["GET"])
def search_sold_items():
    try:
        item_name = request.args.get("item_name", "")
        customer_name = request.args.get("customer_name", "")
        from_date = request.args.get("from_date", "")
        to_date = request.args.get("to_date", "")
        stock_deducted = request.args.get("stock_deducted", "")  # ✅ Added filter
        
        query = StockSold.query
        
        if item_name:
            query = query.filter(StockSold.item_name.ilike(f"%{item_name}%"))
        if customer_name:
            query = query.filter(StockSold.customer_name.ilike(f"%{customer_name}%"))
        if from_date:
            query = query.filter(StockSold.sold_date >= from_date)
        if to_date:
            query = query.filter(StockSold.sold_date <= to_date)
        if stock_deducted:  # ✅ Filter by stock deducted status
            query = query.filter(StockSold.stock_deducted == stock_deducted)
        
        rows = query.order_by(StockSold.id.desc()).all()
        out = []
        for r in rows:
            out.append(r.to_dict())
            
        return jsonify({"success": True, "data": out})
        
    except Exception as e:
        print("ERROR search_sold_items:", e)
        return jsonify({"success": False, "message": "Server error: " + str(e)}), 500

# ✅ NEW: Endpoint to mark stock as deducted
@stock_sold_bp.route("/mark_deducted/<int:id>", methods=["PUT"])
def mark_stock_deducted(id):
    try:
        record = StockSold.query.get(id)
        if not record:
            return jsonify({"success": False, "message": "Record not found"}), 404
        
        record.mark_stock_deducted()
        db.session.commit()
        
        return jsonify({
            "success": True, 
            "message": "Stock marked as deducted",
            "stock_deducted": record.stock_deducted,
            "deducted_on": record.deducted_on.isoformat() if record.deducted_on else None
        })
        
    except Exception as e:
        print("ERROR mark_stock_deducted:", e)
        db.session.rollback()
        return jsonify({"success": False, "message": "Server error: " + str(e)}), 500

# ✅ NEW: Endpoint to mark stock as not deducted
@stock_sold_bp.route("/mark_not_deducted/<int:id>", methods=["PUT"])
def mark_stock_not_deducted(id):
    try:
        record = StockSold.query.get(id)
        if not record:
            return jsonify({"success": False, "message": "Record not found"}), 404
        
        record.mark_stock_not_deducted()
        db.session.commit()
        
        return jsonify({
            "success": True, 
            "message": "Stock marked as not deducted",
            "stock_deducted": record.stock_deducted
        })
        
    except Exception as e:
        print("ERROR mark_stock_not_deducted:", e)
        db.session.rollback()
        return jsonify({"success": False, "message": "Server error: " + str(e)}), 500

# ✅ NEW: Endpoint to get records with stock not deducted
@stock_sold_bp.route("/not_deducted", methods=["GET"])
def get_not_deducted():
    try:
        rows = StockSold.query.filter_by(stock_deducted="No").order_by(StockSold.id.desc()).all()
        out = []
        for r in rows:
            out.append(r.to_dict())
        return jsonify({"success": True, "data": out})
    except Exception as e:
        print("ERROR get_not_deducted:", e)
        return jsonify({"success": False, "message": "Server error: " + str(e)}), 500

# ✅ NEW: Endpoint to bulk update stock deducted status
@stock_sold_bp.route("/bulk_update_deducted", methods=["PUT"])
def bulk_update_deducted():
    try:
        data = request.get_json()
        ids = data.get("ids", [])
        status = data.get("status", "Yes")
        
        if not ids:
            return jsonify({"success": False, "message": "No IDs provided"}), 400
        
        if status not in ["Yes", "No"]:
            return jsonify({"success": False, "message": "Status must be 'Yes' or 'No'"}), 400
        
        records = StockSold.query.filter(StockSold.id.in_(ids)).all()
        
        if not records:
            return jsonify({"success": False, "message": "No records found"}), 404
        
        update_time = datetime.utcnow() if status == "Yes" else None
        
        for record in records:
            record.stock_deducted = status
            record.deducted_on = update_time
        
        db.session.commit()
        
        return jsonify({
            "success": True, 
            "message": f"Updated {len(records)} records to stock_deducted='{status}'"
        })
        
    except Exception as e:
        print("ERROR bulk_update_deducted:", e)
        db.session.rollback()
        return jsonify({"success": False, "message": "Server error: " + str(e)}), 500


@stock_sold_bp.route("/deduct/<int:id>", methods=["PUT"])
def deduct_and_sync_sold_record(id):
    """Deduct sold record quantity from Stock and mark record as deducted."""
    try:
        record = StockSold.query.get(id)
        if not record:
            return jsonify({"success": False, "message": "Record not found"}), 404

        if record.stock_deducted == "Yes":
            return jsonify({
                "success": True,
                "message": "Stock already deducted for this record",
                "already_deducted": True,
                "data": record.to_dict(),
                "updated_stock": None
            }), 200

        data = request.get_json(silent=True) or {}
        lookup_payload = {
            "stock_db_id": data.get("stock_db_id"),
            "stock_id": data.get("stock_id"),
            "item_name": data.get("item_name") or record.item_name,
            "batch_code": data.get("batch_code") or record.batch_code,
            "brand_code": data.get("brand_code") or record.brand_code,
            "brand": data.get("brand") or record.company_name,
        }
        matched_stock = _find_matching_stock(lookup_payload)
        if not matched_stock:
            return jsonify({
                "success": False,
                "message": f"No matching stock found for '{record.item_name}'"
            }), 404

        sold_qty = float(data.get("quantity") or record.quantity or 0)
        updated_stock_info = _deduct_stock_quantity(matched_stock, sold_qty)
        record.mark_stock_deducted()
        db.session.commit()

        return jsonify({
            "success": True,
            "message": f"Deducted {sold_qty} from stock and synced",
            "data": record.to_dict(),
            "updated_stock": updated_stock_info
        }), 200
    except Exception as e:
        print("ERROR deduct_and_sync_sold_record:", e)
        db.session.rollback()
        return jsonify({"success": False, "message": "Server error: " + str(e)}), 500


@stock_sold_bp.route("/customer-history", methods=["GET"])
@stock_sold_bp.route("/by-customer", methods=["GET"])
def get_customer_sold_history():
    """Return last sold items for a customer across StockSold and completed/ordered Quotations."""
    try:
        customer_name = (
            request.args.get("customer_name")
            or request.args.get("company_name")
            or request.args.get("q")
            or ""
        ).strip()

        if not customer_name:
            return jsonify({"success": True, "data": [], "count": 0}), 200

        term = f"%{customer_name.lower()}%"

        sold_rows = (
            StockSold.query.filter(
                or_(
                    func.lower(StockSold.customer_name).like(term),
                    func.lower(StockSold.company_name).like(term),
                )
            )
            .order_by(StockSold.sold_date.desc(), StockSold.id.desc())
            .limit(50)
            .all()
        )

        history_items = []
        for r in sold_rows:
            history_items.append({
                "id": f"ss-{r.id}",
                "source": "stock_sold",
                "source_label": "Stock Sold",
                "item_name": r.item_name or "",
                "customer_name": r.customer_name or r.company_name or "",
                "company_name": r.company_name or r.customer_name or "",
                "quantity": float(r.quantity) if r.quantity is not None else 0,
                "unit": r.unit or "PCS",
                "sold_date": r.sold_date or (r.created_on.strftime("%Y-%m-%d") if r.created_on else ""),
                "mrp": float(r.mrp) if r.mrp is not None else 0,
                "price_per_unit": float(r.mrp) if r.mrp is not None else 0,
                "invoice_amount": float(r.invoice_amount) if r.invoice_amount is not None else 0,
                "hsn_sac": r.hsn_sac or "",
                "batch_no": r.batch_code or "",
                "brand_code": r.brand_code or "",
                "cut_width": r.width or 0,
                "length": r.length or 0,
                "quote_number": "",
                "remarks": r.sold_remarks or r.invoice_remarks or "",
            })

        quote_rows = (
            QuotationItem.query
            .join(Quotation, QuotationItem.quotation_id == Quotation.id)
            .filter(
                or_(
                    func.lower(Quotation.company_name).like(term),
                    func.lower(Quotation.contact_person).like(term),
                )
            )
            .filter(
                or_(
                    func.lower(Quotation.status).in_(["completed", "approved"]),
                    QuotationItem.sales_order_created == True,  # noqa: E712
                    func.lower(QuotationItem.sales_order_item_status).in_(
                        ["ordered", "in_production", "ready", "dispatched", "delivered"]
                    ),
                )
            )
            .filter(func.lower(func.coalesce(QuotationItem.item_status, "")) != "rejected")
            .filter(func.lower(func.coalesce(QuotationItem.sales_order_item_status, "")) != "rejected")
            .order_by(Quotation.created_at.desc(), QuotationItem.id.desc())
            .limit(50)
            .all()
        )

        for qi in quote_rows:
            q = qi.quotation
            brand_code, customer_desc, clean_desc = _parse_item_tags(qi.description)
            history_items.append({
                "id": f"qi-{qi.id}",
                "source": "sales_order",
                "source_label": "Completed Quote / SO",
                "item_name": qi.item_name or "",
                "customer_name": q.company_name or "",
                "company_name": q.company_name or "",
                "quantity": float(qi.quantity) if qi.quantity is not None else 1,
                "unit": qi.unit or "pcs",
                "sold_date": q.date or (q.created_at.strftime("%Y-%m-%d") if q.created_at else ""),
                "mrp": float(qi.mrp) if qi.mrp is not None else 0,
                "price_per_unit": float(qi.price_per_unit) if qi.price_per_unit is not None else 0,
                "invoice_amount": float(qi.item_total) if qi.item_total is not None else 0,
                "hsn_sac": qi.hsn_sac or "",
                "batch_no": qi.batch_no or "",
                "brand_code": brand_code or qi.supplier_part_no or "",
                "supplier_part_no": qi.supplier_part_no or "",
                "customer_part_no": qi.customer_part_no or "",
                "customer_description": qi.customer_description or customer_desc or "",
                "cut_width": float(qi.cut_width) if qi.cut_width is not None else 0,
                "length": float(qi.length) if qi.length is not None else 0,
                "quote_number": q.quote_number or "",
                "sales_order_number": q.sales_order_number or "",
                "remarks": clean_desc or qi.sales_order_remark or "",
            })

        history_items.sort(key=lambda x: str(x.get("sold_date") or ""), reverse=True)

        return jsonify({
            "success": True,
            "data": history_items,
            "count": len(history_items)
        }), 200
    except Exception as e:
        print("ERROR get_customer_sold_history:", e)
        return jsonify({"success": False, "message": "Server error: " + str(e)}), 500