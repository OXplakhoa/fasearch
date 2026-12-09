# Search Evaluation Summary

- **Timestamp (UTC):** 2026-12-07T17:02:03.925601+00:00
- **Engine:** `http://127.0.0.1:8024`
- **Queries:** `eval/data/queries.jsonl` (100 total)
- **Qrels:** `eval/data/provisional_qrels.json`
- **Label status:** **PROVISIONAL**

> **PROVISIONAL BASELINE:** Computed using automatic weak labels (catalog source product = grade 2; text queries unlabelled). Do not compare final decisions until owner-labelled qrels are imported.

| Slice | Group | Labelled | Unlabelled | Recall@10 | nDCG@10 | MRR | Mean Latency (ms) |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| overall | all | 50 | 50 | 1.0000 | 1.0000 | 1.0000 | 66.3 |
| type | image | 50 | 0 | 1.0000 | 1.0000 | 1.0000 | 116.8 |
| type | text | 0 | 50 | n/a | n/a | n/a | 15.8 |
| lang | en | 0 | 10 | n/a | n/a | n/a | 15.1 |
| lang | ja | 0 | 5 | n/a | n/a | n/a | 15.9 |
| lang | na | 50 | 0 | 1.0000 | 1.0000 | 1.0000 | 116.8 |
| lang | vi | 0 | 35 | n/a | n/a | n/a | 15.9 |

## Unlabelled Queries (50 excluded from metrics)

- Breakdown: text: 50
- Query IDs: `t001, t002, t003, t004, t005, t006, t007, t008, t009, t010, t011, t012, t013, t014, t015`, ... (+35 more)
