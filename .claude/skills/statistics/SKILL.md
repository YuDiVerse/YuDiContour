---
name: statistics
description: Statistics and probability in YuDiMath, covering distributions, sampling, estimation, hypothesis tests, regression and Bayesian updates. Use for statistics plots, simulations or teaching features.
---

# Statistics

## Computing

- Use `numpy.random.default_rng(seed)`. Save the seed in the board, so that everyone who opens a shared board sees the same picture. Offer a button for a new sample.
- Sample variance divides by `n - 1` (`ddof=1`). NumPy divides by `n` unless told otherwise. Label which one is shown.
- Use SciPy for tail probabilities (`sf`, `logsf`). `1 - cdf` loses precision.
- Work with logarithms of likelihoods.

## Pictures

- A histogram drawn with a density curve must be normalised to area 1. Let the user change the bins, because bins change the story.
- A density can be greater than 1. The probability is the area, so shade it.
- Discrete distributions are bars or stems, not smooth curves.
- Label error bars: standard deviation, standard error or confidence interval. They answer different questions.
- Start bars at zero. Show the points as well when there are few of them.

## Meaning

These statements are often wrong in teaching material. Get them right:

- A 95% confidence interval: 95% of intervals built this way contain the true value. It is not a 95% chance for this one. Show it by drawing many intervals.
- A p-value is the chance of data at least this extreme if the null hypothesis is true. It is not the chance that the hypothesis is true.
- The central limit theorem is about sample means, not about the data. It needs finite variance. Offer the Cauchy distribution as the counterexample.
- Correlation is about linear relation. Show Anscombe's quartet.
- In regression, plot the residuals. The band for the mean is narrower than the band for a new observation.
- State the prior in a Bayesian update.
