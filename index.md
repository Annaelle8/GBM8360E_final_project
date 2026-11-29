---
title: An interactive chapter on B0 shimming
description: GBM8360E final project
---

## About this work

This chapter was written as the final project of the course GBM8360E (Physical Principles of Advanced MRI) It extends the [B0 mapping chapter](#b0MappingChapter) of the qMRI MOOC to _B_{sub}`0` shimming.

## Contents

1. [](#shimIntro): what shimming is and how the shim currents are computed
2. [](#shimCoils): spherical harmonics and multi-coil shim arrays (shim it yourself)
3. [](#shimVolumeSlice): volume vs slice-wise (dynamic) shimming
4. [](#shimMaskBrain): choosing the mask in the brain
5. [](#shimMaskSpine): choosing the mask in the spinal cord, with the Shimming Toolbox tutorial dataset
6. [](#shimRealtime): realtime shimming of respiration-induced field changes
7. [](#shimToolbox): Shimming-toolbox: an useful tool
8. [](#shimExercises): exercises

## AI usage

:::{warning} Disclaimer on LLM usage
The text, figures, simulations and Python code of this chapter were drafted with the help of Claude (Claude Opus 5.5, Anthropic). The text, figures and simulations caption were then reviewed and edited by the author but the Python code was not reviewed in detail, except for some figure legends and colour choices that was changed.

The shimming computations are simplified re-implementations written for teaching purposes (by (Claude Opus 5.5, Anthropic). They follow the steps of [Shimming Toolbox](https://shimming-toolbox.org) [@DAstous2023-st] and of its [dynamic shimming tutorial](https://shimming-toolbox.org/en/latest/user_section/tutorials/b0_dynamic_shimming.html), but they **do not use the functions of Shimming Toolbox**. In particular, they solve the shim equation by unconstrained least squares (without the current limits of the scanner) and use a simplified resampling of the masks. The values reported here (e.g., the mean and standard deviation of the field after shimming) are therefore close to, but not identical to, those obtained with Shimming Toolbox, and should not be used as reference values for this software.

The phantom of the "shim it yourself" figure is a simulation (analytical field of an air-filled tube and Biot-Savart field of eight circular coils), not a model of a real shim array. The brain and spinal cord field maps are real 3 T data: the brain data come from the [B0 mapping chapter](#b0MappingChapter) of this MOOC, and the spinal cord data from the Shimming Toolbox tutorial dataset.
:::

:::{note}
Built with [MyST Markdown](https://mystmd.org): Markdown for the prose, Jupyter notebooks for the computation, one `myst.yml` for the configuration, and a GitHub Action that rebuilds and republishes on every push.
:::