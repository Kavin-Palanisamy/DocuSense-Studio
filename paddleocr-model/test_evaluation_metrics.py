"""Unit tests for CER, WER, normalization, and numeric accuracy in evaluation scripts."""
import unittest
from evaluate_accuracy import evaluate_text
from evaluate_real_world import evaluate_numeric_accuracy, normalize_text


class TestEvaluationMetrics(unittest.TestCase):
    def test_identical(self) -> None:
        m = evaluate_text("Total $220.00", "Total $220.00")
        self.assertEqual(m["cer"], 0.0)
        self.assertEqual(m["wer"], 0.0)
        self.assertEqual(m["char_errors"], 0)
        self.assertEqual(m["word_errors"], 0)

    def test_one_char_substitution(self) -> None:
        m = evaluate_text("Lorem", "Lotem")
        self.assertEqual(m["char_substitutions"], 1)
        self.assertEqual(m["char_deletions"], 0)
        self.assertEqual(m["char_insertions"], 0)
        self.assertAlmostEqual(m["cer"], 0.2, places=4)
        self.assertEqual(m["wer"], 1.0)

    def test_one_char_insertion(self) -> None:
        m = evaluate_text("Bill", "Bills")
        self.assertEqual(m["char_insertions"], 1)
        self.assertEqual(m["char_substitutions"], 0)
        self.assertEqual(m["char_deletions"], 0)
        self.assertAlmostEqual(m["cer"], 0.25, places=4)

    def test_one_char_deletion(self) -> None:
        m = evaluate_text("Bills", "Bill")
        self.assertEqual(m["char_deletions"], 1)
        self.assertEqual(m["char_substitutions"], 0)
        self.assertEqual(m["char_insertions"], 0)
        self.assertAlmostEqual(m["cer"], 0.2, places=4)

    def test_capitalization_raw_vs_normalized(self) -> None:
        raw = evaluate_text("Brand Name", "brand name")
        norm = evaluate_text(normalize_text("Brand Name"), normalize_text("brand name"))
        self.assertGreater(raw["cer"], 0.0)
        self.assertEqual(norm["cer"], 0.0)
        self.assertEqual(norm["wer"], 0.0)

    def test_whitespace_raw_vs_normalized(self) -> None:
        raw = evaluate_text("Total   $220", "Total $220")
        norm = evaluate_text(normalize_text("Total   $220"), normalize_text("Total $220"))
        self.assertGreater(raw["cer"], 0.0)
        self.assertEqual(norm["cer"], 0.0)
        self.assertEqual(norm["wer"], 0.0)

    def test_empty_reference(self) -> None:
        m = evaluate_text("", "abc")
        self.assertEqual(m["total_characters"], 0)
        self.assertEqual(m["char_insertions"], 3)
        self.assertEqual(m["cer"], 3.0)

    def test_numeric_accuracy_exact_multiset_and_null(self) -> None:
        # Substring mismatch must NOT count as a match
        res_mismatch = evaluate_numeric_accuracy("50", "50.99")
        assert res_mismatch is not None
        self.assertEqual(res_mismatch["accuracy"], 0.0)
        self.assertEqual(res_mismatch["unmatched_expected"], ["50"])
        self.assertEqual(res_mismatch["unmatched_predicted"], ["50.99"])

        # Duplicate occurrences must be tracked individually
        res_dup = evaluate_numeric_accuracy("50 50", "50.00")
        assert res_dup is not None
        self.assertEqual(res_dup["accuracy"], 0.5)
        self.assertEqual(res_dup["matched"], ["50"])
        self.assertEqual(res_dup["unmatched_expected"], ["50"])

        # No expected numbers -> None (not applicable)
        self.assertIsNone(evaluate_numeric_accuracy("Brand Name", "Brand Name"))


if __name__ == "__main__":
    unittest.main(verbosity=2)
