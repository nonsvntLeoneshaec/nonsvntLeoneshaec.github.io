---
title: Tiny stories, measured feelings
summary: An experiment on emotion needs a lot of short stories that make you feel a specific way, at a specific strength. So I built a helper that drafts them, and I decide which ones survive.
period: 2025–
role: Built it, still pruning its output
tags: [Emotion, LLM]
order: 4
---

## The problem

To set up an expectation before showing a face, the [faces study](/projects/prediction-precision-and-facial-expressions/) opens each trial with a short scenario. The scenario has to be:

- clearly about **one** emotion: happiness, sadness, or fear
- at a chosen **intensity**: strong or mild
- short, plain, and easy to imagine yourself in

The format follows a well-established approach to studying emotion through imagined situations (Wilson-Mendenhall et al., 2013). Writing enough of these by hand, all balanced against each other, is slow work.

## The helper

A language model drafts candidate scenarios for each emotion and intensity. That's the easy part.

The hard part stays with people. Most drafts are too vague, too dramatic, or quietly about the wrong emotion. Choosing which scenarios to use, and checking that they really do what they claim, is done by hand.

## What I like about it

It turns "write 200 sad stories" into "read 200 sad stories and keep the good ones". That is still a lot of sad stories, but a much better way to spend an afternoon.
