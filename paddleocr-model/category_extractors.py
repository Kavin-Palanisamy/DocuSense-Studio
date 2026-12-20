"""Modular Category-Specific Document Extraction Engine with OCR evidence & validation."""
from __future__ import annotations

import re
from abc import ABC, abstractmethod
from dynamic_document_geometry import find_below_neighbor, find_right_neighbor
from dynamic_region_detection import (
    _is_any_known_label,
    detect_financial_fields_dynamic,
    detect_general_fields_dynamic,
    extract_inline_after_label,
    parse_number,
)


def _make_evidence(
    value,
    tok: dict | None,
    method: str,
    status: str,
    needs_review: bool = False,
) -> dict:
    return {
        "value": value,
        "raw_text": tok.get("text") if tok else None,
        "confidence": tok.get("confidence") if tok else None,
        "bbox": tok.get("bounding_box") if tok else None,
        "source_region": tok.get("layout_region", "unassigned_region") if tok else None,
        "extraction_method": method,
        "validation_status": status,
        "needs_manual_review": needs_review,
    }


def _looks_like_labeled_token(text: str) -> bool:
    stripped = text.strip()
    return _is_any_known_label(stripped) or bool(re.match(r"^[A-Za-z][A-Za-z\s./-]{1,30}:", stripped))


def _extract_labeled_value(
    tokens: list[dict],
    label_pattern: str,
    as_number: bool = False,
    pick_last: bool = False,
) -> tuple[str | float | None, dict]:
    """Extract a labeled field via inline, right-neighbor, or below-neighbor geometry."""
    matches = [t for t in tokens if re.search(label_pattern, (t.get("text") or "").strip(), re.IGNORECASE)]
    if not matches:
        return None, _make_evidence(None, None, "none", "not_present", needs_review=False)

    ordered = list(reversed(matches)) if pick_last else matches
    for lbl in ordered:
        inline = extract_inline_after_label(lbl["text"], label_pattern)
        if inline:
            val = parse_number(inline) if as_number else inline
            if val is not None:
                return val, _make_evidence(val, lbl, "inline_label_value", "extracted", needs_review=False)

        rt = find_right_neighbor(lbl, tokens, skip_currency_only=as_number)
        if rt and not _looks_like_labeled_token(rt["text"]):
            val = parse_number(rt["text"]) if as_number else rt["text"].strip()
            if val is not None:
                return val, _make_evidence(val, rt, "geometry_right_neighbor", "extracted", needs_review=False)

        bt = find_below_neighbor(lbl, tokens)
        if bt and not _looks_like_labeled_token(bt["text"]):
            val = parse_number(bt["text"]) if as_number else bt["text"].strip()
            if val is not None:
                return val, _make_evidence(val, bt, "geometry_below_neighbor", "extracted", needs_review=False)

    return None, _make_evidence(None, matches[0], "label_found_value_missing", "missing_value", needs_review=True)


def _format_item_with_evidence(item: dict, item_ev: dict | None) -> tuple[dict, dict]:
    formatted = {
        "description": item.get("description"),
        "quantity": item.get("quantity"),
        "unit_price": item.get("unit_price"),
        "line_total": item.get("line_total"),
        "math_valid": item.get("math_valid", False),
    }
    ev = item_ev or {}
    return formatted, ev


class BaseCategoryExtractor(ABC):
    """Common interface for all category-specific document extractors."""

    category_name: str = "unknown_document"

    @abstractmethod
    def extract(
        self,
        tokens: list[dict],
        layout_blocks: list[dict],
        items: list[dict] | None = None,
        item_evidence: list[dict] | None = None,
    ) -> dict:
        """Extract category-specific fields, items, evidence, and validation."""


class GeneralInvoiceExtractor(BaseCategoryExtractor):
    category_name = "general_invoice"

    def extract(
        self,
        tokens: list[dict],
        layout_blocks: list[dict],
        items: list[dict] | None = None,
        item_evidence: list[dict] | None = None,
    ) -> dict:
        gen = detect_general_fields_dynamic(tokens, layout_blocks)
        fin = detect_financial_fields_dynamic(tokens)
        items = items or []

        fields = {
            "invoice_number": gen["bill_number"]["value"],
            "invoice_date": gen["bill_date"]["value"],
            "vendor": gen["business_name"]["value"],
            "customer": gen["customer_name"]["value"],
            "subtotal": fin["subtotal"]["value"],
            "tax": fin["tax"]["value"],
            "discount": fin["discount"]["value"],
            "grand_total": fin["grand_total"]["value"],
            "currency": fin["currency"]["value"],
        }
        evidence = {
            "invoice_number": {**gen["bill_number"], "source_region": "general_region"},
            "invoice_date": {**gen["bill_date"], "source_region": "general_region"},
            "vendor": {**gen["business_name"], "source_region": "header"},
            "customer": {**gen["customer_name"], "source_region": "general_region"},
            "subtotal": {**fin["subtotal"], "source_region": "financial_summary"},
            "tax": {**fin["tax"], "source_region": "financial_summary"},
            "discount": {**fin["discount"], "source_region": "financial_summary"},
            "grand_total": {**fin["grand_total"], "source_region": "financial_summary"},
            "currency": {**fin["currency"], "source_region": "document"},
        }

        discrepancies: list[str] = []
        sub_v = fields["subtotal"]
        disc_v = fields["discount"] or 0.0
        tax_v = fields["tax"] or 0.0
        add_v = fin["additional_charges"]["value"] or 0.0
        tot_v = fields["grand_total"]
        sum_lines = round(sum(i["line_total"] for i in items if i.get("line_total") is not None), 2)

        all_items_ok = all(i.get("math_valid", False) for i in items) if items else True
        if not all_items_ok:
            discrepancies.append("One or more line items failed quantity x unit_price = line_total validation.")
        sum_matches_sub = sub_v is not None and abs(sum_lines - sub_v) < 1e-6
        if sub_v is not None and not sum_matches_sub:
            discrepancies.append(f"Line item sum ({sum_lines}) differs from subtotal ({sub_v}).")
        formula_ok = sub_v is not None and tot_v is not None and abs((sub_v - disc_v + tax_v + add_v) - tot_v) < 1e-6
        if sub_v is not None and tot_v is not None and not formula_ok:
            discrepancies.append("Subtotal - Discount + Tax + Additional Charges does not equal grand_total.")

        return {
            "extractor_category": self.category_name,
            "fields": fields,
            "items": list(items),
            "evidence": evidence,
            "validation": {
                "status": "passed" if (all_items_ok and sum_matches_sub and formula_ok) else "needs_review",
                "checks": {
                    "all_line_items_valid": all_items_ok,
                    "sum_matches_subtotal": sum_matches_sub,
                    "grand_total_formula_valid": formula_ok,
                },
                "discrepancies": discrepancies,
            },
        }


class MedicalBillExtractor(BaseCategoryExtractor):
    category_name = "medical_bill"

    def extract(
        self,
        tokens: list[dict],
        layout_blocks: list[dict],
        items: list[dict] | None = None,
        item_evidence: list[dict] | None = None,
    ) -> dict:
        gen = detect_general_fields_dynamic(tokens, layout_blocks)
        fin = detect_financial_fields_dynamic(tokens)

        patient_name, pat_ev = _extract_labeled_value(tokens, r"(?:patient\s*(?:name)?|pt\.?\s*name)")
        if patient_name is None and gen["customer_name"]["value"] is not None:
            patient_name = gen["customer_name"]["value"]
            pat_ev = {**gen["customer_name"], "source_region": "general_region"}

        consult, consult_ev = _extract_labeled_value(tokens, r"(?:consultation(?:\s*charges?|\s*fee)?|doctor\s*fee)", as_number=True)
        medicine, med_ev = _extract_labeled_value(tokens, r"(?:medicine(?:\s*charges?)?|pharmacy(?:\s*charges?)?|drugs?)", as_number=True)
        lab, lab_ev = _extract_labeled_value(tokens, r"(?:lab(?:oratory)?(?:\s*charges?|\s*tests?)?|diagnostics?)", as_number=True)
        other, other_ev = _extract_labeled_value(tokens, r"(?:other\s*charges?|misc(?:ellaneous)?\s*charges?|ward\s*charges?|nursing)", as_number=True)

        total_val, total_ev = (fin["grand_total"]["value"], {**fin["grand_total"], "source_region": "financial_summary"})
        if total_val is None:
            total_val, total_ev = _extract_labeled_value(tokens, r"(?:total\s*amount|net\s*payable|grand\s*total|bill\s*amount)", as_number=True, pick_last=True)

        fields = {
            "hospital_or_clinic_name": gen["business_name"]["value"],
            "patient_name": patient_name,
            "bill_number": gen["bill_number"]["value"],
            "consultation_charges": consult,
            "medicine_charges": medicine,
            "laboratory_charges": lab,
            "other_charges": other,
            "total_amount": total_val,
        }
        evidence = {
            "hospital_or_clinic_name": {**gen["business_name"], "source_region": "header"},
            "patient_name": pat_ev,
            "bill_number": {**gen["bill_number"], "source_region": "general_region"},
            "consultation_charges": consult_ev,
            "medicine_charges": med_ev,
            "laboratory_charges": lab_ev,
            "other_charges": other_ev,
            "total_amount": total_ev,
        }

        discrepancies: list[str] = []
        charge_parts = [c for c in (consult, medicine, lab, other) if c is not None]
        charges_sum = round(sum(charge_parts), 2) if charge_parts else None
        charges_match_total = (
            charges_sum is not None and total_val is not None and abs(charges_sum - total_val) < 1e-6
        )
        if charges_sum is not None and total_val is not None and not charges_match_total:
            discrepancies.append(f"Medical charge components sum ({charges_sum}) differs from total_amount ({total_val}).")
        if total_val is None:
            discrepancies.append("Missing total_amount.")

        return {
            "extractor_category": self.category_name,
            "fields": fields,
            "items": list(items or []),
            "evidence": evidence,
            "validation": {
                "status": "passed" if (total_val is not None and (charges_sum is None or charges_match_total)) else "needs_review",
                "checks": {
                    "has_total_amount": total_val is not None,
                    "charges_sum": charges_sum,
                    "charges_match_total": charges_match_total,
                },
                "discrepancies": discrepancies,
            },
        }


class RestaurantReceiptExtractor(BaseCategoryExtractor):
    category_name = "restaurant_receipt"

    def extract(
        self,
        tokens: list[dict],
        layout_blocks: list[dict],
        items: list[dict] | None = None,
        item_evidence: list[dict] | None = None,
    ) -> dict:
        gen = detect_general_fields_dynamic(tokens, layout_blocks)
        fin = detect_financial_fields_dynamic(tokens)
        items = items or []

        order_no, order_ev = _extract_labeled_value(tokens, r"(?:order\s*(?:no\.?|#|id)|kot\s*(?:no\.?|#)?|bill\s*(?:no\.?|#)|invoice\s*(?:no\.?|#))")
        if order_no is None and gen["bill_number"]["value"] is not None:
            order_no = gen["bill_number"]["value"]
            order_ev = {**gen["bill_number"], "source_region": "general_region"}

        food_items = [
            _format_item_with_evidence(it, None)[0]
            for it in items
        ]

        fields = {
            "restaurant_name": gen["business_name"]["value"],
            "order_number": order_no,
            "date": gen["bill_date"]["value"],
            "tax_gst": fin["tax"]["value"],
            "total_amount": fin["grand_total"]["value"],
        }
        evidence = {
            "restaurant_name": {**gen["business_name"], "source_region": "header"},
            "order_number": order_ev,
            "date": {**gen["bill_date"], "source_region": "general_region"},
            "tax_gst": {**fin["tax"], "source_region": "financial_summary"},
            "total_amount": {**fin["grand_total"], "source_region": "financial_summary"},
        }

        discrepancies: list[str] = []
        sum_lines = round(sum(i["line_total"] for i in items if i.get("line_total") is not None), 2)
        tax_v = fields["tax_gst"] or 0.0
        svc_v = fin["additional_charges"]["value"] or 0.0
        tot_v = fields["total_amount"]
        all_items_ok = all(i.get("math_valid", False) for i in items) if items else True
        if not all_items_ok:
            discrepancies.append("One or more food items failed quantity x unit_price = line_total.")
        total_matches = tot_v is not None and items and abs((sum_lines + tax_v + svc_v) - tot_v) < 1e-6
        if tot_v is not None and items and not total_matches:
            discrepancies.append(f"Food items ({sum_lines}) + tax/charges ({round(tax_v + svc_v, 2)}) differs from total_amount ({tot_v}).")
        if tot_v is None:
            discrepancies.append("Missing total_amount.")

        return {
            "extractor_category": self.category_name,
            "fields": fields,
            "items": food_items,
            "evidence": evidence,
            "validation": {
                "status": "passed" if (tot_v is not None and all_items_ok and (not items or total_matches)) else "needs_review",
                "checks": {
                    "all_items_math_valid": all_items_ok,
                    "sum_of_food_items": sum_lines if items else None,
                    "total_matches_items_plus_tax": bool(total_matches),
                },
                "discrepancies": discrepancies,
            },
        }


class SupermarketReceiptExtractor(BaseCategoryExtractor):
    category_name = "supermarket_receipt"

    def extract(
        self,
        tokens: list[dict],
        layout_blocks: list[dict],
        items: list[dict] | None = None,
        item_evidence: list[dict] | None = None,
    ) -> dict:
        gen = detect_general_fields_dynamic(tokens, layout_blocks)
        fin = detect_financial_fields_dynamic(tokens)
        items = items or []

        receipt_no, rec_ev = _extract_labeled_value(tokens, r"(?:receipt\s*(?:no\.?|#)|bill\s*(?:no\.?|#)|pos\s*(?:no\.?|#)|txn\s*(?:no\.?|id))")
        if receipt_no is None and gen["bill_number"]["value"] is not None:
            receipt_no = gen["bill_number"]["value"]
            rec_ev = {**gen["bill_number"], "source_region": "general_region"}

        products = [_format_item_with_evidence(it, None)[0] for it in items]

        fields = {
            "store_name": gen["business_name"]["value"],
            "receipt_number": receipt_no,
            "date": gen["bill_date"]["value"],
            "discounts": fin["discount"]["value"],
            "tax": fin["tax"]["value"],
            "total_amount": fin["grand_total"]["value"],
        }
        evidence = {
            "store_name": {**gen["business_name"], "source_region": "header"},
            "receipt_number": rec_ev,
            "date": {**gen["bill_date"], "source_region": "general_region"},
            "discounts": {**fin["discount"], "source_region": "financial_summary"},
            "tax": {**fin["tax"], "source_region": "financial_summary"},
            "total_amount": {**fin["grand_total"], "source_region": "financial_summary"},
        }

        discrepancies: list[str] = []
        sum_lines = round(sum(i["line_total"] for i in items if i.get("line_total") is not None), 2)
        disc_v = fields["discounts"] or 0.0
        tax_v = fields["tax"] or 0.0
        tot_v = fields["total_amount"]
        all_items_ok = all(i.get("math_valid", False) for i in items) if items else True
        if not all_items_ok:
            discrepancies.append("One or more products failed quantity x unit_price = line_total.")
        total_matches = tot_v is not None and items and abs((sum_lines - disc_v + tax_v) - tot_v) < 1e-6
        if tot_v is not None and items and not total_matches:
            discrepancies.append(f"Products ({sum_lines}) - discounts ({disc_v}) + tax ({tax_v}) differs from total_amount ({tot_v}).")
        if tot_v is None:
            discrepancies.append("Missing total_amount.")

        return {
            "extractor_category": self.category_name,
            "fields": fields,
            "items": products,
            "evidence": evidence,
            "validation": {
                "status": "passed" if (tot_v is not None and all_items_ok and (not items or total_matches)) else "needs_review",
                "checks": {
                    "all_products_math_valid": all_items_ok,
                    "sum_of_products": sum_lines if items else None,
                    "total_matches_products_formula": bool(total_matches),
                },
                "discrepancies": discrepancies,
            },
        }


class ElectricityBillExtractor(BaseCategoryExtractor):
    category_name = "electricity_bill"

    def extract(
        self,
        tokens: list[dict],
        layout_blocks: list[dict],
        items: list[dict] | None = None,
        item_evidence: list[dict] | None = None,
    ) -> dict:
        gen = detect_general_fields_dynamic(tokens, layout_blocks)
        fin = detect_financial_fields_dynamic(tokens)

        consumer_no, cons_ev = _extract_labeled_value(tokens, r"(?:consumer\s*(?:no\.?|number|id)|service\s*(?:no\.?|number))")
        billing_period, bp_ev = _extract_labeled_value(tokens, r"(?:billing\s*period|bill\s*period|period)")
        prev_reading, prev_ev = _extract_labeled_value(tokens, r"(?:previous\s*reading|prev\.?\s*reading|old\s*reading)", as_number=True)
        curr_reading, curr_ev = _extract_labeled_value(tokens, r"(?:current\s*reading|curr\.?\s*reading|present\s*reading|new\s*reading)", as_number=True)
        units_consumed, units_ev = _extract_labeled_value(tokens, r"(?:units\s*consumed|total\s*units|consumption(?:\s*\(kwh\))?)", as_number=True)
        fixed_charges, fixed_ev = _extract_labeled_value(tokens, r"(?:fixed\s*charges?|demand\s*charges?)", as_number=True)
        energy_charges, energy_ev = _extract_labeled_value(tokens, r"(?:energy\s*charges?|electricity\s*charges?)", as_number=True)
        due_date, due_ev = _extract_labeled_value(tokens, r"(?:due\s*date|pay\s*by)")
        amount_payable, pay_ev = _extract_labeled_value(tokens, r"(?:amount\s*payable|net\s*payable|total\s*payable|total\s*amount)", as_number=True, pick_last=True)
        if amount_payable is None and fin["grand_total"]["value"] is not None:
            amount_payable = fin["grand_total"]["value"]
            pay_ev = {**fin["grand_total"], "source_region": "financial_summary"}

        fields = {
            "electricity_provider": gen["business_name"]["value"],
            "consumer_number": consumer_no,
            "billing_period": billing_period,
            "previous_reading": prev_reading,
            "current_reading": curr_reading,
            "units_consumed": units_consumed,
            "fixed_charges": fixed_charges,
            "energy_charges": energy_charges,
            "tax": fin["tax"]["value"],
            "amount_payable": amount_payable,
            "due_date": due_date,
        }
        evidence = {
            "electricity_provider": {**gen["business_name"], "source_region": "header"},
            "consumer_number": cons_ev,
            "billing_period": bp_ev,
            "previous_reading": prev_ev,
            "current_reading": curr_ev,
            "units_consumed": units_ev,
            "fixed_charges": fixed_ev,
            "energy_charges": energy_ev,
            "tax": {**fin["tax"], "source_region": "financial_summary"},
            "amount_payable": pay_ev,
            "due_date": due_ev,
        }

        discrepancies: list[str] = []
        readings_present = prev_reading is not None and curr_reading is not None and units_consumed is not None
        readings_consistent = (
            readings_present and abs((curr_reading - prev_reading) - units_consumed) < 1e-6
        )
        if readings_present and not readings_consistent:
            discrepancies.append(
                f"Meter reading difference ({curr_reading - prev_reading}) does not match units_consumed ({units_consumed})."
            )

        charges_present = fixed_charges is not None and energy_charges is not None and amount_payable is not None
        tax_v = fields["tax"] or 0.0
        charges_consistent = (
            charges_present and abs((fixed_charges + energy_charges + tax_v) - amount_payable) < 1e-6
        )
        if charges_present and not charges_consistent:
            discrepancies.append(
                f"Fixed ({fixed_charges}) + Energy ({energy_charges}) + Tax ({tax_v}) differs from amount_payable ({amount_payable})."
            )
        if amount_payable is None:
            discrepancies.append("Missing amount_payable.")

        return {
            "extractor_category": self.category_name,
            "fields": fields,
            "items": [],
            "evidence": evidence,
            "validation": {
                "status": "passed" if (amount_payable is not None and (not readings_present or readings_consistent) and (not charges_present or charges_consistent)) else "needs_review",
                "checks": {
                    "readings_consistent": readings_consistent if readings_present else None,
                    "charges_consistent": charges_consistent if charges_present else None,
                    "has_amount_payable": amount_payable is not None,
                },
                "discrepancies": discrepancies,
            },
        }


class UnknownDocumentExtractor(BaseCategoryExtractor):
    category_name = "unknown_document"

    def extract(
        self,
        tokens: list[dict],
        layout_blocks: list[dict],
        items: list[dict] | None = None,
        item_evidence: list[dict] | None = None,
    ) -> dict:
        gen = detect_general_fields_dynamic(tokens, layout_blocks)
        fin = detect_financial_fields_dynamic(tokens)
        return {
            "extractor_category": self.category_name,
            "fields": {
                "business_name": gen["business_name"]["value"],
                "bill_number": gen["bill_number"]["value"],
                "bill_date": gen["bill_date"]["value"],
                "grand_total": fin["grand_total"]["value"],
            },
            "items": list(items or []),
            "evidence": {
                "business_name": {**gen["business_name"], "source_region": "header"},
                "bill_number": {**gen["bill_number"], "source_region": "general_region"},
                "bill_date": {**gen["bill_date"], "source_region": "general_region"},
                "grand_total": {**fin["grand_total"], "source_region": "financial_summary"},
            },
            "validation": {
                "status": "needs_review",
                "checks": {"classification_uncertain": True},
                "discrepancies": ["Document category is unknown_document; manual review required."],
            },
        }


EXTRACTOR_REGISTRY: dict[str, BaseCategoryExtractor] = {
    "general_invoice": GeneralInvoiceExtractor(),
    "medical_bill": MedicalBillExtractor(),
    "restaurant_receipt": RestaurantReceiptExtractor(),
    "supermarket_receipt": SupermarketReceiptExtractor(),
    "electricity_bill": ElectricityBillExtractor(),
    "unknown_document": UnknownDocumentExtractor(),
}


def get_extractor(document_type: str) -> BaseCategoryExtractor:
    """Return the registered extractor for a classified document_type."""
    return EXTRACTOR_REGISTRY.get(document_type, EXTRACTOR_REGISTRY["unknown_document"])


def extract_by_category(
    classification: dict,
    tokens: list[dict],
    layout_blocks: list[dict],
    items: list[dict] | None = None,
    item_evidence: list[dict] | None = None,
) -> dict:
    """Select and run the category-specific extractor from classification output."""
    doc_type = classification.get("document_type", "unknown_document")
    extractor = get_extractor(doc_type)
    return extractor.extract(
        tokens=tokens,
        layout_blocks=layout_blocks,
        items=items,
        item_evidence=item_evidence,
    )
