"""Modular document classification engine using OCR text, labels, keywords, and structure."""
from __future__ import annotations

import re
from abc import ABC, abstractmethod

SUPPORTED_DOCUMENT_TYPES = (
    "general_invoice",
    "medical_bill",
    "restaurant_receipt",
    "supermarket_receipt",
    "electricity_bill",
    "unknown_document",
)

DEFAULT_CONFIDENCE_THRESHOLD = 0.45
DEFAULT_AMBIGUITY_MARGIN = 0.15

CATEGORY_RULES: dict[str, dict] = {
    "medical_bill": {
        "strong": [
            r"\bhospital\b", r"\bpatient\s*(?:name|id|no\.?)?\b", r"\bpharmacy\b",
            r"\bmedical\b", r"\bchemist\b", r"\bprescription\b", r"\bconsultation\b",
            r"\blaboratory\b", r"\bdiagnosis\b", r"\bward\b", r"\bdoctor\b", r"\bdr\.?\s+[a-z]",
            r"\badmission\b", r"\bdischarge\b", r"\bdl\s*no\.?\b", r"\brx\b",
            r"\btablet(?:s)?\b", r"\bcapsule(?:s)?\b", r"\bsyrup\b", r"\bclinic\b",
        ],
        "weak": [r"\bdosage\b", r"\bbatch\b", r"\bexpiry\b", r"\bmg\b", r"\bml\b"],
    },
    "restaurant_receipt": {
        "strong": [
            r"\brestaurant\b", r"\bcafe\b", r"\bbistro\b", r"\bdining\b",
            r"\bwaiter\b", r"\bkot\b", r"\btable\s*(?:no\.?|#)?\b", r"\bcovers\b",
            r"\bservice\s*charge\b", r"\bdine[\s-]*in\b", r"\btakeaway\b", r"\bfssai\b",
            r"\bhotel\b",
        ],
        "weak": [r"\bcgst\b", r"\bsgst\b", r"\btip\b", r"\bgratuity\b", r"\bmenu\b", r"\bkitchen\b"],
    },
    "supermarket_receipt": {
        "strong": [
            r"\bsupermarket\b", r"\bhypermarket\b", r"\bgrocery\b", r"\bmart\b",
            r"\bcashier\b", r"\bpos\b", r"\bbarcode\b", r"\bloyalty\b",
            r"\byou\s+saved\b", r"\bsavings\b", r"\baisle\b", r"\bmrp\b",
        ],
        "weak": [r"\bqty\b", r"\bitems\b", r"\bbag\b", r"\bgst\b", r"\bchange\s+due\b", r"\btender\b"],
    },
    "electricity_bill": {
        "strong": [
            r"\belectricity\b", r"\bpower\b", r"\benergy\b", r"\bkwh\b",
            r"\bmeter\s*(?:no\.?|number|reading)?\b", r"\bconsumer\s*(?:no\.?|id|number)\b",
            r"\btariff\b", r"\bsanctioned\s+load\b", r"\bunits\s+consumed\b",
            r"\bfeeder\b", r"\bdiscom\b", r"\beb\s*bill\b", r"\bdue\s+date\b",
        ],
        "weak": [
            r"\bprevious\s+reading\b", r"\bcurrent\s+reading\b", r"\bsubsidy\b",
            r"\bfixed\s+charge\b", r"\barrears\b",
        ],
    },
    "general_invoice": {
        "strong": [
            r"\btax\s+invoice\b", r"\binvoice\s*(?:no\.?|#|number)\b", r"\binvoice\s+to\b",
            r"\bbilled\s+to\b", r"\bbill\s+to\b", r"\bpurchase\s+order\b",
            r"\bp\.?o\.?\s*no\.?\b", r"\bterms\s*&\s*conditions\b", r"\bpayment\s+info\b",
            r"\ba/c\s*name\b", r"\bdue\s+on\b",
        ],
        "weak": [
            r"\binvoice\b", r"\bsub\s*total\b", r"\bsubtotal\b",
            r"\bdiscount\b", r"\bshipping\b", r"\bqty\b", r"\brate\b", r"\bamount\b",
        ],
    },
}


class BaseDocumentClassifier(ABC):
    """Abstract interface so ML/LLM classifiers can replace rule-based classification."""

    @abstractmethod
    def classify(
        self,
        lines: list[dict],
        general_fields: dict | None = None,
        financial_fields: dict | None = None,
        tables: list[dict] | None = None,
        layout_blocks: list[dict] | None = None,
    ) -> dict:
        """Classify a document and return type, confidence, evidence, and alternatives."""


class RuleBasedDocumentClassifier(BaseDocumentClassifier):
    """Coordinate-free classifier combining OCR text, labels, keywords, and structure."""

    def __init__(
        self,
        confidence_threshold: float = DEFAULT_CONFIDENCE_THRESHOLD,
        ambiguity_margin: float = DEFAULT_AMBIGUITY_MARGIN,
    ) -> None:
        self.confidence_threshold = confidence_threshold
        self.ambiguity_margin = ambiguity_margin

    def classify(
        self,
        lines: list[dict],
        general_fields: dict | None = None,
        financial_fields: dict | None = None,
        tables: list[dict] | None = None,
        layout_blocks: list[dict] | None = None,
    ) -> dict:
        full_text = " ".join((l.get("text") or "").strip() for l in lines).lower()
        scores: dict[str, float] = {}
        matched_kw: dict[str, list[str]] = {}
        structural_signals: dict[str, list[str]] = {c: [] for c in CATEGORY_RULES}

        for cat, rules in CATEGORY_RULES.items():
            score = 0.0
            hits: list[str] = []
            for pat in rules["strong"]:
                m = re.search(pat, full_text, re.IGNORECASE)
                if m:
                    score += 2.5
                    hits.append(m.group(0))
            for pat in rules["weak"]:
                m = re.search(pat, full_text, re.IGNORECASE)
                if m:
                    score += 1.0
                    hits.append(m.group(0))
            scores[cat] = score
            matched_kw[cat] = hits

        # Structural characteristics (coordinate-free)
        has_item_table = bool(
            tables and any(len(t.get("rows", [])) >= 1 and len(t.get("columns", [])) >= 3 for t in tables)
        )
        if has_item_table:
            for cat in ("general_invoice", "medical_bill", "restaurant_receipt", "supermarket_receipt"):
                if scores[cat] > 0:
                    scores[cat] += 0.5
                    structural_signals[cat].append("itemized_table_present")

        if general_fields and general_fields.get("customer_name") and general_fields.get("bill_number"):
            if scores["general_invoice"] > 0:
                scores["general_invoice"] += 0.5
                structural_signals["general_invoice"].append("invoice_header_labels_present")

        if not has_item_table and scores["electricity_bill"] >= 2.5:
            scores["electricity_bill"] += 0.5
            structural_signals["electricity_bill"].append("utility_statement_without_item_table")

        matched_labels: list[str] = []
        if general_fields:
            matched_labels.extend(k for k, v in general_fields.items() if v is not None)
        if financial_fields:
            matched_labels.extend(k for k, v in financial_fields.items() if v is not None)

        ranked = sorted(scores.items(), key=lambda kv: kv[1], reverse=True)
        best_cat, best_score = ranked[0]
        second_score = ranked[1][1] if len(ranked) > 1 else 0.0

        if best_score <= 0.0:
            confidence = 0.0
            margin_ratio = 0.0
        else:
            strength = min(1.0, best_score / 8.0)
            margin_ratio = (best_score - second_score) / best_score
            confidence = round(max(0.0, min(1.0, 0.65 * strength + 0.35 * margin_ratio)), 4)

        is_ambiguous = best_score > 0.0 and second_score > 0.0 and margin_ratio < self.ambiguity_margin
        if best_score <= 0.0:
            final_type = "unknown_document"
            needs_review = True
            reason = "no_matching_document_evidence"
        elif is_ambiguous:
            final_type = "unknown_document"
            needs_review = True
            reason = f"ambiguous_top_candidates ({ranked[0][0]}={best_score} vs {ranked[1][0]}={second_score})"
        elif confidence < self.confidence_threshold:
            final_type = "unknown_document"
            needs_review = True
            reason = f"confidence_below_threshold ({confidence} < {self.confidence_threshold})"
        else:
            final_type = best_cat
            needs_review = False
            reason = None

        alternatives = [
            {
                "document_type": cat,
                "confidence": round(max(0.0, min(1.0, 0.65 * min(1.0, sc / 8.0))), 4) if sc > 0 else 0.0,
                "score": round(sc, 2),
            }
            for cat, sc in ranked
            if cat != final_type and sc > 0
        ]

        return {
            "document_type": final_type,
            "predicted_category": final_type,
            "classification_confidence": confidence,
            "confidence_threshold": self.confidence_threshold,
            "needs_manual_review": needs_review,
            "uncertainty_reason": reason,
            "classification_method": "rule_based_multimodal_signals_v1",
            "supporting_evidence": {
                "matched_keywords": matched_kw.get(best_cat, []) if best_score > 0 else [],
                "matched_labels": matched_labels,
                "structural_signals": structural_signals.get(best_cat, []) if best_score > 0 else [],
                "score": round(best_score, 2),
            },
            "alternative_predictions": alternatives,
        }


def classify_document_v2(
    lines: list[dict],
    general_fields: dict | None = None,
    financial_fields: dict | None = None,
    tables: list[dict] | None = None,
    layout_blocks: list[dict] | None = None,
    classifier: BaseDocumentClassifier | None = None,
) -> dict:
    """Convenience entry point using the configured classifier."""
    clf = classifier or RuleBasedDocumentClassifier()
    return clf.classify(
        lines=lines,
        general_fields=general_fields,
        financial_fields=financial_fields,
        tables=tables,
        layout_blocks=layout_blocks,
    )
