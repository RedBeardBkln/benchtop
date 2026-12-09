---
title: How to make an FDA Nutrition Facts label: a practical guide
description: From formula to finished panel: nutrient data, serving size, the FDA rounding rules, %Daily Values, protein PDCAAS, added sugars and the ingredient statement.
kind: guide
topic: labeling
pillar: true
published: 2026-12-09
---

A Nutrition Facts panel is arithmetic with rules on top. The arithmetic is simple: add up what each ingredient brings, divide by the number of servings. The rules decide which numbers you are allowed to print and how. This guide walks through the whole path for a conventional food sold in the United States, under 21 CFR 101.9.

> Supplements use a different panel (Supplement Facts, 21 CFR 101.36), and restaurant menus follow their own rules. This guide covers packaged conventional foods and beverages.

## Start with good ingredient data

Every number on the panel is only as good as the nutrient data behind it. For each ingredient you need values per 100 g, from one of these, in rough order of preference:

1. **Your supplier's spec sheet or nutrition statement** for the exact ingredient you buy. Ask for it per 100 g.
2. **A lab analysis** of the ingredient, or of the finished product.
3. **USDA FoodData Central**, the public database, for generic ingredients such as flour, sugar or butter.

Watch the units as you enter them. Vitamin D, A and E often arrive in IU on older spec sheets, while the label uses micrograms or milligrams. Our [vitamin unit converter](/tools/vitamin-units) does that conversion.

## Calculate the formula per 100 g

Write the formula as weights, then work out each ingredient's share of the batch. Each nutrient in the finished food is the sum of every ingredient's contribution:

`nutrient per 100 g of food = Σ (ingredient % of batch × nutrient per 100 g of ingredient)`

If the product loses water when it is baked, cooked or dried, account for it now. Water loss concentrates every other nutrient, because the same solids now weigh less. Our [formulation math guide](/guides/food-formulation-math) shows the yield calculation step by step.

## Set the serving size

Serving sizes are not your choice. FDA sets a **Reference Amount Customarily Consumed (RACC)** for each product category in 21 CFR 101.12, and your serving size is based on it, declared in a common household measure (cups, pieces, tablespoons) followed by the metric amount.

A few rules to know:

- **Single-serving containers.** A package holding less than 200% of the RACC is generally one serving, so the panel covers the whole package.
- **Dual-column labels.** A package holding 200% to 300% of the RACC usually needs two columns: per serving and per package.
- **Rounding the serving.** The metric amount is rounded: under 2 g to the nearest 0.1 g, 2 g to under 5 g to the nearest 0.5 g, and 5 g or more to the nearest gram.
- **Servings per container** round to the nearest whole number, except between 2 and 5 servings, which round to the nearest half. A rounded figure is printed with "about".

There are exceptions for some products and package sizes, so check the RACC table for your category.

## Apply the rounding rules

Calculate everything from unrounded values, then round each line once, at the end. Never add up rounded numbers to get another line.

| Nutrient | Rule (per serving) |
| --- | --- |
| Calories | Under 5 → 0. Up to 50 → nearest 5. Above 50 → nearest 10. |
| Total, saturated and trans fat | Under 0.5 g → 0. Under 5 g → nearest 0.5 g. 5 g and up → nearest 1 g. |
| Cholesterol | Under 2 mg → 0. 2 to 5 mg → "less than 5 mg". Above 5 mg → nearest 5 mg. |
| Sodium | Under 5 mg → 0. 5 to 140 mg → nearest 5 mg. Above 140 mg → nearest 10 mg. |
| Carbohydrate, fiber, total and added sugars, protein | Under 0.5 g → 0. 0.5 g to under 1 g → "less than 1 g". 1 g and up → nearest 1 g. |
| Vitamin D | Nearest 0.1 mcg |
| Calcium, potassium | Nearest 10 mg |
| Iron | Nearest 0.1 mg |

Values exactly halfway between two increments round up. Try any number in our [Nutrition Facts rounding calculator](/tools/nutrition-facts-rounding).

## Work out the %Daily Values

%DV is the amount per serving divided by the Daily Value, times 100. These are the Daily Values for adults and children 4 and older:

| Nutrient | Daily Value |
| --- | --- |
| Total fat | 78 g |
| Saturated fat | 20 g |
| Cholesterol | 300 mg |
| Sodium | 2,300 mg |
| Total carbohydrate | 275 g |
| Dietary fiber | 28 g |
| Added sugars | 50 g |
| Protein | 50 g |
| Vitamin D | 20 mcg |
| Calcium | 1,300 mg |
| Iron | 18 mg |
| Potassium | 4,700 mg |

Most %DVs round to the nearest whole percent. Vitamins and minerals use tiers: up to 10% rounds to the nearest 2%, above 10% up to 50% to the nearest 5%, and above 50% to the nearest 10%. Trans fat and total sugars have no %DV.

You can calculate %DV from either the actual or the rounded amount, as long as you do it the same way every time.

## Protein and PDCAAS

The %DV for protein is optional on most foods. It becomes **required when you make a protein claim** (such as "good source of protein") and on foods for children under 4.

When you show it, you can't simply divide grams by 50. You first correct the protein for quality with its **PDCAAS** (Protein Digestibility Corrected Amino Acid Score, at most 1.0):

`%DV = (protein g × PDCAAS) ÷ 50 g × 100`

A bar with 10 g of protein and a PDCAAS of 0.7 has 7 g of corrected protein, so 14% DV, not 20%. Our [protein %DV calculator](/tools/protein-dv) does this for you.

## Added sugars

Added sugars are sugars added during processing (table sugar, syrups, honey) and sugars from concentrated fruit or vegetable juices beyond what the same volume of 100% juice would contain. Sugars naturally present in fruit, milk or vegetables are not added sugars.

Added sugars appear indented under total sugars, as "Includes Xg Added Sugars", and they carry a %DV against 50 g.

## Write the ingredient statement

The ingredient list sits near the panel and follows 21 CFR 101.4:

- List ingredients in **descending order of predominance by weight**, as they go into the formula.
- Ingredients present at 2% or less can follow a phrase such as "Contains 2% or less of", in any order.
- Compound ingredients (chocolate chips, a spice blend) list their own sub-ingredients in parentheses after their name, or the sub-ingredients are spread through the list in their own order.
- Use common or usual names, not trade names.

Then declare the **major food allergens**: milk, egg, fish, crustacean shellfish, tree nuts, peanuts, wheat, soybeans and sesame. Name the allergen in the list itself (for example "whey (milk)"), or add a "Contains:" statement immediately after it.

## Check the panel before you print

- Do the calories roughly agree with 4 calories per gram of carbohydrate and protein and 9 per gram of fat? A big gap usually means a data entry error.
- Do the sub-lines add up sensibly? Saturated fat can't exceed total fat, nor added sugars total sugars.
- Did you keep the unrounded values on file? If anyone asks how you got a number, you want the calculation, not just the label.

Benchtop does all of this from the formula: it builds the panel and the ingredient statement as you formulate, applies the rounding rules, and shows which rule produced each line.
