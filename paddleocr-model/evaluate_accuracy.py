"""Evaluate OCR predictions against ground-truth text using CER and WER."""
import json
from pathlib import Path


def edit_distance_ops(ref: list, hyp: list) -> tuple[int, int, int, int]:
    """Return (distance, substitutions, deletions, insertions) using Levenshtein DP."""
    n, m = len(ref), len(hyp)
    dp = [[(0, 0, 0, 0) for _ in range(m + 1)] for _ in range(n + 1)]

    for i in range(1, n + 1):
        dp[i][0] = (i, 0, i, 0)
    for j in range(1, m + 1):
        dp[0][j] = (j, 0, 0, j)

    for i in range(1, n + 1):
        for j in range(1, m + 1):
            if ref[i - 1] == hyp[j - 1]:
                dp[i][j] = dp[i - 1][j - 1]
            else:
                sub = dp[i - 1][j - 1]
                dlt = dp[i - 1][j]
                ins = dp[i][j - 1]
                candidates = [
                    (sub[0] + 1, sub[1] + 1, sub[2], sub[3]),
                    (dlt[0] + 1, dlt[1], dlt[2] + 1, dlt[3]),
                    (ins[0] + 1, ins[1], ins[2], ins[3] + 1),
                ]
                dp[i][j] = min(candidates, key=lambda x: x[0])

    return dp[n][m]


def evaluate_text(gt_text: str, pred_text: str) -> dict:
    gt_chars = list(gt_text.strip())
    pred_chars = list(pred_text.strip())
    c_dist, c_sub, c_del, c_ins = edit_distance_ops(gt_chars, pred_chars)
    cer = c_dist / max(1, len(gt_chars))

    gt_words = gt_text.strip().split()
    pred_words = pred_text.strip().split()
    w_dist, w_sub, w_del, w_ins = edit_distance_ops(gt_words, pred_words)
    wer = w_dist / max(1, len(gt_words))

    return {
        "total_characters": len(gt_chars),
        "char_errors": c_dist,
        "char_substitutions": c_sub,
        "char_deletions": c_del,
        "char_insertions": c_ins,
        "cer": round(cer, 4),
        "total_words": len(gt_words),
        "word_errors": w_dist,
        "word_substitutions": w_sub,
        "word_deletions": w_del,
        "word_insertions": w_ins,
        "wer": round(wer, 4),
    }


if __name__ == "__main__":
    gt_path = Path("data/ground_truth/hospital_bill_sample.txt")
    bench_path = Path("outputs/benchmark_comparison.json")
    gt_text = gt_path.read_text(encoding="utf-8")
    bench = json.loads(bench_path.read_text(encoding="utf-8"))

    eval_results = {}
    for model_name, data in bench.items():
        pred_text = "\n".join(line["text"] for line in data["lines"])
        metrics = evaluate_text(gt_text, pred_text)
        eval_results[model_name] = metrics
        print(f"{model_name}: CER={metrics['cer']} ({metrics['char_errors']}/{metrics['total_characters']} chars) | WER={metrics['wer']} ({metrics['word_errors']}/{metrics['total_words']} words)")

    Path("outputs/accuracy_evaluation.json").write_text(json.dumps(eval_results, indent=2), encoding="utf-8")
