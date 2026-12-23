---
name: data-science
description: Data science and machine learning visuals in YuDiMath, covering data import, scaling, PCA, clustering, gradient descent, classification and neural network demonstrations in the browser. Use for datasets, tables, 2D and 3D point clouds or model visuals.
---

# Data science

## Data in the browser

- Everything runs on the user's machine. Set a limit first: 10 MB and 100,000 rows per file. Say what was cut.
- Data stays local until the user saves or shares the board. Tell them before a share makes a dataset public.
- Parse CSV in the Python worker. Report the row and column of a bad value. Never turn a missing value into 0 silently.
- Cells are untrusted text. Show them as text only.
- Load pandas or scikit-learn only when code imports it. Each adds several megabytes. Check that the package exists for the Pyodide version in use.

## Drawing many points

- Above about 5,000 points use one instanced or typed-array draw. Do not create an object per point.
- Handle overlap with transparency, a density map or a sample. State the sample size when you sample.
- Colour categories with a palette that works for colour-blind users, and add a second sign such as shape.

## Methods

- Fit scaling on the training part only. Standardise before PCA, k-means and k-nearest neighbours when units differ.
- PCA: centre first, use the SVD, show the explained variance, and keep component signs stable.
- k-means: fixed seed, k-means++ and several starts. It assumes round clusters, so show a case where it fails.
- t-SNE and UMAP: distances between clusters and cluster sizes mean little. Say so on the picture.
- Gradient descent: draw the path on the contour lines, show the learning rate, and include a rate that diverges.
- Show accuracy next to the class balance. Give the confusion matrix. For rare classes use precision and recall.
- Always separate training and test results in the picture.
