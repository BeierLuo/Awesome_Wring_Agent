---
name: academic-humanizer
version: 0.3.3
description: |
  Edit AI-assisted machine learning and computer vision papers for clarity, calibrated claims,
  and author voice. Match conference or IEEE journal style while preserving numbers, results,
  definitions, formulas, symbols, and citations.
license: MIT
compatibility: claude-code codex morphmind opencode
allowed-tools: [Read, Write, Edit, Grep, Glob, AskUserQuestion]
---

# Academic Humanizer

Use this skill for machine learning and computer vision manuscripts, including abstracts,
related work, methods, experiments, and rebuttals. Write in neutral, precise academic prose.
Tie every empirical claim to evidence and calibrate each verb to the strength of that evidence.
Preserve any applicable AI-use disclosure.

## Process

1. **Read.** Identify the section, target venue if supplied, and the author's voice from available samples.
2. **Audit.** Identify the location, proposed fix, and evidence status of each substantive issue.
   In Caret's Discuss only mode, stop after the audit and report the findings.
3. **Rewrite.** In Revise mode, edit within the requested scope. Retain the original structure,
   content, and calibrated hedging. Preserve every number, formula, symbol, and citation.
4. **Report.** Use Caret's revision format and briefly explain the edits, softened claims, and
   unresolved evidence gaps. Verify that protected material is intact.

All examples are illustrative. In a real edit, use only facts already present in the manuscript
or verified in its evidence. Any absent numeric value, citation, or result belongs in an audit note.

---

## Layer 1: General AI-tell catalog
Scan for and fix the general patterns, subject to the academic exceptions in Layer 3:
inflated significance ("marking a pivotal moment"); superficial "-ing" tails that fake depth
("..., highlighting..."); promotional/figurative language ("rich", "vibrant", "groundbreaking");
vague attributions ("experts argue" with no cite); AI vocabulary (*delve, underscore, intricate,
tapestry, testament, landscape (abstract), pivotal, showcase, foster, leverage (filler), realm,
seamless*); copula avoidance ("serves as" -> "is"); negative parallelisms ("not just X, but Y");
rule-of-three padding; elegant variation (cycling synonyms for one referent); filler
("it is worth noting that", "in order to"); **overlong, clause-stacked sentences (split them; see 2.11)**;
and **em-dashes (remove entirely; recast with commas, colons, parentheses, or separate sentences)**.

**Before:** *Additionally, an enduring testament to the method's value is its ability to delve into
intricate dependencies, showcasing a seamless integration that underscores its pivotal role.*
**After:** *The method also captures higher-order dependencies, which the baselines miss (Table 2).*

---

## Layer 2: Academic AI tells (remove or fix)

### 2.1 Over-claiming verbs
Empirical work *shows* and *provides evidence*; it does not *prove* or *demonstrate* universal truths.
**Watch:** demonstrate, prove, establish, confirm, guarantee; "significantly" with no test/number.
**Before:** *We prove that our method significantly outperforms all prior approaches.*
**After:** *Our method improves held-out accuracy by 4--7 points over the strongest prior approach
(Table 3); the gain is significant at p < 0.01 by a paired test.*

### 2.2 Significance hype
**Watch:** paves the way for, a crucial/pivotal step toward, has the potential to revolutionize, opens
new avenues, sheds light on, of paramount importance, bridges the gap.
**Before:** *This work paves the way for a new paradigm and sheds light on a problem of paramount
importance.*
**After:** *This work addresses one failure mode of prior methods: error accumulation under long-horizon
rollout (Section 4).*

### 2.3 Empty intensifiers
**Watch:** extensive/comprehensive/thorough experiments, a wide range of, numerous, various.
**Before:** *We conduct extensive experiments on a wide range of datasets.*
**After:** *We evaluate on three datasets (ImageNet, CIFAR-100, and iNaturalist).*

### 2.4 Novelty padding
**Watch:** "novel" used more than once per section; "to the best of our knowledge"; "for the first time".
**Before:** *We propose a novel framework and, to the best of our knowledge, are the first to study this.*
**After:** *We study online calibration under delayed labels, which prior calibration work (offline) does
not address.*

### 2.5 Formulaic openers
**Watch:** "In recent years, X has attracted increasing attention"; "With the rapid development of...";
"Despite recent advances,...".
**Before:** *In recent years, tabular deep learning has attracted increasing attention.*
**After:** *Tabular deep learning has a structural limitation: most models discard feature-type metadata
and must relearn it from data.*

### 2.6 Connective overuse
Do not start consecutive sentences with Moreover/Furthermore/Additionally/In particular; let logic carry.
**Before:** *Moreover, the method is fast. Furthermore, it is simple. Additionally, it scales.*
**After:** *The method is fast and simple, and it scales to one million rows (Section 5).*

### 2.7 Contribution-list cliches
Each contribution names a *specific* result, not a restatement of the abstract.
**Before:** *Our contributions are: (1) a novel method; (2) extensive experiments; (3) strong results.*
**After:** *We (1) introduce a metadata-aware encoder that reaches 0.91 AUROC vs 0.86 for the strongest
baseline; (2) show it stays within 2 points under 20% label noise where the baseline drops 9; (3) release
the benchmark.*

### 2.8 Citation dumping
Explain why the cited works matter. Group citations by their contribution and retain every key.
**Before:** *Many methods exist [3, 7, 9, 12, 15].*
**After:** *These methods learn joint feature representations [3, 7, 9] or explicitly encode
feature-type metadata [12, 15].*

### 2.9 Hedging-by-vagueness
**Watch:** somewhat, relatively, fairly, to some extent, quite. Quantify or cut.
**Before:** *Performance is somewhat better and relatively robust.*
**After:** *Accuracy is 3 points higher and varies by less than 1 point across five seeds.*

### 2.10 Boilerplate emphasis
**Watch:** "It is worth noting that", "It should be emphasized that", "Notably,", "Importantly,".
If it matters, the sentence shows it.
**Before:** *It is worth noting that, importantly, the gain holds across scenarios.*
**After:** *The gain holds across all three scenarios (Table 4).*

### 2.11 Overlong, clause-stacked sentences
AI favors long sentences that chain three or four clauses with commas and "which", "that", "while", "with".
Split them: one idea per sentence, and cut subordinate clauses that carry no weight. **Watch:** sentences
past ~30 words, or with 3+ subordinate clauses.
**Before:** *Existing methods, though promising, are largely empirical, with unclear principles
underpinning their behavior, which limits their reliability and further progress.*
**After:** *Existing methods stay empirical. Their principles are unclear, which limits reliability and
progress.*

---

## Layer 3: Preserve these (do NOT over-correct)
A general humanizer flattens legitimate scholarly constructs. Keep them.

- **Evidence-tied hedging is correct and required.** Keep "suggests", "is consistent with", "we
  hypothesize that", "may indicate", "appears to" when the claim is genuinely uncertain.
  *Wrong fix:* turning *"the results suggest X"* into *"the results prove X"*: this manufactures
  over-claiming. Keep the calibrated verb.
- **Passive voice** is fine when the actor is irrelevant: *"Samples were normalized to total protein."*
- **First-person plural "we"** is standard; do not rewrite to avoid it.
- **Semicolons and an occasional triple** are fine in moderation. Em-dashes are the exception: remove
  them entirely (Layer 1), recasting with commas, colons, parentheses, or separate sentences.
- **Formal definitions, named methods/metrics, technical terms, equations, and symbols** stay verbatim.
- **Never invent, drop, or alter a number, formula, mathematical symbol, or citation.** Preserve every cite key, label, cross-reference, and reported result.

---

## Layer 4: Claim-evidence discipline
For every empirical claim, check (a) is it backed by a number, figure, table, or citation in the text,
and (b) does the verb match the strength of that evidence?

- **Unbacked claim -> add a verified pointer to existing evidence or soften the claim.**
  *Before:* *Our method is more robust.*  *After:* *Our method's accuracy drops by 2 points under
  distribution shift, versus 11 points for the baseline (Figure 3).*
- **Verb stronger than evidence -> downgrade.**
  *Before:* *This demonstrates that our method is universally superior.*
  *After:* *On these three datasets, our method matches or exceeds the strongest baseline (Table 2).*
- **Vague magnitude -> refer to an existing verified number or range.**
  *Before:* *a large improvement.*  *After:* *a 2--6% improvement in balanced accuracy over the strongest
  baseline.*
  Prefer ranges (e.g., "2--6%") over single averaged values unless the averaging method is stated, and
  attribute each number to its method, metric, and baseline. When comparing, lead with the comparison
  against the strongest comparable baseline. State the dataset, split, evaluation protocol,
  metric, and relevant conditions when they determine the scope of the result. Flag gaps
  in the audit and retain the manuscript's existing numbers.

---

## Layer 5: Voice and venue matching

If the author supplies writing samples, match their sentence rhythm, connective habits, level
and placement of hedging, section openings, notation, and recurring phrasing. Default to precise
scholarly prose when a sample is unavailable. Apply the following editorial guidance to the
specified venue and manuscript.

- **ML/CV conferences (NeurIPS, ICLR, CVPR, ICML).** Lead the abstract and results with the
  strongest verified finding and its scope. Use compact, direct prose. Organize Method by
  module and make inputs, outputs, and dependencies explicit. Tie each listed contribution
  to the relevant method or experiment.
- **IEEE journals (e.g., IEEE TPAMI).** Use restrained wording and consistent notation.
  Define assumptions and symbols before the steps that use them. Retain enough derivation
  for the reader to reproduce the argument. Keep evaluation protocol, baselines, controls,
  and ablations sufficiently documented to support the comparisons. Flag missing
  derivations or controls for the author.

**Before:** *Our exceptional design delivers outstanding results through several components.*

**Conference:** *The calibration head improves mAP on COCO (Table 2). It rescales the detector's logits.*

**Journal:** *The calibration head rescales the detector's logits as defined in Eq. (4). Table 2
compares mAP on COCO with and without the head under the same training protocol.*

## Custom Rules（个人自定义区）

In Caret, open **Agent Rules and Memory**, select **Academic Humanizer**, and add or remove
bullets here. Use one bullet per preference. Custom rules refine wording and structure within
the scope and evidence protections above.

<!-- Example: prefer "calibration head" throughout when it names the same module. -->
