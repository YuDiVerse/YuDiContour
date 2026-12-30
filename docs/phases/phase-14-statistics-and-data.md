# Phase 14: Statistics and data science

**Goal:** probability, statistics and machine learning become visible, with the user's own data if they like.

**Depends on:** 8. **Skills:** statistics, data-science, math, graphics.

## Build

**Data:** import CSV, paste from a spreadsheet, and five small built-in datasets with their sources and licences. Preview, column types, missing values. Limit 10 MB and 100,000 rows. Data lives beside the board, not inside it. In the cloud it is stored in R2, and sharing asks separately.

**Drawing:** scatter plots in 2D and 3D, histogram, density, box plot, bars, error bars, heat map, colour scales with a legend.

**Statistics:** distributions with shaded probability. The central limit theorem as a simulation, with Cauchy as the counterexample. Many confidence intervals. A p-value as an area. Regression with residuals and both bands. Bayesian update. Correlation and Anscombe's quartet.

**Data science:** PCA with the directions and explained variance. k-means step by step. Gradient descent on contour lines. Decision boundaries with training and test points. A small neural network in 2D. Overfitting with polynomial degree.

**Lessons:** eight, in the form from phase 8.

**Speed:** draw 100,000 points smoothly in 2D and 3D.

## Not in this phase

Connections to databases, training of large models and a full spreadsheet.

## Done when

- [ ] Every calculation agrees with SciPy, or scikit-learn where it is used, to a stated tolerance.
- [ ] The same board shows the same random sample for two people.
- [ ] 100,000 points pan and orbit in under 16 ms per frame on a real graphics card, as a case in `npm run bench`.
- [ ] A bad CSV file gives the row and column of the problem. A cell with HTML appears as text.
- [ ] The principal-architect agent has checked the statements in all lessons against the list in the `statistics` skill.
- [ ] A browser test opens every lesson. You looked at a picture of each.
- [ ] pandas and scikit-learn do not load unless the code imports them.
