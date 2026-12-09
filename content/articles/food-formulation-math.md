---
title: Food formulation math: percentages, batch scaling, yield and unit conversions
description: The core calculations behind every food formula: true percentages vs. weights, scaling a batch, cooking yield and moisture loss, and converting vitamin units.
kind: guide
topic: formulation-math
pillar: true
published: 2026-12-09
---

Most formulation mistakes are not chemistry mistakes. They are arithmetic mistakes: a percentage that doesn't add to 100, a batch scaled from the wrong base, a nutrition panel that forgot the water lost in the oven. This guide covers the calculations that sit under every formula.

## Percentages and weights

A formula can be written two ways, and you need both.

- **Weights** are what you put on the scale: 450 g flour, 300 g water, 9 g salt.
- **Percentages** are each ingredient's share of the whole batch. They don't depend on batch size, which makes them the version to save, compare and send to a co-packer.

To go from weights to percentages, divide each weight by the total weight of the batch:

| Ingredient | Weight | % of batch |
| --- | --- | --- |
| Flour | 450 g | 59.3% |
| Water | 300 g | 39.5% |
| Salt | 9 g | 1.2% |
| **Total** | **759 g** | **100%** |

The percentages always add up to 100%. If they don't, there's a mistake somewhere.

### Baker's percentages are different

Bakers express each ingredient as a percentage of the **flour** weight, not the batch. In that system, flour is 100%, water is 66.7% and salt is 2%, and the column adds up to more than 100%. Both are useful, but never mix them: nutrition and cost calculations need true percentages of the batch.

## Scaling a batch

To make a different amount, multiply every weight by the same scale factor:

`scale factor = new batch weight ÷ current batch weight`

To turn the 759 g batch above into a 50 kg production batch, the factor is 50,000 ÷ 759 = 65.88. Flour becomes 29.64 kg, water 19.76 kg and salt 0.59 kg. The percentages don't change, and that's a useful check.

Two practical warnings:

- **Round with care.** Rounding every scaled weight to a convenient number shifts the percentages. On a small ingredient such as salt, a few grams can be a large relative change.
- **Not everything scales in a straight line.** Leavening, mixing times, heat transfer and evaporation behave differently in a 500 L kettle than in a saucepan. Scale the arithmetic exactly, then confirm with a pilot run.

Our [batch scaler](/tools/batch-scaler) scales a formula to any target weight.

## Yield, moisture loss and process loss

What goes into the mixer is not what comes out of the oven. There are two kinds of loss, and they affect nutrition very differently.

### Moisture loss concentrates nutrients

When a product bakes, cooks or dries, it loses water. The protein, fat, sugar and minerals stay behind in less weight, so every nutrient per 100 g goes **up**.

Say a 1,000 g batch of batter has 6 g of protein per 100 g, so 60 g of protein in total. It loses 12% of its weight as water in the oven:

- Finished weight: 1,000 g × (1 − 0.12) = 880 g
- Protein is still 60 g, so per 100 g it's 60 ÷ 880 × 100 = **6.8 g**

Calculating the panel from the raw batter would understate every nutrient by about 12%.

### Production loss removes product

Some losses take product with them: batter left in the mixer, trim, rejected pieces, residue in a filler. That material carries its nutrients away in proportion, so the nutrients per 100 g **don't change**. Only the amount of finished product, and so your cost per unit, gets worse.

### Measuring yield

Weigh the batch before and after each step that loses weight, over several runs, and use the average:

`yield % = finished weight ÷ starting weight × 100`

Record which kind of loss each step causes. An oven step is mostly moisture. A depositing step is mostly production loss.

## Dry basis and as-is

Spec sheets sometimes report values on a **dry basis**, meaning per 100 g of solids with the water removed. To use them in a formula, convert to an **as-is** basis, the ingredient as you actually receive it:

`as-is value = dry-basis value × (100 − moisture %) ÷ 100`

A protein powder with 90% protein on a dry basis and 5% moisture contains 90 × 0.95 = 85.5% protein as-is.

## Converting vitamin units

Older spec sheets often give vitamins in International Units (IU). The Nutrition Facts label uses metric units, so convert them:

| Vitamin | From | To | Multiply by |
| --- | --- | --- | --- |
| Vitamin D | IU | mcg | 0.025 |
| Vitamin A (retinol, retinyl esters) | IU | mcg RAE | 0.3 |
| Vitamin A (beta-carotene, supplemental) | IU | mcg RAE | 0.3 |
| Vitamin A (beta-carotene, from food) | IU | mcg RAE | 0.05 |
| Vitamin E (natural, d-alpha-tocopherol) | IU | mg | 0.67 |
| Vitamin E (synthetic, dl-alpha-tocopherol) | IU | mg | 0.45 |
| Folic acid | mcg | mcg DFE | 1.7 |

Vitamin E is the one to watch: a bare "IU" doesn't tell you whether it's natural or synthetic, and the two differ by about half again. Ask the supplier which form it is. Our [vitamin unit converter](/tools/vitamin-units) has every form listed above.

## Keep the unrounded numbers

Do all of this math on unrounded values and round only what you print. Keep the full calculation for every version of the formula: when a client, a co-packer or an auditor asks where a number came from, you can show the calculation behind it.

Benchtop works this way throughout: it keeps formulas as weights and percentages, models process steps with moisture and production losses, converts vitamin units on entry, and recalculates the panel at every change.
