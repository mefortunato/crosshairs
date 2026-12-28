# Data: sources, filters, accuracy

Collected 28 December 2026. Each file in `public/data/` carries its collection date and source; the game shows credits and dates under "About the data".

| Subject | Entries | Source | Licence |
|---|---|---|---|
| Films | 21,299 (20,716 running times, about 3,200 worldwide grosses, 4,300 budgets) | Wikidata | CC0 |
| Lives (people who have died) | 13,384 (12,696 with firm dates) | Wikidata | CC0 |
| Television | 11,579 | Wikidata | CC0 |
| Books and plays | 10,725 (9,069 plottable) | Wikidata | CC0 |
| Companies | 3,700 (1,900 plottable) | Wikidata | CC0 |
| Structures | 4,780 (4,074 plottable) | Wikidata | CC0 |
| Cities | 31,635 | GeoNames; names and aliases also from Wikidata | CC BY 4.0, CC0 |
| Countries and territories | 217 | World Bank, World Development Indicators | CC BY 4.0 |
| Fame ranking | all | Wikimedia pageview dumps (12 sampled hours over a year), Wikidata sitelinks | CC0 |

CC BY 4.0 allows commercial use with attribution, which must stay in the game. Typeface: Archivo, SIL OFL 1.1 (`public/archivo-LICENSE.txt`). No IMDb, Box Office Mojo or other restricted data is used. Changes made: rounding, renaming to common English names, filtering as below.

## Choices worth knowing

- **Box office is patchy.** Wikidata has a gross for 24% of films with 15 or more language editions and 69% of those with 40 or more. Running time covers 99%, so it carries the subject and gross appears on two of three film charts. A known film without a gross says so and costs nothing. Grosses tied to one country are dropped, as are those of films from the last two years, which go stale.
- **Area is land area.** The World Bank's "surface area" series now appears to include sea (Canada 15.6 million km², Monaco 75 km²), so it is not used. Its land area for Greenland is the ice-free part.
- **Taiwan** is not published by the World Bank; the game says so.
- **Disputed values are not guessed.** People with birth or death dates more than two years apart, books with several authors or published posthumously, undated or pre-2016 headcounts and conflicting heights stay searchable but cannot be plotted.
- **City populations** are GeoNames' figures for the city itself; urban areas can be far larger.
- `build-report.json` counts every rejection.

## Spot check

`tools/spotcheck.py` compares random samples (60 per subject, half well known, half not) with English Wikipedia infoboxes, where the page had a readable value. Wikipedia and Wikidata share some editors and sources, so this is only partly independent.

| Value | Agree | Tolerance |
|---|---|---|
| Film year / running time / gross / budget | 60 of 60 / 53 of 59 / 24 of 26 / 25 of 27 | exact / 5 min / 10% / 15% |
| Birth / death year | 53 of 53 / 53 of 53 | 1 year |
| TV first year / episodes | 55 of 57 / 54 of 55 | exact / 15% |
| Book year | 41 of 43 | 1 year |
| Company founded / employees | 28 of 35 / 26 of 32 | 1 year / 35% |
| Structure year / height | 31 of 37 / 30 of 35 | 2 years / 6% |
| City population / elevation | 30 of 37 / 25 of 28 | 25% / 60 m |

Overall 588 of 637 agree, a disagreement rate of 7.7%. Some are the checker misreading an infobox, or a different definition (when was Citigroup founded?). **Companies and structures are the weakest**, at roughly one in six; most structure years are off by about three years. A few are plain errors.

Everyone recorded as dying in 2025 or 2026 (235 people) was checked against Wikipedia's death categories: all confirmed.

World Bank country figures were compared with Wikidata, whose own numbers are often from older censuses: 130 of 215 populations within 6% and 154 of 208 life expectancies within 4%. The gaps that were looked at fit older Wikidata figures. This check is what exposed the area problem above.
